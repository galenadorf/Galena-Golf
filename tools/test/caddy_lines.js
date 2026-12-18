// caddy_lines.js <out.json> <course key>: the caddie's tee shot on every hole as a line in the course's local metres (east, north), for
// tools/course/course_paint.py's picture: the ball's start, the club, the line of the pure shot's flight (every 3rd frame; frames are t, x, y, z, mode) and where it comes to rest.
const fs = require('fs');
const { open } = require('./browser');

(async () => {
  const outF = process.argv[2], key = process.argv[3];
  const { browser, p, errors } = await open();
  const res = await p.evaluate(async key => {
    await courseLoad(key); if (COURSE.key !== key) setCourse(key);
    const out = [];
    for (let h = 0; h < HOLE_DEFS.length; h++) {
      startHole(h);
      await new Promise(z => setTimeout(z, 150));
      autoClubAndAim();
      const C = G.C, k = G.club, L = pureSwing(k, 1, G.yaw);
      const r = simulateShot(C, { x: G.ball.x, y: G.ball.y + (G.teed ? .03 : 0), z: G.ball.z, v: L.v, w: L.w, bs: L.biteSpin, disc: L.disc, maxT: 20, dt: C.real ? 1 / 120 : undefined });
      const line = [];
      for (let i = 0; i < r.n; i += 3) line.push(C.enu(r.frames[5 * i + 1], r.frames[5 * i + 3]).map(v => +v.toFixed(1)));
      line.push(C.enu(r.final.x, r.final.z).map(v => +v.toFixed(1)));
      out.push({ h: h + 1, club: CLUBS[k].id, name: CLUBS[k].name || CLUBS[k].id, start: C.enu(G.ball.x, G.ball.z).map(v => +v.toFixed(1)), line, carry: Math.round(r.carry) });
    }
    return out;
  }, key);
  fs.writeFileSync(outF, JSON.stringify(res));
  console.log(key, res.length, 'holes', 'page errors', errors.length);
  await browser.close();
  process.exit(0);
})();
