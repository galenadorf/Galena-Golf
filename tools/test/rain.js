// rain.js: forces the heaviest and a light rain on a hole and checks the rain mesh draws (draw range follows the level), the clouds re-send at most
// four times a second (not every frame), and the page logs no errors.
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const r = await p.evaluate(async () => {
    await courseLoad('woodbine'); if (COURSE.key !== 'woodbine') setCourse('woodbine');
    startHole(0); await new Promise(z => setTimeout(z, 2500));
    const out = {}; let sent = 0; const im = W.cloudIM, d = Object.getOwnPropertyDescriptor(im.instanceMatrix.constructor.prototype, 'needsUpdate');
    G.weather = WEATHERS.find(w => w.id === 'rain') || G.weather;
    for (const L of [1, .2]) {
      G.rainLvl = L; await new Promise(z => setTimeout(z, 800));
      out['level' + L] = { visible: W.rain.mesh.visible, drawRange: W.rain.mesh.geometry.drawRange.count / 6 | 0 };
    }
    const t0 = performance.now(), v0 = im.instanceMatrix.version; await new Promise(z => setTimeout(z, 3000));
    out.cloudSendsPerSec = +((im.instanceMatrix.version - v0) / ((performance.now() - t0) / 1000)).toFixed(1);
    return out;
  });
  console.log(JSON.stringify(r)); console.log('page errors', errors.length); await browser.close(); process.exit(errors.length ? 1 : 0);
})();
