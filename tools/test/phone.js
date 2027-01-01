// phone.js [outdir]: the game as a thumb meets it, on the iPhones it is made for (15 and later, portrait): on each screen size every visible button of the
// title, play and hole screens lies inside the screen; two thumbs play a real swing; a phone on its side shows "Turn your phone upright". Exits 1 on a failure.
const { open } = require('./browser'), path = require('path');
const SIZES = [['safari', 393, 660], ['i16e', 390, 844], ['i15', 393, 852], ['i16pro', 402, 874], ['promax', 440, 956]];
(async () => {
  const out = process.argv[2], { browser, p, errors } = await open('index.html', { play: false });
  let bad = 0; const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
  const size = async ([, w, h]) => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500); };
  const outside = () => p.evaluate(() => [...document.querySelectorAll('button, #tempo, #strike')].filter(b => {
    const r = b.getBoundingClientRect(); if (!r.width || !b.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || b.closest('.sheet, .scBody')) return false;
    return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
  }).map(b => b.id || b.textContent.slice(0, 20)));
  const all = async what => {
    for (const s of SIZES) { await size(s); const o = await outside(); check(`${what} ${s[0]}`, !o.length, o.length ? o : undefined); if (out) await p.screenshot({ path: path.join(out, `${what}_${s[0]}.png`), timeout: 60000 }); }
    await size(SIZES[2]);
  };
  await all('title'); await p.fill('#nameIn', 'T'); await p.tap('#btnPlay'); await p.waitForTimeout(700); await all('play');
  await p.evaluate(async () => { await courseLoad('woodbine'); if (COURSE.key !== 'woodbine') setCourse('woodbine'); titleOff(); startHole(0); });
  await p.waitForTimeout(1500); await p.evaluate(() => { if (G.state === 'intro') beginHole(); });
  await p.waitForFunction(() => G.state === 'address' && canSwing(), null, { timeout: 30000 }); await p.waitForTimeout(800); await all('hole');
  const g = await p.evaluate(() => { const r = q => { const b = $(q).getBoundingClientRect(); return [b.left + b.width / 2, b.top, b.height]; }; return { t: r('tempo'), s: r('strike') }; });
  const cdp = await p.context().newCDPSession(p), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const R = [g.s[0] + 30, g.s[1] + g.s[2] * .75, 2], x = g.t[0], y0 = g.t[1] + 40, len = g.t[2] * .6, n0 = await p.evaluate(() => G.strokes);
  await send('touchStart', [R]); await p.waitForTimeout(120); await send('touchStart', [R, [x, y0, 1]]); await p.waitForTimeout(150);
  for (let k = 1; k <= 12; k++) { await send('touchMove', [R, [x, y0 + len * k / 12, 1]]); await p.waitForTimeout(40); }
  const back = await p.evaluate(() => [SW.phase, +SW.p.toFixed(2), SW.thumb]);
  for (let k = 11; k >= -2; k--) { await send('touchMove', [R, [x, y0 + len * k / 12, 1]]); await p.waitForTimeout(12); }
  await p.waitForTimeout(200); const st = await p.evaluate(() => [G.state, !!G.shot, G.strokes]);
  await send('touchEnd', []); check('two thumbs: backswing', back[0] === 'back' && back[1] > .2 && back[2], back); check('two thumbs: struck', st[1] && (st[0] === 'flight' || st[2] > n0), st);
  check('upright: no notice', await p.evaluate(() => getComputedStyle($('turn')).display === 'none'));
  await p.setViewportSize({ width: 852, height: 393 }); await p.waitForTimeout(300); check('on its side: notice', await p.evaluate(() => getComputedStyle($('turn')).display === 'flex'));
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(500);
  const back2 = await p.evaluate(() => [W.cam.aspect.toFixed(3), (innerWidth / innerHeight).toFixed(3), visualViewport.scale]); check('turned back: fits again', back2[0] === back2[1] && back2[2] === 1, back2);
  await p.setViewportSize({ width: 393, height: 380 }); check('Android keyboard: no notice', await p.evaluate(() => getComputedStyle($('turn')).display === 'none'));
  check('page errors', !errors.length, errors.slice(0, 5)); await browser.close(); process.exit(bad ? 1 : 0);
})();
