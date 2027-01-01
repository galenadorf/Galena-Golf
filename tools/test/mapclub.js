// mapclub.js: sets an aim point on the hole map, closes the map and checks the club follows the distance (and a hand-picked club is left alone).
const { open } = require('./browser');
(async () => {
  const { browser, p, errors } = await open();
  await p.touchscreen.tap(200, 400);
  const r = await p.evaluate(async () => {
    await courseLoad('woodbine'); if (COURSE.key !== 'woodbine') setCourse('woodbine');
    startHole(0); for (let i = 0; i < 40 && G.state !== 'address'; i++) await new Promise(z => setTimeout(z, 500));
    const out = {}, aim = m => { const a = Math.atan2(Math.sin(G.yaw), -Math.cos(G.yaw)); G.target = [G.ball.x + Math.sin(G.yaw) * m, G.ball.z - Math.cos(G.yaw) * m]; G.mapAimed = true; };
    G.state = 'address'; out.start = CLUBS[G.club].id; out.state = G.state; out.sug = G.suggested;
    for (const m of [60, 130, 200]) {
      G.club = G.suggested; openSheet('mapSheet'); aim(m); closeSheets(); out['aim' + m] = CLUBS[G.club].id;
    }
    G.club = 3; G.suggested = 1; openSheet('mapSheet'); aim(60); closeSheets(); out.manualKept = CLUBS[G.club].id === CLUBS[3].id;
    return out;
  });
  console.log(JSON.stringify(r)); console.log('page errors', errors.length); await browser.close(); process.exit(errors.length ? 1 : 0);
})();
