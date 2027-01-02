// tv.js: what is on the bar's television: an 8-bit football game, Chicago against Green Bay, and Chicago is always ahead. window.BarTV.make(ctx, rnd)
// gives { tick(seconds), draw(), score }: a picture of TW x TH pixels painted on ctx. All of it is drawn here (no picture files, no team logos), it knows
// nothing of the bar or the golf game, and bar.js decides when it runs. BarTV.live(ctx, hear) is the same game on every phone: a new one each SLOT, its dice
// thrown from the clock, played in steps of a tenth of a second up to now; hear(kind, what) tells what happened (for the bets, games.js). The score rules are in `next` and `settle`: Green Bay never gets a score that
// would draw it level, and a new game is joined with Chicago a touchdown up.
(function () {
  'use strict';
  const TW = 108, TH = 68, TOP = 9, MID = 39, YD = 4, EZ = 10 * YD;   // the screen; the score strip; the field's middle row; pixels a yard; an end zone
  const ink = { K: '#000000', W: '#fcfcfc', R: '#f87858', Y: '#f8b800', B: '#a05000', G: '#00a800', g: '#009000', U: '#0058f8', D: '#101c50', O: '#f86000', P: '#004c1c' };
  const TEAMS = [
    { s: 'CHI', n: 'BEARS', d: 1, c: ink.O, kit: { H: '#1c2c78', T: ink.O, F: '#f0b088', J: '#1c2c78', N: ink.O, P: ink.W, S: ink.O } },
    { s: 'GB', n: 'PACKERS', d: -1, c: ink.Y, kit: { H: ink.Y, T: ink.P, F: '#d89068', J: ink.P, N: ink.Y, P: ink.Y, S: ink.W } }
  ];
  // the players, facing right: Helmet, sTripe, Face, Jersey, Number, Pants, Socks
  const ART = {
    run0: ['..HTH..', '.HHTHF.', '.HHHFF.', '.JJJJ..', 'FJNNJF.', '.JJJJ..', '.PPPP..', 'PP..PP.', 'S....S.'],
    run1: ['..HTH..', '.HHTHF.', '.HHHFF.', '.JJJJ..', '.JNNJF.', '.FJJJ..', '.PPPP..', '..PPP..', '..S.S..'],
    set: ['.......', '.......', '...HTH.', '..HHTHF', 'JJJHHF.', 'PJNJJ..', 'PPJJF..', 'P.P.F..', 'S.S.F..'],
    down: ['.......', '.......', '.......', '.......', '.......', '.......', '.PJJHH.', 'PPNJTHF', 'SPPJJF.'],
    joy: ['F.HTH.F', 'FHHTHFF', 'JHHHFFJ', 'JJJJJJJ', '.JNNJ..', '.JJJJ..', '.PPPP..', '.PP.PP.', '.S...S.']
  };
  // capitals and digits, 5 x 7, a row to a hex pair
  const FONT = {};
  ('A0E11111F111111 B1E11111E11111E C0E11101010110E D1E11111111111E E1F10101E10101F F1F10101E101010 G0E11101711110F H1111111F111111 I0E04040404040E '
    + 'K11121418141211 L1010101010101F M111B1515111111 N11191513111111 O0E11111111110E P1E11111E101010 Q0E11111115120D R1E11111E141211 S0F10100E01011E T1F040404040404 '
    + 'U1111111111110E V11111111110A04 W11111115151B11 Y11110A04040404 00E11131519110E 1040C040404040E 20E11010608101F 31F02040601110E 402060A121F0202 '
    + '51F101E0101110E 60608101E11110E 71F010204080808 80E11110E11110E 90E11110F01020C !04040404040004 &0C12140815120D').split(' ').forEach(q => {
    FONT[q[0]] = q.slice(1).match(/../g).map(h => parseInt(h, 16));
  });
  const QTR = ['1ST', '2ND', '3RD', '4TH'];

  function make(ctx, rnd = Math.random, hear = () => {}) {
    const box = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    function text(s, x, y, c, k = 1) {   // x: the left end, or null for the middle of the screen
      x = x === null ? Math.round((TW - (s.length * 6 - 1) * k) / 2) : x; ctx.fillStyle = c;
      for (const ch of s) { const g = FONT[ch]; if (g) g.forEach((r, j) => { for (let i = 0; i < 5; i++) if (r >> (4 - i) & 1) ctx.fillRect(x + i * k, y + j * k, k, k); }); x += 6 * k; }
    }
    function man(t, art, x, y, flip, k = 1) {   // x, y: between the feet
      const kit = TEAMS[t].kit, a = ART[art]; x = Math.round(x) - 3 * k; y = Math.round(y) - 9 * k;
      for (let j = 0; j < 9; j++) for (let i = 0; i < 7; i++) { const q = a[j][flip ? 6 - i : i]; if (q !== '.') { ctx.fillStyle = kit[q]; ctx.fillRect(x + i * k, y + j * k, k, k); } }
    }
    const pick = a => a[rnd() * a.length | 0], rand = (a, b) => a + rnd() * (b - a);

    /* ---------- the game ---------- */
    // at: the line of scrimmage in yards from Chicago's goal line; Chicago goes right
    const g = { sc: [0, 0], q: 0, clock: 300, t: 0, at: 30, down: 1, to: 10 };
    let now = null, t = 0, no = 0, qn = 0, sacks = 0;   // (no: plays and kicks so far; qn: quarters; sacks: Green Bay's quarterback's, this quarter)
    const own = (t_, y) => (t_ ? 100 - y : y), lead = () => g.sc[0] - g.sc[1];   // (own: yards from the team's own goal line)
    function fresh(q, a, b) { Object.assign(g, { sc: [a, b], q, clock: 300, t: rnd() < .6 ? 0 : 1, down: 1, to: 10 }); g.at = own(g.t, 25 + (rnd() * 30 | 0)); }
    function turn(at) { g.t = 1 - g.t; g.at = Math.max(5, Math.min(95, at)); g.down = 1; g.to = 10; }
    const card = (kind, ms, more) => Object.assign({ kind, end: ms }, more);

    // what comes next: a play, chosen with its result
    function next() {
      if (g.clock <= 0) {
        hear('quarter', { qn: qn++, sacks }); sacks = 0;
        if (g.q === 3) return card('final', 6);
        g.q++; g.clock = 300; return card('board', 3);
      }
      const o = g.t, up = own(o, g.at), left = 100 - up;
      if (g.down === 4) {
        if (left <= 35 && (o === 0 || lead() > 3)) return card('kick', 3.4, { no: ++no, good: o === 0 || rnd() < .6 });
        if (left > 45) return play('punt', 0);
      }
      // (Green Bay's quarterback spends much of the day on his back: about six sacks a game; Chicago's hardly ever)
      const r = rnd(), sack = o ? .3 : .03; let kind = r < sack ? 'sack' : pick(['run', 'run', 'run', 'run', 'pass', 'pass', 'pass', 'pass', 'miss']);
      if (o === 1 && kind !== 'sack' && rnd() < .07) kind = 'int';
      let gain = kind === 'run' ? rand(-1, 9) : kind === 'pass' ? rand(4, 20) : kind === 'sack' ? rand(-8, -3) : 0;
      if (kind !== 'sack' && gain && rnd() < (o ? .03 : .1)) gain += rand(15, 50);
      gain = Math.round(gain);
      if (gain >= left && o === 1 && lead() <= 7) { if (kind === 'pass') kind = 'int'; else gain = left - 1; }   // (not today)
      return play(kind, Math.max(-up + 1, Math.min(left, gain)));
    }
    // once a play is over: the down, the ball, the score; and what is shown before the next one
    function settle(p) {
      const o = g.t, d = TEAMS[o].d; g.clock = Math.max(0, g.clock - Math.round(rand(14, 32)));
      if (o && p.kind === 'sack') sacks++; hear('play', { no: p.no, o, kind: p.kind });
      if (p.kind === 'punt') { turn(g.at + d * p.len); return null; }
      if (p.kind === 'int') { turn(p.spot); return null; }
      g.at += d * p.gain;
      if (own(o, g.at) >= 100) { g.sc[o] += 7; hear('score', { no: p.no, who: o, pts: 7 }); g.at = own(1 - o, 25); g.t = 1 - o; g.down = 1; g.to = 10; return card('td', 3.2, { who: o }); }
      g.to -= p.gain;
      if (g.to <= 0) { g.down = 1; g.to = Math.min(10, 100 - own(o, g.at)); } else if (++g.down > 4) turn(g.at);
      return null;
    }

    /* ---------- a play: twenty-two men and a ball ---------- */
    const X = y => EZ + y * YD;   // yards to pixels along the field
    function play(kind, gain) {
      const o = g.t, d = TEAMS[o].d, L = X(g.at), men = [], add = (t_, role, dx, dy) => men.push({ t: t_, role, x: L + d * dx, y: MID + dy, hx: dx, hy: dy, art: 'set', flip: (t_ === o ? d : -d) < 0, sp: rand(19, 25) });
      for (let i = -2; i <= 2; i++) add(o, 'line', -5, i * 7);
      add(o, 'end', -5, 20); add(o, 'wide', -6, -24); add(o, 'wide', -6, 26); add(o, 'qb', -11, 0); add(o, 'back', -24, 1); add(o, 'lead', -19, -5);
      for (const y of [-13, -5, 5, 13]) add(1 - o, 'rush', 5, y);
      for (const y of [-15, 1, 16]) add(1 - o, 'chase', 15, y);
      add(1 - o, 'corner', 9, -24); add(1 - o, 'corner', 9, 26); add(1 - o, 'chase', 34, -10); add(1 - o, 'chase', 34, 12);
      const p = { no: ++no, kind, gain, o, d, L, men, qb: men[8], back: men[9], set: 1.3, phase: 'set', at: 0, cam: L + d * 12, over: 0, msg: '' };
      p.ball = { x: L - d, y: MID - 2, z: 0 }; p.goal = L + d * gain * YD; p.wave = rand(0, 6); p.len = 0;
      const far = gain * YD;
      if (kind === 'pass' || kind === 'miss' || kind === 'int') {
        p.to = far > 50 ? pick([men[6], men[7]]) : pick([men[5], men[6], men[7]]); const deep = kind === 'pass' ? Math.max(10, far * rand(.5, .95)) : rand(34, 62);
        p.cx = L + d * Math.min(deep, (100 - own(o, g.at)) * YD + 12); p.cy = Math.max(TOP + 12, Math.min(TH - 5, p.to.y + rand(-7, 7)));
        p.spot = Math.max(1, Math.min(99, (p.cx - EZ) / YD));
      }
      if (kind === 'punt') p.len = Math.round(Math.min(rand(34, 46), 92 - own(o, g.at)));
      return p;
    }
    const go = (m, x, y, v, dt) => {
      const dx = x - m.x, dy = y - m.y, r = Math.hypot(dx, dy); if (r < .6) { m.moving = false; return true; }
      const s = Math.min(r, v * dt); m.x += dx / r * s; m.y += dy / r * s; m.moving = true; if (Math.abs(dx) > 1) m.flip = dx < 0; return false;
    };
    function whistle(p, m, msg) { if (p.over) return; p.over = p.at + 1.5; p.msg = msg || ''; p.downed = m; }
    function move(p, dt) {
      const { d, L, men, qb } = p, s = p.at - p.set; p.at += dt; if (s < 0) return;
      if (p.over) { if (p.downed) p.ball = { x: p.downed.x + d * 2, y: p.downed.y - 2, z: 0 }; return; }
      const run = p.kind === 'run', v = 31; let car = p.car || qb;
      for (const m of men) if (m.art === 'set') m.art = 'run';
      // who has it
      if (p.kind === 'punt') {
        const f = Math.max(0, Math.min(1, (s - .7) / 1.9)); if (s < .7) go(qb, L - d * 26, MID, 40, dt);
        p.ball = f ? { x: L - d * 24 + (d * p.len * YD + d * 24) * f, y: MID - 3, z: Math.sin(f * Math.PI) * 30 } : { x: qb.x, y: qb.y - 4, z: 0 };
        if (f === 1) whistle(p, null, 'PUNT');
      } else if (run) {
        if (s < .55) go(p.back, qb.x - d * 2, qb.y + 3, 26, dt); else { p.car = car = p.back; }
        if (p.car) {
          if (go(car, p.goal, Math.max(TOP + 12, Math.min(TH - 5, MID + 3 + Math.sin(p.wave + s * 2.6) * 15)), v, dt) || (p.goal - car.x) * d < 1.5) whistle(p, car);
        }
      } else if (p.kind === 'sack') {
        if (go(qb, p.goal, MID + Math.sin(s * 3) * 7, s < .9 ? 24 : 10, dt) || s > 3.2) whistle(p, qb, 'SACK!');
      } else {
        if (!p.thrown) go(qb, L - d * 24, MID, 20, dt);
        if (!p.caught && go(p.to, p.cx, p.cy, 30, dt) && !p.ready) p.ready = s;
        if (!p.thrown && s > .9 && (p.ready || (p.cx - p.to.x) * d < 20)) p.thrown = { s, x: qb.x, y: qb.y - 6, T: Math.max(.55, Math.abs(p.cx - qb.x) / 75) };
        if (p.thrown && !p.caught) {
          const q = p.thrown, f = Math.min(1, (s - q.s) / q.T); p.ball = { x: q.x + (p.cx - q.x) * f, y: q.y + (p.cy - 5 - q.y) * f, z: Math.sin(f * Math.PI) * (6 + q.T * 8) };
          if (f === 1) {
            if (p.kind === 'miss') { p.ball.y = p.cy; whistle(p, null, 'INCOMPLETE'); p.loose = true; } else if (p.kind === 'int') {
              const c = men.filter(m => m.t !== p.o).sort((a, b) => Math.hypot(a.x - p.cx, a.y - p.cy) - Math.hypot(b.x - p.cx, b.y - p.cy))[0];
              Object.assign(c, { x: p.cx, y: p.cy, art: 'run' }); p.car = c; p.ball = { x: c.x, y: c.y - 4, z: 0 }; whistle(p, c, 'PICKED OFF!');
            } else { p.caught = true; p.car = car = p.to; }
          }
        }
        if (p.caught && !p.over && (go(car, p.goal, MID + (car.y - MID) * .9 + Math.sin(s * 3) * 6, v, dt) || (p.goal - car.x) * d < 1.5)) whistle(p, car);
      }
      if (!p.thrown || p.caught) if (p.kind !== 'punt') p.ball = { x: car.x + (car.flip ? -3 : 3), y: car.y - 4, z: 0 };
      // everyone else
      const score = own(p.o, g.at) + p.gain >= 100, tx = p.thrown && !p.caught ? p.cx : car.x, ty = p.thrown && !p.caught ? p.cy : car.y;
      for (const m of men) {
        if (m === car || m === qb || (m === p.back && run) || (m === p.to && !p.caught)) continue;
        const push = d * Math.min(8, Math.max(-7, p.gain)) * Math.min(1, s / 1.5);
        if (m.role === 'line' || (m.role === 'rush' && p.kind !== 'sack' && !p.caught)) {
          go(m, L + push + d * (m.role === 'line' ? -3 : 4) + Math.sin(s * 9 + m.hy) * 1.2, MID + m.hy * 1.05, 14, dt); m.moving = true;
        } else if (m.t === p.o) {
          if (m.role === 'wide' || m.role === 'end') go(m, L + d * (20 + s * 12), m.y, 20, dt); else go(m, L + d * (run ? s * 12 : -14), MID + m.hy * 1.6, 20, dt);
        } else {
          // (they close in as the play ends; nobody catches a man on his way to score)
          const near = Math.hypot(tx - m.x, ty - m.y), lag = score ? 13 : p.kind === 'sack' && m.role !== 'rush' ? 20 : 3;
          if (near > lag) go(m, tx - d * (score ? lag : 0), ty + m.hy * (score ? .25 : .08), score ? 23 : m.sp + 5, dt); else m.moving = false;
        }
      }
      // (men of one team keep a body's width apart, so a pile still reads as men)
      for (const a of men) {
        if (a === car || a.role === 'line') continue;
        for (const b of men) {
          const x = a.x - b.x, y = a.y - b.y; if (a === b || a.t !== b.t || Math.abs(x) >= 7 || Math.abs(y) >= 7) continue;
          const k = 30 * dt; if (Math.abs(x) > Math.abs(y)) a.x += x > 0 ? k : -k; else a.y += (y || a.hy - b.hy) > 0 ? k : -k;
        }
        a.y = Math.max(TOP + 8, Math.min(TH - 3, a.y));
      }
      if (p.over && p.downed && !(score && p.downed.t === p.o)) {
        men.filter(m => m.t !== p.downed.t).sort((a, b) => Math.hypot(a.x - p.downed.x, a.y - p.downed.y) - Math.hypot(b.x - p.downed.x, b.y - p.downed.y)).slice(0, 2)
          .forEach((m, i) => { m.x = p.downed.x + (i ? 5 : -5); m.y = p.downed.y + (i ? -2 : 2); m.art = 'down'; m.flip = !!i; });
        p.downed.art = 'down';
      } else if (p.over && p.downed) p.downed.art = 'joy';
    }

    /* ---------- the pictures ---------- */
    function strip() {
      box(ink.K, 0, 0, TW, TOP); const [a, b] = g.sc;
      text('CHI', 1, 1, TEAMS[0].c); text(String(a), 21, 1, ink.W); text('GB', 42, 1, TEAMS[1].c); text(String(b), 56, 1, ink.W); text(QTR[g.q], 90, 1, ink.R);
    }
    function field(cam) {
      const l = Math.max(0, Math.min(2 * EZ + 100 * YD - TW, Math.round(cam - TW / 2)));
      box(ink.G, 0, TOP, TW, TH - TOP);
      for (let y = Math.floor((l - EZ) / YD / 5) * 5; X(y) < l + TW; y += 5) {
        const x = X(y) - l; if (y < 0 || y > 100) continue;
        if (y < 100 && y % 10 === 0) box(ink.g, x, TOP, 5 * YD, TH - TOP);
      }
      for (const [t_, x] of [[0, 0], [1, EZ + 100 * YD]]) {
        if (x - l > TW || x + EZ < l) continue; box(t_ ? ink.P : ink.D, x - l, TOP, EZ, TH - TOP);
        for (let i = 0; i < 6; i++) box(TEAMS[t_].c, x - l + 6 + (i % 2) * 14, TOP + 8 + i * 9, 12, 2);
      }
      for (let y = 0; y <= 100; y += 5) { const x = X(y) - l; if (x > -2 && x < TW) box(ink.W, x, TOP, y % 100 ? 1 : 2, TH - TOP); }
      for (let y = 1; y < 100; y++) { const x = X(y) - l; if (y % 5 && x > -2 && x < TW) { box(ink.W, x, TOP + 20, 1, 2); box(ink.W, x, TH - 20, 1, 2); } }
      for (let y = 10; y < 100; y += 10) { const s = String(Math.min(y, 100 - y)), x = X(y) - l; if (x > -9 && x < TW + 9) { text(s[0], x - 7, TH - 10, ink.W); text('0', x + 3, TH - 10, ink.W); } }
      box(ink.W, 0, TOP, TW, 2); return l;
    }
    function drawPlay(p) {
      const want = p.ball.x + p.d * 12; p.cam += (want - p.cam) * .35; const l = field(p.cam), f = Math.floor(p.at * 7) % 2;
      if (!p.over) { const x = X(own(p.o, Math.min(100, own(p.o, g.at) + g.to))) - l; box(ink.Y, x, TOP + 2, 1, TH - TOP - 2); }
      for (const m of p.men.slice().sort((a, b) => a.y - b.y)) {
        const x = m.x - l; if (x < -6 || x > TW + 6) continue;
        man(m.t, m.art === 'run' ? 'run' + (m.moving && !p.over ? f : 1) : m.art === 'joy' ? (Math.floor(p.at * 5) % 2 ? 'joy' : 'run1') : m.art, x, m.y + 3, m.flip);
      }
      const b = p.ball; if (b.z > 1) box(ink.P, b.x - l - 1, b.y + 6, 3, 1); box(ink.K, b.x - l - 2, b.y - b.z - 1, 4, 3); box(ink.B, b.x - l - 1, b.y - b.z - 1, 3, 2);
      const say = p.msg || (p.at < p.set && !p.over ? (g.down === 1 && g.to > 9 ? '1ST & 10' : `${QTR[g.down - 1]} & ${g.to}`) : '');
      if (say && (p.over || p.at < p.set)) { const w = say.length * 6 + 5; box(ink.K, (TW - w) / 2, TOP + 3, w, 11); text(say, null, TOP + 5, p.msg ? ink.Y : ink.W); }
      strip();
    }
    function helmet(t_, x, y) {
      const k = TEAMS[t_].kit, r = ['...HTTH....', '.HHHTTHHH..', 'HHHHTTHHHH.', 'HHHHHHHHHH.', 'HHHHHHF....', 'HHHWHHF.WWW', 'HHHHHHF...W', '.HHHHHWWWWW', '..HHH....W.'];
      r.forEach((s, j) => { for (let i = 0; i < 11; i++) { const q = s[t_ ? 10 - i : i]; if (q !== '.') { ctx.fillStyle = q === 'W' ? ink.W : k[q]; ctx.fillRect(x + i * 2, y + j * 2, 2, 2); } } });
    }
    function board(head, c) {
      box(ink.K, 0, 0, TW, TH); box(ink.U, 0, 0, TW, 13); text(head, null, 3, c || ink.W);
      helmet(0, 6, 20); helmet(1, TW - 28, 20); const s = g.sc.map(String);
      text(s[0], 34, 20, ink.W, 2); text(s[1], TW - 32 - s[1].length * 12, 20, ink.W, 2);
      text('BEARS', 4, 45, TEAMS[0].c); text('PACKERS', TW - 45, 45, TEAMS[1].c);
      text(head === 'FINAL' ? 'BEARS WIN!' : 'BEARS LEAD', null, 57, Math.floor(t * 3) % 2 ? ink.W : ink.Y);
    }
    function drawCard(c) {
      if (c.kind === 'board') return board(g.q === 2 ? 'HALFTIME' : `${QTR[g.q]} QUARTER`);
      if (c.kind === 'final') return board('FINAL', ink.Y);
      const f = Math.floor(t * 6) % 2;
      if (c.kind === 'td') {
        if (t > 2) return board('TOUCHDOWN', f ? ink.W : ink.Y);
        box(c.who ? ink.P : ink.D, 0, 0, TW, TH); for (let i = 0; i < 9; i++) box(f === i % 2 ? TEAMS[c.who].c : ink.W, i * 12 + 3, 3 + (i * 5) % 7, 2, 2);
        box(ink.G, 0, TH - 10, TW, 10); man(c.who, f ? 'joy' : 'run0', 19, TH - 4 - (f ? 3 : 0), false, 5); text('TOUCH', 44, 18, f ? ink.W : ink.Y, 2); text('DOWN!', 44, 36, f ? ink.Y : ink.W, 2); return;
      }
      // a field goal, seen from behind the kicker
      box(ink.D, 0, 0, TW, 40); for (let i = 0; i < 54; i++) box(['#3858b8', '#a86040', '#b8b8b8', '#705088'][(i * 7 + (i / 9 | 0)) % 4], i * 2, 27 + (i * 5 % 4) * 3, 2, 2);
      box(ink.G, 0, 40, TW, TH - 40); for (let i = 0; i < 3; i++) box(ink.g, 0, 44 + i * 9, TW, 3 + i);
      box(ink.Y, 53, 32, 2, 12); box(ink.Y, 38, 31, 32, 2); box(ink.Y, 38, 12, 2, 20); box(ink.Y, 68, 12, 2, 20);
      const u = Math.max(0, Math.min(1, (t - .6) / 1.3)), x = 54 + (c.good ? 2 : 27) * u, y = 62 - Math.sin(u * 2) * 44, z = Math.max(2, Math.round(6 - 4 * u));
      man(g.t, t < .6 ? 'run' + f : 'joy', 18 + Math.min(.6, t) * 50, 64, false, 2); if (u < 1 || !c.good) { box(ink.K, x - 1, y - 1, z + 2, z + 1); box(ink.B, x, y, z, z - 1); }
      if (t > 1.9) text(c.good ? 'GOOD!' : 'WIDE!', 47, 48, f ? ink.W : ink.Y, 2); strip();
    }
    function draw() { if (now.men) drawPlay(now); else drawCard(now); }
    function tick(dt) {
      t += dt;
      if (now.men) { move(now, dt); if (now.over ? now.at < now.over : now.at < 14) return; now = settle(now) || next(); t = 0; return; }
      if (t < now.end) return;
      if (now.kind === 'kick') { const at = g.at; if (now.good) { g.sc[g.t] += 3; hear('score', { no: now.no, who: g.t, pts: 3 }); turn(own(1 - g.t, 25)); } else turn(at);
        g.clock = Math.max(0, g.clock - 20); } else if (now.kind === 'final') fresh(0, 7, 0);
      now = next(); t = 0;
    }
    { const b = pick([0, 3, 7, 10]); fresh(rnd() * 4 | 0, b + pick([7, 10, 14, 17]), b); } now = next();
    return { tick, draw, board: () => board(`${QTR[g.q]} QUARTER`), get score() { return g.sc.slice(); }, get now() { return now; }, get no() { return no; }, get qn() { return qn; }, get sacks() { return sacks; }, game: g };
  }
  // the same dice on every phone (mulberry32)
  const SLOT = 1200000, STEP = 100, dice = s => () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  function live(ctx, hear = () => {}, clock = Date.now) {
    let slot = -1, n = 0, v = null, quiet = false; const say = (k, o) => { if (!quiet) hear(k, o); };
    function sync() {
      const at = clock(), s = Math.floor(at / SLOT), to = Math.floor((at - s * SLOT) / STEP);
      if (s !== slot) { const was = slot; slot = s; n = 0; v = make(ctx, dice(s * 7919 | 0), say); if (was >= 0) hear('new', {}); quiet = true; }   // (what came before I looked is nobody's bet)
      for (; n < to; n++) v.tick(STEP / 1000); quiet = false;
    }
    sync();
    return { sync, draw: () => v.draw(), board: () => v.board(), get score() { return v.score; }, get now() { return v.now; },
      get no() { return v.no; }, get qn() { return v.qn; }, get sacks() { return v.sacks; }, get game() { return v.game; } };
  }
  window.BarTV = { TW, TH, make, live };
}());
