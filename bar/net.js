// net.js: who is in the bar, and its chat. Loaded with bar.js, in the game's own scope like the scenes/ files (PID, pidSign, mpLib, MP_BROKERS, cleanName,
// lsGet/lsSet); bar.js sees only the { room, chat } that barNet() returns.
//
// It runs over the public message servers of the live rooms (MP_BROKERS), both at once: friends cannot end up on different ones, and one that restarts or
// forgets (EMQX keeps nothing for a newcomer, HiveMQ does) loses nothing. Anyone can read or write there, so nothing is believed unless it is signed with
// a device key that players.json lists for the player it names: { m: the exact JSON text, s: its signature }. Topics, one per device, under BAR_T:
//   p/<dev> who is there, which stool, what is before them (kept, with a heartbeat; empty = gone)
//   c/<dev> that device's own last BAR_OWN messages, each signed by itself (kept)
//   x/<dev> messages taken back, and for an admin the muted players (kept)
//   e/<dev> moments: cheers, roll:<item>:<1-6>, buy:<item>:<dev, or * for everyone>, and 'hello' from a newcomer, which everyone answers by sending p, c and x again
//   g/<dev> the bar games (games.js): a table as its host has it, or a move for its host (not kept); b/<dev> that device's own bests at them (kept)
//   l/<dev> the whole chat as that device has it, for a newcomer, from whoever has been in the bar longest (not kept)
// barNet(true) only looks who is in there (the Players online list): it says nothing, and hears p/ alone.
// Every device also keeps the last BAR_KEEP messages itself (localStorage ssg-barlog), so the chat is there again after a server lost it.
const BAR_T = 'galena/bar2/', BAR_OWN = 50, BAR_KEEP = 100, BAR_TEXT = 200, BAR_BEAT = 25000, BAR_GONE = 70000;

