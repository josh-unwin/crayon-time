// Generates every "crayon" glyph image plus the metadata module the watch face
// reads at runtime.
//
//   node tools/generate.mjs            (from the project root, or `npm run gen` in tools/)
//
// Pipeline per variant (mirrors the reference process):
//   1. skeleton polyline  2. subdivide long segments  3. jitter every point
//   4. random rotate / scale / skew  5. stroke thick with round caps + joins
//
// All sizes below are in *design pixels* for a 480px-wide round screen.
// Zeus scales the images for other screens at build time (designWidth: 480),
// and the watch face scales the metadata with px() at runtime.

import { createCanvas } from '@napi-rs/canvas'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DIGITS, SYMBOLS, ICONS } from './skeletons.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SHAPES = ['r', 's'] // round + square asset folders (identical images)
const ASSET_DIRS = SHAPES.map((s) => path.join(ROOT, 'assets', `crayon.${s}`, 'images'))
const META_FILE = path.join(ROOT, 'watchface', 'glyphs.js')

// Bright "felt tip" palette. Order matters: big-digit variant v uses COLORS[v % 7].
export const COLORS = ['#FF9F0A', '#32D74B', '#BF5AF2', '#1FA5FF', '#FF6EB4', '#FF453A', '#FFD60A']
const WHITE = '#FFFFFF'
const ICON_RED = '#FF453A'

const BIG = { height: 150, stroke: 12, jitter: 3.4, variants: 14 }
const SMALL = { height: 50, stroke: 6.5, jitter: 3.2, variants: 6 }
const ICON = { height: 52, stroke: 6, jitter: 2.6, variants: 4 }
const COLON_VARIANTS = 2

// The time sits on a fixed grid of digit cells shared by the live face and the
// always-on display (whose system IMG_TIME widget needs fixed cells), so the
// digits don't jump when the wrist is raised. Every big glyph must fit within
// halfW of its logical centre; wider scribbles are re-rolled.
const TIME = { halfW: 52, space: 2, colonW: 26 }

// ---------------------------------------------------------------- randomness
// Seeded so regenerating gives identical files (no noisy diffs).
function mulberry32(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261209)
const range = (a, b) => a + rand() * (b - a)
const wobble = (amp) => (rand() + rand() + rand() - 1.5) * (amp / 1.5) // soft bell curve

// ---------------------------------------------------------------- geometry
function subdivide(stroke, maxSeg) {
  const out = [stroke[0]]
  for (let i = 1; i < stroke.length; i++) {
    const [x0, y0] = stroke[i - 1]
    const [x1, y1] = stroke[i]
    const len = Math.hypot(x1 - x0, y1 - y0)
    const extra = Math.floor(len / maxSeg)
    for (let k = 1; k <= extra; k++) {
      const t = (k + wobble(0.3)) / (extra + 1)
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t])
    }
    out.push(stroke[i])
  }
  return out
}

/**
 * Turns a skeleton into one hand-drawn variant.
 * Returns strokes in skeleton units plus the transformed box centre.
 */
function scribble(glyph, { jitter, boxH = 100, tilt = 8 }) {
  const cx = glyph.w / 2
  const cy = boxH / 2
  const theta = (wobble(tilt) * Math.PI) / 180
  const sx = range(0.9, 1.08)
  const sy = range(0.93, 1.05)
  const shear = wobble(0.1)
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)

  const transform = ([x, y]) => {
    let dx = (x - cx) * sx
    let dy = (y - cy) * sy
    dx += dy * shear
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
  }

  const strokes = glyph.strokes.map((stroke) => {
    const isDot = stroke.length === 2 && Math.hypot(stroke[1][0] - stroke[0][0], stroke[1][1] - stroke[0][1]) < 2
    const pts = isDot ? stroke : subdivide(stroke, boxH * 0.16)
    // Dots move as a unit so they stay round blobs.
    const dotShift = [wobble(jitter), wobble(jitter)]
    return pts.map(([x, y]) => {
      const j = isDot ? dotShift : [wobble(jitter), wobble(jitter)]
      return transform([x + j[0], y + j[1]])
    })
  })

  return { strokes, center: [cx, cy] }
}

