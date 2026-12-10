// Builds one Zepp store package per screen shape: the store rejects a package
// that mixes round and square devices. Each shape is its own watch face listing
// with its own appId + name (store/release.json).
// usage: node tools/release.mjs   → release/round/*.zab, release/square/*.zab
// (not dist/: `zeus build` wipes dist/ on every run)
// app.json is left untouched (it keeps both shapes for `zeus preview`).
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APP = path.join(ROOT, 'app.json')
const DIST = path.join(ROOT, 'dist')
const OUT = path.join(ROOT, 'release')
const release = JSON.parse(fs.readFileSync(path.join(ROOT, 'store', 'release.json'), 'utf8'))
const original = fs.readFileSync(APP, 'utf8')
const SHAPES = { round: 'r', square: 's' }

try {
  for (const [shape, st] of Object.entries(SHAPES)) {
    const { appId, name } = release[shape]
    if (!appId) {
      console.warn(`skipping ${shape}: no appId in store/release.json`)
      continue
    }
    const app = JSON.parse(original)
    app.app.appId = appId
    app.app.appName = name
    for (const lang of Object.values(app.i18n || {})) lang.appName = name
    for (const target of Object.values(app.targets)) target.platforms = [{ st }]
    fs.writeFileSync(APP, JSON.stringify(app, null, 2) + '\n')

    fs.rmSync(DIST, { recursive: true, force: true })
    execFileSync('zeus', ['build'], { cwd: ROOT, stdio: 'ignore' })
    const zab = fs.readdirSync(DIST).find((f) => f.endsWith('.zab'))
    if (!zab) throw new Error(`zeus build produced no .zab for ${shape}`)
    const outDir = path.join(OUT, shape)
    fs.rmSync(outDir, { recursive: true, force: true })
    fs.mkdirSync(outDir, { recursive: true })
    fs.renameSync(path.join(DIST, zab), path.join(outDir, zab))
    console.log(`${shape}: release/${shape}/${zab}`)
  }
} finally {
  fs.writeFileSync(APP, original)
}
