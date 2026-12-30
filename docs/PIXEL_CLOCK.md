# Pixel Clock section

`/pixel-clock` is the website half of Bohdi's Pixel Clock (Christmas 2026). The source material lives in the separate `bohdi-pixel-clock` repo: the build book, the PIXEL LAB course and the PixelOS firmware.

| Page | What it does | Saved where |
|---|---|---|
| `/pixel-clock` | Signed out: BOHDI, LOG IN plus the public pages. Signed in: his **dashboard**, live from the real clock (status, games, settings, message, his apps) | `bohdi_clock_*` tables |
| `/pixel-clock/build` | PRINT IT / SOLDER IT / BUILD IT (20 steps) / CODE IT checklist, with pictures from the book | account (`bohdi_pixel_clock.build_done`), or this device for guests |
| `/pixel-clock/play` | **The real PixelOS running in the browser**: Pyodide plus `public/pixelos/webfakes.py` | high scores and settings (the clock's "nvm") and the Paint pictures (`/paint/*.bin`) go to `localStorage` |
| `/pixel-clock/guide` | **THE GUIDE**: every button in every app. Index, search, a controller you can tap, pictures, print | none |
| `/pixel-clock/make` | MAKE AN APP: several apps with versions. RUN in the browser, CHECK IT, PUT IT ON MY CLOCK | account (`bohdi_clock_apps`), or this device for guests |
| `/pixel-clock/live` | WHAT'S LIVE: a locked, read-only copy of the clock's program, with version and date | none |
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
- Python is our own small copy of Pyodide `v0.29.3` in `public/pixelos/python/0.29.3-1/` (2.9 MB, already Brotli-compressed; `next.config.ts` sends `Content-Encoding: br`). It has only the standard library modules PixelOS and his apps need. If it doesn't start, the player takes the official one from jsDelivr. Another Python version or module list: change the folder name too (`pythonFiles.ts`), because browsers keep these files for a year, then run `node scripts/pixel-clock/make-python.mjs`.
- The PixelOS files come as one bundle, `/pixelos/run/<version>`. The version is a hash of the files. The page asks for `manifest.json` every time (`no-cache`), so an old bundle is never used. There is no service worker, on purpose.
- The dashboard downloads these files in the background, so PLAY opens faster after it.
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
When the firmware folder has a `release.json` (written after a load on the clock), the sync first compares every file with its sha256. One difference and it stops, and nothing on the site changes. `/pixel-clock/live` shows that release. That includes the template `apps/_my_app.py`: it is loaded on the clock too, although it never runs there.

The sync runs four scripts: `copy-firmware.mjs`, `copy-guide.mjs`, `make-shelf.mjs` (the small LED pictures and letters for the home page), `extract-book.mjs`.

### The guide
Every word comes from `docs/guide.json` in the Pixel Clock repo. Never edit `src/lib/pixelClock/guide.json` here. The clock's test bench (`test/parts/guide.py`) fails when an app has no section, or when a line in its HELP isn't explained. `copy-guide.mjs` also makes WebP pictures from `shots/` (create them there with `tools/shots.py`), takes the app icons for sections without a picture, and stops if something private is in the text. New update? Add it to `whatsNew` with its date.

`extract-book.mjs` screenshots each step's picture from `book/build-book.html`, downsizes it to 560 px WebP (needs `cwebp`), and scrubs machine paths.

## Tests
- `npm test`: unit tests (book data, XP/rank maths, the `/api/pixel-clock` route) plus the Python firmware check.
- `npm run test:e2e`: Playwright smoke test. It loads `/pixel-clock/play`, waits for Pyodide, presses keys, checks that the canvas pixels change, opens every app, runs an edited app on `/make`, checks the sound and the saved picture, and goes through the build/XP/FIX IT pages. `e2e/pixel-clock-guide.spec.ts` tests the guide: search, controller, index at phone, iPad and desktop width, missing pictures, print. Set `BASE_URL=https://…` to run it against a deployment.

`npm run test:e2e` needs `npm run build` first. It starts its own site on port 3230 with a pretend database and a pretend clock, so it never touches real data. `IPAD=1 npm run test:e2e` does the same in WebKit with an iPad screen. `SHOTS=folder` saves pictures of the dashboard. `npm run pixel-clock:e2e-real -- path/to/firmware` is the big one: the real bridge, the real app tester and the real PixelOS (in its simulator, behind a pretend file server and serial line) with this site in a browser. It works in copies and temp folders and never touches the real clock, `~/.bohdi-clock` or the database. Needs a Mac and `mpy-cross` (see the bridge's README). About 10 minutes; pictures go to `SHOTS`.

`src/lib/server/clock.test.ts` runs every `/api/clock` route against the real migrations in an in-memory Postgres (PGlite).

## Database
Run `migrations/004_pixel_clock.sql` and `migrations/005_pixel_clock_cloud.sql`. The first creates one row per player in `bohdi_pixel_clock`, with RLS on, anon/authenticated revoked, service role only, and a cascade from `bohdi_user_profiles`.

The second adds the clock itself (`bohdi_clock_devices`), its jobs (`bohdi_clock_jobs`) and his saved apps (`bohdi_clock_apps`). Same rules: RLS on, service role only. The counters for codes and tries are single database functions, so two requests at once can't get around them.

## The real clock
The clock never talks to the website. A small program on a Mac at home (the bridge, in the Pixel Clock repo) asks the site for jobs and talks to the clock. The contract between them is `firmware/docs/CLOUD.md` in that repo. `src/lib/pixelClock/clock.ts` holds every shape and check of it on this side.

What keeps the clock safe:
- Only a signed-in account that typed the 6-digit code from the clock's own screen can do anything with it.
- The site can't change system files. It can only ask for `apps/my_<name>.py`.
- An app needs a CHECK of exactly this code. The bridge runs that check, and runs it again before an install.
- An app that can touch files, settings or the alarm waits for DAD'S CODE. It counts for that one install and that exact code. 5 wrong tries lock the pad for 15 minutes.

### The clock on the home page
`ledFace.ts` draws the clock's face and messages in the browser, dot by dot. `fast.test.ts` compares them with the real firmware: if the clock app changes its look, that test fails and `ledFace.ts` needs the same change. Games show their guide picture, not live play.

### How fast is it?
- `node scripts/pixel-clock/measure.mjs --runs 3` measures a production build with a 4x slower CPU and slow Wi-Fi, against the pretend clock.
- `node scripts/pixel-clock/shots.mjs --out folder` takes pictures at iPad and phone size.

### Try it without a clock
```sh
npm run pixel-clock:fake-bridge            # http://localhost:3220/pixel-clock, the pretend clock is on :3221
npm run pixel-clock:fake-bridge -- --lan   # also for an iPad on the same Wi-Fi
```
It prints the pretend secret answer and the pretend Dad's code. Everything is gone when you stop it.

### Dad: first setup
In the Pixel Clock repo, on the Mac that stays on. Both scripts read the site's `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from `~/dev/Bohdis-World/.env.local` (or `--env FILE`):
```sh
firmware/bridge/register-device.command https://the-website.example   # a token for the bridge, in ~/.bohdi-clock/config.json
firmware/bridge/set-dad-code.command                                  # choose DAD'S CODE (6 numbers or more)
```
This is the only way to make them. The site stores a SHA-256 and a scrypt hash.

### Forgotten username or password
```sh
npm run pixel-clock:setup -- users --env path/to/.env.local                 # which usernames are there?
npm run pixel-clock:setup -- password <username> --env path/to/.env.local   # a new password
```

How Bohdi logs in: BOHDI, LOG IN on `/pixel-clock`. The first time he answers the secret question and picks a username and password. That works once. After that it is username and password, and his iPad stays logged in until he hasn't visited for 180 days (admins: 30 days).