function barNet(watch) {
  const pid = PID.reg.pid, dev = pid + '_' + PID.fp.replace(/[^A-Za-z0-9]/g, '').slice(0, 10), since = Date.now(), te = new TextEncoder(), td = new TextDecoder();
  const mine = { seat: -1, plate: '' }, peers = new Map(), msgs = new Map(), seen = new Map(), mods = new Map(), moments = new Set(), keys = new Map(), brags = new Map();
  const subs = { room: new Set(), event: new Set(), chat: new Set(), status: new Set(), game: new Set(), brag: new Set() };
  let roster = null, links = [], beat = 0, soon = 0, dead = false, leaving = null, lastSent = 0, xAt = 0;
  const tell = (k, ...a) => { for (const f of [...subs[k]]) try { f(...a); } catch (e) { console.warn(e); } };
  const on = k => f => { subs[k].add(f); return () => subs[k].delete(f); };
  const player = id => (roster || []).find(p => p && p.id === id), isMod = id => !!(player(id) || {}).admin;

  /* ---------- signatures ---------- */
  async function signer(k) {
    if (!keys.has(k)) keys.set(k, crypto.subtle.importKey('spki', Uint8Array.from(atob(k), c => c.charCodeAt(0)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).catch(() => null));
    return keys.get(k);
  }
  // the object in a signed envelope, or null: not from a key of the player it names
  function read(env) {
    if (!env || typeof env.m !== 'string' || typeof env.s !== 'string' || env.m.length > 6000 || env.s.length > 120) return Promise.resolve(null);
    const id = env.s + env.m;
    if (!seen.has(id)) {
      if (seen.size > 1500) seen.clear();
      seen.set(id, (async () => {
        try {
          const o = JSON.parse(env.m), p = player(o.pid); if (!p || o.v !== 1) return null;
          const sig = Uint8Array.from(atob(env.s), c => c.charCodeAt(0)), txt = te.encode(env.m);
          for (const q of p.keys) { const k = await signer(q.k); if (k && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sig, txt)) return o; }
        } catch (e) { /* not ours */ }
        return null;
      })());
    }
    return seen.get(id);
  }
  const sign = async o => { const e = await pidSign(Object.assign({ v: 1, pid }, o)); return { m: e.msg, s: e.sig }; };
  const nearNow = at => Math.abs(Date.now() - at) < 120000;

  /* ---------- the servers ---------- */
  const up = () => links.filter(c => c.connected);
  function send(kind, data, keep) {
    const s = data ? JSON.stringify(data) : ''; let n = 0;
    for (const c of up()) try { c.publish(BAR_T + kind + '/' + dev, s, { retain: !!keep }); n++; } catch (e) { /* the other one has it */ }
    return n;
  }
  const status = () => (up().length ? 'online' : links.length ? 'connecting' : 'offline');
  let said = ''; const tellStatus = () => { const s = status(); if (s !== said) { said = s; tell('status', s); } };
  async function here() { if (watch) return; const e = await sign({ t: 'p', dev, at: Date.now(), since, seat: mine.seat, plate: mine.plate }); if (!dead) send('p', e, true); }
  function ownLog() { return [...msgs.values()].filter(q => q.dev === dev && !gone(q)).sort((a, b) => a.at - b.at).slice(-BAR_OWN).map(q => q.env); }
  function all() { here(); const l = ownLog(); if (l.length) send('c', l, true); const x = mods.get(dev); if (x) send('x', x.env, true); const b = brags.get(dev); if (b) send('b', b.env, true); }
  // (40 messages a piece: a server may refuse a big one)
  function hand() {
    if ([...peers.values()].some(p => p.since < since)) return;
    const l = [...msgs.values()].filter(q => !gone(q)).sort((a, b) => a.at - b.at).slice(-BAR_KEEP).map(q => q.env); for (let i = 0; i < l.length; i += 40) send('l', l.slice(i, i + 40));
  }
  async function moment(type) { const id = Math.random().toString(36).slice(2, 12); moments.add(id); send('e', await sign({ t: 'e', dev, at: Date.now(), id, type })); }
  async function start() {
    let r = null;
    try {
      const q = await fetch(`https://raw.githubusercontent.com/${GH_REPO}/main/players.json?t=${Math.floor(Date.now() / 30000)}`, { cache: 'no-store' });
      if (q.ok) { r = await q.json(); lsSet('ssg-roster', r); }
    } catch (e) { /* offline: the last one */ }
    r = r || lsGet('ssg-roster', null); if (dead) return;
    if (!Array.isArray(r)) { setTimeout(() => { if (!dead) start(); }, 15000); return; }
    roster = r.filter(p => p && typeof p.id === 'string' && Array.isArray(p.keys)); seen.clear(); if (watch) { connect(); return; }
    const saved = lsGet('ssg-barlog', []), taken = lsGet('ssg-barmods', []);   // (what was taken back, and the muted: kept like the chat itself)
    for (const env of Array.isArray(taken) ? taken.slice(-40) : []) { const o = await read(env); if (o && o.t === 'x' && typeof o.dev === 'string') takeMods(o.dev, env, o); }
    for (const env of lsGet('ssg-barbest', []) || []) { const o = await read(env); if (o && o.t === 'b' && typeof o.dev === 'string') takeBrag(o.dev, env, o); }
    await takeLog(Array.isArray(saved) ? saved.slice(-BAR_KEEP) : []);
    connect();
  }
  async function connect() {
    if (dead || links.length || document.hidden || !roster) return;
    let lib; try { lib = await mpLib(); } catch (e) { setTimeout(connect, 15000); return; }
    if (dead || links.length || document.hidden) return;
    links = MP_BROKERS.map(url => {
      const c = lib.connect(url, { clientId: 'gbar_' + Math.random().toString(36).slice(2, 12), clean: true, keepalive: 60, reconnectPeriod: 8000, connectTimeout: 15000,
        ...(watch ? {} : { will: { topic: BAR_T + 'p/' + dev, payload: '', retain: true, qos: 0 } }) });
      c.on('connect', () => { c.subscribe(BAR_T + (watch ? 'p/+' : '+/+'), () => { if (dead || watch) return; all(); moment('hello'); }); tellStatus(); });
      c.on('message', (t, buf) => { if (links.includes(c)) got(t, buf, c); });
      for (const ev of ['close', 'offline', 'error']) c.on(ev, tellStatus);
      return c;
    });
    tellStatus(); clearInterval(beat); beat = setInterval(pulse, BAR_BEAT);
  }
  // (the app hidden or the bar left: gone from the room at once; an open socket would keep the phone's radio awake)
  function drop() {
    clearInterval(beat); beat = 0; const old = links; links = [];
    if (watch) { for (const c of old) try { c.end(true); } catch (e) { /* closed */ } peers.clear(); tellStatus(); return; }
    for (const c of old) try { c.publish(BAR_T + 'p/' + dev, '', { retain: true }, () => c.end(false)); setTimeout(() => { try { c.end(true); } catch (e) { /* closed */ } }, 2500); } catch (e) { /* closed */ }
    peers.clear(); tellStatus();
  }
  function pulse() { here(); const t = Date.now(); let n = 0; for (const [k, p] of peers) if (t - p.seen > BAR_GONE) { peers.delete(k); n++; } if (n) tell('room'); }
  const vis = () => { if (document.hidden) drop(); else { connect(); tell('room'); } };
  document.addEventListener('visibilitychange', vis);

  /* ---------- what arrives ---------- */
  async function got(topic, buf, link) {
    const [kind, from] = topic.slice(BAR_T.length).split('/'); if (!from || !buf || buf.length > 65536) return;
    if (!buf.length) {   // (gone from this server; a phone that lost only one of the two is still here on the other)
      const q = kind === 'p' && from !== dev && peers.get(from); if (!q) return;
      q.via.delete(link); if (![...q.via].some(c => links.includes(c))) { peers.delete(from); tell('room'); } return;
    }
    let d; try { d = JSON.parse(td.decode(buf)); } catch (e) { return; }
    if (kind === 'c' || kind === 'l') { if (Array.isArray(d)) await takeLog(d.slice(-BAR_OWN)); return; }
    const o = await read(d); if (!o || dead || o.dev !== from) return;
    if (kind === 'p' && o.t === 'p') {
      if (from === dev || !nearNow(o.at)) return;
      const was = peers.get(from), via = was ? was.via : new Set(); via.add(link); if (was && was.at > o.at) return;
      peers.set(from, { id: from, pid: o.pid, name: cleanName(player(o.pid).name) || 'Player', seat: o.seat | 0, plate: String(o.plate || '').slice(0, 24), since: +o.since || o.at, at: o.at, seen: Date.now(), via });
      if (!was || was.seat !== (o.seat | 0) || was.plate !== String(o.plate || '').slice(0, 24)) tell('room');
    } else if (kind === 'e' && o.t === 'e') {
      if (from === dev || !nearNow(o.at) || moments.has(o.id)) return;
      if (moments.size > 400) moments.clear(); moments.add(o.id);
      if (o.type === 'hello') { clearTimeout(soon); soon = setTimeout(() => { if (!dead) { all(); hand(); } }, 200 + Math.random() * 800); } else tell('event', { from, type: String(o.type).slice(0, 60) });
    } else if (kind === 'g' && o.t === 'g') {
      if (from !== dev && nearNow(o.at) && !moments.has(o.id) && o.d && typeof o.d === 'object') { moments.add(o.id); tell('game', from, o.d); }
    } else if (kind === 'b' && o.t === 'b') takeBrag(from, d, o); else if (kind === 'x' && o.t === 'x') takeMods(from, d, o);
  }
  // the bests of everybody ever heard of, each signed by its own device; the newest of each is kept here too
  function takeBrag(from, env, o) {
    const was = brags.get(from); if ((was && was.at >= o.at) || !o.r || typeof o.r !== 'object' || o.at > Date.now() + 120000) return;
    brags.set(from, { pid: o.pid, at: o.at, r: o.r, env }); lsSet('ssg-barbest', [...brags.values()].sort((a, b) => b.at - a.at).slice(0, 40).map(q => q.env)); tell('brag');
  }
  async function takeLog(list) {
    let n = 0;
    for (const env of list) {
      const o = await read(env); if (!o || o.t !== 'c' || typeof o.id !== 'string' || o.id.length > 24 || typeof o.text !== 'string') continue;
      const text = o.text.slice(0, BAR_TEXT).trim(); if (!text || !(o.at > 0) || o.at > Date.now() + 120000 || msgs.has(o.pid + o.id)) continue;
      msgs.set(o.pid + o.id, { id: o.pid + o.id, from: String(o.dev), dev: String(o.dev), pid: o.pid, name: cleanName(player(o.pid).name) || 'Player', text, at: o.at, env }); n++;
    }
    if (n) keep();
  }
  function keep() {
    const l = [...msgs.values()].filter(q => !gone(q)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    for (const q of l.slice(0, -BAR_KEEP)) msgs.delete(q.id);
    lsSet('ssg-barlog', l.slice(-BAR_KEEP).map(q => q.env)); tell('chat');
  }
  // taken back by the one who wrote it, or by an admin; muted by the newest word of an admin
  const mute = () => { let b = null; for (const q of mods.values()) if (isMod(q.pid) && q.mute && (!b || q.at > b.at)) b = q; return b ? b.mute : []; };
  function gone(q) { for (const x of mods.values()) if (x.ids.includes(q.id) && (x.pid === q.pid || isMod(x.pid))) return true; return mute().includes(q.pid); }
  function takeMods(from, env, o) {
    const was = mods.get(from), ids = a => (Array.isArray(a) ? a.filter(v => typeof v === 'string').slice(-150) : []); if (was && was.at >= o.at) return;
    mods.set(from, { pid: o.pid, at: o.at, ids: ids(o.ids), mute: o.mute ? ids(o.mute) : null, env });
    lsSet('ssg-barmods', [...mods.values()].map(q => q.env)); keep();
  }
  async function setMods(change) {
    const was = mods.get(dev) || { ids: [] }, q = { ids: was.ids.slice(), mute: isMod(pid) ? mute().slice() : null }; change(q); xAt = Math.max(Date.now(), xAt + 1);
    const o = { t: 'x', dev, at: xAt, ids: q.ids.slice(-150) }; if (q.mute) o.mute = q.mute;
    const env = await sign(o); takeMods(dev, env, Object.assign({ pid }, o));
    const l = ownLog(); send('c', l.length ? l : [], true); return send('x', env, true) ? { ok: true } : { ok: false, error: 'offline' };
  }
  start();

  return {
    // (a last word to a game's table, still being signed, goes first)
    stop() { if (dead) return; dead = true; if (leaving) Promise.race([leaving, new Promise(z => setTimeout(z, 400))]).then(drop,
        drop); else drop(); clearTimeout(soon); document.removeEventListener('visibilitychange', vis); for (const s of Object.values(subs)) s.clear(); },
    room: {
      me: dev,
      list: () => [...(watch ? [] : [{ id: dev, pid, name: PID.reg.name, seat: mine.seat, plate: mine.plate, since }]), ...peers.values()],
      subscribe: on('room'), onEvent: on('event'), send: moment,
      update(o) { if (o.seat === mine.seat && o.plate === mine.plate) return; Object.assign(mine, { seat: o.seat | 0, plate: o.plate || '' }); here(); }
    },
    games: {
      send(d) { const id = Math.random().toString(36).slice(2, 12), q = leaving = sign({ t: 'g', dev, at: Date.now(), id, d })
        .then(e => { send('g', e); if (leaving === q) leaving = null; }); return q; },
      on: on('game'),
      async brag(r) { const o = { t: 'b', dev, at: Date.now(), r }, env = await sign(o); takeBrag(dev, env, Object.assign({ pid }, o)); send('b', env, true); },
      brags: () => [...brags.values()].filter(q => player(q.pid)).map(q => ({ pid: q.pid, name: cleanName(player(q.pid).name) || 'Player', r: q.r })), onBrag: on('brag')
    },
    chat: {
      status, onStatus: on('status'), subscribe: on('chat'), get canModerate() { return isMod(pid); }, get muted() { return mute(); },
      history: () => [...msgs.values()].filter(q => !gone(q)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).map(q => ({ id: q.id, from: q.from, pid: q.pid, name: q.name, text: q.text, at: q.at, mine: q.pid === pid })),
      async send(text) {
        text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, BAR_TEXT); const t = Date.now();
        if (!text || t - lastSent < 700) return { ok: false, error: 'wait' };
        if (mute().includes(pid)) return { ok: false, error: 'muted' };
        if (!up().length) return { ok: false, error: 'offline' };
        lastSent = t; await takeLog([await sign({ t: 'c', dev, at: t, id: t.toString(36) + Math.random().toString(36).slice(2, 6), text })]);
        return send('c', ownLog(), true) ? { ok: true } : { ok: false, error: 'offline' };
      },
      remove: id => setMods(q => { q.ids.push(id); }),
      mute: (id, yes) => (isMod(pid) ? setMods(q => { q.mute = q.mute.filter(v => v !== id); if (yes) q.mute.push(id); }) : Promise.resolve({ ok: false, error: 'not allowed' }))
    }
  };
}
