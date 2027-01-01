// styles.js <out.json>: a hash of every element's computed style and box on the title screen and on the Settings, Stats, How to play and
// Leaderboard pages; then whether the club sprites (img/club_*.webp) and the fallback sounds (sounds/*_fallback.mp3) load. Run it before
// and after a CSS or HTML change and compare the two (compare.py).
const fs = require('fs');
const { open } = require('./browser');

const PROPS = ['display', 'position', 'top', 'left', 'width', 'height', 'margin', 'padding', 'font', 'color', 'background', 'border', 'box-shadow',
  'transform', 'opacity', 'z-index', 'flex', 'gap', 'text-transform', 'letter-spacing', 'white-space', 'grid-template-columns', 'border-radius', 'visibility'];

(async () => {
  const outF = process.argv[2];
  if (!outF) { console.error('usage: run.sh styles.js <out.json>'); process.exit(2); }
  const { browser, p, errors } = await open('index.html', { wait: 3500, play: false });
  const snap = () => p.evaluate(PROPS => {
    let h = 0x811c9dc5, n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('script')) continue;
      const cs = getComputedStyle(el);
      const s = el.tagName + '#' + el.id + '.' + el.className + PROPS.map(k => cs.getPropertyValue(k)).join('|') + '|' + JSON.stringify(el.getBoundingClientRect());
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      n++;
    }
    return { elements: n, hash: (h >>> 0).toString(16) };
  }, PROPS);
  // a screen is read once it has settled: two reads 400 ms apart that agree (a page's slide-in or fade still running gives another hash)
  const settled = async () => { let a = await snap(); for (let k = 0; k < 12; k++) { await p.waitForTimeout(400); const b = await snap(); if (b.hash === a.hash) return b; a = b; } return { ...a, unsettled: true }; };
  // the club sprites resize the HUD canvases as they arrive (sizeCanvases) and the fonts move every text box: both in before the first read
  await p.waitForFunction(() => Object.values(CLUB_SPR).every(o => o.ok) && document.fonts.status === 'loaded', null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(500);
  const res = { title: await settled() };
  for (const sh of ['menuSheet', 'statsSheet', 'helpSheet', 'boardSheet']) {
    await p.evaluate(sh => { try { openSheet(sh); } catch (e) { } }, sh);
    await p.waitForTimeout(2500);   // (Settings tries the multiplayer broker as it opens, Players online at its top: with the network blocked that attempt
    // fails at a moment that varies, so the page is read after it)
    res[sh] = await settled();
    await p.evaluate(() => { try { closeSheets(); } catch (e) { } });
    await p.waitForTimeout(500);
  }
  await p.fill('#nameIn', 'T').catch(() => {});
  await p.click('#btnPlay').catch(() => {});
  await p.touchscreen.tap(200, 400);   // (a touch: the audio may start)
  await p.waitForTimeout(2500);
  await p.evaluate(() => { settings.sound = true; audio(); });
  await p.waitForTimeout(2500);
  res.files = await p.evaluate(() => ({
    clubs: Object.fromEntries(Object.entries(CLUB_SPR).map(([k, o]) => [k, !!o.ok])),
    sounds: { hit: !!SND.hit, cup: !!SND.cup, s_cup: !!SND.s_cup, s_clang: !!SND.s_clang }
  }));
  res._errors = errors;
  fs.writeFileSync(outF, JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1));
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