/** Strokes a scribble into a tightly-cropped canvas. `scale` = px per unit. */
function render({ strokes, center }, { scale, stroke, color, dotBoost = 1.5 }) {
  const pad = stroke / 2 + 2
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of strokes) {
    for (const [x, y] of s) {
      minX = Math.min(minX, x * scale)
      minY = Math.min(minY, y * scale)
      maxX = Math.max(maxX, x * scale)
      maxY = Math.max(maxY, y * scale)
    }
  }
  const dotPad = (stroke * dotBoost) / 2 + 2
  const p = Math.max(pad, dotPad)
  const ox = Math.floor(minX - p)
  const oy = Math.floor(minY - p)
  const w = Math.ceil(maxX + p) - ox
  const h = Math.ceil(maxY + p) - oy

  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = stroke
  for (const s of strokes) {
    const isDot = s.length === 2 && Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) < 2
    if (isDot) {
      ctx.beginPath()
      ctx.arc(s[0][0] * scale - ox, s[0][1] * scale - oy, (stroke * dotBoost) / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale - ox, y * scale - oy) : ctx.moveTo(x * scale - ox, y * scale - oy)))
    ctx.stroke()
  }
  return {
    canvas,
    meta: { w, h, cx: Math.round(center[0] * scale - ox), cy: Math.round(center[1] * scale - oy) }
  }
}

// ---------------------------------------------------------------- output
function writePng(rel, canvas) {
  const buf = canvas.encodeSync('png')
  for (const dir of ASSET_DIRS) {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, buf)
  }
}

for (const dir of ASSET_DIRS) fs.rmSync(dir, { recursive: true, force: true })

const meta = { big: {}, colon: [], small: {}, sym: {}, icon: {}, aod: {} }
const canvases = { big: {}, colon: [], small: {}, sym: {}, icon: {} } // kept for previews

/** Re-rolls a glyph until it fits its time cell (deterministic: the RNG is seeded). */
let misfits = 0
function fitted(make) {
  let r
  for (let i = 0; i < 80; i++) {
    r = make()
    if (Math.max(r.meta.cx, r.meta.w - r.meta.cx) <= TIME.halfW) return r
  }
  misfits++
  return r
}

// Big time digits: 14 variants per digit, two per colour.
for (const d of Object.keys(DIGITS)) {
  meta.big[d] = []
  canvases.big[d] = []
  for (let v = 0; v < BIG.variants; v++) {
    const color = COLORS[v % COLORS.length]
    const r = fitted(() => render(scribble(DIGITS[d], BIG), { scale: BIG.height / 100, stroke: BIG.stroke, color }))
    writePng(`big/${d}_${v}.png`, r.canvas)
    meta.big[d].push(r.meta)
    canvases.big[d].push(r)
  }
}

// Colons: one set per colour.
COLORS.forEach((color, c) => {
  meta.colon[c] = []
  canvases.colon[c] = []
  for (let k = 0; k < COLON_VARIANTS; k++) {
    const r = render(scribble(SYMBOLS.colon, { ...BIG, jitter: 1.5 }), {
      scale: BIG.height / 100,
      stroke: BIG.stroke,
      color,
      dotBoost: 1.1
    })
    writePng(`colon/${c}_${k}.png`, r.canvas)
    meta.colon[c].push(r.meta)
    canvases.colon[c].push(r)
  }
})

// Small white digits + symbols for the stat lines.
const smallOpts = { scale: SMALL.height / 100, stroke: SMALL.stroke, color: WHITE }
for (const d of Object.keys(DIGITS)) {
  meta.small[d] = []
  canvases.small[d] = []
  for (let v = 0; v < SMALL.variants; v++) {
    const r = render(scribble(DIGITS[d], SMALL), smallOpts)
    writePng(`small/${d}_${v}.png`, r.canvas)
    meta.small[d].push(r.meta)
    canvases.small[d].push(r)
  }
}
for (const name of ['percent', 'slash', 'dot', 'dash']) {
  meta.sym[name] = []
  canvases.sym[name] = []
  for (let v = 0; v < 3; v++) {
    const r = render(scribble(SYMBOLS[name], SMALL), smallOpts)
    writePng(`sym/${name}_${v}.png`, r.canvas)
    meta.sym[name].push(r.meta)
    canvases.sym[name].push(r)
  }
}

// Red icons.
for (const name of Object.keys(ICONS)) {
  meta.icon[name] = []
  canvases.icon[name] = []
  for (let v = 0; v < ICON.variants; v++) {
    const r = render(scribble(ICONS[name], { ...ICON, tilt: 10 }), {
      scale: ICON.height / 100,
      stroke: ICON.stroke,
      color: ICON_RED
    })
    writePng(`icon/${name}_${v}.png`, r.canvas)
    meta.icon[name].push(r.meta)
    canvases.icon[name].push(r)
  }
}

