// flag.js: the hole number on the flag reads the right way round from either side of the cloth. Saves flag_front.png and flag_back.png.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const view = async (name, side) => {
    await p.evaluate(async side => {
      if (!window.__f) { await courseLoad('woodbine'); if (COURSE.key !== 'woodbine') setCourse('woodbine'); startHole(6); for (let i = 0; i < 60 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500)); window.__f = 1; }
      titleOff(); ['play', 'title', 'intro', 'hole'].forEach(i => { const e = document.getElementById(i); if (e) e.classList.remove('on'); });
      const f = W.flag, c = G.C.cup; G.wind = [0, 0]; f.rotation.y = 0;
      updateCamera = () => { const z = side * 2.2; W.cam.position.set(c.x + .55, f.position.y, c.z + z); W.cam.lookAt(c.x + .55, f.position.y, c.z); W.cam.updateMatrixWorld(); };
    }, side);
    await new Promise(z => setTimeout(z, 1500)); await p.screenshot({ path: __dirname + '/out/' + name + '.png' });
  };
  await view('flag_front', 1); await view('flag_back', -1);
  console.log('page errors', errors.length, errors.slice(0, 3)); await browser.close(); process.exit(errors.length ? 1 : 0);
})();
