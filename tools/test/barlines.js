// barlines.js: what the bartenders say (bar/lines.js, speak in bar.js): every line well formed and short enough for the card, item and turn lines used, what
// they know said only to that player, and nothing repeated before the rest has been heard, over several visits.
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const out = process.argv[2], b = await chromium.launch({ args: ['--no-sandbox'] }), p = await b.newPage({ viewport: { width: 390, height: 660 } }), errors = []; p.on('pageerror', e => errors.push(e.message));
  let bad = 0; const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
  await p.goto('http://localhost:8765/bar/').catch(() => {}); await p.setContent('<base href="http://localhost:8765/"><body style="margin:0"><style>@font-face{font-family:Barlow;font-weight:500;src:url(fonts/barlow-latin-500.woff2)}@font-face{font-family:Barlow;font-weight:600 700;src:url(fonts/barlow-latin-600.woff2)}@font-face{font-family:Oswald;font-weight:400 700;src:url(fonts/oswald-latin.woff2)}</style><div id=e style="position:fixed;inset:0"></div>');
  for (const f of ['tv', 'lines', 'bar']) await p.addScriptTag({ url: `bar/${f}.js` });
  await p.evaluate(() => {
    window.kept = null; window.enter = (o = {}) => { if (window.h) h.unmount(); const L = [{ id: 'me', name: 'Smokey', seat: 5, plate: '', since: 0 }, ...[1, 2, 3].map(i => ({ id: 'p' + i, pid: 'P' + i, name: 'P' + i, seat: i - 1, plate: '', since: i }))];
      window.h = GalenaBar.mount(document.getElementById('e'), { assetBase: 'bar/', player: { id: o.pid || '', name: 'Smokey' }, context: o.c || { where: 'before' }, load: () => kept, save: v => { kept = JSON.parse(JSON.stringify(v)); }, room: { me: 'me', list: () => L, update() {}, send() {}, onEvent: () => () => {}, subscribe: () => () => {} }, order: async () => ({ ok: true }) });
      window.sh = document.getElementById('e').shadowRoot; return new Promise(z => setTimeout(z, 350)); };
    window.said = () => sh.querySelector('.say b').textContent + ': ' + sh.querySelector('.say p').textContent;
    window.talk = x => { const r = sh.querySelector('canvas').getBoundingClientRect(), k = r.width / 272; sh.querySelector('.scene').dispatchEvent(new MouseEvent('click', { clientX: r.left + x * k, clientY: r.top + 165 * k })); return said(); };
  });
  const form = await p.evaluate(() => { const F = { rachel: 'happy laugh calm shock wink think', debra: 'happy laugh grump eyeroll think chat' }, bad = [], all = new Set(); let n = 0;
    const one = (w, q) => { const k = q.indexOf('|'), t = q.slice(k + 1); n++; if (!F[w].split(' ').includes(q.slice(0, k)) || t.length > 118 || all.has(t) || /\{(?!name\}|front\})/.test(t)) bad.push(q); all.add(t); };
    const { people, ...said } = BarLines; for (const w in said) for (const k in said[w]) said[w][k].forEach(q => one(w, q)); for (const id in people) for (const w in people[id]) people[id][w].forEach(q => one(w, q)); return [n, bad]; });
  check('every line: a known face, short, once', form[0] > 250 && !form[1].length, form);
  // two hundred chats over ten visits, as a player they know
  const run = await p.evaluate(async () => { const now = performance.now.bind(performance); let skew = 0; performance.now = () => now() + skew; const seen = [], ow = BarLines.people.P004, mine = [...ow.rachel, ...ow.debra].map(q => q.split('|')[1].replace('{name}', 'Smokey')); let gap = 999;
    for (let v = 0; v < 10; v++) { await enter({ pid: 'P004' }); seen.push(said()); for (let i = 0; i < 20; i++) { skew += 9000; const t = talk(i % 2 ? 131 : 88); const k = seen.lastIndexOf(t); if (k >= 0) gap = Math.min(gap, seen.length - k); seen.push(t); } }
    const o = seen.filter(t => mine.some(m => t.endsWith(m))).length; return { different: new Set(seen).size, gap, own: o, all: seen.length, kept: kept.heard.length, seat: kept.seat }; });
  check('two hundred chats: varied, no quick repeats, what they know now and then', run.different > 50 && run.gap >= 4 && run.own >= 4 && run.own < 50, run);
  const other = await p.evaluate(async () => { kept = null; const s = new Set(); for (let v = 0; v < 12; v++) { await enter({ pid: 'P099' }); for (let i = 0; i < 6; i++) s.add(talk(i % 2 ? 131 : 88)); } const all = Object.values(BarLines.people).flatMap(o => [...o.rachel, ...o.debra]).map(q => q.split('|')[1].replace('{name}', 'Smokey')); return [...s].filter(t => all.some(a => t.endsWith(a))); });
  check('a player\'s own lines go to nobody else', !other.length, other);
  const turn = await p.evaluate(async () => { const s = []; for (let v = 0; v < 12; v++) { await enter({ c: { where: 'turn', front: '5 under', mood: 'turnGood' } }); s.push(said()); } return s; });
  check('the front nine comes up', turn.some(t => /5 under/.test(t)) && !turn.some(t => /[{}]/.test(t)), turn.filter(t => /5 under/.test(t)).length);
  const beer = await p.evaluate(async () => { kept = null; await enter(); const s = [], b = [...BarLines.rachel.order_beer, ...BarLines.debra.order_beer].map(q => q.split('|')[1]); for (let i = 0; i < 3; i++) { await enter(); sh.querySelectorAll('.row button')[0].click(); sh.querySelectorAll('.grid button')[1].click(); await new Promise(z => setTimeout(z, 60)); const d = sh.querySelector('.ask'); if (!d.hidden) d.querySelectorAll('button')[1].click(); await new Promise(z => setTimeout(z, 60)); s.push(said()); } return s.concat('|', s.filter(t => b.some(q => t.endsWith(q)))); });
  check('an order gets an answer', beer.indexOf('|') === 3, beer);
  // the longest line of all on the smallest phone, in Safari: the card stays below the stools (their feet are at about 385)
  const tall = await p.evaluate(async () => { await enter(); await document.fonts.ready; const P = sh.querySelector('.say p'), { people, ...said_ } = BarLines, L = Object.values(said_).flatMap(o => Object.values(o).flat()).concat(Object.values(people).flatMap(o => [...o.rachel, ...o.debra])).map(q => q.slice(q.indexOf('|') + 1).replace('{name}', 'Mustache').replace('{front}', '12 under')); let m = 0, w = '';
    for (const t of L) { P.textContent = t; const h = sh.querySelector('.say').offsetHeight; if (h > m) { m = h; w = t; } } P.textContent = w; return [m, Math.round(sh.querySelector('.say').getBoundingClientRect().top), w]; });
  check('the longest line fits', tall[1] > 390, tall); if (out) await p.screenshot({ path: path.join(out, 'lines_long.png') });
  const poke = await p.evaluate(async () => { await enter(); let t; for (let i = 0; i < 4; i++) t = talk(131); return BarLines.rachel.poke.some(q => t.endsWith(q.split('|')[1])); }); check('tapped again and again: she minds', poke);
  check('page errors', !errors.length, errors); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
