// barnet.js: for barchat.js and bargames.js: two pretend message servers (one that keeps nothing for a newcomer and one that does, like the real ones), the page
// of a light phone (the real bar.js, games.js and net.js on a bare page) and its stand-ins for the game. Nothing leaves this machine.
const links = new Map(), kept = new Map(), net = { down: false };
const push = (l, t, v) => { l.p.evaluate(a => window.mqIn(...a), [l.id, t, v]).catch(() => {}); };
function pub(from, t, v, retain) {   // (server 1 keeps, server 0 does not)
  if (from.url && retain) { if (v) kept.set(t, v); else kept.delete(t); }
  if (net.hear) net.hear(t, v); if (net.lose && /\/g\//.test(t) && Math.random() < net.lose) return;   // (only the games' messages get lost)
  for (const l of links.values()) if (l.url === from.url && l.on) push(l, t, v);
}
const cut = id => { const l = links.get(id); if (!l) return; links.delete(id); if (l.will) pub(l, l.will, '', true); };
async function wire(p) {
  await p.exposeFunction('mqOut', (op, id, ...a) => {
    if (net.down && op === 'open') return false;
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
const STUB = `<!doctype html><meta charset="utf-8"><body><script>
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const PID = {}, GH_REPO = 'x/y', MP_BROKERS = ['a', 'b'], mpLib = async () => window.mqtt, b64 = u => btoa(String.fromCharCode(...u)), cleanName = s => String(s).slice(0, 14);
  async function pidSign(o) { const msg = JSON.stringify(o), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, PID.key, new TextEncoder().encode(msg)); return { msg, sig: b64(new Uint8Array(sig)), key: PID.pub }; }
  async function pidInit() { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']); PID.key = k.privateKey; PID.pub = b64(new Uint8Array(await crypto.subtle.exportKey('spki', k.publicKey))); PID.fp = PID.pub.slice(40, 60); }
  const BAR = {}; function barOpen() { const el = document.createElement('div'); el.id = 'bar'; el.style.cssText = 'position:fixed;inset:0'; document.body.append(el); BAR.net = barNet();
    BAR.h = GalenaBar.mount(el, { assetBase: 'bar/', room: BAR.net.room, chat: BAR.net.chat, games: { net: BAR.net.games, load: () => lsGet('ssg-bargames', null), save: o => lsSet('ssg-bargames', o) }, buy() {}, treated() {}, player: { id: PID.reg.pid, name: PID.reg.name }, order: async () => ({ ok: true }) }); }
</script><script src="bar/lines.js"></script><script src="bar/games.js"></script><script src="bar/tv.js"></script><script src="bar/bar.js"></script><script src="bar/net.js"></script>`;
module.exports = { links, kept, net, pub, cut, wire, STUB };
