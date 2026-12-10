# Crayon Time

A ZeppOS watch face with hand-drawn, felt-tip style digits that redraw themselves
in new shapes and colours every minute. The lines above and below the time are
editable from the watch (steps, heart rate, battery, date, distance, calories, none).

![Crayon Time previews](store/preview-1-steps-heart.png)
![](store/preview-2-battery-date.png)
![](store/preview-5-square.png)

```bash
npm install
npm run gen                                   # regenerate glyph images + metadata
zeus build                                    # build the .zab
zeus preview --target "Amazfit Balance 2"     # install on a watch via QR code
npm run store                                 # regenerate store preview images
```

## Publishing to the Zepp store

1. In the [Zepp Console](https://console.zepp.com/), create the watch face to get its
   `appId`, and put that in `app.json` (`app.appId`).
2. `zeus build` and upload the `.zab` from `dist/`.
3. Fill in the listing from [`store/listing.md`](store/listing.md) and upload the
   images in `store/`.

See `CLAUDE.md` for how the generator and face fit together.
