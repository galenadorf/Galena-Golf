// bargames.js [outdir]: the bar's games between phones (bar/games.js over bar/net.js): four light phones on two pretend servers that lose one message in five. A
// table of liar's dice, bags, darts and ponies opened, joined, watched and played to the end; hidden dice never sent before the call; somebody walks out; the host goes;
// peanuts, bests and words reach the others.
const { chromium } = require('playwright'), path = require('path'), { links, net, wire, STUB } = require('./barnet.js');
const BASE = 'http://localhost:8765/', out = process.argv[2], wait = ms => new Promise(z => setTimeout(z, ms)); let roster = [], bad = 0;
const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] }), errors = [], P = [], sent = [];
  for (let i = 0; i < 4; i++) {
    const c = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errors.push(i + ': ' + e.message));
    await p.route('**/*', r => { const u = r.request().url(); if (/\/players\.json/.test(u)) return r.fulfill({ json: roster, headers: { 'access-control-allow-origin': '*' } }); if (u === BASE + 'stub.html') return r.fulfill({ contentType: 'text/html', body: STUB.replace('<body>', '<head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>') }); return u.startsWith(BASE) ? r.continue() : r.abort(); });
    net.hear = (t, v) => { if (/\/g\//.test(t)) sent.push(v); }; await wire(p); await p.goto(BASE + 'stub.html'); P.push(p);
  }
  const pubs = await Promise.all(P.map(p => p.evaluate(async () => { await pidInit(); return PID.pub; }))), names = ['Calvin', 'Wilson', 'Smokey', 'JJ']; roster = pubs.map((k, i) => ({ id: 'P00' + (i + 1), name: names[i], keys: [{ k }], admin: i === 0 }));
  const on = (i, f, a) => P[i].evaluate(f, a), until = async (i, f, a, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await on(i, f, a).catch(() => false)) return true; await wait(80); } return false; };
  await Promise.all(P.map((p, i) => on(i, r => { PID.reg = { pid: r.id, name: r.name }; lsSet('ssg-bar', { seat: 5 }); barOpen(); window.sh = document.getElementById('bar').shadowRoot; }, roster[i])));
  for (let i = 0; i < 4; i++) await until(i, () => BAR.net.room.list().length === 4 && BAR.h.games()); await Promise.all(P.map((p, i) => on(i, () => { window.g = BAR.h.games(); window.press = t => { const q = [...sh.querySelectorAll('.play button')].find(x => x.textContent.startsWith(t) && !x.disabled); if (q) q.click(); return !!q; }; [...sh.querySelectorAll('.row button')].find(q => /Games/.test(q.textContent)).click(); })));
  net.lose = .2; const shot = (i, n) => (out ? P[i].screenshot({ path: path.join(out, `games_${n}.png`) }) : null);

  await on(0, () => g.go('liar')); check('a table is seen by the others', await until(1, () => /Calvin’s Liar’s dice: sit down/.test(sh.querySelector('.play').textContent)) && await until(2, () => !!sh.querySelector('.join'))); await shot(1, 'list');
  check('words over the head of who opened it', await until(1, () => [...sh.querySelectorAll('.bub')].some(e => /table open/.test(e.textContent))));
  await Promise.all([1, 2].map(i => on(i, () => sh.querySelector('.join').click()))); check('two sit down', await until(0, () => g.state.T.ps.length === 3)); await on(0, () => press('Add Debra')); await shot(0, 'lobby'); await on(0, () => press('Start'));
  check('bidding starts everywhere', (await Promise.all([0, 1, 2].map(i => until(i, () => g.state.T.s.st === 'bid')))).every(Boolean)); await until(3, () => /watch/.test(sh.querySelector('.play').textContent), 0, 14000); await on(3, () => press('Calvin')); check('a fourth watches', await until(3, () => g.state.T && g.state.T.s.st));
  const dice = await Promise.all([0, 1, 2].map(i => on(i, () => g.state.secret.d.join()))), before = sent.join('\n'); check('nobody\'s dice are in the air before a call', !dice.some(d => before.includes(`[${d}]`)) && before.length > 500, sent.length);
  let rounds = 0, seen = ''; const play = async ms => { const t = Date.now(); while (Date.now() - t < ms) { const r = await Promise.all([0, 1, 2].map(i => on(i, () => { const T = g.state.T; if (!T || T.ph === 'done') return 'done'; const q = [...sh.querySelectorAll('.play > .gf button')]; if (T.s.st === 'bid' && q.length === 2 && !g.state.pend) (T.s.b && T.s.b[0] >= 4 && !q[1].disabled ? q[1] : q[0].disabled ? q[1] : q[0]).click(); return T.s.r + T.s.st; }).catch(() => 'x'))); if (r[0] !== seen && /end/.test(r[0])) { rounds++; if (rounds === 1) await shot(1, 'called'); } seen = r[0]; if (r[0] === 'done') return true; if (rounds >= 2 && /bid/.test(r[0])) return 'two'; await wait(250); } return false; };
  const two = await play(45000); check('two rounds called and counted', two, [rounds, await on(0, () => [g.state.T.s.x, g.state.T.s.n])]); await wait(700); const at = await on(0, () => g.state.T.n), same = await Promise.all([0, 1, 3].map(i => until(i, n => g.state.T && g.state.T.n >= n, at))); check('the same table on every phone', same.every(Boolean));
  // (two sat down at once: which seat is the third phone's?)
  const seat = await on(2, () => g.state.T.ps.findIndex(p => p.id === BAR.net.room.me)); await on(2, () => { press('‹'); BAR.h.unmount(); BAR.net.stop(); }); check(`somebody walks out (seat ${seat}): the table goes on without them`, await until(0, i => g.state.T.s.x[i] === 3 && g.state.T.ph === 'play', seat), [seat, await on(0, () => [g.state.T.s.x, sh.querySelector('.gq').textContent])]);
  await on(0, () => { press('‹'); g.go('darts'); }); check('the host clears the table: the others are told', await until(1, () => !g.state.T && g.state.view === 'home'));

  // darts and bags to the end, both by the bartenders' own aim
  for (const game of ['darts', 'pony', 'bags']) {
    if (game !== 'darts') await on(0, x => { press('Done'); g.home(); g.go(x); }, game); await until(1, () => !!sh.querySelector('.join') && /sit down/.test(sh.querySelector('.join').textContent)); await on(1, () => sh.querySelector('.join').click()); await until(0, () => g.state.T.ps.length === 2); await on(0, () => press('Start'));
    const step = () => { const T = g.state.T, me = T && T.ps.findIndex(p => p.id === BAR.net.room.me); return [T && T.ph, T && T.t === me && !T.s.end]; }; let done = false; const t0 = Date.now();
    // (their fingers are barplay.js's business: here the table's own way in, short games)
    await on(0, x => { const T = g.state.T; if (x === 'darts') T.s.p = [60, 60]; else if (x === 'bags') T.s.p = [15, 15]; else T.s.p = BarGames.PEGS.map(v => v - 2); }, game);
    const had = await Promise.all([0, 1].map(i => on(i, () => g.state.save.nuts - (g.state.T.s.net || [0, 0])[g.state.T.ps.findIndex(p => p.id === BAR.net.room.me)])));
    while (Date.now() - t0 < 50000 && !done) { for (const i of [0, 1]) { const [ph, turn] = await on(i, step); if (ph === 'done') done = true; else if (turn) await on(i, () => { const { T, pend } = g.state; if (!pend) g.test(BarGames.BOT[T.g]({ ...T, ps: T.ps.map(() => ({ bot: 'debra' })) }, T.t, [])); }); } await wait(120); }
    check(game + ' played to the end between two phones, the same winner on both', done && await until(1, () => g.state.T.ph === 'done') && await on(0, () => g.state.T.w) === await on(1, () => g.state.T.w), await on(1, () => [g.state.T.w, g.state.T.s.p, sh.querySelector('.gq').textContent])); if (game === 'pony') { const paid = await Promise.all([0, 1].map(i => on(i, () => [g.state.save.nuts, g.state.T.s.net]))); check('ponies: what one paid the other won, and both pockets agree', paid[0][1].join() === paid[1][1].join() && paid[0][1][0] + paid[0][1][1] === 0 && paid.every((q, i) => (q[0] - had[i] - q[1][i]) % 20 === 0), [had, paid]); }
    await wait(1600); await shot(1, game); if (game !== 'bags') await on(1, () => { press('Done'); g.home(); });
  }
  const loser = await on(0, () => (g.state.T.w === 0 ? 1 : 0)); check('the loser can buy the winner a beer', await on(loser, () => press('Buy ')) && await until(1 - loser, () => BAR.net.room.list().find(p => p.id === BAR.net.room.me).plate === 'beer'));
  // chat from inside a game
  await on(0, () => { g.home(); g.go('putt'); const i = sh.querySelector('.gc input'); i.value = 'Who wants some?'; sh.querySelector('.gc form').requestSubmit(); }); check('a word typed in a game reaches the others\' games', await until(1, () => /Who wants some\?/.test(sh.querySelector('.gl').textContent)) && await until(1, () => [...sh.querySelectorAll('.bub')].some(e => /Who wants/.test(e.textContent)))); await wait(200); await shot(0, 'chat');
  // bests and peanuts
  await on(1, () => { Object.assign(g.state.save.rec, { pt: 7, cf: 12, jk: 41 }); g.go('juke'); sh.querySelector('.play .gb canvas').onpointerdown({}); }); net.lose = 0; await on(1, () => new Promise(z => setTimeout(z, 1300)).then(() => sh.querySelector('.play .gb canvas').onpointerdown({}))); await until(0, () => BAR.net.games.brags().some(q => q.r.pt === 7));
  await on(0, () => { g.home(); g.go('putt'); }); check('bests hang on everybody\'s wall', await on(0, () => /Wilson 7/.test(sh.querySelector('.wall.w').textContent)), await on(0, () => sh.querySelector('.wall.w').textContent)); await on(1, () => { BAR.h.unmount(); BAR.net.stop(); });
  check('and stay when he has left', await on(0, () => BAR.net.games.brags().some(q => q.name === 'Wilson' && q.r.jk >= 42)));
  await P[0].evaluate(() => { const b = BAR.net.games; for (const d of [{ s: { id: 'x', host: 'no', g: 'liar', ps: [] } }, { s: 5 }, { a: 7 }, { x: {} }, { say: 9 }]) b.send(d); }); await wait(400); check('page errors', !errors.length, errors.slice(0, 5)); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
