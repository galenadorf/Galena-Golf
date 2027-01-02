// bar.js [outdir]: Woodbine's bar. The door is hidden from a guest and shown to the admin; in the bar: order, cheers, change stools, open and close 20
// times with nothing left behind, and no drawing of the golf scene meanwhile. With outdir, a screenshot per screen size. Exits 1 on any failure.
const { open } = require('./browser'), path = require('path');
(async () => {
  const out = process.argv[2], { browser, p, errors } = await open('index.html', { play: false });
  let bad = 0; const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
  const shot = n => (out ? p.screenshot({ path: path.join(out, `bar_${n}.png`), timeout: 60000 }) : null);
  await p.evaluate(() => { window.addEventListener('resize', e => { if (window.noRs) e.stopImmediatePropagation(); }, true); });   // (added before the bar's own)
  check('guest sees no door', await p.evaluate(() => { barDoor(); return $('barDoor').hidden; }));
  await p.evaluate(() => barOpen()); check('guest cannot open it', await p.evaluate(() => !BAR.h));
  await p.evaluate(() => { PID.reg = { pid: 'P001', name: 'Test', admin: true }; barDoor(); });
  await p.waitForTimeout(300); await shot('door');
  await p.tap('#btnBar'); await p.waitForTimeout(1500);
  const q = f => p.evaluate(f); await shot('portrait');
  check('open and greeted', await q(() => !!BAR.h && !$('bar').shadowRoot.querySelector('.tag.me').hidden && $('bar').shadowRoot.querySelector('p').textContent.length > 10));
  const btn = async (sel, n = 0) => p.locator('#bar ' + sel).nth(n).tap();
  await btn('.row button'); await p.waitForTimeout(300); await shot('menu'); await btn('.grid button', 1); await btn('.ask button', 1); await p.waitForTimeout(2200); await shot('beer');
  const mine = () => q(() => BAR.net.room.list()[0].plate), had = await mine(); await p.touchscreen.tap(257, 298); check('served, and a tap on it (left of me, on the right half) finishes it', had === 'beer' && await mine() === '', [had, await mine()]);
  await btn('.row button', 1); await p.waitForTimeout(200); await shot('cheers');
  await btn('.row button'); check('tab counts', /1 x Beer/.test(await q(() => $('bar').shadowRoot.querySelector('.tabl').textContent)));
  await btn('.panel > button'); await p.touchscreen.tap(128, 400); check('stool moved and kept', (await q(() => lsGet('ssg-bar', {}).seat)) === 2, await q(() => lsGet('ssg-bar', {}).seat));
  const draws = await q(async () => { let n = 0; const r = W.renderer || W.ren; if (!r) return -1; const a = r.info.render.frame; await new Promise(z => setTimeout(z, 1500)); n = r.info.render.frame - a; return n; });
  check('golf scene not drawn', draws === 0, draws);
  for (const [n, w, h] of [['safari', 393, 660], ['i16e', 390, 844], ['promax', 440, 956]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400); await shot(n); }
  // turned on its side and back, as an iPhone does it: the resize event comes while the page still has the old size, and none after
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(400);
  const wide = () => q(() => { const r = $('bar').shadowRoot.querySelector('canvas').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.left)]; }), w0 = await wide();
  await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(400);
  await q(() => { window.noRs = true; });
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(600); const w1 = await wide();
  await q(() => { window.noRs = false; });
  check('turned and back: same size', w0.join() === w1.join(), [w0, w1]); await shot('turned');
  // the television: it runs, stops with the app hidden, and Chicago is ahead (an hour of it)
  const tv = await q(async () => {
    const c = $('bar').shadowRoot.querySelectorAll('canvas')[1], pic = () => c.toDataURL(), z = ms => new Promise(r => setTimeout(r, ms)), v = BAR.h.tv(), still = async () => { const a = pic(); for (let i = 0; i < 9; i++) { await z(130); if (a !== pic()) return false; } return true; };
    const runs = !await still(); BAR.h.pause(); const stops = await still(); BAR.h.resume(); const again = !await still(); let ahead = true, n = 0;
    const w = BarTV.make(document.createElement('canvas').getContext('2d')); for (let i = 0; i < 36000; i++) { const s = w.score; if (s[0] <= s[1]) ahead = false; const k = w.now; w.tick(.1); if (w.now !== k) n++; } if (v.score[0] <= v.score[1]) ahead = false; return [runs, stops, again, ahead, n > 300];
  });
  check('the game on TV: runs, stops, runs again, Chicago ahead', tv.every(Boolean), tv);
  await p.touchscreen.tap(195, 143); await p.waitForTimeout(300); await shot('tv');
  const big = () => q(() => { const s = $('bar').shadowRoot, b = s.querySelector('.big'), r = b.getBoundingClientRect(); return [!b.hidden, Math.round(r.width), s.querySelector('.big canvas').toDataURL().length > 3000]; });
  check('a tap brings the TV up close', (await big()).join() === 'true,369,true', await big());
  await btn('.row button'); await btn('.grid button', 3); await p.waitForTimeout(300); check('still up after an order', (await big())[0]);
  await btn('.big'); check('a tap puts it away', !(await big())[0]);
  await btn('.exit'); check('left', await q(() => !BAR.h && !document.getElementById('bar')));
  const leak = await q(async () => {
    const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener; let n = 0;
    window.addEventListener = function (...a) { n++; return add.apply(this, a); }; window.removeEventListener = function (...a) { n--; return rem.apply(this, a); };
    document.addEventListener = function (...a) { n++; return add.apply(this, a); }; document.removeEventListener = function (...a) { n--; return rem.apply(this, a); };
    for (let i = 0; i < 20; i++) { await barOpen(); if (!BAR.h) return 'did not open'; await new Promise(z => setTimeout(z, i % 2 ? 60 : 0)); barClose(); }
    delete window.addEventListener; delete window.removeEventListener; delete document.addEventListener; delete document.removeEventListener; return n;
  });
  check('20 times in and out, listeners left', leak === 0, leak);
  // who works: Rachel alone for up to 3 people, Debra too from the 4th, and off again
  const staff = await q(async () => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:13'; document.body.appendChild(el);
    let n = 1, fn = null, off = false; const room = { me: 'p0', list: () => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, pid: 'P' + i, name: 'P' + i, seat: 7 - i, plate: '', since: i })), update() {}, send() {}, onEvent: () => () => {},
      subscribe: f => { fn = f; return () => { off = true; }; } };
    const h = GalenaBar.mount(el, { assetBase: 'bar/', context: { where: 'test' }, room, order: async () => ({ ok: true }) }), sh = el.shadowRoot, res = [];
    await new Promise(z => setTimeout(z, 700));
    const cv = sh.querySelector('canvas'), k = cv.width / 272;   // (her burgundy shirt, where Debra stands)
    const debra = () => { const d = cv.getContext('2d').getImageData(80 * k, 185 * k, 16 * k, 12 * k).data; let c = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 60 && d[i] < 150 && d[i + 1] < 45 && d[i + 2] > 15 && d[i + 2] < 70 && d[i + 2] > d[i + 1]) c++; return c / (d.length / 4) > .3; };
    for (n of [1, 3, 4, 7, 3]) {
      fn(); await new Promise(z => setTimeout(z, 250)); const who = new Set(); for (let i = 0; i < 24; i++) { sh.querySelectorAll('.row button')[1].click(); who.add(sh.querySelector('.say b').textContent); }
      await new Promise(z => setTimeout(z, 250)); res.push([n, n > 4 ? 'behind friends' : debra(), who.has('Debra'), who.has('Rachel')]);
    }
    h.unmount(); el.remove(); return [res, off];
  });
  check('Rachel alone to 3, Debra from 4', JSON.stringify(staff) === JSON.stringify([[[1, false, false, true], [3, false, false, true], [4, true, true, true], [7, 'behind friends', true, true], [3, false, false, true]], true]), staff);
  // the games in the real game: every one opens, its sounds play, and the peanuts are kept on the phone
  const played = await p.evaluate(async () => { const z = ms => new Promise(r => setTimeout(r, ms)); document.getElementById('bar') && barClose(); await z(200); $('title').classList.add('on'); await barOpen(); await z(900); if (!BAR.h) return 'no bar'; const g = BAR.h.games(), sh = $('bar').shadowRoot; [...sh.querySelectorAll('.row button')].find(q => /Games/.test(q.textContent)).click();
    for (const q of BarGames.GAMES) { g.home(); g.go(q.id); await z(120); if (sh.querySelector('.play').hidden) return q.id; } for (const n of Object.keys(BAR_SND)) BAR_SND[n](); g.go('juke'); sh.querySelector('.play .gb canvas').onpointerdown({}); await z(200); const k = lsGet('ssg-bargames', {}); barClose(); return [k.rec.jk, k.nuts, !!$('bar')]; });
  check('the games open in the real game, with sound, and are remembered', JSON.stringify(played) === '[1,50,false]', played);
  check('page errors', !errors.length, errors.slice(0, 5)); await browser.close(); process.exit(bad ? 1 : 0);
})();
