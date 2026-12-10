import ui from '@zos/ui'
import { px } from '@zos/utils'
import { getDeviceInfo } from '@zos/device'
import { getScene, SCENE_AOD, SCENE_SETTINGS } from '@zos/app'
import { Time, Step, HeartRate, Battery, Distance, Calorie } from '@zos/sensor'
import { getDateFormat, DATE_FORMAT_DMY, getDistanceUnit, DISTANCE_UNIT_IMPERIAL } from '@zos/settings'
import { GLYPHS, COLOR_COUNT, LAYOUT } from './glyphs'

// Extra randomness on top of the pre-drawn variants (design px).
const DIGIT_JITTER_X = 3 // random extra spacing per big glyph
const DIGIT_JITTER_Y = 5 // random baseline wobble per big glyph
const STAT_JITTER_Y = 2
const MAX_STAT_CHARS = 6

// ------------------------------------------------------------------ helpers
const randInt = (n) => Math.floor(Math.random() * n)
const pick = (arr) => arr[randInt(arr.length)]
const jitter = (amp) => Math.round((Math.random() * 2 - 1) * amp)

function shuffled(n) {
  const a = []
  for (let i = 0; i < n; i++) a.push(i)
  for (let i = n - 1; i > 0; i--) {
    const j = randInt(i + 1)
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}

function hiddenImg() {
  const w = ui.createWidget(ui.widget.IMG, {
    x: 0,
    y: 0,
    src: 'images/big/0_0.png',
    show_level: ui.show_level.ONLY_NORMAL
  })
  w.setProperty(ui.prop.VISIBLE, false)
  return w
}

/** Places a glyph so its logical centre lands on (left + cx, centreY). */
function place(widget, src, meta, left, centreY) {
  widget.setProperty(ui.prop.MORE, {
    x: Math.round(left),
    y: Math.round(centreY - px(meta.cy)),
    w: px(meta.w),
    h: px(meta.h),
    src
  })
  widget.setProperty(ui.prop.VISIBLE, true)
}

/** Returns { src, meta } for a small stat character, with a random variant. */
function smallGlyph(ch) {
  if (ch >= '0' && ch <= '9') {
    const v = randInt(GLYPHS.small[ch].length)
    return { src: `images/small/${ch}_${v}.png`, meta: GLYPHS.small[ch][v] }
  }
  const name = { '-': 'dash', '%': 'percent', '/': 'slash', '.': 'dot' }[ch] || 'dash'
  const v = randInt(GLYPHS.sym[name].length)
  return { src: `images/sym/${name}_${v}.png`, meta: GLYPHS.sym[name][v] }
}

// ------------------------------------------------------------------ complications
// Each complication: the icon to draw and how to read its value (null = hide).
// `face.sensor(name, Class)` creates sensors lazily so we only touch what's shown.
const COMPLICATIONS = {
  steps: { icon: 'shoe', read: (f) => String(f.sensor('step', Step).getCurrent()) },
  heart: {
    icon: 'heart',
    read: (f) => {
      const v = f.sensor('heart', HeartRate).getLast()
      return v > 0 ? String(v) : '--'
    }
  },
  battery: { icon: 'battery', read: (f) => f.sensor('battery', Battery).getCurrent() + '%' },
  date: {
    icon: 'calendar',
    read: (f) => {
      const t = f.sensor('time', Time)
      const d = t.getDate()
      const m = t.getMonth()
      return getDateFormat() === DATE_FORMAT_DMY ? `${d}/${m}` : `${m}/${d}`
    }
  },
  distance: {
    icon: 'pin',
    read: (f) => {
      const metres = f.sensor('distance', Distance).getCurrent()
      const v = metres / (getDistanceUnit() === DISTANCE_UNIT_IMPERIAL ? 1609.344 : 1000)
      return v >= 100 ? String(Math.round(v)) : v.toFixed(1)
    }
  },
  calories: { icon: 'fire', read: (f) => String(f.sensor('calorie', Calorie).getCurrent()) },
  none: { icon: null, read: () => null }
}

// Options offered in the watch's "edit watch face" screen, in display order.
// `none` is a custom type (custom ids must be >= 0x186a0 and need titles).
const NONE_TYPE = 100001
function editOptions() {
  const T = ui.edit_type
  return [
    { key: 'steps', type: T.STEP },
    { key: 'heart', type: T.HEART },
    { key: 'battery', type: T.BATTERY },
    { key: 'date', type: T.DATE },
    { key: 'distance', type: T.DISTANCE },
    { key: 'calories', type: T.CAL },
    { key: 'none', type: NONE_TYPE, title_en: 'None', title_sc: '无', title_tc: '無' }
  ]
}

const SLOTS = [
  // Labels sit on the side facing the time: the outer side is off-screen on rounds.
  { editId: 101, dir: -1, defaultKey: 'steps', tipsAbove: false },
  { editId: 102, dir: 1, defaultKey: 'heart', tipsAbove: true }
]

// ------------------------------------------------------------------ face
// Prints any setup errors on the face (red text) instead of failing silently.
const DEBUG = true

// AOD visibility flag: documented as ONLY_AOD; older samples spell it ONAL_AOD.
const AOD_LEVEL = () => ui.show_level.ONLY_AOD || ui.show_level.ONAL_AOD

/** Screen size. getDeviceInfo needs the data:os.device.info permission; fall back to the design size. */
function screenSize() {
  try {
    const { width, height } = getDeviceInfo()
    if (width && height) return { width, height }
  } catch (e) {
    console.log('[crayon] getDeviceInfo: ' + ((e && e.message) || e))
  }
  return { width: px(480), height: px(480) }
}

WatchFace({
  build() {
    const { width, height } = screenSize()
    this.width = width
    this.height = height
    this.cx = width / 2
    this.cy = height / 2
    this.shape = width === height ? 'r' : 's'
    this.statOffset = px(LAYOUT.statOffset[this.shape])
    this.sensors = {}
    this.errors = []

    // Each stage is isolated: one failing API must not leave the whole face blank.
    const scene = this.step('scene', () => getScene())
    this.step('aod', () => this.buildAod())
    if (scene === SCENE_AOD) return

    // Edit screen: only the edit slots + masks (the masks contain the face).
    const editing = scene === SCENE_SETTINGS
    if (!editing) this.step('live', () => this.buildLive())
    const keys = this.step('edit', () => this.buildEdit()) || SLOTS.map((s) => s.defaultKey)
    if (editing) return

    if (this.stats) {
      this.stats.forEach((line, i) => (line.key = keys[i]))
      this.render()

      // A fresh scribble every minute, and every time the face comes back into view.
      this.step('minute', () => this.sensor('time', Time).onPerMinute(() => this.render()))
      this.step('delegate', () =>
        ui.createWidget(ui.widget.WIDGET_DELEGATE, {
          resume_call: () => this.render()
        })
      )
    }
    if (DEBUG && this.errors.length) this.step('debug', () => this.showDebug())
  },

  /** Runs fn, recording (not throwing) any error under `name`. */
  step(name, fn) {
    try {
      return fn()
    } catch (e) {
      const msg = name + ': ' + ((e && e.message) || String(e))
      this.errors.push(msg)
      console.log('[crayon] ' + msg)
      return undefined
    }
  },

  showDebug() {
    ui.createWidget(ui.widget.TEXT, {
      x: Math.round(this.cx - px(170)),
      y: Math.round(this.cy + px(178)),
      w: px(340),
      h: px(60),
      text: this.errors.slice(0, 3).join(' | '),
      color: 0xff453a,
      text_size: px(24),
      align_h: ui.align.CENTER_H,
      text_style: ui.text_style.WRAP,
      show_level: ui.show_level.ONLY_NORMAL
    })
  },

  sensor(name, Cls) {
    if (!this.sensors[name]) this.sensors[name] = new Cls()
    return this.sensors[name]
  },

  buildLive() {
    this.digits = [hiddenImg(), hiddenImg(), hiddenImg(), hiddenImg()]
    this.colon = hiddenImg()
    this.stats = SLOTS.map((slot) => {
      const line = { y: this.cy + slot.dir * this.statOffset, icon: hiddenImg(), chars: [] }
      for (let i = 0; i < MAX_STAT_CHARS; i++) line.chars.push(hiddenImg())
      return line
    })
  },

  /** Creates the editable slots + edit-mode masks; returns the chosen keys. */
  buildEdit() {
    const fallback = SLOTS.map((s) => s.defaultKey)
    if (!ui.edit_type || !ui.widget.WATCHFACE_EDIT_GROUP) return fallback

    const options = editOptions()
    const slotW = px(LAYOUT.slotW)
    const slotH = px(LAYOUT.slotH)
    const tipsW = px(LAYOUT.tipsW)
    const tipsH = px(LAYOUT.tipsH)

    const keys = SLOTS.map((slot) => {
      const def = options.find((o) => o.key === slot.defaultKey)
      const group = ui.createWidget(ui.widget.WATCHFACE_EDIT_GROUP, {
        edit_id: slot.editId,
        x: Math.round(this.cx - slotW / 2),
        y: Math.round(this.cy + slot.dir * this.statOffset - slotH / 2),
        w: slotW,
        h: slotH,
        select_image: 'images/edit/select.png',
        un_select_image: 'images/edit/unselect.png',
        default_type: def.type,
        optional_types: options.map((o) => {
          const t = { type: o.type, preview: `images/edit/opt_${o.key}.png` }
          if (o.title_en) {
            t.title_en = o.title_en
            t.title_sc = o.title_sc
            t.title_tc = o.title_tc
          }
          return t
        }),
        count: options.length,
        tips_BG: 'images/edit/tips.png',
        tips_x: Math.round((slotW - tipsW) / 2),
        tips_y: slot.tipsAbove ? -tipsH - px(6) : slotH + px(6),
        tips_width: tipsW
      })
      const type = this.step('type' + slot.editId, () => group.getProperty(ui.prop.CURRENT_TYPE))
      const chosen = options.find((o) => o.type === type)
      return chosen ? chosen.key : slot.defaultKey
    })
    this.step('masks', () => this.buildMasks())
    return keys
  },

  buildMasks() {
    // Masks are drawn on a frame centred on the screen (taller for squares).
    const frame = GLYPHS.frames[this.shape]
    const maskPos = {
      x: Math.round(this.cx - px(frame.W) / 2),
      y: Math.round(this.cy - px(frame.H) / 2),
      w: px(frame.W),
      h: px(frame.H)
    }
    ui.createWidget(ui.widget.WATCHFACE_EDIT_MASK, {
      ...maskPos,
      src: 'images/edit/mask100.png',
      show_level: ui.show_level.ONLY_EDIT
    })
    ui.createWidget(ui.widget.WATCHFACE_EDIT_FG_MASK, {
      ...maskPos,
      src: 'images/edit/fg70.png',
      show_level: ui.show_level.ONLY_EDIT
    })
  },

  render() {
    this.step('time', () => this.renderTime())
    this.stats.forEach((line, i) => this.step('stat' + i, () => this.renderStat(line)))
  },

  renderTime() {
    const time = this.sensor('time', Time)
    const hour = time.getFormatHour()
    const minute = time.getMinutes()
    const text = String(hour) + (minute < 10 ? '0' : '') + minute // no leading zero on the hour
    const hourLen = text.length - 2

    // Every glyph (and the colon) gets its own colour, so repeated digits always
    // differ. Big variant v is drawn in colour v % COLOR_COUNT; pick one of the
    // shapes that share the chosen colour.
    const colours = shuffled(COLOR_COUNT)
    const parts = []
    for (let i = 0; i < text.length; i++) {
      if (i === hourLen) {
        const c = colours[4]
        const k = randInt(GLYPHS.colon[c].length)
        parts.push({ widget: this.colon, src: `images/colon/${c}_${k}.png`, meta: GLYPHS.colon[c][k] })
      }
      const d = text[i]
      const sameColour = []
      for (let v = colours[i]; v < GLYPHS.big[d].length; v += COLOR_COUNT) sameColour.push(v)
      const v = pick(sameColour)
      parts.push({ widget: this.digits[i], src: `images/big/${d}_${v}.png`, meta: GLYPHS.big[d][v] })
    }

    const gaps = parts.map(() => px(LAYOUT.digitGap) + jitter(px(DIGIT_JITTER_X)))
    let total = 0
    parts.forEach((p, i) => (total += px(p.meta.w) + (i ? gaps[i] : 0)))
    let x = this.cx - total / 2
    parts.forEach((p, i) => {
      if (i) x += gaps[i]
      place(p.widget, p.src, p.meta, x, this.cy + jitter(px(DIGIT_JITTER_Y)))
      x += px(p.meta.w)
    })
    for (let i = text.length; i < this.digits.length; i++) this.digits[i].setProperty(ui.prop.VISIBLE, false)
  },

  renderStat(line) {
    const comp = COMPLICATIONS[line.key] || COMPLICATIONS.none
    let value = null
    try {
      value = comp.read(this)
    } catch (e) {
      value = '--' // sensor unavailable on this watch
    }
    const hide = (w) => w.setProperty(ui.prop.VISIBLE, false)
    if (value === null || !comp.icon) {
      hide(line.icon)
      line.chars.forEach(hide)
      return
    }

    const iv = randInt(GLYPHS.icon[comp.icon].length)
    const iconMeta = GLYPHS.icon[comp.icon][iv]
    const chars = value.slice(0, MAX_STAT_CHARS).split('').map(smallGlyph)

    let total = px(iconMeta.w) + px(LAYOUT.iconGap)
    chars.forEach((g, i) => (total += px(g.meta.w) + (i ? px(LAYOUT.statGap) : 0)))
    let x = this.cx - total / 2

    place(line.icon, `images/icon/${comp.icon}_${iv}.png`, iconMeta, x, line.y)
    x += px(iconMeta.w) + px(LAYOUT.iconGap)
    chars.forEach((g, i) => {
      if (i) x += px(LAYOUT.statGap)
      place(line.chars[i], g.src, g.meta, x, line.y + jitter(px(STAT_JITTER_Y)))
      x += px(g.meta.w)
    })
    for (let i = chars.length; i < line.chars.length; i++) hide(line.chars[i])
  },

  // Always-on display: drawn by the system's IMG_TIME widget (no JS runs per
  // minute in AOD), using fixed hour/minute digit sets in different shapes and
  // colours. Thin strokes keep lit pixels well under the 10% AOD guideline.
  buildAod() {
    const { h, m, colon } = GLYPHS.aod
    const gap = px(2)
    const total = 2 * px(h.w) + 2 * px(m.w) + px(colon.w) + 4 * gap
    const left = this.cx - total / 2
    const hourArray = []
    const minuteArray = []
    for (let d = 0; d < 10; d++) {
      hourArray.push(`images/aod/h_${d}.png`)
      minuteArray.push(`images/aod/m_${d}.png`)
    }
    const colonX = left + 2 * px(h.w) + 2 * gap

    ui.createWidget(ui.widget.IMG_TIME, {
      hour_zero: 1,
      hour_startX: Math.round(left),
      hour_startY: Math.round(this.cy - px(h.h) / 2),
      hour_array: hourArray,
      hour_space: gap,
      hour_align: ui.align.LEFT,
      minute_follow: 0,
      minute_zero: 1,
      minute_startX: Math.round(colonX + px(colon.w) + gap),
      minute_startY: Math.round(this.cy - px(m.h) / 2),
      minute_array: minuteArray,
      minute_space: gap,
      minute_align: ui.align.LEFT,
      show_level: AOD_LEVEL()
    })
    ui.createWidget(ui.widget.IMG, {
      x: Math.round(colonX),
      y: Math.round(this.cy - px(colon.cy)),
      src: 'images/aod/colon.png',
      show_level: AOD_LEVEL()
    })
  },

  onDestroy() {}
})