// Always-on display: the system's IMG_TIME widget draws these without running
// our JS, so each digit is drawn into a fixed TIME cell with its logical centre
// in the middle — the same spot the live face centres its digits on. Same
// height as the live digits but thinner (fewer lit pixels). Hours and minutes
// use different shapes + colours so a repeated digit still looks different.
const AOD = { height: BIG.height, stroke: 8, jitter: 3, tilt: 5 }
const AOD_SETS = { h: COLORS[3], m: COLORS[0] } // blue hours, orange minutes
const aodItems = {}
for (const [key, color] of Object.entries(AOD_SETS)) {
  aodItems[key] = Object.keys(DIGITS).map((d) =>
    fitted(() => render(scribble(DIGITS[d], AOD), { scale: AOD.height / 100, stroke: AOD.stroke, color }))
  )
}
const aodColon = render(scribble(SYMBOLS.colon, { ...AOD, jitter: 1.2 }), {
  scale: AOD.height / 100,
  stroke: AOD.stroke,
  color: COLORS[6], // yellow
  dotBoost: 1.1
})
{
  const all = [...aodItems.h, ...aodItems.m, aodColon]
  const cellH = 2 * Math.ceil(Math.max(...all.map((r) => Math.max(r.meta.cy, r.meta.h - r.meta.cy))))
  const cell = (r, w) => {
    const c = createCanvas(w, cellH)
    c.getContext('2d').drawImage(r.canvas, Math.round(w / 2 - r.meta.cx), Math.round(cellH / 2 - r.meta.cy))
    return c
  }
  for (const key of Object.keys(aodItems)) {
    aodItems[key].forEach((r, d) => writePng(`aod/${key}_${d}.png`, cell(r, TIME.halfW * 2)))
  }
  writePng('aod/colon.png', cell(aodColon, TIME.colonW))
  meta.aod = { cellW: TIME.halfW * 2, cellH, colonW: TIME.colonW }
}
if (misfits) console.warn(`warning: ${misfits} time glyphs are wider than their cell`)

// ---------------------------------------------------------------- layout
// Shared by the generated previews/masks and the watch face (emitted into
// glyphs.js), so edit-mode cut-outs always line up with the live layout.
const LAYOUT = {
  time: TIME, // fixed digit grid, see TIME above
  // Stat lines sit this far above/below the centre, per screen shape. Round: as far
  // out as the circle allows for a full slot; square: near the top/bottom edge of
  // the squattest square (390x450 = 554 design px tall).
  statOffset: { r: 160, s: 200 },
  statGap: 4, // space between small glyphs
  iconGap: 10, // space after a stat icon
  slotW: 270, // editable slot size (centred on each stat line)
  slotH: 84,
  tipsW: 170, // edit-mode label pill
  tipsH: 44
}

// Square masks/previews are drawn on a taller canvas so one image covers every
// square aspect ratio once scaled (390x450, 320x380, ...). It is centred on the
// screen at runtime.
const FRAMES = { r: { W: 480, H: 480 }, s: { W: 480, H: 590 } }

function smallCanvas(ch, i) {
  if (ch >= '0' && ch <= '9') return canvases.small[ch][i % SMALL.variants]
  const name = { '-': 'dash', '%': 'percent', '/': 'slash', '.': 'dot' }[ch]
  return canvases.sym[name][i % 3]
}

/** Draws an icon + value centred on (cx, y), mirroring renderStat() in the face. */
function drawStat(ctx, cx, y, icon, value) {
  const items = [...(icon ? [canvases.icon[icon][0]] : []), ...String(value).split('').map(smallCanvas)]
  let tw = items.reduce((a, r) => a + r.meta.w, 0) + LAYOUT.statGap * (items.length - 1)
  if (icon) tw += LAYOUT.iconGap - LAYOUT.statGap
  let x = cx - tw / 2
  items.forEach((r, i) => {
    ctx.drawImage(r.canvas, Math.round(x), Math.round(y - r.meta.cy))
    x += r.meta.w + (icon && i === 0 ? LAYOUT.iconGap : LAYOUT.statGap)
  })
}

/** Time layout relative to the screen centre (mirrors timeLayout() in the face). */
function timeLayout(hourLen) {
  const units = TIME.colonW / 2 + TIME.space + TIME.halfW
  const tens = units + 2 * TIME.halfW + TIME.space
  if (hourLen !== 1) return { digits: [-tens, -units, units, tens], colon: 0 }
  const s = -(2 * TIME.halfW + TIME.space) / 2
  return { digits: [-units + s, units + s, tens + s], colon: s }
}

