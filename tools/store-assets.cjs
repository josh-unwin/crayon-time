// Renders Zepp store images into store/ using the mock harness (no watch needed).
// usage: node tools/store-assets.cjs
// - preview-*.png: 360x360 transparent, face filling the square (round) or full height (square)
// - icon.png: 240x240 transparent circular icon
const { execFileSync } = require('child_process')
const fs = require('fs'), path = require('path')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'store')
const TMP = path.join(ROOT, 'tools', 'out', 'store')
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(TMP, { recursive: true })

const SHOTS = [
  { name: 'preview-1-steps-heart', W: 480, H: 480, shape: 'r', h: 10, m: 8, top: 'steps', bottom: 'heart' },
  { name: 'preview-2-battery-date', W: 480, H: 480, shape: 'r', h: 7, m: 33, top: 'battery', bottom: 'date' },
  { name: 'preview-3-time-only', W: 480, H: 480, shape: 'r', h: 12, m: 45, top: 'none', bottom: 'none' },
  { name: 'preview-4-distance-calories', W: 480, H: 480, shape: 'r', h: 18, m: 22, top: 'distance', bottom: 'calories' },
  { name: 'preview-5-square', W: 390, H: 450, shape: 's', h: 9, m: 41, top: 'steps', bottom: 'heart' }
]

;(async () => {
  for (const s of SHOTS) {
    const raw = path.join(TMP, s.name + '.png')
    execFileSync('node', [path.join(__dirname, 'mock-render.cjs'), s.W, s.H, s.shape, 'normal', s.h, s.m, s.top, s.bottom, raw].map(String), { cwd: ROOT })
    const img = await loadImage(raw)
    const c = createCanvas(360, 360)
    const ctx = c.getContext('2d')
    const scale = 360 / Math.max(img.width, img.height)
    const w = img.width * scale, h = img.height * scale
    ctx.drawImage(img, (360 - w) / 2, (360 - h) / 2, w, h)
    fs.writeFileSync(path.join(OUT, s.name + '.png'), c.encodeSync('png'))
    if (s === SHOTS[0]) {
      const ic = createCanvas(240, 240)
      ic.getContext('2d').drawImage(img, 0, 0, 240, 240)
      fs.writeFileSync(path.join(OUT, 'icon.png'), ic.encodeSync('png'))
    }
  }
  console.log('store/ images written')
})()
