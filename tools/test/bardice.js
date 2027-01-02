// bardice.js [outdir]: the dice at the turn (bar/bar.js, G.bar in index.html): hole 9's card to the bar and on to the 10th, one roll an item, kept through a
// quit, the distance, the strike dot and the mulligans for the right holes only, and the score workflow's check of what is posted.
const { open } = require('./browser'), fs = require('fs'), path = require('path');
(async () => {
  const out = process.argv[2], { browser, p, errors } = await open('index.html', { play: false }), q = (f, a) => p.evaluate(f, a), wait = ms => p.waitForTimeout(ms);
  let bad = 0; const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
  const shot = n => (out ? p.screenshot({ path: path.join(out, `dice_${n}.png`), timeout: 60000 }) : null), tap = (sel, n = 0) => p.locator('#bar ' + sel).nth(n).tap();
  await q(() => {
    const g = crypto.getRandomValues.bind(crypto); window.next = 0; crypto.getRandomValues = a => { g(a); if (window.next && a.length === 1) a[0] = window.next - 1; return a; };
    window.say = () => $('bar').shadowRoot.querySelector('.say').textContent; window.turn = () => { G.scores = HOLE_DEFS.map((d, i) => (i < 9 ? d.par : null)); startHole(8); G.scores[8] = 4; $('intro').classList.remove('on'); G.state = 'holed'; showDone(); };
    window.full = () => CLUBS.slice(0, -1).map(c => c.carry); window.near = (a, b, k) => a.every((v, i) => Math.abs(v / b[i] - k) < .0015);
  });
  await q(() => { setCourse('woodbine'); titleOff(); beginRound(); window.c0 = full(); window.turn(); });
  check('others see no stop', await q(() => { const t = $('dNext').textContent; $('dNext').click(); const ok = t === 'Next hole' && G.hole === 9 && !BAR.club; return ok; }));
  await q(() => { PID.reg = { pid: 'P001', name: 'Test' }; window.turn(); }); await wait(300); await shot('card');
  const c9 = () => q(() => { const r = [...document.querySelectorAll('#club9 button')].map(b => b.getBoundingClientRect()), i = $('c9Pic'); return { on: BAR.club && getComputedStyle($('club9')).opacity === '1', words: [...document.querySelectorAll('#club9 button')].map(b => b.textContent).join('|'), pic: i.complete && i.naturalWidth > 500, in: r.every(b => b.height >= 44 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight), still: sceneStill(), hole: G.hole }; });
  check('hole 9\'s card: the usual button, no more', await q(() => !$('dStop') && $('dNext').textContent === 'Next hole' && !BAR.club));
  await p.locator('#dNext').tap(); await wait(700); await shot('club'); const c = await c9(); check('then the clubhouse, with both ways on', c.on && c.words === 'Stop in for a Choker and a drink?|Skip it - go to 10' && c.pic && c.in && c.still && c.hole === 8, c);
  await p.setViewportSize({ width: 393, height: 660 }); await wait(200); await shot('club660'); const c2 = await c9(); await p.setViewportSize({ width: 440, height: 956 }); await wait(200); await shot('club956'); const c3 = await c9(); await p.setViewportSize({ width: 393, height: 852 }); check('it fits every iPhone', c2.in && c3.in, [c2.in, c3.in]);
  await p.locator('#c9Go').tap(); await wait(900); check('skip it: the 10th tee', await q(() => G.hole === 9 && !BAR.club && !BAR.h && !$('done').classList.contains('on') && !sceneStill()));
  await q(() => { window.turn(); $('dNext').click(); }); await wait(500);
  await p.locator('#c9Bar').tap(); await wait(1500); check('in the bar, exit to the 10th', await q(() => $('bar').shadowRoot.querySelector('.exit').textContent) === 'To the 10th tee');
  await tap('.row button'); check('the menu', await q(() => [...$('bar').shadowRoot.querySelectorAll('.grid button')].map(b => b.textContent).join()) === 'Choker,Beer,Whiskey,Soda,Burger,Pretzel'); check('it is called the Choker', await q(() => $('bar').shadowRoot.querySelector('.grid button').textContent) === 'Choker'); await shot('menu');
  await tap('.grid button'); await wait(200); await shot('ask'); check('a warning first, no roll yet', await q(() => !$('bar').shadowRoot.querySelector('.ask').hidden && !G.bar));
  await tap('.ask button'); check('never mind', await q(() => $('bar').shadowRoot.querySelector('.ask').hidden && !G.bar));
  await tap('.row button'); await tap('.grid button'); await q(() => { window.next = 5; }); await tap('.ask button', 1); await wait(500); await shot('rolling');
  check('kept before the die lands', await q(() => (lsGet('ssg-round-woodbine').bar || {}).hot_dog === 5)); await wait(1600); await shot('good'); check('good roll told', /Fueled up/.test(await q(() => window.say())), await q(() => window.say()));
  await tap('.row button'); await tap('.grid button'); await wait(200); check('one Choker a round', await q(() => G.bar.hot_dog === 5 && $('bar').shadowRoot.querySelector('.ask').hidden));
  await q(() => { window.next = 2; }); await tap('.row button'); await tap('.grid button', 1); await tap('.ask button', 1); await wait(2100); await shot('bad'); check('bad beer told', /One too many/.test(await q(() => window.say())), await q(() => window.say()));
  await tap('.row button'); await tap('.grid button', 2); await wait(200); await shot('whiskey'); check('the whiskey warns harder', /bad idea/.test(await q(() => $('bar').shadowRoot.querySelector('.ask').textContent)) && await q(() => !G.bar.whiskey)); await tap('.ask button');
  await tap('.exit'); await wait(1500); check('on the 10th tee, bar gone', await q(() => G.hole === 9 && !BAR.h && !BAR.club && !$('done').classList.contains('on')));
  check('5 % longer', await q(() => near(full(), c0, 1.05)), await q(() => [c0[0], CLUBS[0].carry].map(v => +v.toFixed(2)))); check('dot wobblier', await q(() => barSum('w')) === .25);
  await q(() => { beginHole(); G.snapCam = true; }); await wait(2500); await shot('tag'); check('the tag', /\+5% distance · 3 holes[^]*Wobblier · 3 holes/.test(await q(() => $('barTag').textContent)), await q(() => $('barTag').innerText));
  // the real flight, not only the table: the same pure swing with and without
  const fly = await q(() => { const f = () => { const L = computeLaunch(0, { p: 1, Tb: .45, Td: .15 }, { h: 0, v: 0 }, S.TEE, 0, 1, true); return flatCarry(L.ballSpeed, L.launch, L.spin); }; const a = f(); barClubs(0); const b = f(); barClubs(); return a / b; }); check('the ball flies 5 % farther', Math.abs(fly - 1.05) < .002, fly);
  await q(() => { quitToMain(true); }); check('quit: clubs back to normal', await q(() => near(full(), c0, 1) && $('barTag').hidden)); await q(() => { titleOff(); resumeRound('woodbine'); });
  check('resumed: same rolls', await q(() => G.hole === 9 && G.bar.hot_dog === 5 && G.bar.beer === 2 && near(full(), c0, 1.05)));
  const holes = await q(() => { const r = []; for (let h = 9; h < 18; h++) { G.hole = h; barClubs(); r.push([barSum('d'), barSum('w'), near(full(), c0, 1)]); } return r; });
  check('holes 10 to 12 only', holes.every((r, i) => JSON.stringify(r) === JSON.stringify(i < 3 ? [.05, .25, false] : [0, 0, true])), holes);
  const mull = await q(() => { const t = (a, b, pp) => { G.bar = { p: pp }; if (a) G.bar.hot_dog = a; if (b) G.bar.beer = b; let n = 0; for (let h = 9; h < 18; h++) { G.hole = h; n += !!barNow('hot_dog') + !!barNow('beer'); } return [mullMax(0), mullMax(1), n]; };
    return [t(6, 0, 1), t(6, 6, 1), t(1, 0, 1), t(1, 1, 1), t(6, 1, 1), t(6, 0, 0), t(1, 1, 0), t(3, 4, 1)]; });
  check('mulligans, and six holes without PALS', JSON.stringify(mull) === '[[1,2,0],[1,3,0],[1,0,0],[1,0,0],[1,1,0],[1,1,6],[1,1,12],[1,1,6]]', mull);
  const whisky = await q(() => [1, 2, 3, 4, 5, 6].map(v => { G.bar = { p: 1, whiskey: v }; let n = 0; for (let h = 0; h < 18; h++) { G.hole = h; n += !!barNow('whiskey'); } G.hole = 9; barClubs(); return [+barSum('d').toFixed(2), barSum('w'), n, mullMax(1), near(full(), c0, 1 + barSum('d')), barOutcome('whiskey', v, 1)]; }));
  check('whiskey: two in six help, one is a blackout', whisky.map(w => w[5].good).join() === 'false,false,false,false,true,true' && JSON.stringify(whisky.map(w => w.slice(0, 5))) === '[[-0.1,0.5,6,1,true],[0,0.5,3,1,true],[0,0.5,3,1,true],[0,0.5,3,1,true],[0,-0.25,3,1,true],[0.05,-0.25,3,1,true]]', whisky.map(w => w[5].title + ' ' + w[5].text));
  const worst = await q(() => { G.bar = { p: 0, hot_dog: 1, beer: 1, whiskey: 1 }; G.hole = 9; barClubs(); barTag(); return [barSum('d'), barSum('w'), near(full(), c0, .85), $('barTag').textContent]; }); check('the worst of all three add up', Math.abs(worst[0] + .15) < 1e-9 && worst[1] === .75 && worst[2], worst);
  check('practice is never touched', await q(() => { G.hole = 9; G.bar = { p: 1, hot_dog: 5 }; G.practice = true; barClubs(); const ok = near(full(), c0, 1); G.practice = false; return ok; }));
  const sent = await q(async () => { let e = null; const s0 = submitRound, r0 = recCheck; submitRound = x => { e = x; }; recCheck = () => {}; G.bar = { p: 1, hot_dog: 6, beer: 3, whiskey: 2 }; G.mull = [1, 2]; G.submitted = false; G.scores = HOLE_DEFS.map(d => d.par); finishRound(); submitRound = s0; recCheck = r0;
    pidSign = async o => o; PID.key = PID.key || {}; PID.reg = { pid: 'P001', name: 'Test' }; const m = await signRound(e); return [m.v, m.mu, m.bar]; });
  check('signed with the round', JSON.stringify(sent) === '[3,3,[6,3,2]]', sent);
  // from the title screen nothing rolls: the Choker, the beer and the whiskey are served like the rest
  await q(() => { quitToMain(false); window.next = 0; }); await wait(500); await q(() => barOpen()); await wait(1200);
  const n0 = await q(() => { TAB.last = {}; return TAB.n.slice(0, 3); });
  await q(() => { window.tosses = 0; const o = barRoll; barRoll = id => { tosses++; return o(id); }; }); const plain = [];
  for (const i of [0, 1, 2]) { await tap('.row button'); await tap('.grid button', i); await wait(500); plain.push(await q(() => { const s = $('bar').shadowRoot; return [s.querySelector('.ask').hidden, !s.querySelector('.out'), s.querySelectorAll('.grid button').length]; })); }
  check('no dice from the title screen, no warning, no round touched', plain.every(r => r[0] && r[1]) && await q(() => !tosses && !G.bar && !lsGet('ssg-round-woodbine')), plain);
  const n1 = await q(() => TAB.n.slice(0, 3)); check('but all three count on the profile', n1.every((v, i) => v === n0[i] + 1), [n0, n1]); await tap('.exit');
  const odds = await q(() => { const n = [0, 0, 0, 0, 0, 0, 0]; BAR.turn = false; for (let i = 0; i < 60000; i++) n[barRoll('beer')]++; return n; }); check('a fair die', odds[0] === 0 && odds.slice(1).every(v => Math.abs(v - 10000) < 450), odds);
  const y = fs.readFileSync(path.join(__dirname, '../../.github/workflows/leaderboard.yml'), 'utf8'), a = y.indexOf('if (r.bar != null'), code = y.slice(a, y.indexOf("is not valid.');", y.indexOf('r.mu != null', a)) + 16);
  const wf = r => new Function('r', 'int', 'finish', 'issue', code + '; return true;')(Object.assign({ course: 'woodbine' }, r), Number.isInteger, () => false);
  const good = [{}, { mu: 2 }, { bar: [5, 0] }, { bar: [6, 0], mu: 3 }, { bar: [6, 6], mu: 4 }, { bar: [0, 0, 1] }, { bar: [6, 6, 6], mu: 4 }].map(wf), refuse = [{ mu: 3 }, { bar: [0, 0, 6], mu: 3 }, { bar: [1, 1, 1, 1] }, { bar: [0, 0] }, { bar: [7, 1] }, { bar: [5] }, { bar: 'x' }, { bar: [5, 5], mu: 3 }, { course: 'augusta', bar: [5, 0] }].map(wf);
  check('workflow takes real rolls, refuses others', good.every(Boolean) && !refuse.some(Boolean), [good, refuse]);
  check('page errors', !errors.length, errors.slice(0, 5)); await browser.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