function drawTime(ctx, W, midY, time) {
  const [h, m] = time.split(':')
  const digits = (h + m).split('')
  const { digits: xs, colon } = timeLayout(h.length)
  const picks = [5, 1, 3, 6]
  digits.forEach((ch, i) => {
    const r = canvases.big[ch][picks[i]]
    ctx.drawImage(r.canvas, Math.round(W / 2 + xs[i] - r.meta.cx), Math.round(midY - r.meta.cy))
  })
  const c = canvases.colon[2][0]
  ctx.drawImage(c.canvas, Math.round(W / 2 + colon - c.meta.cx), Math.round(midY - c.meta.cy))
}

function composeFace(shape, W, H, time, top, bottom) {
  const off = LAYOUT.statOffset[shape]
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  drawTime(ctx, W, H / 2, time)
  if (top) drawStat(ctx, W / 2, H / 2 - off, ...top)
  if (bottom) drawStat(ctx, W / 2, H / 2 + off, ...bottom)
  return canvas
}

// ---------------------------------------------------------------- edit mode
// Wobbly closed outline around a rounded rectangle, in skeleton units = px.
function wobblyRoundRect(w, h, r, jitter) {
  const pts = []
  const corner = (cx, cy, a0) => {
    for (let k = 0; k <= 3; k++) {
      const a = a0 + (k / 3) * (Math.PI / 2)
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
  }
  corner(w - r, r, -Math.PI / 2)
  corner(w - r, h - r, 0)
  corner(r, h - r, Math.PI / 2)
  corner(r, r, Math.PI)
  pts.push([pts[0][0] + 3, pts[0][1]]) // overshoot a touch, like a real pen
  return pts.map(([x, y]) => [x + wobble(jitter), y + wobble(jitter)])
}

function slotOutline(color) {
  const { slotW: w, slotH: h } = LAYOUT
  const c = createCanvas(w, h)
  const ctx = c.getContext('2d')
  const inset = 5
  const pts = wobblyRoundRect(w - inset * 2, h - inset * 2, 22, 1.6)
  ctx.strokeStyle = color
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + inset, y + inset) : ctx.moveTo(x + inset, y + inset)))
  ctx.stroke()
  return c
}

const EDIT_OPTIONS = {
  steps: ['shoe', '8412'],
  heart: ['heart', '72'],
  battery: ['battery', '76%'],
  date: ['calendar', '9/12'],
  distance: ['pin', '5.3'],
  calories: ['fire', '280'],
  none: [null, '--']
}

writePng('edit/select.png', slotOutline('#FFFFFF'))
writePng('edit/unselect.png', slotOutline('#8E8E93'))
{
  // Label pill: the system writes the option name on top of it.
  const { tipsW: w, tipsH: h } = LAYOUT
  const c = createCanvas(w, h)
  const ctx = c.getContext('2d')
  const pts = wobblyRoundRect(w - 6, h - 6, (h - 6) / 2, 1.2)
  ctx.fillStyle = COLORS[0]
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + 3, y + 3) : ctx.moveTo(x + 3, y + 3)))
  ctx.fill()
  writePng('edit/tips.png', c)
}
for (const [key, [icon, value]] of Object.entries(EDIT_OPTIONS)) {
  const c = createCanvas(LAYOUT.slotW, LAYOUT.slotH)
  const ctx = c.getContext('2d')
  if (key === 'none') ctx.globalAlpha = 0.45
  drawStat(ctx, LAYOUT.slotW / 2, LAYOUT.slotH / 2, icon, value)
  writePng(`edit/opt_${key}.png`, c)
}

// Masks, per shape. mask100 is the face as shown behind the editable slots
// (live widgets may not draw in edit mode); fg70 dims everything but the slots.
function punchSlots(ctx, shape, W, H) {
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  for (const dir of [-1, 1]) {
    const y = H / 2 + dir * LAYOUT.statOffset[shape] - LAYOUT.slotH / 2
    ctx.beginPath()
    ctx.roundRect(W / 2 - LAYOUT.slotW / 2, y, LAYOUT.slotW, LAYOUT.slotH, 22)
    ctx.fill()
  }
  ctx.restore()
}
for (const [shape, { W, H }] of Object.entries(FRAMES)) {
  const full = composeFace(shape, W, H, '10:08')
  punchSlots(full.getContext('2d'), shape, W, H)
  writeShapePng(shape, 'edit/mask100.png', full)

  const fg = createCanvas(W, H)
  const ctx = fg.getContext('2d')
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(0, 0, W, H)
  punchSlots(ctx, shape, W, H)
  writeShapePng(shape, 'edit/fg70.png', fg)
}
meta.frames = FRAMES

