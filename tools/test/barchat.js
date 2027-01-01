// barchat.js [outdir]: friends in the bar, live (bar/net.js). Two whole games and seven light pages (the real bar.js and net.js on a bare page) share two
// pretend message servers, run here: one that keeps nothing for a newcomer and one that does, like the real ones. Nothing leaves this machine.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const BASE = 'http://localhost:8765/', out = process.argv[2];
const pages = [], links = new Map(), kept = new Map(), wait = ms => new Promise(z => setTimeout(z, ms));
let roster = [], down = false, bad = 0;
const check = (w, ok, x) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', w, x === undefined ? '' : JSON.stringify(x)); };
const push = (l, t, v) => { l.p.evaluate(a => window.mqIn(...a), [l.id, t, v]).catch(() => {}); };
function pub(from, t, v, retain) {   // (server 1 keeps, server 0 does not)
  if (from.url && retain) { if (v) kept.set(t, v); else kept.delete(t); }
  for (const l of links.values()) if (l.url === from.url && l.on) push(l, t, v);
}
const cut = id => { const l = links.get(id); if (!l) return; links.delete(id); if (l.will) pub(l, l.will, '', true); };
async function wire(p) {
  await p.exposeFunction('mqOut', (op, id, ...a) => {
    if (down && op === 'open') return false;
    if (op === 'open') { links.set(id, { p, id, url: a[0], will: a[1], on: false }); return true; }
    const l = links.get(id); if (!l) return false;
    if (op === 'sub') { l.on = true; if (l.url) for (const [t, v] of kept) push(l, t, v); }
    if (op === 'pub') pub(l, a[0], a[1], a[2]);
    if (op === 'end') links.delete(id);
    return true;
  });
  await p.addInitScript(() => {
    const all = new Map(); let n = 0;
    window.mqIn = (id, t, v) => { const c = all.get(id); if (c) c.fire('message', t, new TextEncoder().encode(v)); };
    window.mqtt = { connect(url, o) {
      const id = Math.random().toString(36).slice(2), h = {}, k = n++ % 2, c = { connected: false, on(e, f) { (h[e] = h[e] || []).push(f); return c; }, fire(e, ...a) { (h[e] || []).forEach(f => f(...a)); },
        subscribe(t, f) { mqOut('sub', id).then(() => f && f(null)); }, publish(t, v, q, f) { mqOut('pub', id, t, String(v), !!(q && q.retain)).then(() => f && f()); },
        end() { c.connected = false; all.delete(id); mqOut('end', id); } };
      all.set(id, c); mqOut('open', id, k, o.will && o.will.topic).then(ok => { if (ok && all.has(id)) { c.connected = true; c.fire('connect'); } else c.fire('offline'); }); return c;
    } };
  });
  p.on('close', () => { for (const [id, l] of links) if (l.p === p) cut(id); });
}
const STUB = `<!doctype html><body><script>
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const PID = {}, GH_REPO = 'x/y', MP_BROKERS = ['a', 'b'], mpLib = async () => window.mqtt, b64 = u => btoa(String.fromCharCode(...u)), cleanName = s => String(s).slice(0, 14);
  async function pidSign(o) { const msg = JSON.stringify(o), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, PID.key, new TextEncoder().encode(msg)); return { msg, sig: b64(new Uint8Array(sig)), key: PID.pub }; }
  async function pidInit() { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']); PID.key = k.privateKey; PID.pub = b64(new Uint8Array(await crypto.subtle.exportKey('spki', k.publicKey))); PID.fp = PID.pub.slice(40, 60); }
  const BAR = {}; function barOpen() { const el = document.createElement('div'); el.id = 'bar'; el.style.cssText = 'position:fixed;inset:0'; document.body.append(el); BAR.net = barNet();
    BAR.h = GalenaBar.mount(el, { assetBase: 'bar/', room: BAR.net.room, chat: BAR.net.chat, order: async () => ({ ok: true }) }); }
</script><script src="bar/bar.js"></script><script src="bar/net.js"></script>`;
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), errors = [];
  const add = async game => {
    const c = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }), p = await c.newPage(), i = pages.length;
    p.on('pageerror', e => errors.push(i + ': ' + e.message));
    await p.route('**/*', r => {
      const u = r.request().url(); if (/\/players\.json/.test(u)) return r.fulfill({ json: roster, headers: { 'access-control-allow-origin': '*' } });
      if (u === BASE + 'stub.html') return r.fulfill({ contentType: 'text/html', body: STUB }); return u.startsWith(BASE) ? r.continue() : r.abort();
    });
    await wire(p); await p.goto(BASE + (game ? 'index.html' : 'stub.html')); pages.push(p); return p;
  };
  const games = await Promise.all([add(true), add(true)]), light = await Promise.all(Array.from({ length: 7 }, () => add(false))), P = [...games, ...light]; await wait(3000);
  const pubs = await Promise.all(P.map(p => p.evaluate(async () => { await pidInit(); return PID.pub; })));
  roster = pubs.map((k, i) => ({ id: 'P' + String(i + 1).padStart(3, '0'), name: ['Kalle', 'Andy', 'Bo', 'Cal', 'Dan', 'Ed', 'Fred', 'Gus', 'Hank'][i], keys: [{ k }], admin: i === 0 }));
  const enter = i => P[i].evaluate(r => { PID.reg = { pid: r.id, name: r.name, admin: true }; lsSet('ssg-bar', { seat: 5 }); if (window.barDoor) barDoor(); return barOpen(); }, roster[i]);
  const until = async (i, f, a) => { for (let n = 0; n < 50; n++) { if (await P[i].evaluate(f, a).catch(() => false)) return true; await wait(100); } return false; };
  const names = i => P[i].evaluate(() => [...BAR.h && document.getElementById('bar').shadowRoot.querySelectorAll('.tag')].map(t => t.textContent).sort().join());
  const talk = i => P[i].evaluate(() => BAR.net.chat.history().map(m => m.name + ': ' + m.text)), say = (i, t) => P[i].evaluate(x => BAR.net.chat.send(x), t);
  const shot = (i, n) => (out ? P[i].screenshot({ path: path.join(out, `chat_${n}.png`), timeout: 60000 }) : null);
  const has = t => BAR.net.chat.history().some(m => m.text === t), crowd = n => BAR.net.room.list().length === n;
  if (out) fs.mkdirSync(out, { recursive: true });

  await enter(0); await until(0, () => BAR.net.chat.status() === 'online'); await enter(1);
  check('each sees the other', await until(0, crowd, 2) && await until(1, crowd, 2)); await wait(400);
  check('same names on both phones', await names(0) === 'Andy,Kalle' && await names(1) === 'Andy,Kalle', [await names(0), await names(1)]);
  const seats = i => P[i].evaluate(() => BAR.net.room.list().map(p => p.name + p.seat).sort().join()); await until(0, () => new Set(BAR.net.room.list().map(p => p.seat)).size === 2);
  check('one stool each', await seats(0) === await seats(1) && new Set((await seats(0)).match(/\d/g)).size === 2, await seats(0));
  // through the page itself: open the chat, type, send; the friend gets a bubble and a count
  await P[1].locator('#bar .row button').nth(2).tap(); await P[1].locator('#bar input').fill('Who three-putted 7?'); await P[1].locator('#bar .write button').tap();
  check('a message arrives', await until(0, has, 'Who three-putted 7?')); await wait(300);
  check('as a bubble and a count', await P[0].evaluate(() => { const r = $('bar').shadowRoot; return /three-putted/.test((r.querySelector('.bub') || {}).textContent) && r.querySelector('.new').textContent === '1' && !r.querySelector('.new').hidden; })); await shot(0, 'bubble');
  await P[0].locator('#bar .row button').nth(2).tap(); await P[0].locator('#bar .quick button').nth(1).tap(); check('a quick line arrives', await until(1, has, 'Nice shot')); await wait(300); await shot(0, 'open');
  check('chat inside the screen, over the floor', await P[0].evaluate(() => { const r = $('bar').shadowRoot.querySelector('.chat').getBoundingClientRect(); return r.top > 420 && r.bottom < 852 && r.left >= 0 && r.right <= 393; }));
  await P[0].setViewportSize({ width: 393, height: 660 }); await wait(400); await shot(0, 'safari');
  check('chat fits inside Safari', await P[0].evaluate(() => { const r = $('bar').shadowRoot.querySelector('.chat').getBoundingClientRect(); const w = $('bar').shadowRoot.querySelector('.write').getBoundingClientRect(); return r.top > 50 && r.bottom < 660 && w.bottom < r.bottom - 4; })); await P[0].setViewportSize({ width: 393, height: 852 });
  // the phone's keyboard, as iOS reports it: the page keeps its size, only the visible part shrinks
  const key = h => P[0].evaluate(v => { if (v) Object.defineProperty(visualViewport, 'height', { get: () => v, configurable: true }); else delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); }, h);
  await key(470); await wait(200); await shot(0, 'keys'); check('chat stands on the keyboard', await P[0].evaluate(() => {
    const s = $('bar').shadowRoot, r = s.querySelector('.chat').getBoundingClientRect(), i = s.querySelector('input').getBoundingClientRect(); return r.bottom <= 470 && r.top > 60 && i.bottom < 470 && s.querySelector('.log').clientHeight > 50; }));
  await key(0); await P[1].locator('#bar .top button').tap(); const heard = P[0].evaluate(() => new Promise(z => { BAR.net.room.onEvent(e => z(e.type)); setTimeout(() => z('none'), 5000); }));
  await wait(200); await P[1].locator('#bar .row button').nth(1).tap(); check('cheers seen', await heard === 'cheers', await heard);
  // a newcomer, with both who spoke: the chat so far; then one who spoke leaves and the last copy comes from the friends
  await enter(2); check('a newcomer gets the chat', await until(2, has, 'Who three-putted 7?') && await until(2, has, 'Nice shot'), await talk(2));
  for (const i of [3, 4]) await enter(i); await wait(700); check('Debra comes in with the fourth', await P[0].evaluate(() => BAR.net.room.list().length) === 5);
  for (const i of [5, 6, 7, 8]) await enter(i);
  check('nine in the bar, all see nine', (await Promise.all(P.map((p, i) => until(i, crowd, 9)))).every(Boolean)); await wait(1200);
  const nine = await Promise.all(P.map((p, i) => names(i)));
  check('eight seated, the same eight everywhere', new Set(nine).size === 1 && nine[0].split(',').length === 8, [...new Set(nine)]);
  await P[0].locator('#bar .top button').tap(); await say(4, 'My handicap is a secret'); await say(7, 'Next round is on Andy'); await wait(700); await shot(0, 'full');
  check('bubbles do not cover each other', await P[0].evaluate(() => { const b = [...$('bar').shadowRoot.querySelectorAll('.bub')].map(e => e.getBoundingClientRect());
    return b.length > 1 && !b.some((p, i) => b.some((q, j) => j > i && p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top)); }));
  // what must not get through: an unknown key, someone else's name, a changed text
  const before = (await talk(0)).length;
  const bogus = await P[3].evaluate(async () => {
    const k = PID.key, ev = [], mk = async (o, key) => { PID.key = key; const e = await pidSign(Object.assign({ v: 1, t: 'c', dev: 'P001_zz', at: Date.now(), id: Math.random().toString(36).slice(2, 8) }, o)); PID.key = k; return { m: e.msg, s: e.sig }; };
    const other = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])).privateKey;
    ev.push(await mk({ pid: 'P001', text: 'forged' }, other), await mk({ pid: 'P001', text: 'wrong name' }, k), await mk({ pid: 'P099', text: 'unknown' }, k)); const t = await mk({ pid: 'P004', text: 'real' }, k); t.m = t.m.replace('real', 'fake'); ev.push(t); return JSON.stringify(ev);
  });
  for (const u of [0, 1]) { pub({ url: u }, 'galena/bar1/c/P001_zz', bogus, false); pub({ url: u }, 'galena/bar1/c/junk', '{"a":', false); pub({ url: u }, 'galena/bar1/p/junk', '[1]', false); } await wait(800);
  check('nothing forged gets through', (await talk(0)).length === before && (await talk(1)).length === before, (await talk(0)).slice(before));
  const html = '<img src=x onerror=window.pwned=1>'; await say(5, html); await until(0, has, html); await P[0].locator('#bar .row button').nth(2).tap(); await wait(300);
  check('markup stays text', await P[0].evaluate(() => !window.pwned && !$('bar').shadowRoot.querySelector('.log img, .bub img')));
  // the admin takes one back and mutes; a player who is not the admin cannot
  const idOf = (i, t) => P[i].evaluate(x => BAR.net.chat.history().find(m => m.text === x).id, t);
  await P[3].evaluate(id => BAR.net.chat.remove(id), await idOf(3, 'Nice shot')); await wait(500); check('others cannot delete mine', (await talk(0)).includes('Kalle: Nice shot'));
  await P[0].evaluate(id => BAR.net.chat.remove(id), await idOf(0, html)); check('the admin deletes, for everyone', await until(8, t => !BAR.net.chat.history().some(m => m.text === t), html));
  await P[0].evaluate(() => BAR.net.chat.mute('P005', true)); await until(4, () => BAR.net.chat.muted.includes('P005')); check('muted: cannot send, and gone', (await say(4, 'hey')).error === 'muted' && !(await talk(1)).some(t => /^Dan/.test(t)), await talk(1));
  check('only the admin mutes', (await P[3].evaluate(() => BAR.net.chat.mute('P001', true))).ok === false); await P[0].evaluate(() => BAR.net.chat.mute('P005', false)); check('unmuted again', await until(1, has, 'My handicap is a secret'));
  // one server lost: still in the room; both servers forget everything: the chat is still there from the phones
  for (const [id, l] of [...links]) if (l.p === P[1] && l.url === 0) cut(id); await wait(500); check('one server lost: still here', await P[0].evaluate(() => BAR.net.room.list().some(p => p.name === 'Andy')));
  // the servers forgot, the one who wrote it is gone, and the newcomer has nothing of his own: the chat comes from a friend's phone
  await P[7].evaluate(() => { BAR.net.stop(); }); await P[8].evaluate(() => { BAR.net.stop(); BAR.h.unmount(); document.getElementById('bar').remove(); localStorage.clear(); }); await until(0, crowd, 7); kept.clear();
  await enter(8); check('a friend hands a newcomer the chat', await until(8, has, 'Next round is on Andy')); await until(0, crowd, 8);
  await P[8].context().close(); check('a phone that vanishes leaves', await until(0, crowd, 7));
  kept.clear(); await P[1].evaluate(() => { barClose(); }); check('leaving empties the stool', await until(0, crowd, 6)); await enter(1); check('back in: the chat is kept', await until(1, has, 'Next round is on Andy') && await until(1, crowd, 7), (await talk(1)).length);
  // no connection at all: said so, and nothing pretends to be sent
  down = true; await P[2].evaluate(() => { BAR.net.stop(); BAR.h.unmount(); document.getElementById('bar').remove(); barOpen(); }); await wait(800);
  const off = await say(2, 'hello?'); check('offline is said', off.error === 'offline' && !(await talk(2)).includes('Bo: hello?'), off);
  check('offline keeps the old chat', (await talk(2)).length > 0);
  check('page errors', !errors.length, errors.slice(0, 5)); await browser.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
