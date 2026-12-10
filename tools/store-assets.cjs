// Renders Zepp store images using the mock harness (no watch needed).
// usage: node tools/store-assets.cjs
// Zepp lists round and square watches as separate watch faces, so each shape gets
// its own folder: store/round/ and store/square/, each with
// - preview-*.png: 360x360 transparent, face filling the square (round) or full height (square)
// - icon.png: 240x240 transparent icon
// - set-2/: a second set (360x360, <1MB): main 10:08 still, redraw animation GIF, always-on,
//   edit screen, and 11:11 (four different 1s). GIFs are built with ImageMagick.
const { execFileSync } = require('child_process')
const fs = require('fs'), path = require('path')
const { createCanvas, loadImage } = require('@napi-rs/canvas')
const MAX_BYTES = 1024 * 1024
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

/** Renders one mock frame to a 360x360 canvas. */
async function frame(name, W, H, shape, scene, h, m, top, bottom) {
  const raw = path.join(TMP, name + '.png')
  const args = [path.join(__dirname, 'mock-render.cjs'), W, H, shape, scene, h, m, top, bottom, raw]
  execFileSync('node', args.map(String), { cwd: ROOT })
  return fit(await loadImage(fs.readFileSync(raw)), 360)
}

async function secondSet(dir, W, H, shape) {
  const out = path.join(ROOT, 'store', dir, 'set-2')
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const save = (name, c) => fs.writeFileSync(path.join(out, name), c.encodeSync('png'))

  // 0) The main image: a still of the face at 10:08.
  save('0-main.png', await frame(`${dir}-main`, W, H, shape, 'normal', 10, 8, 'steps', 'heart'))

  // 1) The face re-scribbling itself: same time, a fresh drawing every frame.
  const frames = []
  for (let i = 0; i < 8; i++) {
    const p = path.join(TMP, `${dir}-redraw-${i}.png`)
    fs.writeFileSync(p, (await frame(`${dir}-redraw-raw-${i}`, W, H, shape, 'normal', 10, 8, 'steps', 'heart')).encodeSync('png'))
    frames.push(p)
  }
  execFileSync('magick', ['-delay', '70', '-loop', '0', '-dispose', 'background', ...frames, '-set', 'page', '360x360+0+0', path.join(out, '1-redraws-every-minute.gif')])

  // 2) Four different 1s.
  save('2-every-digit-different.png', await frame(`${dir}-1111`, W, H, shape, 'normal', 11, 11, 'date', 'battery'))
  // 3) Always-on display.
  save('3-always-on.png', await frame(`${dir}-aod`, W, H, shape, 'aod', 10, 8, 'steps', 'heart'))
  // 4) Edit screen: pick what each line shows.
  save('4-customise.png', await frame(`${dir}-edit`, W, H, shape, 'edit', 10, 8, 'steps', 'heart'))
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
    await secondSet(dir, W, H, shape)
  }
  console.log('store/round + store/square images written')
  for (const dir of Object.keys(SCREENS)) {
    for (const f of fs.readdirSync(path.join(ROOT, 'store', dir, 'set-2'))) {
      const size = fs.statSync(path.join(ROOT, 'store', dir, 'set-2', f)).size
      if (size > MAX_BYTES) throw new Error(`${dir}/set-2/${f} is ${size} bytes (> 1MB)`)
    }
  }
})()
