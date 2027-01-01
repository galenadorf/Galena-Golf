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
  check('open and greeted', await q(() => !!BAR.h && !$('bar').shadowRoot.querySelector('.tag').hidden && $('bar').shadowRoot.querySelector('p').textContent.length > 10));
  const btn = async (sel, n = 0) => p.locator('#bar ' + sel).nth(n).tap();
  await btn('.row button'); await p.waitForTimeout(300); await shot('menu'); await btn('.grid button', 1); await p.waitForTimeout(400); await shot('beer');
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
  await btn('.exit'); check('left', await q(() => !BAR.h && !document.getElementById('bar')));
  const leak = await q(async () => {
    const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener; let n = 0;
    window.addEventListener = function (...a) { n++; return add.apply(this, a); }; window.removeEventListener = function (...a) { n--; return rem.apply(this, a); };
    document.addEventListener = function (...a) { n++; return add.apply(this, a); }; document.removeEventListener = function (...a) { n--; return rem.apply(this, a); };
    for (let i = 0; i < 20; i++) { await barOpen(); if (!BAR.h) return 'did not open'; await new Promise(z => setTimeout(z, i % 2 ? 60 : 0)); barClose(); }
    delete window.addEventListener; delete window.removeEventListener; delete document.addEventListener; delete document.removeEventListener; return n;
  });
  check('20 times in and out, listeners left', leak === 0, leak);
  check('page errors', !errors.length, errors.slice(0, 5)); await browser.close(); process.exit(bad ? 1 : 0);
})();
