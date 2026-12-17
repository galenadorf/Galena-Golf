// gfx.js [outdir]: the admin's Version and Graphics switches on the title screen. A guest sees none and runs r128; as the admin (a stand-in roster
// row) New, High, Standard and Old are tapped in turn, and each time the page must come back on the title screen, on the same course, with the
// right library and look; a missing r187 file must fall back to r128. With outdir, a screenshot of each. Exits 1 on any failure.
const { open } = require('./browser');
const path = require('path');

(async () => {
  const out = process.argv[2], { browser, p, errors } = await open();
  let bad = 0;
  const check = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, JSON.stringify(got), ok ? '' : 'wanted ' + JSON.stringify(want)); };
  const st = () => p.evaluate(() => [THREE.REVISION, GFX.v, !!HX, COURSE.key, $('title').classList.contains('on'), !$('gfxRow').hidden]);
  const shot = n => (out ? p.screenshot({ path: path.join(out, `gfx_${n}.png`), timeout: 120000 }) : null);
  await p.click('#btnPlayBack'); await p.waitForTimeout(600);   // (open() ends on the play screen)
  check('guest', (await st()).filter((v, i) => i !== 3), ['128', 'old', false, true, false]);
  await p.evaluate(async () => {
    await pidInit(); PID.reg = { pid: 'P001', name: 'T', admin: true, pub: PID.pub, label: '' }; lsSet('ssg-reg', PID.reg); gfxFill();
    await new Promise(z => withCourse('stonehenge', () => { setCourse('stonehenge'); showTitleHole(); z(); }));
  });
  check('admin', await st(), ['128', 'old', false, 'stonehenge', true, true]);
  check('High is off on Old', await p.isDisabled('#segGfx [data-v=high]'), true);
  await shot('old');
  for (const [n, sel, want] of [['new_std', '#segVer [data-v=new]', ['187', 'new', false]], ['high', '#segGfx [data-v=high]', ['187', 'new', true]],
    ['back_std', '#segGfx [data-v=std]', ['187', 'new', false]], ['back_old', '#segVer [data-v=old]', ['128', 'old', false]]]) {
    await Promise.all([p.waitForNavigation({ timeout: 60000 }), p.click(sel)]);
    await p.waitForFunction(() => typeof G !== 'undefined' && $('title').classList.contains('on') && !$('gfxRow').hidden, null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(2500);
    check(n, await st(), [...want, 'stonehenge', true, true]); await shot(n);
  }
  // r187 asked for but not there (offline before it was kept)
  await p.route('**/three.r187.min.js', r => r.abort());
  await p.evaluate(async () => {   // (the service worker has kept the file by now: without it)
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
    lsSet('ssg-gfx', { v: 'new', g: 'high' });
  });
  await p.reload(); await p.waitForTimeout(3000);
  check('fallback', (await st()).slice(0, 3), ['128', 'old', false]);
  console.log('page errors', errors.length); for (const e of errors.slice(0, 10)) console.log(' ', e);
  await browser.close(); process.exit(bad || errors.length ? 1 : 0);
})();
