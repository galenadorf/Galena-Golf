// tiewall_probe.js: Maxwelton's tie wall: ground class and height across the wall line (+ = behind it, north) and along it, and the tee box's heights.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const r = await p.evaluate(async () => {
    await courseLoad('maxwelton'); if (COURSE.key !== 'maxwelton') setCourse('maxwelton');
    startHole(2); for (let i = 0; i < 80 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500));
    const names = Object.keys(S), A = [169.5, 381.3], B = [186.5, 383.5], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const at = (s, off) => { const q = G.C.loc(A[0] + u[0] * s - u[1] * off, A[1] + u[1] * s + u[0] * off - 0 + (0)); return [q[0], -q[1]]; };
    const cls = (s, off) => { const [x, z] = at(s, off); return names[G.C.surf(x, z)][0] + (G.C.surf(x, z) === S.SAND ? '' : ''); };
    const out = { across: [], along: [], tee: [] };
    for (let off = -1.4; off <= 1.41; off += .2) { const [x, z] = at(8, off); out.across.push([+off.toFixed(1), names[G.C.surf(x, z)], +G.C.h(x, z).toFixed(2)]); }
    for (let s = -1; s <= L + 1; s += 1) out.along.push([+s.toFixed(0), ...[-.1, -.4, .2].map(o => { const [x, z] = at(s, o); return G.C.surf(x, z) === S.SAND ? 'S' : names[G.C.surf(x, z)][0]; })].join(' '));
    for (const [e, n] of [[178, 392.4], [178, 389.2], [172, 389.5], [184, 389.5], [178, 387], [178, 385], [178, 384]]) { const q = G.C.loc(e, n); out.tee.push([e, n, names[G.C.surf(q[0], -q[1])], +G.C.h(q[0], -q[1]).toFixed(2)]); }
    out.L = L; return out;
  });
  console.log('across (off, class, h):', JSON.stringify(r.across)); console.log('along (s, front -.1 / -.4 / behind +.2):\n' + r.along.join('\n')); console.log('tee:', JSON.stringify(r.tee), 'L', r.L.toFixed(1)); await browser.close();
})();
