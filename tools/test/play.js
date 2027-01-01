// play.js [course:hole,...]: real rounds with the game loop running. On each hole: two swings through impact() played out to rest (each
// waits for the flight to end, so finishShot runs); on a hole with Augusta's gallery, the crowd parted, a patron hit, the crowd sent back,
// a gasp and a groan, and the scoreboard clang. Prints the shots (strokes, surface, x, z, quarter-seconds waited); exits 1 on a page error.
// Swiftshader is slow: a few minutes for the default four holes.
const { open } = require('./browser');

(async () => {
  const list = (process.argv[2] || 'augusta:1,augusta:18,woodbine:7,stonehenge:18').split(',').map(s => { const [k, h] = s.split(':'); return [k, +h - 1]; });
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);   // a touch: wakes the audio
  let bad = 0;
  for (const [key, h] of list) {
    const r = await p.evaluate(async ([key, h]) => {
      settings.sound = true;
      await courseLoad(key); if (COURSE.key !== key) setCourse(key);
      startHole(h);
      await new Promise(z => setTimeout(z, 2500));
      const shots = [];
      for (let k = 0; k < 2; k++) {
        const s0 = G.strokes, now = performance.now();
        Object.assign(SW, { phase: 'down', t0: now - 900, tTop: now - 300, pMax: 1, map: null, mark: null });
        try { impact(now); } catch (e) { return { err: 'impact: ' + e.message }; }
        let n = 0;
        while ((G.strokes === s0 || document.body.classList.contains('flight')) && n++ < 240) await new Promise(z => setTimeout(z, 250));
        await new Promise(z => setTimeout(z, 2500));
        shots.push([G.strokes, G.surf, +G.ball.x.toFixed(1), +G.ball.z.toFixed(1), n]);
        if ($('done').classList.contains('on')) break;
      }
      const extra = {};
      if (W.gallery) {
        const pt = W.gallery.pats && W.gallery.pats[0];
        if (pt) {
          SC.galleryPart(pt.x, pt.z); await new Promise(z => setTimeout(z, 800));
          SC.galleryHit(pt.x, pt.z); SC.galleryLeave(); await new Promise(z => setTimeout(z, 800));
          extra.patrons = W.gallery.pats.length;
        }
        SC.crowdGasp(); SC.crowdGroan(0, 0); SFX.clang(30);
      }
      return { strokes: G.strokes, shots, extra };
    }, [key, h]).catch(e => ({ err: String(e).slice(0, 300) }));
    if (r.err) bad++;
    console.log(key, h + 1, JSON.stringify(r));
  }
  console.log('page errors', errors.length);
  for (const e of errors.slice(0, 15)) console.log(' ', e);
  await browser.close();
  process.exit(errors.length || bad ? 1 : 0);
})();
