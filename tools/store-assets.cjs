// Renders Zepp store images using the mock harness (no watch needed).
// usage: node tools/store-assets.cjs
// Zepp lists round and square watches as separate watch faces, so each shape gets
// its own folder: store/round/ and store/square/, each with
// - preview-*.png: 360x360 transparent, face filling the square (round) or full height (square)
// - icon.png: 240x240 transparent icon
const { execFileSync } = require('child_process')
const fs = require('fs'), path = require('path')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const ROOT = path.resolve(__dirname, '..')
const TMP = path.join(ROOT, 'tools', 'out', 'store')
fs.mkdirSync(TMP, { recursive: true })

const SCREENS = { round: { W: 480, H: 480, shape: 'r' }, square: { W: 390, H: 450, shape: 's' } }
const SHOTS = [
  { name: 'preview-1-steps-heart', h: 10, m: 8, top: 'steps', bottom: 'heart' },
  { name: 'preview-2-battery-date', h: 7, m: 33, top: 'battery', bottom: 'date' },
  { name: 'preview-3-time-only', h: 12, m: 45, top: 'none', bottom: 'none' },
  { name: 'preview-4-distance-calories', h: 18, m: 22, top: 'distance', bottom: 'calories' }
]

/** Draws img scaled to fit a size×size transparent canvas, centred. */
function fit(img, size) {
  const c = createCanvas(size, size)
  const scale = size / Math.max(img.width, img.height)
  const w = img.width * scale, h = img.height * scale
  c.getContext('2d').drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
  return c
}

;(async () => {
  for (const [dir, { W, H, shape }] of Object.entries(SCREENS)) {
    const out = path.join(ROOT, 'store', dir)
    fs.mkdirSync(out, { recursive: true })
    for (const s of SHOTS) {
      const raw = path.join(TMP, `${dir}-${s.name}.png`)
      const args = [path.join(__dirname, 'mock-render.cjs'), W, H, shape, 'normal', s.h, s.m, s.top, s.bottom, raw]
      execFileSync('node', args.map(String), { cwd: ROOT })
      const img = await loadImage(fs.readFileSync(raw))
      fs.writeFileSync(path.join(out, s.name + '.png'), fit(img, 360).encodeSync('png'))
      if (s === SHOTS[0]) fs.writeFileSync(path.join(out, 'icon.png'), fit(img, 240).encodeSync('png'))
    }
  }
  console.log('store/round + store/square images written')
})()
