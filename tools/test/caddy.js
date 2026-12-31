// caddy.js [out.json] [keys]: the caddie's tee-shot suggestion on every hole of every listed course (default: all but the hidden disc courses). Per hole
// it records the club and start line autoClubAndAim picks, then flies that club as a pure swing along the line and 2 and 4 degrees either side of it
// (a slight miss), and notes where each lands (surface, trees hit, water, OB, sand). The caddie's job is a safe, conservative line: a pure shot
// that stays in the fairway, clear of trees. `node tools/test/caddy_report.js out.json` prints the holes that are not.
// BAG=Dr,7i,Pt (club ids) checks another bag than the standard one.
// Wind is left out, as the caddie leaves it out. Slow under swiftshader (a few minutes for every course).
const fs = require('fs');
const { open } = require('./browser');

(async () => {
  const outF = process.argv[2] || 'caddy.json', only = process.argv[3] ? process.argv[3].split(',') : null;
  const { browser, p, errors } = await open();
  const keys = await p.evaluate(() => Object.keys(COURSES).filter(k => !COURSES[k].hidden && !(COURSES[k].engine && COURSES[k].engine.disc)));
  const res = {}, bag = process.env.BAG ? process.env.BAG.split(',') : null;
  if (bag) await p.evaluate(b => useBag(b), bag);
  for (const key of only || keys) {
    res[key] = await p.evaluate(async key => {
      await courseLoad(key); if (COURSE.key !== key) setCourse(key);
      const out = [], SN = Object.keys(S);
      const OFFS = [0, 2, -2, 4, -4];
      for (let h = 0; h < HOLE_DEFS.length; h++) {
        startHole(h);
        await new Promise(z => setTimeout(z, 150));
        const t0 = performance.now(); autoClubAndAim(); const ms = Math.round(performance.now() - t0);
        const C = G.C, k = G.club, y0 = G.yaw, rec = { ms, h: h + 1, par: C.def.par, club: CLUBS[k].id, type: CLUBS[k].type, yaw: +(y0 * 180 / Math.PI).toFixed(2), teed: G.teed };
        rec.pin = Math.round(distToPin());
        rec.treeLine = (() => { const t = treeOnLine(y0, 180); return t ? +t.s.toFixed(0) : null; })();
        rec.shots = OFFS.map(off => {
          const yaw = y0 + off * Math.PI / 180, L = pureSwing(k, 1, yaw);
          const r = simulateShot(C, { x: G.ball.x, y: G.ball.y + (G.teed ? .03 : 0), z: G.ball.z, v: L.v, w: L.w, bs: L.biteSpin, disc: L.disc, maxT: 20, dt: C.real ? 1 / 120 : undefined });
          const trees = r.events.filter(e => e.type === 'tree').length;
          return { off, surf: SN[r.finalSurf], trees, water: !!r.water, ob: !!r.ob, carry: Math.round(r.carry), end: Math.round(Math.hypot(r.final.x - G.ball.x, r.final.z - G.ball.z)), left: Math.round(Math.hypot(r.final.x - C.cup.x, r.final.z - C.cup.z)) };
        });
        out.push(rec);
      }
      return out;
    }, key).catch(e => ({ err: String(e).slice(0, 300) }));
    console.log(key, res[key].err || res[key].length + ' holes');
  }
  fs.writeFileSync(outF, JSON.stringify(res));
  console.log('page errors', errors.length);
  for (const e of errors.slice(0, 15)) console.log(' ', e);
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
