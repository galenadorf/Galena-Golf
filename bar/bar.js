// bar.js: Woodbine's bar, a flat pixel-art scene. window.GalenaBar.mount(root, host) fills an empty full-screen element and returns
// { unmount, pause, resume, back }. All of its page lives in a shadow root and it reaches the game only through `host`, so either can change
// without the other. Nothing runs between changes: one timer waits for the next thing to happen, and a frame is drawn only then. The television is the
// exception: a small picture of its own (tv.js) on a slow timer, which never redraws the room.
(function () {
  'use strict';

  /* ---------- tables: what there is. Ids are for good (they will be saved and sent). ---------- */
  const W = 272, H = 589;   // the room's own pixels
  // icon: the column in icons.webp and small.webp; pose: the bartender's while making it; dice: the game rolls for it, after warn or TEXT.gamble
  // (at the turn only). The Choker is the hot dog: its id stays hot_dog
  const MENU = [
    { id: 'hot_dog', name: 'Choker', kind: 'food', icon: 0, pose: 'chat', dice: true },
    { id: 'beer', name: 'Beer', kind: 'drink', icon: 1, pose: 'serve', dice: true },
    { id: 'whiskey', name: 'Whiskey', kind: 'drink', icon: 3, pose: 'pour', dice: true, warn: 'This one is a bad idea. It will probably hurt your back nine.' },
    { id: 'soda', name: 'Soda', kind: 'drink', icon: 4, pose: 'reach' },
    { id: 'burger', name: 'Burger', kind: 'food', icon: 2, pose: 'chat' },
    { id: 'pretzel', name: 'Pretzel', kind: 'food', icon: 5, pose: 'chat' }
  ];
  const TV = { x: 108, y: 83, w: 54, h: 34, fps: 10, rest: 5, after: 60000 };   // its glass in the room; frames a second, and after a minute with no touch
  const POSES = ['idle', 'pour', 'serve', 'shake', 'wipe', 'reach', 'restock', 'chat'];
  // row: in bartenders.webp and faces.webp; x: where she stands; from: how many people at the bar bring her in; faces: the columns of faces.webp
  const STAFF = [
    { id: 'rachel', name: 'Rachel', row: 0, x: 131, from: 0, faces: { happy: 0, laugh: 1, calm: 2, shock: 3, wink: 4, think: 5 } },
    { id: 'debra', name: 'Debra', row: 1, x: 88, from: 4, faces: { happy: 0, laugh: 1, grump: 2, eyeroll: 3, think: 4, chat: 5 } }
  ];
  const IDLE = ['idle', 'chat', 'idle', 'wipe', 'idle', 'restock', 'shake'];
  // the eight stools: x, the top of the back, the counter's edge before it (where a plate or glass stands), and how the counter slopes there
  const SEATS = [[20, 217, 216, .16], [47, 230, 219, .13], [83, 234, 222, .06], [119, 236, 223, 0], [156, 236, 223, 0], [196, 232, 221, -.06], [229, 228, 217, -.14], [254, 213, 211, -.2]];
  // what is served stands toward the middle of the bar: right of whoever sits on the left half, left of whoever sits on the right half. turn: the half where its
  // picture is mirrored (the mug's handle to its drinker, the hot dog along the counter); flat: it lies along the counter's slope
  const PW = 22, PH = 18, MIDS = 4, side = k => (k < MIDS ? 1 : -1), LIE = { hot_dog: { turn: 1, flat: true }, beer: { turn: 1 }, burger: { turn: -1 }, whiskey: { turn: -1 }, pretzel: { turn: -1, flat: true } };
  // what they say is lines.js, flattened here; id: a short mark of each, for remembering what this player has heard
  const mark = t => { let h = 5381; for (const c of t) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); };
  const { people: KNOWN = {}, ...SAID } = window.BarLines || {};
  const flat = by => Object.entries(by).flatMap(([npc, kinds]) => Object.entries(kinds).flatMap(([when, l]) => l.map(q => {
    const k = q.indexOf('|'); return { npc, when, face: q.slice(0, k), text: q.slice(k + 1), id: mark(npc + q) };
  })));
  const LINES = flat(SAID), OWN = ['greet', 'turn', 'chat'];   // (OWN: when what they know about this player may come up)
  const TEXT = { roll: 'Roll it', never: 'Never mind', gamble: 'This one is a gamble. It could help your back nine, or wreck it.', rolling: 'Rolling...',
    test: 'Leave (test)', before: 'Leave', after: 'Leave', turn: 'To the 10th tee', menu: 'Menu', cheers: 'Cheers', games: 'Games', tab: 'Your tab', none: 'Nothing on your tab yet.',
    chat: 'Chat', send: 'Send', say: 'Say something', pub: 'Chat is public', off: 'No connection. Trying again...', quiet: 'Nobody has said anything yet.',
    unsent: 'Not sent. Try again in a moment.', muted: 'You have been muted.', del: 'Delete', mute: 'Mute', unmute: 'Unmute', more: 'more standing', tv: 'Tap to close', close: 'Close',
    hint: 'Tap a stool to move, a bartender to talk, a friend to buy them one, or your food to finish it.',
    forMe: 'For me', bar: 'Whole bar', buyFor: 'Who is it for?', left: 'They just left. Order again?', slow: 'One at a time, big spender.',
    fail: 'The bar is closed for a moment. Try again later.', sorry: 'The kitchen lost that one. Try again.' };
  const QUICK = ['Cheers!', 'Nice shot', 'Next round?', '🍺', '🌭', '⛳', '😂'];
  const SHIRTS = ['#6f8fb8', '#a8574f', '#5f9a68', '#b08a3c', '#8a6fb0', '#4f9a9a', '#b06f92', '#8f8f8f'];   // whoever has no likeness yet: a shirt by player
  const FILES = ['room', 'front', 'stools', 'bartenders', 'faces', 'icons', 'small', 'guest', 'people', 'dice'];
  // whoever has a likeness, by Player ID: the rows of people.webp (tools/bar/people.py), each three seated views and a portrait. VIEW: which one a stool takes,
  // minus = mirrored (the stools on the right are turned the other way)
  const PEOPLE = ['P001', 'P004', 'P005', 'P002', 'P006', 'P003', 'P008', 'P007'], VIEW = [3, 3, 2, 1, -1, -2, -3, -3];

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0}
    .all{position:absolute;inset:0;overflow:hidden;background:#211916;color:#f6e9d2;font:500 15px/1.35 Barlow,system-ui,sans-serif;
      -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
    .scene{position:absolute;inset:0;overflow:hidden;touch-action:manipulation}
    canvas{position:absolute;display:block}
    .glare{position:absolute;background:linear-gradient(135deg,transparent 52%,rgba(255,255,255,.1) 53%,rgba(255,255,255,.1) 72%,transparent 73%);pointer-events:none}
    .big{position:absolute;left:12px;right:12px;min-height:0;padding:9px 9px 0;background:#1b1a1c;border:3px solid #0b0a0b;box-shadow:inset 0 2px 0 #6f6c70,inset 0 -2px 0 #000,0 0 0 2px #3a383b,0 10px 26px rgba(0,0,0,.6)}
    .big[hidden]{display:none}.big canvas{position:static;width:100%;image-rendering:pixelated}.big span{display:block;font:600 13px/26px Oswald,sans-serif;color:#b9b3a8}
    .over{position:absolute;inset:0;pointer-events:none}
    .tag{position:absolute;transform:translate(-50%,-50%);max-width:92px;overflow:hidden;text-overflow:ellipsis;padding:0 6px;background:#14100e;border:2px solid #8d7a62;color:#fff;
      font:600 13px/18px Oswald,sans-serif;white-space:nowrap}
    .bare .tag{display:none}.tag.me{border-color:#f2b632}
    .bub{position:absolute;transform:translate(-50%,-100%);width:max-content;max-width:170px;padding:5px 9px;background:#fff8e8;border:3px solid #14100e;color:#1c1512;
      font:600 14px/1.25 Barlow,sans-serif;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
    .more{position:absolute;right:12px;color:#fff;background:#14100e;padding:2px 8px;font:600 13px/18px Oswald,sans-serif}
    button{font:600 17px/1 Oswald,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff3dc;background:#7c2413;border:3px solid #14100e;
      box-shadow:inset 0 3px 0 #b5432a,inset 0 -3px 0 #55160b;min-height:50px;padding:0 14px;cursor:pointer;touch-action:manipulation;border-radius:0}
    button:active{box-shadow:inset 0 -3px 0 #b5432a,inset 0 3px 0 #55160b}
    button:disabled{opacity:.5}
    button:focus-visible{outline:3px solid #f2b632;outline-offset:1px}
    .exit{position:absolute;left:12px;min-height:44px;font-size:15px;background:#2b2521;box-shadow:inset 0 3px 0 #4d443d,inset 0 -3px 0 #171311}
    .dock[hidden]{display:none!important}
    .dock{position:absolute;left:12px;right:12px;display:flex;flex-direction:column;justify-content:flex-end;gap:10px}
    .say{display:flex;align-items:flex-end;min-height:104px;background:#14100e;border:3px solid #c07a2c;box-shadow:0 0 0 3px #14100e}
    .say i{flex:none;width:112px;height:120px;margin-top:-22px;background-repeat:no-repeat;image-rendering:pixelated}
    .say div{flex:1;align-self:center;padding:10px 12px 10px 4px}
    .say b{display:block;font:600 14px/1.2 Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632;margin-bottom:3px}
    .row{display:flex;gap:8px}.row button{flex:1;padding:0 6px;position:relative}
    .new{position:absolute;right:-5px;top:-9px;min-width:24px;height:24px;padding:0 5px;background:#f2b632;border:3px solid #14100e;color:#14100e;font:700 13px/18px Oswald,sans-serif;letter-spacing:0}
    .new[hidden]{display:none}
    .chat{display:flex;flex-direction:column;gap:8px;padding:10px;overflow:hidden}
    .top{display:flex;align-items:center;gap:10px}.top b{font:600 15px Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632}
    .top span{flex:1;color:#cdb48c;font-size:14px}.top button{min-height:44px;font-size:15px}
    .log{flex:1;min-height:60px;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:#14100e;padding:8px 10px}
    .msg{margin:0;text-align:left;line-height:1.3;overflow-wrap:anywhere}.msg b{font:600 14px Oswald,sans-serif;letter-spacing:.04em;color:#e0894a;margin-right:6px}.msg.own b{color:#f2b632}
    .msg time{color:#9c876b;font-size:12px;margin-left:6px;white-space:nowrap}.msg .act{display:flex;gap:8px;margin:5px 0 9px}.act button{min-height:44px;font-size:14px}
    .quick{display:flex;gap:6px;overflow-x:auto;touch-action:pan-x;flex:none;scrollbar-width:none}.quick button{flex:none;min-height:44px;padding:0 11px;font-size:15px;text-transform:none;letter-spacing:0;background:#4a2c1b;
      box-shadow:inset 0 3px 0 #6d4429,inset 0 -3px 0 #301a0f}
    .write{display:flex;gap:8px;flex:none}
    input{flex:1;min-width:0;height:50px;padding:0 12px;border:3px solid #14100e;border-radius:0;background:#fff8e8;color:#1c1512;font:500 17px Barlow,sans-serif;-webkit-user-select:text;user-select:text;outline:none}
    input:focus{border-color:#f2b632}
    .panel{position:absolute;left:12px;right:12px;padding:14px;background:#2a1a12;border:3px solid #c07a2c;box-shadow:0 0 0 3px #14100e;overflow-y:auto;touch-action:pan-y}
    .panel[hidden]{display:none}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .grid button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:112px;padding:6px 2px;font-size:14px;background:#4a2c1b;
      box-shadow:inset 0 3px 0 #6d4429,inset 0 -3px 0 #301a0f}
    .grid i{width:96px;height:80px;background-repeat:no-repeat;image-rendering:pixelated;max-width:100%}
    .for{margin-bottom:10px}.for[hidden]{display:none}.for b{display:block;font:600 14px Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632;margin:0 2px 6px}
    .for button i{display:inline-block;width:40px;height:40px;margin:2px 7px 0 -4px;vertical-align:middle;image-rendering:pixelated}
    .for button[aria-pressed=true]{background:#f2b632;color:#14100e;box-shadow:inset 0 -3px 0 #a87410}
    .tabl{margin:12px 2px;font:400 15px/1.5 "Courier Prime",monospace;color:#f3dfbd}
    .tabl b{display:block;font:600 14px Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632}
    .panel>button{width:100%}
    .ask{text-align:center}.ask i{display:block;width:96px;height:80px;margin:0 auto 6px;image-rendering:pixelated}.ask b{font:600 20px Oswald,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#f2b632}
    .ask p{margin:6px 0 14px;font-size:16px}
    ${window.BarGames ? window.BarGames.css : ''}
    .say .out{display:block;margin:0 0 6px;padding-bottom:6px;border-bottom:2px solid #4a2c1b;font-size:15px}.out.good strong{color:#8fd06a}.out.bad strong{color:#ff8a6b}
  `;

  function mount(root, host) {
    const sh = root.shadowRoot || root.attachShadow({ mode: 'open' });
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const where = (host.context && host.context.where) || 'before', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const url = n => host.assetBase + 'img/' + n + '.webp' + (host.assetQuery || '');
    const saved = (host.load && host.load()) || {}, img = {}; const me = (host.player && host.player.id) || '', about = Object.prototype.hasOwnProperty.call(KNOWN, me) ? KNOWN[me] : {};
    const lines = LINES.concat(flat(Object.fromEntries(Object.entries(about).map(([npc, l]) => [npc, { own: l }])))), heard = Array.isArray(saved.heard) ? saved.heard.slice(-lines.length) : [];
    const keep = () => { if (host.save) host.save({ seat: st.moved ? st.seat : saved.seat, heard: heard.slice(-lines.length) }); };
    const st = {
      dead: false, paused: false, ready: false, seat: SEATS[saved.seat] ? saved.seat : 5, plate: null, lifts: new Map(), bubs: new Map(), rolls: new Map(), unread: 0, sat: new Map(), busy: false, orders: 0,
      pose: STAFF.map((s, i) => ({ p: 'idle', i: i * 3, until: 0 })), pokes: []
    };

    // everyone at the bar, me included; just me while the host has no room of others
    const people = () => { let n = 1; try { if (host.room) n = Math.max(1, host.room.list().length); } catch (e) { n = 1; } return n; };
    const working = s => st.people >= s.from;
    st.people = people(); st.to = (host.room && host.room.me) || 'me';

    /* ---------- the page ---------- */
    const style = el('style'); style.textContent = CSS;
    const all = el('div', 'all'), scene = el('div', 'scene'), cv = el('canvas'), over = el('div', 'over');
    const exit = el('button', 'exit', TEXT[where] || TEXT.before), dock = el('div', 'dock'), say = el('div', 'say'), face = el('i'), words = el('div');
    const who = el('b'), line = el('p'), row = el('div', 'row'), bMenu = el('button', '', TEXT.menu), bCheers = el('button', '', TEXT.cheers), bChat = el('button', '', TEXT.chat), bGames = el('button', '', TEXT.games),
      call = el('span', 'new'), fresh = el('span', 'new');
    const panel = el('div', 'panel'), grid = el('div', 'grid'), whom = el('div', 'for'), whoms = el('div', 'quick'), tabl = el('div', 'tabl'), shut = el('button', '', TEXT.close);
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The bar: eight stools, the bartender'); line.setAttribute('aria-live', 'polite');
    words.append(who, line); say.append(face, words); row.append(bMenu, bCheers); if (host.chat) { bChat.append(fresh); fresh.hidden = true; row.append(bChat); } bGames.append(call); call.hidden = true;
      if (window.BarGames) row.append(bGames); dock.append(say, row);
    whom.append(el('b', '', TEXT.buyFor), whoms); whom.hidden = true; panel.append(whom, grid, tabl, shut); panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', TEXT.menu);
    // the chat: its own panel over the floor, so the room stays in view
    const talk = el('div', 'panel chat'), top = el('div', 'top'), note = el('span'), cShut = el('button', '', TEXT.close), log = el('div', 'log'), quick = el('div', 'quick');
    const write = el('form', 'write'), inp = el('input'), bSend = el('button', '', TEXT.send);
    talk.hidden = true; talk.setAttribute('role', 'dialog'); talk.setAttribute('aria-label', TEXT.chat); log.setAttribute('aria-live', 'polite');
    Object.assign(inp, { maxLength: 200, placeholder: TEXT.say, autocomplete: 'off', enterKeyHint: 'send' }); inp.setAttribute('aria-label', TEXT.say); bSend.type = 'submit';
    top.append(el('b', '', TEXT.chat), note, cShut); write.append(inp, bSend); talk.append(top, log, quick, write);
    // the dice: a warning first, never the odds
    const ask = el('div', 'panel ask'), aPic = el('i'), aName = el('b'), aText = el('p'), aRow = el('div', 'row'), bRoll = el('button', '', TEXT.roll), bNever = el('button', '', TEXT.never);
    ask.hidden = true; ask.setAttribute('role', 'alertdialog'); ask.setAttribute('aria-label', TEXT.gamble); aRow.append(bNever, bRoll); ask.append(aPic, aName, aText, aRow);
    const tvc = el('canvas'), glare = el('div', 'glare'); tvc.setAttribute('aria-hidden', 'true');
    const big = el('button', 'big'), bigc = el('canvas'); big.hidden = true; big.setAttribute('aria-label', 'The game on TV. ' + TEXT.tv); big.append(bigc, el('span', '', TEXT.tv));
    scene.append(cv, tvc, glare, over); all.append(scene, big, dock, exit, panel, talk, ask); sh.replaceChildren(style, all);
    who.textContent = 'The bar'; line.textContent = '...'; bMenu.disabled = bCheers.disabled = bGames.disabled = true;
    const low = document.createElement('canvas'); low.width = W; low.height = H;   // the room at its own size, scaled up whole

    /* ---------- drawing ---------- */
    let raf = 0, timer = 0, scale = 1, oy = 0, ox = 0;
    // (the two in the middle share one gap: closer to their own when both have something)
    const fed = k => { const p = st.sat.get(k); return !!(p && item(p.plate)); };
    const plateBox = k => { const q = SEATS[k], near = (k === MIDS - 1 || k === MIDS) && fed(MIDS - 1) && fed(MIDS); return [Math.max(0, q[0] + side(k) * (near ? 12 : k === 0 || k === SEATS.length - 1 ? 13 : 18) - PW / 2), q[2] - PH]; };
    const plates = new Map();
    function plate(m, k) {
      const key = m.id + k; if (plates.has(key)) return plates.get(key);
      const c = document.createElement('canvas'), d = c.getContext('2d'), l = LIE[m.id] || {}, flip = l.turn === side(k), t = l.flat ? SEATS[k][3] : 0; c.width = PW; c.height = PH + 8;
      for (let x = 0; x < PW; x++) d.drawImage(img.small, m.icon * PW + (flip ? PW - 1 - x : x), 0, 1, PH, x, 4 + Math.round((x - PW / 2) * t), 1, PH);
      plates.set(key, c); return c;
    }
    const item = id => MENU.find(m => m.id === id) || null, ME = (host.room && host.room.me) || 'me';
    // who sits where, the same on every phone: whoever came first keeps the stool, a later one takes the nearest free one
    function seating() {
      const all_ = (host.room ? host.room.list() : [{ id: ME, name: (host.player && host.player.name) || 'Player', since: 0 }]).map(p => (p.id === ME ? Object.assign({}, p, { seat: st.seat, plate: st.plate && st.plate.id }) : p));
      all_.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1)); st.sat = new Map(); let over_ = 0;
      for (const p of all_) {
        let best = -1; for (let k = 0; k < SEATS.length; k++) if (!st.sat.has(k) && (best < 0 || Math.abs(k - p.seat) < Math.abs(best - p.seat))) best = k;
        if (best < 0) { over_++; continue; } st.sat.set(best, p); if (p.id === ME) st.seat = best;
      }
      st.over = over_; if (host.room) host.room.update({ seat: st.seat, plate: st.plate ? st.plate.id : '' });
    }
    // the grey golfer in a shirt of the player's own
    const shirts = new Map();
    function guest(p) {
      const key = String(p.pid || p.id); if (shirts.has(key)) return shirts.get(key);
      const c = document.createElement('canvas'); c.width = 36; c.height = 56; const d = c.getContext('2d'); d.drawImage(img.guest, 0, 0);
      let h = 0; for (const x of key) h = (h * 31 + x.charCodeAt(0)) >>> 0;
      d.globalCompositeOperation = 'source-atop'; d.globalAlpha = .55; d.fillStyle = SHIRTS[h % SHIRTS.length]; d.fillRect(8, 31, 21, 25); shirts.set(key, c); return c;
    }
    function sitter(c, p, k, y) {
      const row = PEOPLE.indexOf(p.pid || (p.id === ME ? me : '')), v = VIEW[k], x = SEATS[k][0]; if (row < 0) { c.drawImage(guest(p), x - 18, y); return; }
      c.save(); c.translate(x, y); if (v < 0) c.scale(-1, 1); c.drawImage(img.people, (Math.abs(v) - 1) * 48, row * 56, 48, 56, -24, 0, 48, 56); c.restore();
    }
    const place = (e, x, y, room) => { const px = (x - ox) * scale, w = root.clientWidth; e.style.left = Math.max(room, Math.min(w - room, px)) + 'px'; e.style.top = (y - oy) * scale + 'px'; };
    function draw() {
      raf = 0; if (st.dead || st.paused || !st.ready || document.hidden) return;
      const c = low.getContext('2d'); c.drawImage(img.room, 0, 0);
      STAFF.forEach((s, i) => working(s) && c.drawImage(img.bartenders, POSES.indexOf(st.pose[i].p) * 46, s.row * 62, 46, 62, s.x - 23, 215 - 62, 46, 62));
      c.drawImage(img.front, 0, 180);
      const order_ = [...st.sat.keys()].sort((a, b) => SEATS[a][1] - SEATS[b][1]), names = [];
      // (what is served stands on the counter before whoever it is for: behind all the people, so a neighbour may hide some of it and nothing floats by a head)
      const serve_ = up_ => {
        for (const k of order_) {
          const p = st.sat.get(k), q = SEATS[k], up = st.lifts.has(p.id), m = item(p.plate) || (up ? MENU[1] : null), b = plateBox(k); if (!m || up !== up_) continue;
          c.drawImage(plate(m, k), up ? Math.max(0, Math.min(W - PW, q[0] + side(k) * 20 - PW / 2)) : b[0], up ? q[1] - 56 : b[1] - 4);
        }
      };
      serve_(false);
      for (const k of order_) {
        const p = st.sat.get(k), q = SEATS[k]; sitter(c, p, k, q[1] - 46 - (st.lifts.has(p.id) ? 4 : 0));
        const t = el('div', p.id === ME ? 'tag me' : 'tag', p.name); place(t, q[0], q[1] + (k % 2 ? 9 : 22), 30); names.push(t);
      }
      serve_(true);   // (raised for a cheers: beside the head, over everybody)
      for (const k of order_) { const p = st.sat.get(k), b = st.bubs.get(p.id); if (b) { const e = b.el = el('div', 'bub', b.text); place(e, SEATS[k][0], SEATS[k][1] - (st.rolls.has(p.id) ? 82 : 50), 92); names.push(e); } }
      if (st.over) { const e = el('div', 'more', `+${st.over} ${TEXT.more}`); e.style.top = (325 - oy) * scale + 'px'; names.push(e); }
      c.drawImage(img.stools, 0, 205);
      // a die over the head of whoever rolled: tumbling, then the game's number
      for (const k of order_) {
        const q = st.rolls.get(st.sat.get(k).id); if (!q) continue;
        const spin = performance.now() < q.land; if (spin) q.face = (q.face + 1 + (Math.random() * 4 | 0)) % 6;
        c.drawImage(img.dice, (spin ? q.face : q.v - 1) * 28, 0, 28, 28, Math.max(0, Math.min(W - 28, SEATS[k][0] - 14)), SEATS[k][1] - 77 - (spin ? q.face : 0), 28, 28);
      }
      const d = cv.getContext('2d'); d.imageSmoothingEnabled = false; d.drawImage(low, 0, 0, cv.width, cv.height);
      over.replaceChildren(...names);
      // bubbles side by side would cover each other: the newest hangs lowest, older ones move up clear of it
      const age = [...st.bubs].filter(([id]) => order_.some(k => st.sat.get(k).id === id)).sort((a, b) => b[1].until - a[1].until).map(q => q[1].el), put = [];
      for (const e of age) {
        const r = e.getBoundingClientRect(), b = { l: r.left, r: r.right, t: r.top, b: r.bottom }, h = r.height;
        for (let hit = true; hit;) { hit = false; for (const q of put) if (b.l < q.r + 4 && b.r > q.l - 4 && b.t < q.b + 4 && b.b > q.t - 4) { b.b = q.t - 4; b.t = b.b - h; hit = true; } }
        e.style.top = parseFloat(e.style.top) + b.t - r.top + 'px'; put.push(b);
      }
    }
    // the television: its own small picture over the room's, drawn three pixels to one so it stays sharp when fitted to the screen
    let tv = null, gm = null, tvT = 0, touched = performance.now();
    if (window.BarTV) {
      const { TW, TH, live } = window.BarTV, c = tvc.getContext('2d', { alpha: false }); tvc.width = TW * 3; tvc.height = TH * 3; c.setTransform(3, 0, 0, 3, 0, 0);
      bigc.width = tvc.width; bigc.height = tvc.height; tv = live(c, (k, o) => { if (gm) gm.settle(k, o); }); if (calm) tv.board(); else tv.draw();
    }
    // a tap on it brings it up close, the same picture as wide as the phone; the bar goes on below
    const bigDraw = () => { if (!big.hidden) bigc.getContext('2d', { alpha: false }).drawImage(tvc, 0, 0); };
    function tvRun() {
      clearTimeout(tvT); tvT = 0; if (!tv || st.dead || st.paused || document.hidden) return;
      const gap = 1000 / (calm ? 1 : performance.now() - touched > TV.after ? TV.rest : TV.fps);
      tvT = setTimeout(() => { tv.sync(); if (calm) tv.board(); else tv.draw(); bigDraw(); tvRun(); }, gap);
    }
    const awake = () => { touched = performance.now(); }; all.addEventListener('pointerdown', awake);
    const redraw = () => { if (!raf && !st.dead) raf = requestAnimationFrame(draw); };

    // the room fills the screen (portrait only); on a shorter page (Safari's bars) some ceiling and floor go
    function layout() {
      if (st.dead) return;
      const vw = root.clientWidth, vh = root.clientHeight, sf = host.safe ? host.safe() : { top: 0, right: 0, bottom: 0, left: 0 };
      scale = Math.max(vw / W, vh / H);
      const rows = vh / scale; ox = (W - vw / scale) / 2; oy = Math.max(0, Math.min(H - rows, 45, (H - rows) * .4));
      // a whole number of screen pixels to each of the room's, then fitted to the screen: every pixel looks the same size
      const k = Math.max(1, Math.min(6, Math.ceil(scale * (window.devicePixelRatio || 1))));
      if (cv.width !== W * k) { cv.width = W * k; cv.height = H * k; }
      Object.assign(cv.style, { width: W * scale + 'px', height: H * scale + 'px', left: -ox * scale + 'px', top: -oy * scale + 'px' });
      for (const e of [tvc, glare]) {
        Object.assign(e.style, { left: (TV.x - ox) * scale + 'px', top: (TV.y - oy) * scale + 'px', width: TV.w * scale + 'px', height: TV.h * scale + 'px' });
      }
      dock.style.bottom = panel.style.bottom = ask.style.bottom = 12 + sf.bottom + 'px'; st.sf = sf; lift(); panel.style.maxHeight = vh - sf.top - sf.bottom - 24 + 'px';
      gmFit(); exit.style.top = sf.top + 10 + 'px'; big.style.top = sf.top + 64 + 'px';
      redraw();
    }

    // the games stand over the stools: heads, bubbles, bartenders and the TV stay in view (a game comes up to the counter, over the names)
    function gmFit() {
      if (!gm) return; const sf = st.sf || { bottom: 0 }, from = y => root.clientHeight - (y - oy) * scale - sf.bottom - 12, up = gm.playing && from(262) < 520;
      const vv = window.visualViewport, under = vv && gm.open ? Math.max(0, root.clientHeight - vv.height - vv.offsetTop) : 0, kb = under > 80;
      gm.el.style.bottom = (kb ? under + 6 : 12 + sf.bottom) + 'px';
      gm.el.style.height = (kb ? 216 : Math.min(Math.max(300, from(up ? 226 : 262)) + gm.grow, root.clientHeight - sf.bottom - (sf.top || 0) - 78)) + 'px'; gm.look(from(226) < 440, kb); over.classList.toggle('bare', up); gm.fit();
    }
    // the chat stands on the phone's keyboard, or on the floor below the stools
    function lift() {
      const vv = window.visualViewport, vh = root.clientHeight, sf = st.sf || { top: 0, bottom: 0 }, under = vv ? Math.max(0, vh - vv.height - vv.offsetTop) : 0, kb = under > 80;
      talk.style.bottom = (kb ? under + 6 : 12 + sf.bottom) + 'px';
      talk.style.height = Math.max(kb ? 210 : 290, kb ? Math.min(330, vh - under - sf.top - 70) : vh - (328 - oy) * scale - sf.bottom - 12) + 'px';
      quick.style.display = kb ? 'none' : ''; if (st.stuck !== false) log.scrollTop = log.scrollHeight;
    }

    /* ---------- what happens ---------- */
    function line_(when, npc) {
      // (when: one or more kinds, one of them picked evenly, so the lines about this very thing are not lost among the general ones. Of those, one not heard
      // yet; once all are, the one heard longest ago or close to it. heard goes with the player from visit to visit)
      const can = k => lines.filter(l => l.when === k && (npc ? l.npc === npc : working(STAFF.find(q => q.id === l.npc)))), kinds = [].concat(when);
      const own = kinds.some(k => OWN.includes(k)) ? can('own') : [], sets = own.length && Math.random() < (own.some(l => !heard.includes(l.id)) ? .5 : .08) ? [own] : kinds.map(can).filter(l => l.length);
      const pool = sets[Math.random() * sets.length | 0] || [], fresh_ = pool.filter(l => !heard.includes(l.id));
      const old = pool.slice().sort((a, b) => heard.indexOf(a.id) - heard.indexOf(b.id)), from = fresh_.length ? fresh_ : old.slice(0, Math.ceil(old.length / 3));
      const l = from[Math.random() * from.length | 0]; if (!l) return null;
      const n = heard.indexOf(l.id); if (n >= 0) heard.splice(n, 1); heard.push(l.id); 
      return { npc: l.npc, face: l.face, name: STAFF.find(q => q.id === l.npc).name, text: l.text.replace(/\{name\}/g, (host.player && host.player.name) || 'you').replace(/\{front\}/g, (host.context && host.context.front) || '') };
    }
    function speak(when, npc) {
      for (const h of words.querySelectorAll('small, .out')) h.remove();   // (the hint goes with the first thing said after the greeting)
      const l = line_(when, npc); if (!l) return null; const s = STAFF.find(q => q.id === l.npc); who.textContent = l.name; line.textContent = l.text;
      face.style.backgroundImage = `url("${url('faces')}")`; face.style.backgroundSize = '672px 240px';
      face.style.backgroundPosition = `${-112 * s.faces[l.face]}px ${-120 * s.row}px`;
      return STAFF.indexOf(s);
    }
    function pose(i, p, ms) { st.pose[i].p = p; st.pose[i].until = performance.now() + ms; redraw(); wait(); }
    // the one timer: to whichever comes first, a bartender's next move or a glass coming down
    function wait() {
      clearTimeout(timer); timer = 0; if (st.dead || st.paused || !st.ready || document.hidden) return;
      const next = Math.min(...st.pose.filter((q, i) => working(STAFF[i])).map(q => q.until), ...st.lifts.values(), ...[...st.bubs.values()].map(b => b.until),
        ...[...st.rolls.values()].map(q => (q.land > performance.now() ? performance.now() + 90 : q.until)));
      timer = setTimeout(() => {
        const now = performance.now() + 20;
        for (const [k, t] of st.lifts) if (t <= now) { st.lifts.delete(k); redraw(); }
        for (const [k, q] of st.rolls) {
          if (q.until <= now) { st.rolls.delete(k); redraw(); } else if (!q.down) { redraw(); if (q.land <= now) { q.down = true; q.land = 0; if (q.then) q.then(); } }
        }
        for (const [k, b] of st.bubs) if (b.until <= now) { st.bubs.delete(k); redraw(); }
        for (const q of st.pose) {
          if (q.until > now) continue;
          q.i++; const p = calm ? 'idle' : IDLE[q.i % IDLE.length]; q.until = now + (p === 'idle' ? 5000 : 3000) + Math.random() * 3000;
          if (p !== q.p) { q.p = p; redraw(); }
        }
        wait();
      }, Math.max(30, next - performance.now()));
    }
    function showTab() {
      const t = (host.tab && host.tab()) || []; tabl.replaceChildren(el('b', '', TEXT.tab));
      if (!t.length) tabl.append(el('div', '', TEXT.none));
      for (const q of t) { const m = MENU.find(x => x.id === q.itemId); if (m) tabl.append(el('div', '', `${q.count} x ${m.name}`)); }
    }
    // who the next order is for: me, one of the others, or '*' for the whole bar; only asked when somebody else is in
    const others = () => (host.room && host.buy ? host.room.list().filter(p => p.id !== ME) : []);
    function forWhom() {
      const l = others(); if (st.to !== ME && st.to !== '*' && !l.some(p => p.id === st.to)) st.to = ME; if (!l.length) st.to = ME;
      whom.hidden = !l.length; const at = whoms.scrollLeft;
      whoms.replaceChildren(...[[ME, TEXT.forMe], ['*', TEXT.bar], ...l.map(p => [p.id, p.name])].map(([id, name]) => {
        const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(st.to === id)); b.onclick = () => { st.to = id; forWhom(); };
        const row = PEOPLE.indexOf(id === ME ? me : (l.find(p => p.id === id) || {}).pid);
        if (row >= 0) { const i = el('i'); i.style.cssText = `background:url("${url('people')}") -144px ${-56 * row}px no-repeat`; b.prepend(i); }
        return b;
      })); whoms.scrollLeft = at;
    }
    function open(to) { st.to = typeof to === 'string' ? to : ME; showTab(); panel.hidden = false; forWhom(); const b = whoms.querySelector('[aria-pressed=true]'); if (b) whoms.scrollLeft = b.offsetLeft - whoms.offsetLeft - 60; }
    const buyText = (m, to) => (to === '*' ? `${m.name}s for everyone, on me!` : `A ${m.name} for ${(others().concat(host.room.list()).find(p => p.id === to) || {}).name || 'you'}, on me!`);
    // paid for by me: it stands before them at once and never rolls a die (nobody's back nine is wrecked by a friend)
    function buy(m) {
      const to = st.to, l = to === '*' ? others() : others().filter(p => p.id === to); panel.hidden = true;
      if (!l.length) { who.textContent = TEXT.menu; line.textContent = TEXT.left; return; }
      if (performance.now() - (st.buyAt || -1e9) < 4000) { who.textContent = TEXT.menu; line.textContent = TEXT.slow; return; }
      st.buyAt = performance.now(); host.room.send(`buy:${m.id}:${to}`); host.buy(m.id, l.length, to === '*');
      st.bubs.set(ME, { text: buyText(m, to), until: performance.now() + 9000 }); if (to === '*') { st.plate = m; seating(); raise(ME); }
      const i = speak('buy'); if (i != null) pose(i, m.pose, 3500); redraw(); wait();
    }
    function bought(from, m, to) {
      const p = others().find(q => q.id === from); if (!p) return;
      st.bubs.set(from, { text: buyText(m, to), until: performance.now() + 9000 }); redraw(); wait(); if (to !== '*' && to !== ME) return;
      const last = st.gift || (st.gift = new Map()), n = performance.now(); if (n - (last.get(from) || -1e9) < 3000) return; last.set(from, n);
      st.plate = m; seating(); if (host.treated) host.treated(m.id); raise(ME);
      const i = speak('treat'), e = el('span', 'out good'); e.append(el('strong', '', `${p.name} bought you a ${m.name}!`)); words.prepend(e); if (i != null) pose(i, m.pose, 3500);
    }
    function back() {
      if (!ask.hidden) { ask.hidden = true; return true; }
      if (!talk.hidden) { inp.blur(); talk.hidden = true; if (st.gaming) { gm.show(); gmFit(); } else dock.hidden = false; chatTick(); return true; }
      if (gm && gm.open) { if (!gm.back()) gamesShut(); return true; }
      if (!panel.hidden) { panel.hidden = true; return true; }
      if (big.hidden) return false; big.hidden = true; return true;
    }
    /* ---------- the games (games.js) ---------- */
    function gamesOpen() { st.gaming = true; st.orders = 0; dock.hidden = true; panel.hidden = true; gmFit(); gm.show(); gmFit(); chatTick(); calls(); }
    function gamesShut() { st.gaming = false; gm.hide(); gmFit(); dock.hidden = false; calls(); }
    const calls = () => { const c = gm ? gm.call : ''; call.hidden = !c; call.textContent = c === 'turn' ? '!' : '+'; };
    function chatTick() { if (!gm || !host.chat) return; gm.chat(host.chat.history()); if (gm.open) { st.unread = 0; fresh.hidden = true; } }
    function gamesMake() {
      if (!window.BarGames || gm) return; const g = host.games || {};
      gm = window.BarGames.make({
        me: ME, pid: me, name: (host.player && host.player.name) || 'Player', url, img, games: g.net || null, load: g.load, save: g.save, sound: g.sound,
        list: () => (host.room ? host.room.list() : [{ id: ME, name: 'Player' }]), quote: line_, tv: () => tv, badge: calls, chatSend: host.chat ? chatSend : null, size: () => gmFit(), chat: () => { if (host.chat) { gm.hide();
          gmFit(); chatOpen(); } }, close: gamesShut,
        // (loud: the others see it too; whoever is muted says nothing here either)
        bubble(id, text, loud) { const p = id === ME ? null : others().find(q => q.id === id); if (id !== ME && (!p || (host.chat && host.chat.muted.includes(p.pid)))) return;
          st.bubs.set(id, { text, until: performance.now() + 7000 }); if (loud && g.net) g.net.send({ say: text }); redraw(); wait(); },
        serve(id) { const m = item(id); if (m) { st.plate = m; seating(); redraw(); } }, buy(id, to) { st.to = to; buy(item(id)); }
      }); all.append(gm.el); gmFit(); calls();
    }
    const gamble = m => m.dice && where === 'turn';
    function dare(m) {
      aPic.style.cssText = `background:url("${url('icons')}") ${-96 * m.icon}px 0/576px 80px no-repeat`; aName.textContent = m.name; aText.textContent = (m.warn || TEXT.gamble);
      bRoll.onclick = () => { ask.hidden = true; order(m); }; panel.hidden = true; ask.hidden = false;
    }
    function toss(id, v, then) { const n = performance.now(); st.rolls.set(id, { v, face: v - 1, land: n + (calm ? 1 : 1400), until: n + 9000, down: false, then }); redraw(); wait(); }
    async function order(m) {
      if (st.busy) return; st.busy = true; for (const b of grid.children) b.disabled = true;
      let r = null; try { r = await host.order(m.id); } catch (e) { r = null; }
      if (st.dead) return;
      st.busy = false; for (const b of grid.children) b.disabled = false;
      panel.hidden = ask.hidden = true; if (r && r.error === 'limit') { speak('limit'); return; }
      if (!r || !r.ok) { who.textContent = TEXT.menu; line.textContent = TEXT.sorry; return; }
      if (r.roll) {   // (the game rolled and has already kept it: this only shows it)
        big.hidden = true;   // (it would hide the die)
        st.orders++; st.plate = m; seating(); const i = speak(['order', 'order_' + m.id]); who.textContent = m.name; line.textContent = TEXT.rolling; if (i != null) pose(i, m.pose, 1400);
        if (host.room) host.room.send(`roll:${m.id}:${r.roll.value}`);
        toss(ME, r.roll.value, () => {
          const o = r.outcome, k = speak(o.good ? 'good' : m.id === 'whiskey' ? ['bad', 'bad_whiskey'] : 'bad');
          const e = el('span', 'out ' + (o.good ? 'good' : 'bad')); e.append(el('strong', '', o.title), ' ' + o.text); words.prepend(e); if (k != null) pose(k, 'chat', 3500);
        });
        return;
      }
      const i = speak(++st.orders > 3 && st.orders % 2 === 0 ? 'many' : ['order', 'order_' + m.id]); if (i != null) pose(i, m.pose, 3500);
      st.plate = m; seating(); redraw();
    }
    function raise(id) { st.lifts.set(id, performance.now() + 1600); redraw(); wait(); }
    function cheers() { raise(ME); if (host.room) host.room.send('cheers'); const i = speak('cheers'); if (i != null) pose(i, 'serve', 2200); }

    /* ---------- the chat ---------- */
    let known = null, acting = '';
    const bubEnd = t => performance.now() + 12000 + Math.max(0, t.length - 60) * 60;   // 12 s, a long one up to 20
    const clock = t => {
      const d = new Date(t), day = d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ';
      return day + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    };
    function chatFill() {
      const l = host.chat.history(), stuck = log.scrollHeight - log.scrollTop - log.clientHeight < 40, was = known; known = new Set(l.map(m => m.id));
      for (const m of l) {
        if (!was || was.has(m.id) || m.from === ME || Date.now() - m.at > 60000) continue;   // (what was said before I came in makes no bubbles)
        st.bubs.set(m.from, { text: m.text, until: bubEnd(m.text) }); if (talk.hidden) st.unread++;
      }
      fresh.hidden = !st.unread || !talk.hidden; fresh.textContent = Math.min(99, st.unread); chatTick(); redraw(); wait(); if (talk.hidden) return;
      log.replaceChildren(...l.map(m => {
        const e = el('div', m.mine ? 'msg own' : 'msg'); e.append(el('b', '', m.name), m.text, el('time', '', clock(m.at)));
        if (m.mine || host.chat.canModerate) e.onclick = () => { acting = acting === m.id ? '' : m.id; chatFill(); };
        if (acting === m.id) {
          const a = el('div', 'act'), d = el('button', '', TEXT.del); d.onclick = ev => { ev.stopPropagation(); acting = ''; host.chat.remove(m.id); }; a.append(d);
          if (host.chat.canModerate && !m.mine) { const u = el('button', '', TEXT.mute); u.onclick = ev => { ev.stopPropagation(); acting = ''; host.chat.mute(m.pid, true); }; a.append(u); }
          e.append(a);
        }
        return e;
      }));
      if (host.chat.canModerate) for (const p of host.chat.muted) { const b = el('button', '', `${TEXT.unmute} ${p}`); b.onclick = () => host.chat.mute(p, false); log.append(b); }
      if (!l.length) log.append(el('p', '', TEXT.quiet)); if (stuck) log.scrollTop = log.scrollHeight;
    }
    const chatNote = t => { note.textContent = t || (host.chat.status() === 'online' ? TEXT.pub : TEXT.off); };
    function chatOpen() { talk.hidden = false; dock.hidden = true; st.unread = 0; chatNote(); chatFill(); lift(); log.scrollTop = log.scrollHeight; }
    async function chatSend(text) {
      if (!text.trim()) return true; let q = null; try { q = await host.chat.send(text); } catch (e) { q = null; } if (st.dead) return false;
      if (q && q.ok) { st.bubs.set(ME, { text: text.trim(), until: bubEnd(text) }); log.scrollTop = log.scrollHeight; chatNote(); redraw(); wait(); return true; }
      chatNote(q && q.error === 'muted' ? TEXT.muted : TEXT.unsent); return false;
    }
    write.onsubmit = async e => { e.preventDefault(); const t = inp.value; inp.value = ''; if (!await chatSend(t) && !inp.value) inp.value = t; };
    for (const t of QUICK) { const b = el('button', '', t); b.type = 'button'; b.onclick = () => chatSend(t); quick.append(b); }
    log.onscroll = () => { st.stuck = log.scrollHeight - log.scrollTop - log.clientHeight < 40; };
    bChat.onclick = chatOpen; cShut.onclick = back;

    function tap(e) {
      if (!st.ready) return;
      const b = scene.getBoundingClientRect(), x = (e.clientX - b.left) / scale + ox, y = (e.clientY - b.top) / scale + oy;
      if (tv && Math.abs(x - TV.x - TV.w / 2) < 32 && Math.abs(y - TV.y - TV.h / 2) < 22) { big.hidden = false; bigDraw(); const i = speak('tv'); if (i != null) pose(i, 'chat', 3000); return; }
      if (st.plate) { const [px, py] = plateBox(st.seat); if (Math.abs(x - px - PW / 2) < 14 && y > py - 4 && y < py + PH + 4) { st.plate = null; seating(); redraw(); return; } }
      const s = STAFF.findIndex(q => working(q) && Math.abs(x - q.x) < 21 && y > 150 && y < 212);
      const pal = [...st.sat].find(([k, p]) => p.id !== ME && Math.abs(x - SEATS[k][0]) < 16 && y > SEATS[k][1] - 44 && y < SEATS[k][1] + 26);
      if (pal && host.buy) { open(pal[1].id); return; }
      if (s >= 0) {   // (a fourth tap within eight seconds is poking)
        const n = performance.now(); st.pokes = st.pokes.filter(t => n - t < 8000); st.pokes.push(n); const poke = st.pokes.length > 3; if (poke) st.pokes = []; speak(poke ? 'poke' : 'chat', STAFF[s].id); pose(s, 'chat', 3000); return; }
      if (y < 205 || y > 320) return;
      let k = 0; SEATS.forEach((q, i) => { if (Math.abs(q[0] - x) < Math.abs(SEATS[k][0] - x)) k = i; });
      if (!st.sat.has(k)) { st.seat = k; seating(); st.moved = true; keep(); redraw(); }
    }
    for (const m of MENU) {
      const b = el('button'), i = el('i'); i.style.cssText = `background-image:url("${url('icons')}");background-size:576px 80px;background-position:${-96 * m.icon}px 0`;
      b.append(i, m.name); b.onclick = () => (st.to !== ME ? buy(m) : gamble(m) && !(host.had && host.had(m.id)) ? dare(m) : order(m)); grid.append(b);
    }
    bGames.onclick = gamesOpen; bMenu.onclick = () => open(); bCheers.onclick = cheers; big.onclick = () => { big.hidden = true; }; shut.onclick = bNever.onclick = back; exit.onclick = () => host.exit(); scene.onclick = tap;
    const vis = () => { if (!document.hidden) { redraw(); wait(); } else { clearTimeout(timer); timer = 0; } tvRun(); };
    // people come and go: with the fourth the second bartender comes in, and she goes again after
    const crowd = () => { const n = people(); if (!st.ready) return; seating(); redraw(); if (!panel.hidden) forWhom(); if (n !== st.people) { st.people = n; wait(); } };
    const undo = []; if (host.room) undo.push(host.room.subscribe(crowd), host.room.onEvent(e => { if (e.type === 'cheers') raise(e.from);
      const g = /^buy:(\w+):([\w*]+)$/.exec(e.type), gm = g && item(g[1]); if (gm) bought(e.from, gm, g[2]);
      const q = /^roll:(\w+):([1-6])$/.exec(e.type), m = q && item(q[1]); if (m && m.dice) toss(e.from, +q[2], () => { st.bubs.set(e.from, { text: `${m.name}: rolled a ${q[2]}!`, until: performance.now() + 7500 }); });
    }));
    if (host.chat) undo.push(host.chat.subscribe(chatFill), host.chat.onStatus(() => chatNote()));
    const vv = window.visualViewport; if (vv) { const both = () => { lift(); gmFit(); }; vv.addEventListener('resize', both); vv.addEventListener('scroll', both); undo.push(() => { vv.removeEventListener('resize', both);
      vv.removeEventListener('scroll', both); }); }
    // (watches its own size: an iPhone's resize event comes before the turned page has its new size)
    const ro = new ResizeObserver(layout); ro.observe(root); document.addEventListener('visibilitychange', vis);

    Promise.all(FILES.map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(img[n] = i); i.onerror = no; i.src = url(n); }))).then(() => {
      if (st.dead) return;
      st.ready = true; seating(); st.people = people(); gamesMake(); if (host.chat) chatFill(); bMenu.disabled = bCheers.disabled = bGames.disabled = false; const now = performance.now();
        st.pose.forEach((q, i) => { q.until = now + 3000 + i * 1700; });
      const c = host.context || {}, i = speak(where === 'turn' ? (c.front ? ['turn', c.mood || 'turnOk'] : 'turn') : 'greet'); if (i != null) st.pose[i].p = 'chat'; layout(); wait(); tvRun(); if (!saved.seat && saved.seat !== 0) tabHint();
    }, () => { if (!st.dead) line.textContent = TEXT.fail; });
    function tabHint() { const h = el('small', '', TEXT.hint); h.style.cssText = 'display:block;margin-top:6px;color:#cdb48c;font-size:14px'; words.append(h); }
    layout();

    return {
      unmount() {
        if (st.dead) return; if (st.ready) keep(); if (gm) gm.stop(); st.dead = true; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(tvT);
        ro.disconnect(); for (const f of undo) f(); document.removeEventListener('visibilitychange', vis); sh.replaceChildren();
      },
      pause() { st.paused = true; clearTimeout(timer); timer = 0; clearTimeout(tvT); tvT = 0; },
      resume() { if (st.paused) { st.paused = false; redraw(); wait(); tvRun(); } },
      back, tv: () => tv, games: () => gm
    };
  }
  window.GalenaBar = { version: 1, mount };
}());
