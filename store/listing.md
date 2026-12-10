# Zepp store listing — Crayon Time

Copy/paste material for Zepp Console → Watchface → Submit.

## Two listings: round and square

The Zepp store rejects a package that supports both round and square watches, so
there are two watch face listings, each with its own appId and name
(`store/release.json`). `npm run release` builds both packages:

| Listing | Name | Package | Images |
| --- | --- | --- | --- |
| Round | Crayon Time | `release/round/*.zab` | `store/round/` |
| Square | Crayon Time Square | `release/square/*.zab` | `store/square/` |

## Basics

- **Category:** Digital (or Creative / Fun, whichever the console offers)
- **Language:** English
- **Supported devices:** auto-detected from the package

## Short description

Hand-drawn crayon digits that scribble themselves fresh every minute.

## Details

Crayon Time turns your watch into a doodle. Every digit is drawn in a different
crayon colour, and each one is a wobbly, hand-drawn scribble — so the same number
never looks quite the same twice. The face redraws itself every minute and every
time you raise your wrist.

- Big, colourful hand-drawn time (12h or 24h, following your watch setting)
- Two customisable lines above and below the time: steps, heart rate, battery,
  date, distance, calories, or nothing at all
- Long-press the face to choose what each line shows
- Battery-friendly always-on display with thin crayon digits

## Preview images (store/round/, store/square/)

Each 360×360, transparent background:

1. `preview-1-steps-heart.png`
2. `preview-2-battery-date.png`
3. `preview-3-time-only.png`
4. `preview-4-distance-calories.png`

Icon: `icon.png` (240×240, transparent).

Second set (`set-2/`, 360×360, each well under 1MB):

0. `0-main.png` — the main image: 10:08 with steps and heart rate
1. `1-redraws-every-minute.gif` — animated: the same time redrawn 8 times
2. `2-every-digit-different.png` — 11:11 with four different 1s
3. `3-always-on.png` — the always-on display
4. `4-customise.png` — the edit screen (long-press to choose each line)

## Permissions used

- Device info (screen size, for layout)
- Steps, heart rate, distance, calories (only shown on the face; nothing leaves the watch)

## Work statement

Original artwork: all digits and icons are generated procedurally from hand-made
skeleton drawings by `tools/generate.mjs` in this repository.

Regenerate the images with `npm run store`.
