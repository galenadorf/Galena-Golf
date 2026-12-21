// tiewall.js: Maxwelton's railroad-tie retaining wall behind the bunker beside hole 3's green and the 4th tee: pictures from the bunker and from the tee side.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.setViewportSize({ width: 1100, height: 620 }); await p.mouse.click(200, 400);
  const out = {};
  const r = await p.evaluate(async () => {
    await courseLoad('maxwelton'); if (COURSE.key !== 'maxwelton') setCourse('maxwelton');
    startHole(2); for (let i = 0; i < 80 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500));
    titleOff(); ['play', 'title', 'intro', 'hole'].forEach(i => { const e = document.getElementById(i); if (e) e.classList.remove('on'); });
    const q = G.C.loc(177, 382), X = q[0], Z = -q[1], H = G.C.h(X, Z);
    window.__v = { X, Z, H, boards: (G.C.boards || []).filter(b => b.t === 400005).map(b => [+(b.y0).toFixed(2), +(b.y1).toFixed(2)]) };
    return window.__v;
  });
  console.log(JSON.stringify(r));
  const sets = JSON.parse(process.env.VIEWS || 'null') || [
    { n: 'from_bunker', c: [-3, 1.5, 8.5], t: [0, .7, 0] }, { n: 'three_quarter', c: [-9, 2.2, 5], t: [1, .6, -1] },
    { n: 'close', c: [2, 1.1, 4.2], t: [-1, .6, -.5] }, { n: 'from_tee', c: [-1, 2.8, -9], t: [0, .3, 0] }, { n: 'overview', c: [-3, 9, 16], t: [0, 0, -2] }, { n: 'top', c: [0, 16, 1.2], t: [0, 0, -.5] }];
  for (const v of sets) {
    await p.evaluate(v => { const { X, Z, H } = window.__v; updateCamera = () => { W.cam.position.set(X + v.c[0], H + v.c[1], Z + v.c[2]); W.cam.lookAt(X + v.t[0], H + v.t[1], Z + v.t[2]); W.cam.updateMatrixWorld(); }; }, v);
    await new Promise(z => setTimeout(z, 2500));
    await p.screenshot({ path: __dirname + '/out/tiewall_' + v.n + '.png' });
  }
  console.log('page errors', errors.length, errors.slice(0, 3)); await browser.close(); process.exit(errors.length ? 1 : 0);
})();
