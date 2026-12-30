# Pixel Clock section

`/pixel-clock` is the website half of Bohdi's Pixel Clock (Christmas 2026). The source material lives in the separate `bohdi-pixel-clock` repo: the build book, the PIXEL LAB course and the PixelOS firmware.

| Page | What it does | Saved where |
|---|---|---|
| `/pixel-clock` | Hub: build progress, rank, links | none |
| `/pixel-clock/build` | PRINT IT / SOLDER IT / BUILD IT (20 steps) / CODE IT checklist, with pictures from the book | account (`bohdi_pixel_clock.build_done`), or this device for guests |
| `/pixel-clock/play` | **The real PixelOS running in the browser**: Pyodide plus `public/pixelos/webfakes.py` | high scores and settings (the clock's "nvm") and the Paint pictures (`/paint/*.bin`) go to `localStorage` |
| `/pixel-clock/guide` | **THE GUIDE**: every button in every app. Index, search, a controller you can tap, pictures, print | none |
| `/pixel-clock/make` | Editor prefilled with `apps/_my_app.py`. RUN installs it as `apps/my_app.py` and opens it | account (`my_app_code`) |
| `/pixel-clock/xp` | 13 PIXEL LAB missions (quiz 0–100, puzzle +50) and 3 races (+25): total XP and rank | account (`xp`) |
| `/pixel-clock/fix-it` | Symptom picker that walks the book's FIX IT checks one at a time | none |

The site never shows quiz questions, answers or vault content. Only mission names, badges and point values are on it.

## How PLAY works
- `public/pixelos/firmware/` is a verbatim copy of `firmware/code.py`, `pixelos/*.py` and `apps/*.py`.
- `public/pixelos/webfakes.py` is a browser port of `firmware/sim/fakes.py`. It fakes the same parts (displayio, I2C, seesaw, mux, DS3231, LIS3DH, Wii pads, I2S, Wi-Fi/NTP, nvm), with these changes:
  - There is no endless loop. `boot()` runs `code.py` up to the clock, then the page calls `tick()` about 30×/s and draws the 64×64 bitmap as round LEDs.
  - Time comes from the browser clock and time zone.
  - Sound: `fake_synthio.py` (copied from the repo's simulator) works out every voice's pitch, loudness, wave and filter for each 256-sample step. `tick()` hands those to the page and `synth-worklet.js` plays them. A browser without AudioWorklet gets square waves.
  - `/paint` is a pretend folder. When a picture changes, `tick()` returns the files and the page saves them.
  - 1 PLAYER / 2 PLAYERS plugs the second controller out or in. Tilt always reads "flat".
- `/pixel-clock/play?app=snake` opens an app right away. The guide links there.
- Pyodide `v0.29.3` loads from jsDelivr only on `/play` and `/make` (about 10 MB the first time, then cached).
- Button rules, the same in every app: B = OK, Y = back, A = go/change, X = help, START = pause, SELECT = out. The guide has the exceptions.
- Keys:
  - P1: WASD plus T/F/H/G (X/Y/A/B as a diamond), Q/E for L/R, 1/2 for SELECT/START.
  - P2: arrow keys plus I/J/L/K, U/O, Enter/Right Shift.
  - Big buttons: Space and M.
  - In 1-player mode, all keys drive P1.
  - The on-screen gamepads take multi-touch, and USB gamepads work too.

## Updating from the Pixel Clock repo
```sh
npm run pixel-clock:sync                          # everything, from ~/dev/bohdi-pixel-clock
npm run pixel-clock:sync -- path/to/repo          # or from another copy (a firmware folder alone works: the book is skipped)
npm run pixel-clock:sync -- path --shots pictures # guide pictures from another folder
python3 scripts/pixel-clock/webfakes_check.py   # boots the firmware and runs every app (also part of npm test)
```
The sync runs three scripts: `copy-firmware.mjs`, `copy-guide.mjs`, `extract-book.mjs`.

### The guide
Every word comes from `docs/guide.json` in the Pixel Clock repo. Never edit `src/lib/pixelClock/guide.json` here. The clock's test bench (`test/parts/guide.py`) fails when an app has no section, or when a line in its HELP isn't explained. `copy-guide.mjs` also makes WebP pictures from `shots/` (create them there with `tools/shots.py`), takes the app icons for sections without a picture, and stops if something private is in the text. New update? Add it to `whatsNew` with its date.

`extract-book.mjs` screenshots each step's picture from `book/build-book.html`, downsizes it to 560 px WebP (needs `cwebp`), and scrubs machine paths.

## Tests
- `npm test`: unit tests (book data, XP/rank maths, the `/api/pixel-clock` route) plus the Python firmware check.
- `npm run test:e2e`: Playwright smoke test. It loads `/pixel-clock/play`, waits for Pyodide, presses keys, checks that the canvas pixels change, opens every app, runs an edited app on `/make`, checks the sound and the saved picture, and goes through the build/XP/FIX IT pages. `e2e/pixel-clock-guide.spec.ts` tests the guide: search, controller, index at phone, iPad and desktop width, missing pictures, print. Set `BASE_URL=https://…` to run it against a deployment.

## Database
Run `migrations/004_pixel_clock.sql`. It creates one row per player in `bohdi_pixel_clock`, with RLS on, anon/authenticated revoked, service role only, and a cascade from `bohdi_user_profiles`.