function writeShapePng(shape, rel, canvas) {
  const file = path.join(ROOT, 'assets', `crayon.${shape}`, 'images', rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, canvas.encodeSync('png'))
}

// ---------------------------------------------------------------- metadata
const header = `// AUTO-GENERATED by tools/generate.mjs — do not edit by hand.
// Sizes are design pixels (480-wide round screen); wrap them in px() at runtime.
// Each glyph entry: { w, h, cx, cy } where (cx, cy) is the glyph's logical centre.
`
fs.writeFileSync(
  META_FILE,
  `${header}export const COLOR_COUNT = ${COLORS.length}\n` +
    `export const LAYOUT = ${JSON.stringify(LAYOUT)}\n` +
    `export const GLYPHS = ${JSON.stringify(meta)}\n`
)

// ---------------------------------------------------------------- previews
function scaled(src, w, h) {
  const c = createCanvas(w, h)
  c.getContext('2d').drawImage(src, 0, 0, w, h)
  return c
}

// Store thumbnail. Round: 480 design -> 324 (spec). Square: a 390x450 face
// expressed in 480-design pixels, so Zeus' scaling lands on ~266x306.
const sample = ['10:08', ['shoe', '8412'], ['heart', '72']]
const roundPreview = scaled(composeFace('r', 480, 480, ...sample), 324, 324)
const squarePreview = scaled(composeFace('s', 480, 554, ...sample), 328, 377)
for (const [shape, img] of [['r', roundPreview], ['s', squarePreview]]) {
  fs.writeFileSync(path.join(ROOT, 'assets', `crayon.${shape}`, 'icon.png'), img.encodeSync('png'))
}

// Eyeball sheets (git-ignored, not shipped).
{
  const OUT = path.join(ROOT, 'tools', 'out')
  fs.mkdirSync(OUT, { recursive: true })
  const sheet = createCanvas(14 * 110, 10 * 170)
  const ctx = sheet.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  for (let d = 0; d < 10; d++)
    for (let v = 0; v < BIG.variants; v++) {
      const r = canvases.big[d][v]
      ctx.drawImage(r.canvas, v * 110 + 55 - r.meta.cx, d * 170 + 85 - r.meta.cy)
    }
  fs.writeFileSync(path.join(OUT, 'sheet.png'), sheet.encodeSync('png'))

  // Edit mode mock-up: mask100 + slot previews + outline + dimming mask.
  const keys = Object.keys(EDIT_OPTIONS)
  const ed = createCanvas(480, 480 + 120)
  const ex = ed.getContext('2d')
  ex.fillStyle = '#222'
  ex.fillRect(0, 0, ed.width, ed.height)
  const img = (rel, shape = 'r') => fs.readFileSync(path.join(ROOT, 'assets', `crayon.${shape}`, 'images', rel))
  const load = async (rel) => {
    const { loadImage } = await import('@napi-rs/canvas')
    return loadImage(img(rel))
  }
  const draw = async () => {
    ex.drawImage(await load('edit/mask100.png'), 0, 0)
    const slotY = (dir) => 240 + dir * LAYOUT.statOffset.r - LAYOUT.slotH / 2
    ex.drawImage(await load('edit/opt_battery.png'), 240 - LAYOUT.slotW / 2, slotY(-1))
    ex.drawImage(await load('edit/opt_date.png'), 240 - LAYOUT.slotW / 2, slotY(1))
    ex.drawImage(await load('edit/fg70.png'), 0, 0)
    ex.drawImage(await load('edit/select.png'), 240 - LAYOUT.slotW / 2, slotY(-1))
    ex.drawImage(await load('edit/unselect.png'), 240 - LAYOUT.slotW / 2, slotY(1))
    ex.drawImage(await load('edit/tips.png'), 240 - LAYOUT.tipsW / 2, slotY(-1) + LAYOUT.slotH + 6)
    for (let i = 0; i < keys.length; i++) {
      const o = await load(`edit/opt_${keys[i]}.png`)
      ex.drawImage(o, (i % 2) * 240 - 25, 480 + Math.floor(i / 2) * 30 - 20, LAYOUT.slotW * 0.6, LAYOUT.slotH * 0.6)
    }
    fs.writeFileSync(path.join(OUT, 'edit-mode.png'), ed.encodeSync('png'))
  }
  await draw()
}

const count = fs.readdirSync(ASSET_DIRS[0], { recursive: true }).filter((f) => f.endsWith('.png')).length
console.log(`Generated ${count} images per shape + watchface/glyphs.js`)
