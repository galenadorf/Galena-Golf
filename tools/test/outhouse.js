// outhouse.js: Woodbine hole 14's outhouse. On the tee shot (forced due as it is for Andy, P005) the backswing plays sounds/outhouse.mp3 in place of
// a fart and the cartoon fumes rise from the porta-potty ahead and to the right of the tee; it does not play on hole 13 or on a later stroke. Saves a picture.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const r = await p.evaluate(async () => {
    await courseLoad('woodbine'); if (COURSE.key !== 'woodbine') setCourse('woodbine');
    const out = {}; 
    PID.reg = { pid: 'P005', name: 'Andy' }; PID.key = PID.key || 'k';   // Andy: the outhouse is always due
    startHole(13); for (let i = 0; i < 60 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500));
    G.state = 'address'; settings.sound = true; audio(); out.state = G.state; out.teed = G.teed; out.strokes = G.strokes;
    for (let i = 0; i < 40 && !SND.s_outhouse; i++) { birdTick(performance.now() + i * 400); await new Promise(z => setTimeout(z, 400)); }
    out.loaded = !!SND.s_outhouse; out.dbg = { AC: !!AC, snd: settings.sound, hid: document.hidden, hole: outhouseHole(), ld: OUT.ld, done: OUT.done, st: AC && AC.state }; out.pot = realProps(G.C).filter(b => b.k === 'potty').map(b => [Math.round(b.X), Math.round(b.Z)]);
    let played = 0; const pl = play; window.play = (...a) => { if (a[0] === 's_outhouse') played++; return pl(...a); };
    titleOff(); ['play', 'title', 'intro', 'hole'].forEach(i => { const e = document.getElementById(i); if (e) e.classList.remove('on'); });
    updateCamera = () => { W.cam.position.set(0, 2.2, 4); W.cam.lookAt(14, 6, -92); W.cam.updateMatrixWorld(); };   // a fixed view from the tee at the outhouse
    fartSwing(); out.played = played; out.fumes = !!(W.life && W.life.fumes && W.life.fumes.on);
    // not on a later stroke; for a guest and for an admin only when the 25 % roll comes up
    G.strokes = 1; OUT.hole = -1; OUT.done = false; SND.s_outhouse = SND.s_driver; out.laterStroke = outhouseSwing(); G.strokes = 0;
    PID.reg = null; let hits = 0; for (let i = 0; i < 400; i++) { OUT.hole = -1; OUT.done = false; SND.s_outhouse = SND.s_driver; if (outhouseSwing()) hits++; }
    out.guestShare = hits / 400;
    PID.reg = { pid: 'P001', name: 'T', admin: true }; hits = 0; for (let i = 0; i < 400; i++) { OUT.hole = -1; OUT.done = false; SND.s_outhouse = SND.s_driver; if (outhouseSwing()) hits++; }
    out.adminShare = hits / 400; delete SND.s_outhouse;
    await new Promise(z => setTimeout(z, 4000));
    const f = W.life.fumes; if (!f) return out; out.live = f.ps.filter(q => q.sp.visible).length; out.pos = f.ps.filter(q => q.sp.visible).slice(0, 2).map(q => q.sp.position.toArray().map(v => +v.toFixed(1)));
    return out;
  });
  console.log(JSON.stringify(r));
  await p.screenshot({ path: __dirname + '/out/outhouse_fumes.png' });
  console.log('page errors', errors.length, errors.slice(0, 3)); await browser.close(); process.exit(errors.length ? 1 : 0);
})();
