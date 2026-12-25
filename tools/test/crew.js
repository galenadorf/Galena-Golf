// crew.js [course,...]: the dawn grounds crew (forced with ?crew) on every hole of every golf course: which mowers found a route, that each
// stays off water and sand (and the greens roller on or beside the green) over ten minutes of mowing, and screenshots of Woodbine 1 in out/.
// Also the Central-time window. Exits 1 on a page error or a bad spot.
const { open } = require('./browser');

(async () => {
  const { browser, p, errors } = await open('index.html?crew');
  const keys = process.argv[2] ? process.argv[2].split(',') : require('../../courses/courses.json').courses.filter(c => !c.hidden).map(c => c.key);
  let bad = 0;
  for (const key of keys) {
    const r = await p.evaluate(async key => {
      await courseLoad(key); if (COURSE.key !== key) setCourse(key);
      if (BAG_DISC) return null;
      const out = [];
      for (let h = 0; h < HOLE_DEFS.length; h++) {
        startHole(h); if (BAG_DISC) return null;
        const L = W.life; L.crewT = 0; G.ball.x = G.C.startPos.x; G.ball.z = G.C.startPos.z;
        const t0 = performance.now(); crewTick(L, 0); const ms = Math.round(performance.now() - t0);
        const m = L.crew.ents.filter(e => e.kind === 'mower'), sp = L.crew.ents.find(e => e.kind === 'sprinklers'), off = {};
        for (let i = 0; i < 6000; i++) for (const e of m) {
          e.update(.1);
          const sf = G.C.surf(e.x, e.z);
          if (e.st === 'mow' && (sf === S.WATER || sf === S.SAND)) off[e.what] = (off[e.what] || 0) + 1;
        }
        out.push({ par: HOLE_DEFS[h].par, h: h + 1, m: m.map(e => e.what[0]).join(''), heads: sp ? sp.heads.length : 0, ms, off });
      }
      return out;
    }, key);
    if (!r) continue;
    const miss = {};
    for (const q of r) for (const k of 'frg') if (!q.m.includes(k)) (miss[k] = miss[k] || []).push(q.h);
    const off = r.filter(q => Object.keys(q.off).length).map(q => [q.h, q.off]);
    bad += off.length;
    const par45 = r.filter(q => q.par > 3 && !q.m.includes('f')).map(q => q.h);
    if (par45.length) console.log(key, 'par 4/5 without a fairway mower', par45.join(','));
    console.log(key, 'no fairway mower', (miss.f || []).join(','), '| no rough', (miss.r || []).join(','), '| no green', (miss.g || []).join(','),
      '| min heads', Math.min(...r.map(q => q.heads)), '| max ms', Math.max(...r.map(q => q.ms)), off.length ? '| on sand/water ' + JSON.stringify(off) : '');
  }
  const win = await p.evaluate(() => {
    const u = location.search; history.replaceState(null, '', location.pathname);
    // 2026-12-25 is CST (UTC-6); 2026-07-01 is CDT (UTC-5)
    const r = ['2026-12-25T10:59:59Z', '2026-12-25T11:00:00Z', '2026-12-25T11:29:59Z', '2026-12-25T11:30:00Z', '2026-07-01T10:15:00Z'].map(d => crewClock(Date.parse(d)));
    history.replaceState(null, '', location.pathname + u); return r;
  });
  console.log('window', JSON.stringify(win));
  if (JSON.stringify(win) !== '[-1,0,1799,-1,900]') bad++;
  await p.evaluate(async () => { await courseLoad('woodbine'); setCourse('woodbine'); titleOff(); startHole(0); });
  await p.waitForTimeout(2000);
  for (const what of ['fair', 'green', 'spray']) {
    await p.evaluate(what => {
      $('intro').classList.remove('on'); W.life.crewT = 0;
      const gc = G.C.greenCenter, e = W.life.crew.ents.find(q => q.what === (what === 'spray' ? 'fair' : what));
      const at = what === 'fair' ? [e.x, e.z, 9] : what === 'green' ? [e.x, e.z, 8] : [gc.x, gc.z, 30];
      G.ball.x = G.C.startPos.x; G.ball.z = G.C.startPos.z;
      updateCamera = () => { const [x, z, d] = at, y = groundY(x, z); W.cam.position.set(x + d * .7, y + d * .45, z + d * .7); W.cam.lookAt(x, y + .8, z); };
    }, what);
    await p.waitForTimeout(3500);
    await p.screenshot({ path: __dirname + `/out/crew_${what}.png` });
  }
  console.log('page errors', errors.length);
  for (const e of errors.slice(0, 15)) console.log(' ', e);
  await browser.close();
  process.exit(errors.length || bad ? 1 : 0);
})();
