We are building a watch face for Amazfit watches running ZeppOS.
ZeppOS developer docs live in the sibling project: `../padel-zepp-os/zepp-os-dev-docs`
(refresh them from that project with its `/update-zepp-docs` skill). Watch-face specific
docs are under `watchface/` there; the API 3.0 sample we modelled on is
`zepp-health/zeppos-samples` → `watchface/3.0/timer`.

# Crayon Time

A watch face whose digits and icons look like a child drew them with felt-tip pens.
Every minute (and every time the face comes back into view) each digit is redrawn
with a different shape and colour, so a repeated digit (e.g. `13:33`) never looks
the same twice.

## How it works

- `tools/skeletons.mjs` — skeleton polylines for 0–9, punctuation and icons.
- `tools/generate.mjs` — skeleton → subdivide → jitter → random rotate/scale/skew →
  thick round-capped stroke. Writes PNGs to `assets/crayon.r/images` and
  `assets/crayon.s/images` (identical) plus `watchface/glyphs.js` (size + logical
  centre of every image). Seeded RNG, so output is reproducible. Also writes eyeball
  sheets to `tools/out/` (git-ignored). Run with `npm run gen`.
- `watchface/index.js` — normal mode uses plain IMG widgets swapped by JS on
  `Time.onPerMinute` and on resume. Big variant `v` is drawn in colour `v % 7`; each
  render shuffles colours so every glyph (and the colon) differs.
- Two editable slots (above/below the time) via `WATCHFACE_EDIT_GROUP`: steps,
  heart rate, battery, date, distance, calories, or a custom "None" type. The face
  reads `CURRENT_TYPE` at build (the watch rebuilds the face after editing). In the
  edit scene (`SCENE_SETTINGS`) only the edit groups + masks are built:
  `edit/mask100.png` is a static picture of the face with holes over the slots,
  `edit/fg70.png` dims everything but the slots. Option previews (`edit/opt_*.png`),
  the slot outline and label pill are all generated. Slot geometry comes from
  `LAYOUT` in the generator, emitted into `glyphs.js`, so masks always line up.
- AOD (always-on) uses the system `IMG_TIME` widget with fixed-size cells
  (`images/aod/*`), because JS can't be relied on to tick in AOD. Hours and minutes
  use different sets, but two identical minute digits look the same in AOD.
- The time is on a fixed digit grid (`TIME` in the generator, `timeLayout()` in
  both) shared by the live face and AOD, so digits don't jump on wrist raise
  (Zepp's AOD guidelines ask for this). Big glyphs are re-rolled until they fit
  their cell. A one-digit hour shifts the group half a cell left to stay centred;
  IMG_TIME can't do that itself, so AOD has two pre-positioned copies and
  `setAodLayout()` shows the right one on every render. `hour_align: RIGHT` puts
  a lone hour digit in the right-hand cell of the two-cell hour box (seen on-device).
- 12/24h follows the watch's system setting; 24h shows a leading zero (`09:55`).

Never hand-edit `watchface/glyphs.js` or the PNGs — change the generator and re-run.

## Zeus packaging gotchas (learned the hard way)

- Use screen-type platforms (`{ "st": "r" }, { "st": "s" }`), not `deviceSource`
  lists. With `deviceSource` platforms Zeus does **not** scale images by
  `designWidth`, and it ignores `assets/<target>.r|.s` folders.
- Don't name the target `default`: Zeus then packages `assets/default/` twice
  (once at the asset root, once as a `default/` subfolder), doubling install size.
- The app icon must not also be an image the face uses (Zeus resizes both and races).
- Verify layout without a watch: `tools/mock-render.cjs` runs the face under Node
  with mocked `@zos/*` modules and draws the widgets' final state to a PNG (normal,
  aod and edit scenes; round + square). Update its mocks when adding APIs.
- `getDeviceInfo()` throws `PERMISSION DENIED data:os.device.info` unless that
  permission is in `app.json`. An uncaught throw in `build()` leaves the face
  completely blank (the picker preview still looks fine), so keep risky calls inside
  `this.step(...)`; failures then show as red text on the face.
- The Zepp store rejects a package mixing round and square devices. `app.json` keeps
  both shapes for `zeus preview`; `npm run release` (tools/release.mjs) builds one
  package per shape into `release/` using the appIds/names in `store/release.json`.
  `zeus build` wipes `dist/`, so never keep outputs there.
- No logs reach you from `zeus preview`. To debug on-device, temporarily point the
  watchface `path` at a probe file that prints results with TEXT widgets.
- Verify a build by unzipping the `.zab` → `.zpk` → `device.zip`.

## Notes

- When you finish with some work, prompt me with the command but don't run it
  yourself (it prints a QR code I can't see from your terminal):
  `zeus preview --target "Amazfit Balance 2"`
- Make all text bigger than you think you should; it comes out small on-device.
- When bumping the version, update `app.json` (`version.code` and `version.name`).
- Keep it working on both round and square screens.
