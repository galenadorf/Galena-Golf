# Tests

Checks for changes that must not move anything (a refactor, a reformat), and smoke tests for everything else. Headless Chromium through
Playwright on WSL: no system browser, no sudo.

## Setup (once)

    bash tools/test/setup.sh

It installs the node packages (`package.json`: Playwright 1.48.2, acorn, ESLint 8) and Chromium into `tools/test/node_modules` and the
Playwright cache, and unpacks the three libraries Chromium lacks on this machine (`libnss3`, `libnspr4`, `libasound2t64`) into
`tools/test/.libs`. Both folders are git-ignored.

## The tests

Browser tests run through `run.sh`, which serves the repo on `localhost:8765` and points Chromium at the libraries. Every request but
localhost is blocked, so nothing depends on the network (the MQTT broker, the leaderboard and the roster are simply absent).

| Command | What it checks |
|---|---|
| `bash tools/test/run.sh fingerprint.js out.json [keys]` | Every hole of every listed course (or only `keys`, comma-separated), and the practice green and driving range: `C.h`, `C.surf`, `C.wl`, `C.inBounds` on a 49 x 49 grid, the cup and start, the built scene (each mesh's type, vertex and instance counts, positions, material), `C.treeHit` on the grid at four heights, and 12 `simulateShot` results. `Math.random` is seeded per hole, so two runs of the same code match exactly. About a minute for every course. |
| `bash tools/test/run.sh styles.js out.json` | The computed style and box of every element on the title screen and the Settings, Stats, How to play and Leaderboard pages; that the club sprites and the fallback sounds load. |
| `bash tools/test/run.sh play.js [course:hole,...]` | Real rounds with the game loop running: swings through `impact()` to rest, Augusta's gallery and crowd poked directly, the scoreboard clang. Default `augusta:1,augusta:18,woodbine:7,stonehenge:18`. Prints each shot; exits 1 on any page error. Slow (swiftshader): a few minutes. |
| `bash tools/test/run.sh phone.js [outdir]` | The game on the iPhones it is made for (15 and later, portrait): on five screen sizes every button of the title, play and hole screens is inside the screen, two thumbs play a real swing, and a phone on its side gets the "Turn your phone upright" notice. |
| `bash tools/test/run.sh bardice.js [outdir]` | The dice at the turn: hole 9's card to the bar and on to 10, one roll an item, kept through a quit, the effects on the right holes only, and the score workflow's check. |
| `bash tools/test/run.sh barlines.js [outdir]` | What the bartenders say (`bar/lines.js`): every line well formed and fitting its card, no quick repeats over ten visits, a player's own lines only to that player |
| `bash tools/test/run.sh barplay.js [outdir]` | The bar's games on one phone: each opens, fits (`TALL=844` for another screen height) and plays with a real finger; the bets follow the TV, which is the same on every phone |
| `bash tools/test/run.sh barpony.js [outdir]` | Pegs and Ponies: the rules over 4,000 races, a race with a finger, the peanuts in and out, somebody who does not roll, six at the table (`TALL=844` for another screen height) |
| `bash tools/test/run.sh bargames.js [outdir]` | The bar's games between four phones on two pretend servers that lose messages (`barnet.js`, shared with `barchat.js`): tables joined, watched, left and played out, hidden dice, bests, chat |
| `bash tools/test/run.sh barchat.js [outdir]` | The bar's live friends and chat: nine phones on two pretend message servers run by the test: seats, bubbles, cheers, newcomers, forged messages, deleting and muting, lost servers, offline; buying a drink or a round, the lifetime counts with `profile.yml`'s own script run on them, and Join them from Players online. |
| `bash tools/test/run.sh bar.js [outdir]` | Woodbine's bar: the door only for the admin, ordering, cheers, changing stools, no golf drawing meanwhile, and nothing left behind after 20 visits. |
| `bash tools/test/run.sh rain.js` | Forces heavy and light rain: the rain mesh is visible and draws only its share of the 7,000 drops (draw range), the clouds are re-sent to the GPU at most 4 times a second, no page errors. |
| `bash tools/test/run.sh outhouse.js` | Woodbine hole 14's outhouse: forced due as an admin device, the backswing plays sounds/outhouse.mp3 and the cartoon fumes rise from the porta-potty; not on a later stroke; a guest gets it about 25 % of the time; saves `out/outhouse_fumes.png`. |
| `bash tools/test/run.sh crew.js [course,...]` | The dawn grounds crew, forced with `?crew`: the mowers each hole gets, none mowing on water or sand over ten minutes, the 5:00-5:30 Central window; saves `out/crew_*.png`. |
| `bash tools/test/run.sh flag.js` | The hole number on the flag reads the right way round from both sides of the cloth; saves `out/flag_front.png` and `out/flag_back.png`. |
| `bash tools/test/run.sh mapclub.js` | Sets an aim point on the hole map and closes it: the club follows the distance (60 m LW, 130 m 9i, 200 m 5W on Woodbine 1), and a hand-picked club is kept. |
| `python3 tools/test/compare.py before.json after.json` | Two results of `fingerprint.js` or `styles.js`: every value that differs; exits 1 if any. |
| `bash tools/test/run.sh caddy.js out.json [keys]`, then `node tools/test/caddy_report.js out.json [-v]` | The caddie's tee-shot suggestion on every hole of every course: its club and line, flown as a pure swing and 2 and 4 degrees either side. The report lists every hole whose pure shot hits a tree, goes in water or out of bounds, or finishes anywhere but fairway, first cut, green or fringe, and every hole where a 2 degree miss hits a tree or goes wet. Run it after changing `autoClubAndAim`/`teeSafe`, a course's `scene.teeShot`/`teeAim`, or a hole's trees or layout. Slow: about 5 minutes for every course. |
| `bash tools/test/run.sh gfx.js [outdir]` | The admin's Version and Graphics switches: hidden from a guest, each tapped in turn (the page comes back on the same screen and course with the right library), and the fallback to r128. Any browser test runs on the New version with `GFX='{"v":"new","g":"std"}'` (or `"high"`) in front. |
| `node tools/test/lint.js` | `index.html`'s script and `scenes/*.js`: syntax, ESLint `no-undef`, `no-unused-vars`, `no-redeclare` and duplicate keys, cases and unreachable code (a scene file sees the core's top-level names), a scene file repeating a core name, and lines over 240 characters. |
| `bash tools/test/build_compare.sh [--ref REF] all \| key ...` | `tools/course/build.py` as it is now against the one at git `REF` (default `HEAD`): each course is built with both in a scratch copy of `tools/course/` (its `out/` and `.cache/` copied in; the real ones are never touched) and every file in `out/`, and the log, compared byte for byte. Also says if the build wrote into `.cache/`. About 15 s a course; `champions` fails both ways (not painted yet). |

## A refactor, step by step

1. Before changing anything: `run.sh fingerprint.js before.json` and `run.sh styles.js styles_before.json` (and `play.js` once, to see it pass).
2. Make the change, `node tools/test/lint.js`.
3. `run.sh fingerprint.js after.json`, `compare.py before.json after.json`: no differences. The same for `styles.js` if the CSS or HTML changed.
4. `play.js`: no page errors.
5. For `tools/course/build.py`: `build_compare.sh all`.

Keep the JSON results out of the repo (`tools/test/out/` is git-ignored).
