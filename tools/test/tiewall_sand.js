// tiewall_sand.js: where along Maxwelton's wall line the game's ground is sand (0.4 m on the bunker side), to end the wall inside the sand.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const r = await p.evaluate(async () => {
    await courseLoad('maxwelton'); if (COURSE.key !== 'maxwelton') setCourse('maxwelton');
    startHole(2); for (let i = 0; i < 80 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500));
    const A = [171, 381.5], B = [184.3, 383.21], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], out = [];
    for (let s = -3; s <= L + 3; s += .25) {
      const e = A[0] + u[0] * s, n = A[1] + u[1] * s, row = [];
      for (const off of [-.4, -.8, .3]) { const q = G.C.loc(e - u[1] * off, n + u[0] * off); row.push(G.C.surf(q[0], -q[1]) === S.SAND ? 1 : 0); }
      out.push([+s.toFixed(2), ...row]);
    }
    return { L, out };
  });
  const sand = r.out.filter(o => o[1]).map(o => o[0]);
  console.log('L', r.L.toFixed(2), 'sand (front .4 m south) from s =', sand[0], 'to', sand[sand.length - 1], '| behind (+.3):', r.out.filter(o => o[3]).map(o => o[0]).length, 'samples');
  console.log('page errors', errors.length); await browser.close();
})();
