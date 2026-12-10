// Renders the face's final widget state to a PNG using mocked @zos modules (no watch needed).
// usage: node tools/mock-render.cjs W H r|s normal|aod|edit HH MM topKey bottomKey out.png
// e.g.   node tools/mock-render.cjs 480 480 r normal 13 33 steps heart tools/out/mock.png
const fs = require('fs'), path = require('path')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const ROOT = path.resolve(__dirname, '..')
const [W, H, shape, scene, hour, minute, topKey, botKey, out] = process.argv.slice(2)
const strip = (s) => s.replace(/^import [\s\S]*?from .*$/gm, '').replace(/^export (const|function)/gm, '$1')
const src = strip(fs.readFileSync(path.join(ROOT, 'watchface/glyphs.js'), 'utf8')) + '\n' + strip(fs.readFileSync(path.join(ROOT, 'watchface/index.js'), 'utf8'))
const ET = { STEP: 1, HEART: 2, BATTERY: 3, DATE: 4, DISTANCE: 5, CAL: 6 }
const KEY2TYPE = { steps: 1, heart: 2, battery: 3, date: 4, distance: 5, calories: 6, none: 100001 }
const widgets = []; let face; let groupN = 0
const ui = {
  widget: { IMG: 'IMG', IMG_TIME: 'IMG_TIME', WIDGET_DELEGATE: 'DELEGATE', WATCHFACE_EDIT_GROUP: 'GROUP', WATCHFACE_EDIT_MASK: 'MASK', WATCHFACE_EDIT_FG_MASK: 'FG', TEXT: 'TEXT' },
  prop: { MORE: 'MORE', VISIBLE: 'VISIBLE', CURRENT_TYPE: 'CT' },
  show_level: { ONLY_NORMAL: 1, ONAL_AOD: 2, ONLY_EDIT: 4 }, align: { LEFT: 0, CENTER_H: 1, RIGHT: 2 }, text_style: { WRAP: 1 }, edit_type: ET,
  createWidget(type, p) {
    const w = { type, p: { ...p }, visible: true, current: type === 'GROUP' ? KEY2TYPE[[topKey, botKey][groupN++]] : undefined,
      setProperty(k, v) { if (k === 'MORE') Object.assign(this.p, v); else if (k === 'VISIBLE') this.visible = v },
      getProperty(k) { return this.current } }
    widgets.push(w); return w
  }
}
const ratio = Number(W) / 480, px = (v) => Math.ceil(v * ratio)
const mocks = {
  ui, px, getDeviceInfo: () => ({ width: +W, height: +H }),
  getScene: () => ({ aod: 4, edit: 3 }[scene] || 1), SCENE_AOD: 4, SCENE_SETTINGS: 3,
  Time: class { getFormatHour() { return +hour } getMinutes() { return +minute } getDate() { return 9 } getMonth() { return 12 } onPerMinute() {} },
  Step: class { getCurrent() { return 8412 } }, HeartRate: class { getLast() { return 72 } },
  Battery: class { getCurrent() { return 76 } }, Distance: class { getCurrent() { return 5321 } }, Calorie: class { getCurrent() { return 280 } },
  getDateFormat: () => 1, DATE_FORMAT_DMY: 1, getTimeFormat: () => (process.env.H24 ? 1 : 0), TIME_FORMAT_24: 1, getDistanceUnit: () => 0, DISTANCE_UNIT_IMPERIAL: 1,
  WatchFace: (d) => { face = d }
}
new Function(...Object.keys(mocks), src)(...Object.values(mocks))
face.build()
;(async () => {
  const c = createCanvas(+W, +H), ctx = c.getContext('2d')
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height)
  const level = { normal: 1, aod: 2, edit: 4 }[scene]
  const asset = (s) => path.join(ROOT, 'assets', 'crayon.' + shape, s)
  const draw = async (s, x, y) => { const img = await loadImage(asset(s)); ctx.drawImage(img, x, y, Math.ceil(img.width * ratio), Math.ceil(img.height * ratio)) }
  for (const w of widgets) {
    if (w.type === 'GROUP' && level === 4) {
      const opt = w.p.optional_types.find((o) => o.type === w.current)
      await draw(opt.preview, w.p.x, w.p.y); continue
    }
    if (!w.visible || !(w.p.show_level & level)) continue
    if (w.type === 'IMG' || w.type === 'MASK' || w.type === 'FG') await draw(w.p.src, w.p.x, w.p.y)
    if (w.type === 'TEXT') { ctx.fillStyle = '#' + w.p.color.toString(16).padStart(6, '0'); ctx.font = `${w.p.text_size}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(w.p.text, w.p.x + w.p.w / 2, w.p.y + w.p.text_size) }
    if (w.type === 'IMG_TIME') {
      const hh = w.p.hour_zero ? String(hour).padStart(2, '0') : String(hour), mm = String(minute).padStart(2, '0')
      const cw = Math.ceil((await loadImage(asset(w.p.hour_array[0]))).width * ratio), mw = Math.ceil((await loadImage(asset(w.p.minute_array[0]))).width * ratio)
      // Assumes hour_align RIGHT right-aligns a lone hour digit within the two-digit box.
      const hx = hh.length === 1 ? w.p.hour_startX + cw + w.p.hour_space : w.p.hour_startX
      for (let i = 0; i < hh.length; i++) await draw(w.p.hour_array[hh[i]], hx + i * (cw + w.p.hour_space), w.p.hour_startY)
      for (let i = 0; i < 2; i++) await draw(w.p.minute_array[mm[i]], w.p.minute_startX + i * (mw + w.p.minute_space), w.p.minute_startY)
    }
  }
  if (level === 4) { const g = widgets.find((w) => w.type === 'GROUP'); await draw('images/edit/select.png', g.p.x, g.p.y); await draw('images/edit/tips.png', g.p.x + g.p.tips_x, g.p.y + g.p.tips_y)
    // The watch writes the option name on the label; approximate it.
    { const names = { 1: 'Steps', 2: 'Heart rate', 3: 'Battery', 4: 'Date', 5: 'Distance', 6: 'Calories', 100001: 'None' }
      const tipsH = Math.ceil(44 * ratio); ctx.fillStyle = '#000'; ctx.font = `bold ${Math.round(26 * ratio)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(names[g.current] || '', g.p.x + g.p.tips_x + g.p.tips_width / 2, g.p.y + g.p.tips_y + tipsH / 2) }
    const g2 = widgets.filter((w) => w.type === 'GROUP')[1]; await draw('images/edit/unselect.png', g2.p.x, g2.p.y) }
  ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = '#fff'
  if (shape === 'r') { ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2, 0, Math.PI * 2); ctx.fill() }
  fs.writeFileSync(out, c.encodeSync('png'))
})()
