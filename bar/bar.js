// bar.js: Woodbine's bar, a flat pixel-art scene. window.GalenaBar.mount(root, host) fills an empty full-screen element and returns
// { unmount, pause, resume, back }. All of its page lives in a shadow root and it reaches the game only through `host`, so either can change
// without the other. Nothing runs between changes: one timer waits for the next thing to happen, and a frame is drawn only then.
(function () {
  'use strict';

  /* ---------- tables: what there is. Ids are for good (they will be saved and sent). ---------- */
  const W = 272, H = 589;   // the room's own pixels
  // icon: the column in icons.webp and small.webp; pose: the bartender's while making it
  const MENU = [
    { id: 'hot_dog', name: 'Hot dog', kind: 'food', icon: 0, pose: 'chat' },
    { id: 'beer', name: 'Beer', kind: 'drink', icon: 1, pose: 'serve' },
    { id: 'burger', name: 'Burger', kind: 'food', icon: 2, pose: 'chat' },
    { id: 'whiskey', name: 'Whiskey', kind: 'drink', icon: 3, pose: 'pour' },
    { id: 'soda', name: 'Soda', kind: 'drink', icon: 4, pose: 'reach' },
    { id: 'pretzel', name: 'Pretzel', kind: 'food', icon: 5, pose: 'chat' }
  ];
  const POSES = ['idle', 'pour', 'serve', 'shake', 'wipe', 'reach', 'restock', 'chat'];
  // row: in bartenders.webp and faces.webp; x: where she stands; from: how many people at the bar bring her in; faces: the columns of faces.webp
  const STAFF = [
    { id: 'rachel', name: 'Rachel', row: 0, x: 131, from: 0, faces: { happy: 0, laugh: 1, calm: 2, shock: 3, wink: 4, think: 5 } },
    { id: 'debra', name: 'Debra', row: 1, x: 88, from: 4, faces: { happy: 0, laugh: 1, grump: 2, eyeroll: 3, think: 4, chat: 5 } }
  ];
  const IDLE = ['idle', 'chat', 'idle', 'wipe', 'idle', 'restock', 'shake'];
  // the eight stools: x, the top of the back, and where a plate or glass stands on the counter
  const SEATS = [[20, 217, 44, 217], [47, 230, 70, 219], [83, 234, 104, 221], [119, 236, 138, 222], [156, 236, 176, 221], [196, 232, 213, 218], [229, 228, 208, 217], [254, 213, 232, 213]];
  const LINES = [
    { npc: 'rachel', when: 'greet', face: 'happy', text: 'Look who it is! Best swing in Stockton. Sit anywhere, hon.' },
    { npc: 'rachel', when: 'greet', face: 'laugh', text: 'You made it! I was this close to talking to the pretzels.' },
    { npc: 'rachel', when: 'greet', face: 'wink', text: 'Hey, you! I saved you every stool.' },
    { npc: 'debra', when: 'greet', face: 'grump', text: 'Spikes off the stool. I just wiped that.' },
    { npc: 'debra', when: 'greet', face: 'eyeroll', text: 'Oh good. Another golfer with a story.' },
    { npc: 'rachel', when: 'order', face: 'wink', text: 'Coming right up. You earned it, whatever you shot.' },
    { npc: 'rachel', when: 'order', face: 'laugh', text: 'Great choice! I say that to everybody, but I mean it with you.' },
    { npc: 'rachel', when: 'order', face: 'happy', text: 'Ooh, yes. That pairs beautifully with a three-putt.' },
    { npc: 'rachel', when: 'order', face: 'calm', text: 'One of those, and zero judgment. Okay, a little judgment.' },
    { npc: 'debra', when: 'order', face: 'grump', text: 'Fine. But you carry that the way you putt and I am not mopping.' },
    { npc: 'debra', when: 'order', face: 'think', text: 'That should help your back nine. Nothing else has.' },
    { npc: 'debra', when: 'many', face: 'eyeroll', text: 'Another one? You know the cart has a weight limit.' },
    { npc: 'rachel', when: 'many', face: 'shock', text: 'Wow! Somebody came hungry!' },
    { npc: 'rachel', when: 'many', face: 'laugh', text: 'I am going to need a bigger tab!' },
    { npc: 'rachel', when: 'cheers', face: 'happy', text: 'Cheers! May your next one find the short grass!' },
    { npc: 'rachel', when: 'cheers', face: 'laugh', text: 'Cheers! To the ones that stayed in bounds!' },
    { npc: 'debra', when: 'cheers', face: 'chat', text: 'Cheers. To your scorecard, may it rest in peace.' },
    { npc: 'rachel', when: 'chat', face: 'think', text: 'You know what I love about your swing? There is just so much of it.' },
    { npc: 'rachel', when: 'chat', face: 'calm', text: 'Somebody left a 7 iron in the restroom again. I do not ask.' },
    { npc: 'rachel', when: 'chat', face: 'happy', text: 'You look like somebody who is about to par something.' },
    { npc: 'rachel', when: 'chat', face: 'shock', text: 'You hit it WHERE? No, no, that is impressive. In its way.' },
    { npc: 'rachel', when: 'chat', face: 'wink', text: 'That was not a bad shot. The hole was just in the wrong place.' },
    { npc: 'rachel', when: 'chat', face: 'laugh', text: 'Is it a lost ball if you know exactly which pond it is in?' },
    { npc: 'debra', when: 'chat', face: 'eyeroll', text: 'I have seen better lies in a marriage.' },
    { npc: 'debra', when: 'chat', face: 'think', text: 'You ever think about bowling? It has gutters. You would feel at home.' },
    { npc: 'debra', when: 'chat', face: 'happy', text: 'I like you. You make everybody else feel good about their game.' }
  ];
  const TEXT = { test: 'Leave (test)', before: 'Leave', after: 'Leave', turn: 'To the 10th tee', menu: 'Menu', cheers: 'Cheers', tab: 'Your tab', none: 'Nothing on your tab yet.',
    close: 'Close', hint: 'Tap a stool to move, a bartender to talk, or your food to finish it.', fail: 'The bar is closed for a moment. Try again later.', sorry: 'The kitchen lost that one. Try again.' };
  const FILES = ['room', 'front', 'stools', 'bartenders', 'faces', 'icons', 'small', 'guest'];

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0}
    .all{position:absolute;inset:0;overflow:hidden;background:#211916;color:#f6e9d2;font:500 15px/1.35 Barlow,system-ui,sans-serif;
      -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
    .scene{position:absolute;inset:0;overflow:hidden;touch-action:manipulation}
    canvas{position:absolute;display:block}
    .tag{position:absolute;transform:translate(-50%,-50%);padding:1px 7px;background:#14100e;border:2px solid #f2b632;color:#fff;font:600 13px/18px Oswald,sans-serif;white-space:nowrap;pointer-events:none}
    button{font:600 17px/1 Oswald,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff3dc;background:#7c2413;border:3px solid #14100e;
      box-shadow:inset 0 3px 0 #b5432a,inset 0 -3px 0 #55160b;min-height:50px;padding:0 14px;cursor:pointer;touch-action:manipulation;border-radius:0}
    button:active{box-shadow:inset 0 -3px 0 #b5432a,inset 0 3px 0 #55160b}
    button:disabled{opacity:.5}
    button:focus-visible{outline:3px solid #f2b632;outline-offset:1px}
    .exit{position:absolute;left:12px;min-height:44px;font-size:15px;background:#2b2521;box-shadow:inset 0 3px 0 #4d443d,inset 0 -3px 0 #171311}
    .dock{position:absolute;left:12px;right:12px;display:flex;flex-direction:column;justify-content:flex-end;gap:10px}
    .say{display:flex;align-items:flex-end;min-height:104px;background:#14100e;border:3px solid #c07a2c;box-shadow:0 0 0 3px #14100e}
    .say i{flex:none;width:112px;height:120px;margin-top:-22px;background-repeat:no-repeat;image-rendering:pixelated}
    .say div{flex:1;align-self:center;padding:10px 12px 10px 4px}
    .say b{display:block;font:600 14px/1.2 Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632;margin-bottom:3px}
    .row{display:flex;gap:10px}.row button{flex:1}
    .panel{position:absolute;left:12px;right:12px;padding:14px;background:#2a1a12;border:3px solid #c07a2c;box-shadow:0 0 0 3px #14100e;overflow-y:auto;touch-action:pan-y}
    .panel[hidden]{display:none}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .grid button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:112px;padding:6px 2px;font-size:14px;background:#4a2c1b;
      box-shadow:inset 0 3px 0 #6d4429,inset 0 -3px 0 #301a0f}
    .grid i{width:96px;height:80px;background-repeat:no-repeat;image-rendering:pixelated;max-width:100%}
    .tabl{margin:12px 2px;font:400 15px/1.5 "Courier Prime",monospace;color:#f3dfbd}
    .tabl b{display:block;font:600 14px Oswald,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f2b632}
    .panel>button{width:100%}
  `;

  function mount(root, host) {
    const sh = root.shadowRoot || root.attachShadow({ mode: 'open' });
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const where = (host.context && host.context.where) || 'before', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const url = n => host.assetBase + 'img/' + n + '.webp' + (host.assetQuery || '');
    const saved = (host.load && host.load()) || {}, img = {};
    const st = {
      dead: false, paused: false, ready: false, seat: SEATS[saved.seat] ? saved.seat : 5, plate: null, lift: 0, busy: false, orders: 0,
      pose: STAFF.map((s, i) => ({ p: 'idle', i: i * 3, until: 0 })), used: {}
    };

    // everyone at the bar, me included; just me while the host has no room of others
    const people = () => { let n = 1; try { if (host.room) n = Math.max(1, host.room.list().length); } catch (e) { n = 1; } return n; };
    const working = s => st.people >= s.from;
    st.people = people();

    /* ---------- the page ---------- */
    const style = el('style'); style.textContent = CSS;
    const all = el('div', 'all'), scene = el('div', 'scene'), cv = el('canvas'), tag = el('div', 'tag', (host.player && host.player.name) || 'Player');
    const exit = el('button', 'exit', TEXT[where] || TEXT.before), dock = el('div', 'dock'), say = el('div', 'say'), face = el('i'), words = el('div');
    const who = el('b'), line = el('p'), row = el('div', 'row'), bMenu = el('button', '', TEXT.menu), bCheers = el('button', '', TEXT.cheers);
    const panel = el('div', 'panel'), grid = el('div', 'grid'), tabl = el('div', 'tabl'), shut = el('button', '', TEXT.close);
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The bar: eight stools, the bartender'); line.setAttribute('aria-live', 'polite');
    words.append(who, line); say.append(face, words); row.append(bMenu, bCheers); dock.append(say, row);
    panel.append(grid, tabl, shut); panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', TEXT.menu);
    scene.append(cv, tag); all.append(scene, dock, exit, panel); sh.replaceChildren(style, all);
    who.textContent = 'The bar'; line.textContent = '...'; tag.hidden = true; bMenu.disabled = bCheers.disabled = true;
    const low = document.createElement('canvas'); low.width = W; low.height = H;   // the room at its own size, scaled up whole

    /* ---------- drawing ---------- */
    let raf = 0, timer = 0, scale = 1, oy = 0, ox = 0;
    const plateBox = () => { const s = SEATS[st.seat]; return [s[2] - 11, s[3] - 18]; };
    function draw() {
      raf = 0; if (st.dead || st.paused || !st.ready || document.hidden) return;
      const c = low.getContext('2d'); c.drawImage(img.room, 0, 0);
      STAFF.forEach((s, i) => working(s) && c.drawImage(img.bartenders, POSES.indexOf(st.pose[i].p) * 46, s.row * 62, 46, 62, s.x - 23, 215 - 62, 46, 62));
      c.drawImage(img.front, 0, 180);
      const s = SEATS[st.seat], up = st.lift;
      if (st.plate && !up) { const [x, y] = plateBox(); c.drawImage(img.small, st.plate.icon * 22, 0, 22, 18, x, y, 22, 18); }
      c.drawImage(img.guest, s[0] - 18, s[1] - 46 - up);
      if (up) c.drawImage(img.small, (st.plate || MENU[1]).icon * 22, 0, 22, 18, s[0] + 12, s[1] - 52, 22, 18);
      c.drawImage(img.stools, 0, 205);
      const d = cv.getContext('2d'); d.imageSmoothingEnabled = false; d.drawImage(low, 0, 0, cv.width, cv.height);
      tag.style.left = (s[0] - ox) * scale + 'px'; tag.style.top = (s[1] + 9 - oy) * scale + 'px'; tag.hidden = false;
    }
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
      dock.style.bottom = panel.style.bottom = 12 + sf.bottom + 'px'; panel.style.maxHeight = vh - sf.top - sf.bottom - 24 + 'px'; exit.style.top = sf.top + 10 + 'px';
      redraw();
    }

    /* ---------- what happens ---------- */
    function speak(when, npc) {
      const h = words.querySelector('small'); if (h) h.remove();   // (the hint goes with the first thing said after the greeting)
      const all_ = LINES.filter(l => l.when === when && (npc ? l.npc === npc : working(STAFF.find(q => q.id === l.npc)))), used = st.used[when + (npc || '')] || (st.used[when + (npc || '')] = []);
      let pool = all_.filter(l => !used.includes(l)); if (!pool.length) { used.length = 0; pool = all_; }
      const l = pool[Math.random() * pool.length | 0]; if (!l) return null;
      used.push(l); const s = STAFF.find(q => q.id === l.npc);
      who.textContent = s.name; line.textContent = l.text;
      face.style.backgroundImage = `url("${url('faces')}")`; face.style.backgroundSize = '672px 240px';
      face.style.backgroundPosition = `${-112 * s.faces[l.face]}px ${-120 * s.row}px`;
      return STAFF.indexOf(s);
    }
    function pose(i, p, ms) { st.pose[i].p = p; st.pose[i].until = performance.now() + ms; redraw(); wait(); }
    // the one timer: to whichever comes first, a bartender's next move or a glass coming down
    function wait() {
      clearTimeout(timer); timer = 0; if (st.dead || st.paused || !st.ready || document.hidden) return;
      const next = Math.min(...st.pose.filter((q, i) => working(STAFF[i])).map(q => q.until), st.liftTo || Infinity);
      timer = setTimeout(() => {
        const now = performance.now() + 20;
        if (st.liftTo && st.liftTo <= now) { st.lift = 0; st.liftTo = 0; redraw(); }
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
    function open() { showTab(); panel.hidden = false; }
    function back() { if (panel.hidden) return false; panel.hidden = true; return true; }
    async function order(m) {
      if (st.busy) return; st.busy = true; for (const b of grid.children) b.disabled = true;
      let r = null; try { r = await host.order(m.id); } catch (e) { r = null; }
      if (st.dead) return;
      st.busy = false; for (const b of grid.children) b.disabled = false;
      back(); if (!r || !r.ok) { who.textContent = TEXT.menu; line.textContent = TEXT.sorry; return; }
      const i = speak(++st.orders > 3 && st.orders % 2 === 0 ? 'many' : 'order'); if (i != null) pose(i, m.pose, 3500);
      st.plate = m; redraw();
    }
    function cheers() { st.lift = 4; st.liftTo = performance.now() + 1600; const i = speak('cheers'); if (i != null) pose(i, 'serve', 2200); redraw(); wait(); }
    function tap(e) {
      if (!st.ready) return;
      const b = scene.getBoundingClientRect(), x = (e.clientX - b.left) / scale + ox, y = (e.clientY - b.top) / scale + oy;
      if (st.plate) { const [px, py] = plateBox(); if (Math.abs(x - px - 11) < 13 && Math.abs(y - py - 9) < 12) { st.plate = null; redraw(); return; } }
      const s = STAFF.findIndex(q => working(q) && Math.abs(x - q.x) < 21 && y > 150 && y < 212);
      if (s >= 0) { speak('chat', STAFF[s].id); pose(s, 'chat', 3000); return; }
      if (y < 205 || y > 320) return;
      let k = 0; SEATS.forEach((q, i) => { if (Math.abs(q[0] - x) < Math.abs(SEATS[k][0] - x)) k = i; });
      if (k !== st.seat) { st.seat = k; if (host.save) host.save(Object.assign({}, saved, { seat: k })); redraw(); }
    }
    for (const m of MENU) {
      const b = el('button'), i = el('i'); i.style.cssText = `background-image:url("${url('icons')}");background-size:576px 80px;background-position:${-96 * m.icon}px 0`;
      b.append(i, m.name); b.onclick = () => order(m); grid.append(b);
    }
    bMenu.onclick = open; bCheers.onclick = cheers; shut.onclick = back; exit.onclick = () => host.exit(); scene.onclick = tap;
    const vis = () => { if (!document.hidden) { redraw(); wait(); } else { clearTimeout(timer); timer = 0; } };
    // (watches its own size: an iPhone's resize event comes before the turned page has its new size)
    // people come and go: with the fourth the second bartender comes in, and she goes again after
    const crowd = () => { const n = people(); if (n === st.people) return; st.people = n; redraw(); wait(); };
    const unroom = host.room ? host.room.subscribe(crowd) : null;
    const ro = new ResizeObserver(layout); ro.observe(root); document.addEventListener('visibilitychange', vis);

    Promise.all(FILES.map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(img[n] = i); i.onerror = no; i.src = url(n); }))).then(() => {
      if (st.dead) return;
      st.ready = true; bMenu.disabled = bCheers.disabled = false; const now = performance.now(); st.pose.forEach((q, i) => { q.until = now + 3000 + i * 1700; });
      const i = speak('greet'); if (i != null) st.pose[i].p = 'chat'; layout(); wait(); if (!saved.seat && saved.seat !== 0) tabHint();
    }, () => { if (!st.dead) line.textContent = TEXT.fail; });
    function tabHint() { const h = el('small', '', TEXT.hint); h.style.cssText = 'display:block;margin-top:6px;color:#cdb48c;font-size:14px'; words.append(h); }
    layout();

    return {
      unmount() {
        if (st.dead) return; st.dead = true; cancelAnimationFrame(raf); clearTimeout(timer);
        ro.disconnect(); if (unroom) unroom(); document.removeEventListener('visibilitychange', vis); sh.replaceChildren();
      },
      pause() { st.paused = true; clearTimeout(timer); timer = 0; },
      resume() { if (st.paused) { st.paused = false; redraw(); wait(); } },
      back
    };
  }
  window.GalenaBar = { version: 1, mount };
}());
