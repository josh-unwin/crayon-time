# Zepp store listing — Crayon Time

Copy/paste material for Zepp Console → Watchface → Submit.

## Basics

- **Name:** Crayon Time
- **Category:** Digital (or Creative / Fun, whichever the console offers)
- **Language:** English
- **Package:** `dist/<appId>-Crayon_Time-<version>-*.zab` (run `zeus build` after setting the real appId)
- **Supported devices:** auto-detected from the package (all round + square ZeppOS 3.0+ watches)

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
- Works on round and square Amazfit watches

## Preview images (store/)

Each 360×360, transparent background:

1. `preview-1-steps-heart.png`
2. `preview-2-battery-date.png`
3. `preview-3-time-only.png`
4. `preview-4-distance-calories.png`
5. `preview-5-square.png`

App icon: `icon.png` (240×240, transparent, circular).

## Permissions used

- Device info (screen size, for layout)
- Steps, heart rate, distance, calories (only shown on the face; nothing leaves the watch)

## Work statement

Original artwork: all digits and icons are generated procedurally from hand-made
skeleton drawings by `tools/generate.mjs` in this repository.

Regenerate the images with `npm run store`.
