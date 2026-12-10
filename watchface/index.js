import ui from '@zos/ui'
import { px } from '@zos/utils'
import { getDeviceInfo } from '@zos/device'
import { getScene, SCENE_AOD, SCENE_SETTINGS } from '@zos/app'
import { Time, Step, HeartRate, Battery, Distance, Calorie } from '@zos/sensor'
import {
  getDateFormat,
  DATE_FORMAT_DMY,
  getDistanceUnit,
  DISTANCE_UNIT_IMPERIAL,
  getTimeFormat,
  TIME_FORMAT_24
} from '@zos/settings'
import { GLYPHS, COLOR_COUNT, LAYOUT } from './glyphs'

// Extra randomness on top of the pre-drawn variants (design px).
const DIGIT_JITTER_X = 2 // random nudge per big glyph (kept small: AOD shares the grid)
const DIGIT_JITTER_Y = 4 // random baseline wobble per big glyph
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

/**
 * Time layout on the digit grid shared with the always-on display, in design px
 * relative to the screen centre: { digits: [hour..., minuteTens, minuteUnits], colon }.
 * Two-digit hours sit on a grid centred on the colon; a one-digit hour ("9:55")
 * shifts the whole group left half a cell so it stays centred.
 */
function timeLayout(hourLen) {
  const T = LAYOUT.time
  const units = T.colonW / 2 + T.space + T.halfW
  const tens = units + 2 * T.halfW + T.space
  if (hourLen !== 1) return { digits: [-tens, -units, units, tens], colon: 0 }
  const s = -(2 * T.halfW + T.space) / 2
  return { digits: [-units + s, units + s, tens + s], colon: s }
}

/** 24-hour clocks show a leading zero ("09:55"), 12-hour ones don't ("9:55"). */
function is24h() {
  try {
    return getTimeFormat() === TIME_FORMAT_24
  } catch (e) {
    return false
  }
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
    const hourText = hour < 10 && is24h() ? '0' + hour : String(hour)
    const text = hourText + (minute < 10 ? '0' : '') + minute
    const hourLen = hourText.length
    this.setAodLayout(hourLen)

    // Every glyph (and the colon) gets its own colour, so repeated digits always
    // differ. Big variant v is drawn in colour v % COLOR_COUNT; pick one of the
    // shapes that share the chosen colour.
    const colours = shuffled(COLOR_COUNT)
    const layout = timeLayout(hourLen)
    for (let i = 0; i < text.length; i++) {
      const d = text[i]
      const sameColour = []
      for (let v = colours[i]; v < GLYPHS.big[d].length; v += COLOR_COUNT) sameColour.push(v)
      const v = pick(sameColour)
      const meta = GLYPHS.big[d][v]
      const x = this.cx + px(layout.digits[i]) - px(meta.cx) + jitter(px(DIGIT_JITTER_X))
      place(this.digits[i], `images/big/${d}_${v}.png`, meta, x, this.cy + jitter(px(DIGIT_JITTER_Y)))
    }
    for (let i = text.length; i < this.digits.length; i++) this.digits[i].setProperty(ui.prop.VISIBLE, false)

    const c = colours[4]
    const k = randInt(GLYPHS.colon[c].length)
    const colonMeta = GLYPHS.colon[c][k]
    place(this.colon, `images/colon/${c}_${k}.png`, colonMeta, this.cx + px(layout.colon) - px(colonMeta.cx), this.cy)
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
  // colours. The cells sit on the same grid as the live digits, so nothing jumps
  // when the wrist is raised. IMG_TIME can't re-centre itself, so there are two
  // copies — laid out for one- and two-digit hours — and setAodLayout() shows the
  // one matching the live face (refreshed every minute while awake).
  // Thin strokes keep lit pixels under the 10% guideline.
  buildAod() {
    const { cellW, cellH, colonW } = GLYPHS.aod
    const top = Math.round(this.cy - px(cellH) / 2)
    const space = px(LAYOUT.time.space)
    const pitch = px(cellW) + space
    const hourArray = []
    const minuteArray = []
    for (let d = 0; d < 10; d++) {
      hourArray.push(`images/aod/h_${d}.png`)
      minuteArray.push(`images/aod/m_${d}.png`)
    }
    const build = (hourLen) => {
      const { digits, colon } = timeLayout(hourLen)
      // The hour box is always two cells; a lone digit is right-aligned into the
      // cell next to the colon (confirmed on-device).
      const hourRightCell = this.cx + px(digits[hourLen - 1]) - px(cellW) / 2
      const minuteTens = digits[hourLen]
      return [
        ui.createWidget(ui.widget.IMG_TIME, {
          hour_zero: hourLen === 1 ? 0 : 1,
          hour_startX: Math.round(hourRightCell - pitch),
          hour_startY: top,
          hour_array: hourArray,
          hour_space: space,
          hour_align: ui.align.RIGHT,
          minute_follow: 0,
          minute_zero: 1,
          minute_startX: Math.round(this.cx + px(minuteTens) - px(cellW) / 2),
          minute_startY: top,
          minute_array: minuteArray,
          minute_space: space,
          minute_align: ui.align.LEFT,
          show_level: AOD_LEVEL()
        }),
        ui.createWidget(ui.widget.IMG, {
          x: Math.round(this.cx + px(colon) - px(colonW) / 2),
          y: top,
          src: 'images/aod/colon.png',
          show_level: AOD_LEVEL()
        })
      ]
    }
    this.aodSets = { 1: build(1), 2: build(2) }
    const t = this.sensor('time', Time)
    const hour = t.getFormatHour()
    this.setAodLayout(hour < 10 && !is24h() ? 1 : 2)
  },

  setAodLayout(hourLen) {
    if (!this.aodSets || this.aodHourLen === hourLen) return
    this.aodHourLen = hourLen
    for (const len of [1, 2]) {
      this.aodSets[len].forEach((w) => w.setProperty(ui.prop.VISIBLE, len === hourLen))
    }
  },

  onDestroy() {}
})
