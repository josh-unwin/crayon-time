# Crayon Time

A ZeppOS watch face with hand-drawn, felt-tip style digits that redraw themselves
in new shapes and colours every minute. The lines above and below the time are
editable from the watch (steps, heart rate, battery, date, distance, calories, none).

![Crayon Time previews](store/round/preview-1-steps-heart.png)
![](store/round/preview-2-battery-date.png)
![](store/square/preview-1-steps-heart.png)

```bash
npm install
npm run gen                                   # regenerate glyph images + metadata
zeus build                                    # build the .zab
zeus preview --target "Amazfit Balance 2"     # install on a watch via QR code
npm run store                                 # regenerate store preview images
npm run release                               # build round + square store packages
```

## Publishing to the Zepp store

The store only accepts packages for a single screen shape, so round and square
are two separate watch faces in the [Zepp Console](https://console.zepp.com/),
each with its own appId.

1. Put each listing's appId and name in [`store/release.json`](store/release.json).
2. `npm run release` → `release/round/*.zab` and `release/square/*.zab`.
3. Fill in each listing from [`store/listing.md`](store/listing.md) with the images
   in `store/round/` or `store/square/`.
