// games.js: the bar's games. window.BarGames = { css, make(env) }; bar.js mounts the panel in its own shadow root and is reached only through env. They are for
// fun: nothing here touches a round, the golf records or the lifetime counts.
//
// TABLE GAMES (liar's dice, bags, darts, Pegs and Ponies) are played at a table: one plain object, kept by the phone that opened it (its host) and sent whole after every move, so
// a lost message costs nothing. The others send the host their moves and repeat them until the table shows them. T = { id, g: game, host, n: version, k: move
// number, ph: open | play | done, ps: [{ id, name, bot }], t: whose turn, w: winner, s: the game's own }. The bartenders play on the host's phone.
// Liar's dice stay secret though anyone can read the message servers: each phone throws its own, sends only their mark (a hash), and shows them when called.
// Pegs and Ponies: the host's phone throws everybody's dice, so nobody can help theirs along. The peanuts are each phone's own: the table only says what everyone
// has paid or won in this race (s.net), and each phone settles the difference with its player's pocket (purse).
// THE REST are solo; each phone signs its own bests and everyone keeps everyone's (net.js, b/). Peanuts are the bar's money, worth nothing.
// Nothing is drawn while nothing moves: each game's picture runs frames only during a throw.
(function () {
  'use strict';
  const LOOSE = { idle: 120000, gone: 45000, beat: 12000 }; // a turn nobody takes; a player who left; the host's word that the table stands (ms)
  const GAMES = [
    {
      id: 'liar',
      name: 'Liar’s dice',
      table: true,
      min: 2,
      max: 6,
      how: 'Five dice each, kept secret. Bid how many of a face are on the whole table, ones are wild. Raise it, or call the liar. Three strikes and you’re out.'
    },
    { id: 'bags', name: 'Bags', table: true, min: 2, max: 2, how: 'Flick a bag up the board. On the board 1, in the hole 3. First to 21.' },
    { id: 'darts', name: 'Darts', table: true, min: 2, max: 4, how: 'Hold below the board to aim, let go to throw. Get from 301 to exactly nothing. Too many, and the turn is a bust.' },
    {
      id: 'pony',
      name: 'Ponies',
      table: true,
      min: 2,
      max: 6,
      how: 'Pegs and Ponies. Your cards are your shares in the ponies. Two dice say who moves. First pony home pays its cards the pot.'
    },
    { id: 'pin', name: 'Closest', how: 'Stop the line, then stop the spot. The wind moves the ball as far as its arrow. One swing a day counts.' },
    { id: 'putt', name: 'Glass putt', how: 'Flick the ball into the glass. The floor is never level: aim against the arrows.' },
    { id: 'flip', name: 'Coasters', how: 'Tap to flip them, tap again to catch them as they come down. One more every time.' },
    { id: 'pull', name: 'Pull tabs', how: 'Swipe each strip open. Three of a kind across wins.' },
    { id: 'bets', name: 'Football', how: 'The game on TV, for peanuts. Everyone here sees the same plays.' },
    { id: 'juke', name: 'Jukebox', how: 'It’s been broken since 1994. Tap it to kick it.' }
  ];
  // the rules behind the i button. [die, ...] is a row of dice
  const HOW = {
    liar: [
      'Everybody rolls five dice. You only see your own.',
      'On your turn, bid how many of one number you think are on the whole table, everybody’s dice together. “Six fives” says there are at least six fives.',
      'Ones are wild: they count as any number. So these are three fives:',
      [1, 5, 5, 2, 4],
      'Every bid must beat the last one: more dice of any number, or just as many of a higher number. After six fives: six sixes, or seven of anything.',
      'Think the last bid is too high? Call “Liar!” and all the dice are shown. If the bid was good, you take a strike. If it wasn’t, the bidder does.',
      'Three strikes and you’re out. Last one sitting wins.'
    ],
    bags: [
      'Flick a bag up the board. The harder the flick, the farther it goes.',
      'On the board is 1 point, in the hole is 3. Bags can knock each other about.',
      'Points cancel out: only the better player of a round scores, and only the difference. You see it change as the bags land.',
      'Four bags each, then the board is cleared. First to 21 after a full round wins.'
    ],
    darts: [
      'Hold your thumb on the picture: the sight sits above it, and it wanders. Let go to throw, and don’t take too long.',
      'Three darts a turn. Start at 301 and get down to exactly nothing.',
      'The thin outer ring counts double, the thin inner ring triple. Green round the middle is 25, red is 50.',
      'Go below nothing and the turn is a bust: you are back where it started.'
    ],
    pony: [
      'Eleven ponies, 2 to 12. All 44 cards are dealt, four for each pony. Yours are the gold ones by its number.',
      'First, four ponies are scratched by the dice. Each of their cards costs its holder 1 peanut for the first pony, then 2, 3 and 4.',
      'Then the race: take turns rolling two dice, and that pony moves up a peg. Everybody’s roll moves everybody’s ponies.',
      'Roll a scratched pony and you pay its price into the pot.',
      'The numbers that come up most have the most pegs to go: 4 for the 2 and the 12, 15 for the 7.',
      'First pony home wins, and its four cards split the pot. Out of peanuts? Rachel finds you some more.'
    ],
    pin: [
      'Tap to start. A line sweeps across: tap to stop it. A spot runs along the line: tap to stop that too.',
      'The ball flies at the spot, and the wind moves it just as far as the white arrow is long. So aim that much the other way.',
      'Don’t wait: after two trips there and back they speed up.',
      'The first swing of the day counts. The rest are practice. A new hole every day.'
    ],
    putt: [
      'Flick the ball toward the glass. It sets off the way you flick it.',
      'The floor slopes the way the yellow arrows point, and the ball drifts with it. Aim a little the other way.',
      'Too soft stops short, much too hard jumps out. Count how many you make in a row.'
    ],
    flip: ['Tap to flip the coasters, tap again to catch them as they come down past the hand.', 'Each catch adds one more to the stack, and it gets harder.'],
    pull: ['A ticket costs 4 peanuts. Swipe each of the three strips open.', 'Three of a kind across wins: pretzels 5, beers 15, whiskeys 40, Chokers 250.', 'Peanuts are worth nothing at all. Run out and Rachel finds you some more.'],
    bets: ['Bet peanuts on the game on TV. Everybody here sees the same game at the same time.', 'Pick how many, then what happens next. Each button says what it pays, your own peanuts included.'],
    juke: ['It’s been broken since 1994. Kick it. That’s the game.']
  };
  const WANDER = 0.22; // how far the darts' sight strays from the thumb (the board is 1 from middle to edge)
  const START = 50,
    PITY = 20,
    TABCOST = 4,
    PW = 180;
  const PRIZES = [
    { id: 'pretzel', p: 0.1, nuts: 5 },
    { id: 'beer', p: 0.05, nuts: 15, serve: true },
    { id: 'whiskey', p: 0.02, nuts: 40, serve: true },
    { id: 'hot_dog', p: 0.004, nuts: 250, serve: true, big: true }
  ];
  const SYMS = ['hot_dog', 'beer', 'burger', 'whiskey', 'soda', 'pretzel']; // (the columns of icons.webp)
  const HOLES = [
    { n: 'Woodbine Bend, 7th', yd: 154, rx: 42, rz: 34, kind: 'bunker' },
    { n: 'Augusta National, 12th', yd: 155, rx: 50, rz: 21, kind: 'creek' },
    { n: 'Chalet Hills, 17th', yd: 134, rx: 38, rz: 32, kind: 'island' },
    { n: 'Eagle Ridge North, 8th', yd: 147, rx: 40, rz: 32, kind: 'lake' }
  ];
  const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  // (the odds, measured over 215 hours of the game: a sack .30 of Green Bay's plays; the next score .73 / .17 / .10; a quarter's sacks .16 .35 .32 .17)
  const BETS = [
    { id: 'sack', q: 'Green Bay’s next play', a: [['Sacked', 3, 'a sack']] },
    {
      id: 'score',
      q: 'The next score',
      a: [
        ['Bears TD', 1.3, 'a Bears touchdown'],
        ['Bears kick', 5, 'a Bears field goal'],
        ['Packers', 8, 'the Packers to score']
      ]
    },
    {
      id: 'count',
      q: 'Sacks next quarter',
      a: [
        ['None', 5, 'no sacks'],
        ['One', 2.6, 'one sack'],
        ['Two', 2.8, 'two sacks'],
        ['3 or more', 5, 'three sacks or more']
      ]
    }
  ];
  const KICKS = [
    'It coughs up a quarter from 1988.',
    'One sad note. Then nothing.',
    'The lights come on, see who it is, and go off again.',
    'It plays half a second of a polka.',
    'Something inside says “ow”.',
    'A 9 iron falls out of the back.',
    'It hums. Then it remembers.',
    'The glass rattles. So does your toe.',
    'It says SELECT A SONG. You select one. It laughs.',
    'A moth flies out.',
    'The record turns. It’s a pizza.',
    'You hear applause. It’s the dishwasher.',
    'It gives you someone else’s song from 1994.',
    'A spark. That’s new.',
    'Dust. So much dust.',
    'It’s thinking about it. It’s done thinking about it.',
    'The needle drops. Onto the floor.',
    'You’ve tilted it. This is a jukebox. How have you tilted it?',
    'It plays the Packers’ fight song. Everyone kicks it.',
    'The coin slot spits out a tee.',
    'B7 lights up. Nobody knows what B7 was.',
    'It asks for a manager.',
    'Three clicks and a smell.',
    'For a moment it was beautiful. Nobody else heard it.'
  ];
  // Pegs and Ponies, 2 to 12: how many pegs to the finish (evened out over 40,000 races: each wins 7-13 of a hundred), their coats and names
  const PEGS = [4, 6, 9, 11, 13, 15, 13, 11, 9, 6, 4],
    COATS = ['#f4f0e6', '#e0483c', '#f09a2c', '#f6d84a', '#58b848', '#a8683a', '#38b0b0', '#4878d8', '#9858c0', '#f088b0', '#8c9298'],
    PONIES = [
      'Snake Eyes', 'Three Putt', 'Fore', 'Lost Ball', 'Sandbagger', 'Lucky Bounce', 'Snowman', 'Back Nine', 'Big Mulligan', 'Cart Path', 'Shank You'
    ];
  const NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

  const css = `
    .play{display:flex;flex-direction:column;gap:7px;padding:9px;overflow:hidden;touch-action:none}
    .play .top{gap:6px}.play .top button{flex:none;padding:0 12px;font-size:14px}.play .top b{white-space:nowrap}
    .gc{display:flex;flex-direction:column;gap:5px;flex:none;border-top:2px solid #6d4429;padding-top:6px}.gc[hidden]{display:none}
    .gl{font-size:14px;line-height:19px;height:57px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;color:#f6e9d2}
    .gl p{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}.gl b{font:600 13px Oswald,sans-serif;color:#e0894a;margin-right:6px}.gl .me b{color:#f2b632}.gc input{height:44px}
    .gc .write button{min-height:44px;font-size:15px}
    .tight .gl{height:19px}.tight .wall.w{display:none}.typing .gb,.typing .gf,.typing .gq,.typing .bk,.typing .how,.typing .rules{display:none}
    .play .top .how{width:44px;padding:0;margin-left:auto;font:italic 700 22px/1 Georgia,serif;text-transform:none}.play .top .how[aria-pressed=true]{background:#f2b632;color:#14100e}
    .rules{display:none}.ruling:not(.typing) .rules{display:flex;flex-direction:column;gap:9px;flex:1;min-height:0;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain}
    .rules p{margin:0;font-size:16px;line-height:21px;color:#f6e9d2;flex:none}.rules .dice{display:flex;gap:4px;flex:none}.rules button{flex:none;min-height:46px;margin-top:auto}
    .play.ruling .gb,.play.ruling>.gf,.play.ruling .gq,.play.ruling:not(.typing) .gc{display:none}.typing .gc{flex:1;border:0;padding:0;min-height:0}.typing .gl{flex:1;height:auto}.typing .gl p{white-space:normal}
    .gq{min-height:38px;max-height:57px;overflow:hidden;font-size:15px;line-height:19px;color:#f6e9d2;flex:none}.gq b{color:#f2b632;font-weight:600}
    .gb{flex:1;min-height:0;position:relative;display:flex;flex-direction:column;gap:7px}.gb.roll{overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
    .gb canvas{position:static;width:100%;flex:1;min-height:0;image-rendering:pixelated;background:#14100e;touch-action:none}
    .gf{display:flex;gap:7px;flex:none}.gf:empty{display:none}.gf button{flex:1;padding:0 4px;font-size:16px;min-height:48px}
    .gf .sm{flex:0 0 46px;font-size:22px;background:#4a2c1b;box-shadow:inset 0 3px 0 #6d4429,inset 0 -3px 0 #301a0f}
    .gf .val{flex:1;display:flex;align-items:center;justify-content:center;font:700 24px Oswald,sans-serif;min-width:34px}
    .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.tiles button,.seat{background:#4a2c1b;box-shadow:inset 0 3px 0 #6d4429,inset 0 -3px 0 #301a0f}
    .tiles button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:77px;padding:5px 1px;font-size:14px;letter-spacing:.03em}
    .tiles canvas{flex:none;width:48px;height:40px;background:none}.join{width:100%;flex:none;background:#f2b632!important;color:#14100e!important;box-shadow:inset 0 -3px 0 #a87410!important;text-transform:none;letter-spacing:0}
    .seats{display:grid;grid-template-columns:1fr 1fr;gap:5px;flex:none}.seat{display:flex;align-items:center;flex-wrap:wrap;gap:1px 6px;padding:5px 8px;min-height:34px;font:600 14px/1.2 Oswald,sans-serif;border:2px solid #14100e}
    .seat span{font:500 13px/1.2 Barlow,sans-serif;color:#cdb48c;margin-left:auto;white-space:nowrap}.seat .top1{color:#f2b632;font-weight:600;font-size:15px}.seat.now{border-color:#f2b632}.seat.out{opacity:.45}
    .seat u{color:#ff8a6b;text-decoration:none;letter-spacing:2px}
    .seat .dice{flex-basis:100%;display:flex;gap:2px}.die{display:inline-block;width:28px;height:28px;background-repeat:no-repeat;image-rendering:pixelated;flex:none}.die.b{width:42px;height:42px}.die.no{opacity:.35}
    .mine{display:flex;align-items:center;justify-content:center;gap:5px;flex:none;min-height:44px}.bid{display:flex;align-items:center;justify-content:center;gap:8px;font:600 19px Oswald,sans-serif;flex:none;min-height:30px}
    .pts{display:flex;gap:7px;flex:none}.pts div{flex:1;text-align:center;padding:4px 2px;font:600 14px/1.2 Oswald,sans-serif;background:#14100e;border:2px solid #14100e}.pts div.now{border-color:#f2b632}
    .pts strong{display:block;font-size:21px}
    .rail{display:flex;align-items:center;justify-content:center;gap:6px;flex:none;height:30px;font:600 17px Oswald,sans-serif}.rail b{color:#f2b632;font-weight:600}.rail span{margin:0 auto 0 2px}
    .rail em{margin:0 2px 0 auto;font-style:normal;color:#cdb48c;font-size:15px}.pts.many{gap:3px}.pts.many div{padding:3px 0;font-size:12px;letter-spacing:-.01em;overflow:hidden;white-space:nowrap}.pts.many strong{font-size:17px}
    .wall{font-size:14px;line-height:1.35;color:#cdb48c;flex:none}.wall b{color:#f2b632;font-weight:600}
    .mk{flex:none}.mk p{font-size:14px;margin:0 0 4px;color:#cdb48c}.mk div{display:flex;gap:6px}.mk button{flex:1;min-height:46px;padding:2px;font-size:14px;letter-spacing:0;text-transform:none;line-height:1.15}
    .mk small{display:block;font:500 12px Barlow,sans-serif;opacity:.85}
    .mk button[aria-pressed=true]{background:#f2b632;color:#14100e;box-shadow:inset 0 -3px 0 #a87410}`;

  /* ---------- small helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    int = v => Math.trunc(+v) || 0,
    rnd = (a, b) => a + Math.random() * (b - a),
    pick = a => a[(Math.random() * a.length) | 0];
  const bell = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7; // about a normal, sd 1
  const uid = () => Math.random().toString(36).slice(2, 10),
    r1 = v => Math.round(v * 10) / 10;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const btn = (text, f, cls) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.onclick = f;
    return b;
  };
  const day = t => {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(t || new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  };
  const feet = cm => {
    const i = Math.round(cm / 2.54);
    return i < 1 ? 'in the hole' : i < 120 ? `${Math.floor(i / 12)}'${i % 12}"` : Math.round(i / 12) + ' ft';
  };
  const mark = async t => {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
    return [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
  };
  const roll5 = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), v => (v % 6) + 1);
  const face = (q, f) => `${q <= 12 ? NUM[q] : q} ${['', 'one', 'two', 'three', 'four', 'five', 'six'][f]}${q > 1 ? (f === 6 ? 'es' : 's') : ''}`;
  const disc = (c, x, y, rx, ry, col) => {
    c.fillStyle = col;
    ry = ry || rx;
    for (let j = Math.ceil(-ry); j <= ry; j++) {
      const w = rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry || 1)));
      c.fillRect(Math.round(x - w), Math.round(y + j), Math.max(1, Math.round(w * 2)), 1);
    }
  };
  const box = (c, x, y, w, h, col) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  // a stack of beer mats at any tilt, l: [x, y, odd] from the back, the last one facing us; k: how far its cardboard edge shows, below (1) or, past
  // the top of a flip, above (-1). Everything printed on it is squashed with it, so nothing comes or goes as it turns
  const mats = (c, l, r, ry, k) => {
    ry = Math.max(2.4, ry);
    if (ry % 1 < 0.15) ry += 0.15;   // (a whole number leaves a spike of one pixel at top and bottom)
    const e = Math.round(k * 1.4);
    for (const [x, y] of l) {
      disc(c, x, y + e, r + 1, ry + 1, '#14100e');
      disc(c, x, y, r + 1, ry + 1, '#14100e');
    }
    for (const [x, y, odd] of l) {
      const ink = odd ? '#2c6a3c' : '#c04028',
        q = ry / 12;
      disc(c, x, y + e, r, ry, odd ? '#8f6a40' : '#b98d58');
      disc(c, x, y, r, ry, '#f6e9d2');
      if (ry < 3) {
        box(c, x - r * 0.7, y, r * 1.4, 1, ink);
        continue;
      }
      disc(c, x, y, r * 0.88, ry * 0.88, ink);
      disc(c, x, y, r * 0.7, ry * 0.7, '#f6e9d2');
      disc(c, x, y + 5 * q, 5, Math.max(0.5, 1.6 * q), '#4c9a3c');
      box(c, x, y - 6 * q, 1, Math.max(1, 11 * q), '#14100e');
      box(c, x + 1, y - 6 * q, 5, Math.max(1, 4 * q), ink);
    }
  };
  // somebody's beer, as tall as it should be beside that hand: a mug 42 high, x its left side and y its foot
  const mug = (c, x, y) => {
    const K = '#14100e',
      G = '#dcebee',
      D = '#9db6bd';
    for (const [dx, dy, w, h, col] of [
      [25, -33, 10, 25, K], [26, -32, 9, 23, G], [34, -30, 2, 19, K], [33, -31, 1, 21, D], [26, -28, 5, 15, K], [27, -27, 3, 13, '#3a2217'],   // the handle
      [0, -36, 27, 36, K], [1, -35, 25, 35, G], [3, -35, 21, 31, '#f5a81c'],
      [3, -35, 3, 31, '#ffd65a'], [8, -28, 4, 21, '#ffc53a'], [14, -28, 4, 21, '#ffc53a'], [20, -35, 4, 31, '#d97f10'],   // the beer, its light and the glass's facets
      [7, -28, 1, 21, '#e08c12'], [13, -28, 1, 21, '#e08c12'], [19, -28, 1, 21, '#b9660a'],
      [1, -4, 25, 1, D], [3, -2, 21, 1, '#fff'], [1, -35, 1, 33, '#fff'], [25, -35, 1, 34, D]
    ])
      box(c, x + dx, y + dy, w, h, col);
    for (const [dx, dy] of [[9, -12], [16, -17], [10, -21], [15, -9], [21, -14], [5, -18]]) box(c, x + dx, y + dy, 1, 1, '#fff0b0');
    const foam = [[3, -36, 4.4], [9, -38, 5], [16, -37.5, 5], [23, -36, 4.4]];
    for (const [dx, dy, r] of foam) disc(c, x + dx + 0.5, y + dy, r + 1, r, K);
    for (const [dx, dy, r] of foam) disc(c, x + dx + 0.5, y + dy, r, r - 1, '#fff8e8');
    box(c, x + 2, y - 36, 23, 5, '#fff8e8');
    for (const [dx, h] of [[4, 4], [10, 2], [17, 5]]) box(c, x + dx, y - 32, 4, h, '#fff8e8');
    for (const [dx, dy, w] of [[3, -34, 5], [12, -35, 6], [20, -33, 4], [18, -28, 2]]) box(c, x + dx, y + dy, w, 1, '#e2cfa8');
  };
  // the hand that catches them, seen from the thumb's side: every part is its joints, [x, y, radius] from root to tip; lit while a catch would count
  const HAND = {
    palm: [[92, 34, 7], [70, 31, 7.5], [56, 25, 10.5]],
    open: [
      [[55, 16, 4], [45, 7, 3.3], [37, 6, 2.9], [31, 9, 2.5]],
      [[53, 17, 4.4], [39, 6, 3.6], [29, 7, 3.1], [22, 12, 2.7]],
      [[51, 19, 4.6], [35, 9, 3.8], [23, 11, 3.3], [15, 17, 2.9]],
      [[50, 23, 4.8], [34, 15, 3.9], [23, 17, 3.4], [16, 22, 3]],
      [[62, 34, 7.5], [52, 41, 5.6], [43, 42, 4.7], [35, 38, 3.8]]
    ],
    shut: [
      [[55, 16, 4], [45, 8, 3.3], [37, 9, 2.9], [32, 14, 2.5]],
      [[53, 17, 4.4], [39, 7, 3.6], [29, 10, 3.1], [23, 17, 2.7]],
      [[51, 19, 4.6], [35, 10, 3.8], [25, 15, 3.3], [21, 24, 2.9]],
      [[50, 23, 4.8], [35, 16, 3.9], [27, 21, 3.4], [25, 29, 3]],
      [[62, 34, 7.5], [52, 41, 5.6], [42, 41, 4.7], [34, 36, 3.8]]
    ]
  };
  const HANDS = {};
  function flipHand(shut, lit) {
    const key = (shut ? 's' : 'o') + (lit ? 'l' : '');
    if (HANDS[key]) return HANDS[key];
    const o = (HANDS[key] = el('canvas')),
      W = 104,
      H = 54,
      c = ((o.width = W), (o.height = H), o.getContext('2d')),
      [hi, mid, low, line, nail] = lit ? ['#ffe6c0', '#ffd09a', '#eaa468', '#a8623a', '#fff3e4'] : ['#f6c594', '#e0a06c', '#b8744a', '#74401f', '#fbdcc4'];
    // how far a point is outside a part, and how far down its side (-1 top, 1 bottom)
    const near = (l, x, y) => {
      let g = 99,
        v = 0;
      for (let i = 1; i < l.length; i++) {
        const [ax, ay, ar] = l[i - 1],
          [bx, by, br] = l[i],
          u = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1),
          r = ar + (br - ar) * u,
          dy = y - ay - (by - ay) * u,
          d = Math.hypot(x - ax - (bx - ax) * u, dy) - r;
        if (d < g) {
          g = d;
          v = dy / r;
        }
      }
      return [g, v];
    };
    const done = new Set();
    const paint = (l, finger) => {
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const [g, v] = near(l, x, y);
          if (g >= 1) continue;
          const inside = finger && near(HAND.palm, x, y)[0] < -2.5;   // (a finger's root runs into the hand without a line)
          if (g > -0.01) {
            if (!inside) box(c, x, y, 1, 1, done.has(y * W + x) ? line : '#14100e');   // (brown between the fingers, black all round)
          } else box(c, x, y, 1, 1, v < -0.3 && !inside ? hi : v > 0.45 && !inside ? low : mid);
        }
      for (let i = 0; i < W * H; i++) if (near(l, i % W, Math.floor(i / W))[0] < 0) done.add(i);
    };
    paint(HAND.palm, false);
    (shut ? HAND.shut : HAND.open).forEach((l, i) => {
      paint(l, true);
      const thumb = i === 4,
        [x, y] = l[3],
        [kx, ky, kr] = l[1];
      // the nail on the outside of the tip, and the creases of the knuckle
      if (thumb) {
        box(c, x - 2, y + 1, 5, 2, nail);
        box(c, x - 1, y + 3, 4, 1, low);
      } else {
        box(c, x - 2, y - 2, 2, 3, nail);
        box(c, x, y - 2, 1, 2, low);
      }
      box(c, kx, ky + (thumb ? 1 : 1 - kr), 1, 2, low);
      box(c, kx + 2, ky + (thumb ? 1 : 1 - kr), 1, 2, low);
    });
    // a blue sleeve with a white cuff
    box(c, 75, 22, 29, 24, '#14100e');
    box(c, 76, 23, 4, 22, '#f6e9d2');
    box(c, 76, 41, 4, 4, '#c9b794');
    box(c, 81, 23, 23, 22, '#3454b0');
    box(c, 81, 23, 23, 4, '#5676d2');
    box(c, 81, 40, 23, 5, '#24397c');
    return o;
  }

  // a pony facing right, 16 x 12 with its outline; x, y: its top left
  const PONY = [
    '..........b....',
    '.........mbb...',
    '........mbbebb.',
    '........mbbbbbb',
    '.......mbbb..b.',
    '.mbbbbbbbbb....',
    'm.bbbbbbbbb....',
    'm.bbb...bbb....',
    '..b.b...b.b....',
    '..h.h...h.h....'
  ];
  const pony = (c, x, y, coat, up) => {
    for (const edge of [true, false])
      PONY.forEach((l, j) => {
        for (let i = 0; i < l.length; i++) {
          const q = l[i];
          if (q === '.') continue;
          // (in the air its legs reach out)
          const X = x + 1 + i + (up && j > 7 ? (i < 6 ? -1 : 1) : 0),
            Y = y + 1 + j;
          if (edge) {
            box(c, X - 1, Y, 3, 1, '#14100e');
            box(c, X, Y - 1, 1, 3, '#14100e');
          } else box(c, X, Y, 1, 1, q === 'b' ? coat : '#14100e');
        }
      });
  };

  // the tiles' pictures, 24 x 20
  const TILE = {
    liar: c => {
      box(c, 3, 7, 10, 10, '#14100e');
      box(c, 4, 8, 8, 8, '#f6e9d2');
      for (const [x, y] of [
        [5, 9],
        [9, 9],
        [7, 11],
        [5, 13],
        [9, 13]
      ])
        box(c, x, y, 2, 2, '#14100e');
      box(c, 13, 3, 9, 13, '#14100e');
      box(c, 14, 4, 7, 11, '#a04428');
      box(c, 14, 6, 7, 1, '#d8804a');
    },
    bags: c => {
      for (let i = 0; i < 14; i++) box(c, 8 - i * 0.25, 2 + i, 9 + i * 0.5, 1, i % 4 ? '#c08a4a' : '#a87038');
      disc(c, 12.5, 5, 2.4, 1.6, '#14100e');
      box(c, 9, 11, 5, 3, '#1c2c78');
      box(c, 17, 15, 5, 3, '#f86000');
    },
    darts: c => {
      disc(c, 11, 10, 9, 9, '#14100e');
      disc(c, 11, 10, 7, 7, '#f6e9d2');
      disc(c, 11, 10, 5, 5, '#3c8a3c');
      disc(c, 11, 10, 3, 3, '#14100e');
      disc(c, 11, 10, 1, 1, '#d83018');
      box(c, 12, 8, 9, 1, '#b8b8b8');
      box(c, 19, 6, 4, 4, '#f2b632');
    },
    pony: c => {
      box(c, 1, 12, 22, 7, '#c98d4a');
      for (let i = 0; i < 5; i++) box(c, 3 + i * 4, 15, 2, 2, '#4a2c1b');
      pony(c, 4, 1, '#a8683a');
    },
    pin: c => {
      box(c, 1, 1, 22, 9, '#58a8d8');
      box(c, 1, 10, 22, 9, '#2e7d32');
      disc(c, 12, 13, 8, 3, '#7fc858');
      box(c, 13, 3, 1, 10, '#fff');
      box(c, 14, 3, 5, 3, '#d83018');
      disc(c, 9, 14, 1, 1, '#fff');
    },
    putt: c => {
      box(c, 1, 12, 22, 6, '#7a4a28');
      box(c, 13, 6, 9, 1, '#cfe6f0');
      box(c, 13, 13, 9, 1, '#cfe6f0');
      box(c, 21, 6, 1, 8, '#cfe6f0');
      box(c, 13, 7, 8, 6, '#6f95a5');
      disc(c, 6, 12, 2, 2, '#fff');
    },
    flip: c => {
      for (let i = 0; i < 4; i++) {
        disc(c, 12, 16 - i * 3, 8, 2, '#14100e');
        disc(c, 12, 15 - i * 3, 7, 1.5, i % 2 ? '#d8a860' : '#c04028');
      }
    },
    pull: c => {
      box(c, 5, 1, 14, 18, '#14100e');
      box(c, 6, 2, 12, 16, '#f6e9d2');
      box(c, 7, 3, 10, 3, '#c04028');
      for (let i = 0; i < 3; i++) box(c, 7, 8 + i * 3, i === 0 ? 4 : 10, 2, i === 0 ? '#f2b632' : '#3c8a3c');
    },
    bets: c => {
      disc(c, 12, 10, 9, 5.5, '#14100e');
      disc(c, 12, 10, 8, 4.5, '#a05000');
      box(c, 8, 9, 8, 1, '#fff');
      for (let i = 0; i < 4; i++) box(c, 9 + i * 2, 8, 1, 3, '#fff');
    },
    juke: c => {
      disc(c, 12, 8, 8, 7, '#14100e');
      box(c, 4, 8, 16, 11, '#14100e');
      disc(c, 12, 8, 7, 6, '#f2b632');
      box(c, 5, 8, 14, 10, '#8a2c18');
      disc(c, 12, 8, 4.5, 4, '#58301c');
      box(c, 8, 12, 8, 4, '#3a6ab0');
      box(c, 9, 13, 2, 1, '#fff');
    }
  };

  /* ---------- bags: inches, x across the board, y up it from its front edge; the hole at 0, 39 ---------- */
  const BAG = { hole: 39, r: 3.6, size: 5.4 };
  const bagLand = v => [v[0], v[1]];
  // a flick and the bags lying there -> every bag after it, and the frames between. Each bag: [x, y, whose, 0 on the board | 1 in the hole | 2 off it]
  function bagSim(list, v, who) {
    const a = list.map(b => ({ x: b[0], y: b[1], o: b[2], s: b[3], vx: 0, vy: 0 })),
      [x, y] = bagLand(v),
      n = { x, y, o: who, s: 0, vx: v[2], vy: 33 },
      frames = [];
    if (y < -2 || y > 49 || Math.abs(x) > 13) n.s = 2;
    else if (Math.hypot(x, y - BAG.hole) < BAG.r - 0.4) n.s = 1;
    if (n.s) n.vx = n.vy = 0;
    a.push(n);
    const dt = 1 / 120;
    for (let i = 0; i < 360; i++) {
      let go = false;
      for (const b of a) {
        const s = Math.hypot(b.vx, b.vy);
        if (b.s || s < 0.01) {
          b.vx = b.vy = 0;
          continue;
        }
        go = true;
        const k = Math.max(0, s - 62 * dt) / s;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= k;
        b.vy *= k;
        if (Math.hypot(b.x, b.y - BAG.hole) < BAG.r - 0.5) {
          b.s = 1;
          b.vx = b.vy = 0;
        } else if (Math.abs(b.x) > 13 || b.y > 49.5 || b.y < -2) {
          b.s = 2;
          b.vx = b.vy = 0;
        }
        for (const c of a) {
          const dx = c.x - b.x,
            dy = c.y - b.y,
            d = Math.hypot(dx, dy);
          if (c === b || c.s || b.s || d >= BAG.size || d < 0.01) continue;
          const p = ((b.vx - c.vx) * dx + (b.vy - c.vy) * dy) / d;
          if (p <= 0) continue;
          const q = p * 0.85;
          b.vx -= (q * dx) / d;
          b.vy -= (q * dy) / d;
          c.vx += (q * dx) / d;
          c.vy += (q * dy) / d;
        }
      }
      if (i % 2 === 0) frames.push(a.map(b => [b.x, b.y, b.o, b.s]));
      if (!go) break;
    }
    return { end: a.map(b => [r1(b.x), r1(b.y), b.o, b.s]), frames };
  }
  const bagPts = (l, who) => l.reduce((s, b) => s + (b[2] === who ? [1, 3, 0][b[3]] || 0 : 0), 0);
  // a round's points cancel out: the better one gets the difference, the other nothing
  const bagNet = ([a, b]) => [Math.max(0, a - b), Math.max(0, b - a)];

  /* ---------- darts: the board's outer ring is 1 ---------- */
  function dartPts(x, y) {
    const r = Math.hypot(x, y);
    if (r > 1) return [0, 'Miss'];
    if (r < 0.037) return [50, 'Bullseye'];
    if (r < 0.094) return [25, '25'];
    const n = RING[Math.round((Math.atan2(x, -y) / Math.PI) * 10 + 20) % 20],
      m = r > 0.93 ? 2 : r > 0.57 && r < 0.645 ? 3 : 1;
    return [n * m, ['', '', 'Double ', 'Triple '][m] + n];
  }
  const dartAt = (n, r) => {
    const a = (RING.indexOf(n) * Math.PI) / 10;
    return [Math.sin(a) * r, -Math.cos(a) * r];
  };

  /* ---------- the rules of the table games. act(T, i, a) changes the table and says whether the move counts ---------- */
  const alive = (T, i) => T.s.x[i] < 3,
    standing = T => T.ps.map((p, i) => i).filter(i => alive(T, i));
  const nextOf = (T, i) => {
    for (let k = 1; k <= T.ps.length; k++) {
      const j = (i + k) % T.ps.length;
      if (T.g !== 'liar' || alive(T, j)) return j;
    }
    return i;
  };
  const RULES = {
    liar: {
      start(T) {
        T.s = { r: 0, x: T.ps.map(() => 0) };
        T.t = (Math.random() * T.ps.length) | 0;
        this.round(T);
      },
      round(T) {
        const s = T.s;
        s.r++;
        s.st = 'roll';
        s.c = T.ps.map(() => '');
        s.d = T.ps.map(() => null);
        s.b = null;
        s.l = T.ps.map(() => null);
        s.lose = -1;
        s.by = -1;
        if (!alive(T, T.t)) T.t = nextOf(T, T.t);
        T.k++;
      },
      act(T, i, a) {
        const s = T.s;
        if (!alive(T, i)) return false;
        if (typeof a.c === 'string' && s.st === 'roll' && a.r === s.r && !s.c[i]) {
          s.c[i] = a.c.slice(0, 40);
          if (standing(T).every(j => s.c[j])) {
            s.st = 'bid';
            T.k++;
          }
          return true;
        }
        if (s.st !== 'bid' || i !== T.t) return false;
        if (a.l && s.b) {
          s.st = 'show';
          s.by = i;
          T.k++;
          return true;
        }
        const q = int(a.q),
          f = int(a.f);
        if (!(q >= 1 && q <= standing(T).length * 5 && f >= 1 && f <= 6) || (s.b && !(q > s.b[0] || (q === s.b[0] && f > s.b[1])))) return false;
        s.b = [q, f, i];
        s.l[i] = [q, f];
        T.t = nextOf(T, i);
        T.k++;
        return true;
      },
      shown(T) {
        // (every hand is on the table)
        const s = T.s,
          [q, f, who] = s.b;
        s.n = 0;
        for (const i of standing(T)) for (const v of s.d[i] || []) if (v === f || v === 1) s.n++;
        this.strike(T, s.n >= q ? s.by : who);
      },
      strike(T, i) {
        const s = T.s;
        s.st = 'end';
        s.lose = i;
        s.x[i]++;
        T.t = i;
        T.k++;
      },
      after(T) {
        const l = standing(T);
        if (l.length < 2) {
          T.ph = 'done';
          T.w = l[0] === undefined ? 0 : l[0];
          T.k++;
        } else this.round(T);
      },
      out(T, i) {
        T.s.x[i] = 3;
        this.after(T);
      }
    },
    bags: {
      start(T) {
        T.s = { b: [], p: [0, 0], m: 0, r: 1, f: null };
        T.t = (Math.random() * 2) | 0;
        T.k++;
      },
      act(T, i, a) {
        const s = T.s;
        if (i !== T.t || s.end || !Array.isArray(a.v) || !Array.isArray(a.b) || a.b.length !== s.b.length + 1) return false;
        s.f = [...a.v.slice(0, 3).map(Number), i];
        s.b = a.b.map(b => [+b[0] || 0, +b[1] || 0, int(b[2]), int(b[3])]);
        s.m++;
        T.t = 1 - i;
        T.k++;
        if (s.m === 8) {
          s.end = [bagPts(s.b, 0), bagPts(s.b, 1)];
          s.p = s.p.map((v, j) => v + bagNet(s.end)[j]);
        }
        return true;
      },
      after(T) {
        const s = T.s,
          p = s.p;
        if (Math.max(...p) >= 21 && p[0] !== p[1]) {
          T.ph = 'done';
          T.w = p[0] > p[1] ? 0 : 1;
        } else {
          T.t = s.end[0] === s.end[1] ? T.t : s.end[0] > s.end[1] ? 0 : 1;
          Object.assign(s, { b: [], m: 0, r: s.r + 1, f: null });
        }
        delete s.end;
        T.k++;
      },
      out(T, i) {
        T.ph = 'done';
        T.w = 1 - i;
        T.k++;
      }
    },
    darts: {
      start(T) {
        T.s = { p: T.ps.map(() => 301), d: [], m: 0, f: null, out: T.ps.map(() => false) };
        T.t = (Math.random() * T.ps.length) | 0;
        T.k++;
      },
      act(T, i, a) {
        const s = T.s;
        if (i !== T.t || !Array.isArray(a.d)) return false;
        const x = clamp(+a.d[0] || 0, -2, 2),
          y = clamp(+a.d[1] || 0, -2, 2),
          [v, name] = dartPts(x, y);
        if (s.m === 0) {
          s.d = [];
          s.was = s.p[i];
        }
        s.d.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
        s.m++;
        s.p[i] -= v;
        s.f = [i, v, name, ''];
        T.k++;
        if (s.p[i] === 0) {
          T.ph = 'done';
          T.w = i;
          return true;
        }
        if (s.p[i] < 0) {
          s.p[i] = s.was;
          s.f[3] = 'bust';
          s.m = 3;
        }
        if (s.m >= 3) {
          s.m = 0;
          T.t = this.next(T, i);
        }
        return true;
      },
      next(T, i) {
        for (let k = 1; k <= T.ps.length; k++) {
          const j = (i + k) % T.ps.length;
          if (!T.s.out[j]) return j;
        }
        return i;
      },
      out(T, i) {
        const s = T.s;
        s.out[i] = true;
        const l = s.out.map((o, j) => (o ? -1 : j)).filter(j => j >= 0);
        T.k++;
        if (l.length < 2) {
          T.ph = 'done';
          T.w = l[0] || 0;
        } else if (T.t === i) {
          s.m = 0;
          T.t = this.next(T, i);
        }
      }
    },
    // s: st: scratch | race; h: everyone's cards, [per pony]; x: the scratched ponies in order; p: the pegs climbed; net: paid and won; go: which race this is;
    // f: the last roll, [who, die, die, what it did: scratch | pay | move | win, peanuts]
    pony: {
      start(T) {
        const n = T.ps.length,
          deck = Array.from({ length: 44 }, (v, i) => i >> 2);
        for (let i = 43; i > 0; i--) {
          const j = (Math.random() * (i + 1)) | 0;
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        T.t = (Math.random() * n) | 0;
        T.k++;
        T.s = { st: 'scratch', go: T.k, h: T.ps.map(() => Array(11).fill(0)), x: [], p: Array(11).fill(0), pot: 0, net: Array(n).fill(0), f: null, out: Array(n).fill(false) };
        deck.forEach((q, i) => T.s.h[i % n][q]++);
      },
      act(T, i, a) {
        const s = T.s;
        if (i !== T.t || !a.roll || T.ph !== 'play') return false;
        const d = () => 1 + ((Math.random() * 6) | 0),
          pay = (j, v) => {
            s.net[j] -= v;
            s.pot += v;
          };
        let b = d(),
          c = d();
        // (at the scratching a pony that is out already does not count: roll again)
        while (s.st === 'scratch' && s.x.includes(b + c - 2)) {
          b = d();
          c = d();
        }
        const q = b + c - 2,
          k = s.x.indexOf(q);
        T.k++;
        delete T.left;
        if (s.st === 'scratch') {
          s.x.push(q);
          s.h.forEach((h, j) => {
            if (!s.out[j]) pay(j, h[q] * s.x.length);
          });
          s.f = [i, b, c, 'scratch', s.x.length];
          if (s.x.length === 4) s.st = 'race';
        } else if (k >= 0) {
          pay(i, k + 1);
          s.f = [i, b, c, 'pay', k + 1];
        } else if (++s.p[q] < PEGS[q]) s.f = [i, b, c, 'move', 0];
        else {
          s.f = [i, b, c, 'win', s.pot];
          this.home(T, s.h.map((h, j) => (s.out[j] ? 0 : h[q])));
          return true;
        }
        T.t = RULES.darts.next(T, i);
        return true;
      },
      // the pot, by the cards held: whole peanuts, the odd ones to whoever holds most
      home(T, cards) {
        const s = T.s;
        if (!cards.some(Boolean)) cards = s.out.map(o => (o ? 0 : 1));   // (its cards left with somebody: all who stayed share)
        const n = cards.reduce((a, b) => a + b, 0),
          won = cards.map(v => Math.floor((s.pot * v) / n)),
          top = cards.indexOf(Math.max(...cards));
        won[top] += s.pot - won.reduce((a, b) => a + b, 0);
        s.won = won;
        s.net = s.net.map((v, i) => v + won[i]);
        T.ph = 'done';
        T.w = top;
      },
      out(T, i) {
        const s = T.s,
          l = (s.out[i] = true) && s.out.map((o, j) => (o ? -1 : j)).filter(j => j >= 0);
        T.k++;
        s.f = null;
        if (l.length < 2) this.home(T, s.out.map(o => (o ? 0 : 1)));
        else if (T.t === i) T.t = RULES.darts.next(T, i);
      }
    }
  };
  // how a bartender plays: Rachel trusts everybody, Debra nobody
  const atLeast = (n, k, p) => {
    if (k <= 0) return 1;
    let s = 0,
      c = Math.pow(1 - p, n);
    for (let i = 0; i <= n; i++) {
      if (i >= k) s += c;
      c = (((c * (n - i)) / (i + 1)) * p) / (1 - p);
    }
    return s;
  };
  const BOT = {
    pony: () => ({ roll: 1 }),
    liar(T, i, own) {
      const s = T.s,
        n = (standing(T).length - 1) * 5,
        debra = T.ps[i].bot === 'debra',
        has = f => own.filter(v => v === f || v === 1).length,
        odds = (q, f) => atLeast(n, q - has(f), f === 1 ? 1 / 6 : 1 / 3);
      if (s.b && odds(s.b[0], s.b[1]) < (debra ? 0.36 : 0.2) + rnd(-0.06, 0.06)) return { l: 1 };
      const q0 = s.b ? s.b[0] : Math.max(1, Math.round(((n + 5) / 3) * 0.8)),
        all = [];
      for (let q = q0; q <= q0 + 1 && q <= n + 5; q++) for (let f = 1; f <= 6; f++) if (!s.b || q > s.b[0] || f > s.b[1]) all.push({ q, f, o: odds(q, f) });
      if (!all.length) return { l: 1 };
      all.sort((a, b) => b.o - a.o);
      const top = all[0];
      if (s.b && top.o < 0.22) return { l: 1 };
      const safe = all.filter(q => q.o > 0.5 && q.q > q0);
      if (safe.length && Math.random() < 0.6) return pick(safe); // (a jump, so a round does not creep)
      return Math.random() < (debra ? 0.3 : 0.1) ? all[Math.min(all.length - 1, 1 + ((Math.random() * 3) | 0))] : top; // (she's bluffing)
    },
    bags(T, i) {
      const k = T.ps[i].bot === 'debra' ? 0.8 : 1.15,
        x = bell() * 3.2 * k,
        v = [r1(x), r1(30 + bell() * 7 * k), r1(-x * 0.8)];
      return { v, b: bagSim(T.s.b, v, i).end };
    },
    darts(T, i) {
      const left = T.s.p[i],
        k = T.ps[i].bot === 'debra' ? 0.1 : 0.15,
        at =
          left > 60
            ? dartAt(k > 0.12 ? 19 : 20, 0.607)
            : left === 50
              ? [0, 0]
              : left > 40 && left < 61
                ? dartAt(left - 40 > 0 ? left - 40 : 20, 0.78)
                : left > 20
                  ? left % 2
                    ? dartAt(1, 0.78)
                    : dartAt(left / 2, 0.965)
                  : dartAt(left, 0.78);
      return { d: [at[0] + bell() * k, at[1] + bell() * k] };
    }
  };

  function make(env) {
    const ME = env.me,
      panel = el('div', 'panel play'),
      top = el('div', 'top'),
      bBack = btn('‹', () => (untype() ? 0 : api.back()), ''),
      title = el('b'),
      bShut = btn('Close', () => (untype() ? 0 : env.close()));
    // (while the keyboard is up, or was when the finger came down, both buttons only put it away)
    let typing = false,
      typedAt = -1e9;
    const untype = () => {
      const was = typing || performance.now() - typedAt < 700;
      typedAt = -1e9;
      if (was) inp.blur();
      return was;
    };
    // the rules, over the game until put away
    const rules = el('div', 'rules'),
      bHow = btn('i', () => ruling(!panel.classList.contains('ruling')), 'how');
    bHow.setAttribute('aria-label', 'How to play');
    let kept = 0;
    function ruling(on) {
      on = on && !!HOW[view];
      const was = panel.classList.contains('ruling');
      panel.classList.toggle('ruling', on);
      bHow.setAttribute('aria-pressed', String(on));
      if (on) {
        rules.replaceChildren(
          ...HOW[view].map(q => {
            if (!Array.isArray(q)) return el('p', '', q);
            const r = el('div', 'dice');
            for (const v of q) r.append(die(v, v === 1 || v === 5 ? '' : 'no'));
            return r;
          }),
          btn('Got it', () => ruling(false))
        );
        rules.scrollTop = 0;
        if (!was) {
          // (the page grows until they all fit)
          kept = grow;
          grow += Math.max(0, rules.scrollHeight - rules.clientHeight);
          if (env.size) env.size();
        }
      } else if (was) {
        grow = kept;
        if (env.size) env.size();
        api.fit();
      }
    }
    panel.addEventListener('pointerdown', () => { if (typing) typedAt = performance.now(); }, true);
    const say = el('p', 'gq'),
      body = el('div', 'gb'),
      foot = el('div', 'gf');
    const gc = el('div', 'gc'),
      gl = el('div', 'gl'),
      form = el('form', 'write'),
      inp = el('input'),
      bSend = el('button', '', 'Send');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Games');
    say.setAttribute('aria-live', 'polite');
    bBack.setAttribute('aria-label', 'All games');
    bSend.type = 'submit';
    Object.assign(inp, { maxLength: 200, placeholder: 'Say something', autocomplete: 'off', enterKeyHint: 'send' });
    inp.setAttribute('aria-label', 'Say something');
    form.append(inp, bSend);
    gc.append(gl, form);
    gc.hidden = !env.chatSend;
    gl.onclick = () => env.chat();
    form.onsubmit = async e => {
      e.preventDefault();
      const t = inp.value;
      inp.value = '';
      inp.blur();
      if (t.trim() && !(await env.chatSend(t))) {
        inp.value = inp.value || t;
        tell('Not sent. Try again in a moment.');
      }
    };
    bBack.style.fontSize = '24px';
    bBack.className = 'bk';
    top.append(bBack, title, bHow, bShut);
    panel.append(top, say, body, foot, rules, gc);
    const save = Object.assign({ nuts: START, rec: {}, pin: '' }, (env.load && env.load()) || {});
    if (!save.rec || typeof save.rec !== 'object') save.rec = {};
    save.nuts = Math.max(0, int(save.nuts));
    let view = null,
      T = null,
      dead = false,
      secret = null,
      botDice = {},
      pend = null,
      hostT = 0,
      stepT = 0,
      botT = 0,
      changed = 0,
      bragT = 0,
      stake = 5,
      bets = [],
      raf = 0,
      gone = 0;
    const tables = new Map(),
      last = new Map(),
      hosting = () => !!T && T.host === ME,
      mine = () => (T ? T.ps.findIndex(p => p.id === ME) : -1),
      name = i => (T.ps[i] ? (T.ps[i].id === ME ? 'You' : T.ps[i].name) : '');
    const friends = () => env.list().filter(p => p.id !== ME),
      sound = n => env.sound && env.sound(n);
    const keep = () => {
      if (env.save) env.save(save);
    };
    function brag(change) {
      Object.assign(save.rec, change, { nut: save.nuts });
      keep();
      clearTimeout(bragT);
      bragT = setTimeout(() => {
        if (!dead && env.games) env.games.brag(save.rec);
      }, 2500);
    }
    // what the race has cost or won me so far goes through my pocket once, however often the table is sent. Short of it, Rachel finds some
    let purse = { k: '', n: 0 };
    function pocket() {
      const i = mine();
      if (!T || T.g !== 'pony' || i < 0 || T.ph === 'open' || !Array.isArray(T.s.net)) return 0;
      const k = T.id + T.s.go;
      if (purse.k !== k) purse = { k, n: 0 };
      const d = clamp(int(T.s.net[i]), -500, 500) - purse.n;
      if (!d) return 0;
      purse.n += d;
      let lent = 0;
      while (save.nuts + d + lent < 0) lent += PITY;
      nuts(lent + d);
      return lent;
    }
    // a race that will never finish because its host is gone: everybody's peanuts back
    function refund(t) {
      if (t.g !== 'pony' || t.ph !== 'play' || purse.k !== t.id + t.s.go) return;
      nuts(-purse.n);
      purse = { k: '', n: 0 };
    }
    function nuts(n) {
      save.nuts = Math.max(0, save.nuts + n);
      brag({});
    }
    // what somebody says: a line of a bartender's, or plain words
    let hush = false;   // (a table that goes on while another game is on the panel keeps its words to itself)
    function tell(text, who) {
      if (hush) return;
      say.replaceChildren(...(who ? [el('b', '', who + ': ')] : []), document.createTextNode(text));
    }
    function quip(when, npc) {
      const q = env.quote(when, npc);
      if (q) tell(q.text, q.name);
      return q;
    }
    // the best of everybody: f(rec) -> a number or null; low: the lowest wins
    function wall(f, show, low) {
      const by = new Map();
      for (const q of env.games ? env.games.brags() : []) {
        const v = f(q.r || {});
        if (q.pid !== env.pid && typeof v === 'number' && isFinite(v) && (!by.has(q.pid) || (low ? v < by.get(q.pid)[1] : v > by.get(q.pid)[1]))) by.set(q.pid, [q.name, v]);
      }
      const me = f(save.rec);
      if (typeof me === 'number') by.set('me', ['You', me]);
      const l = [...by.values()].sort((a, b) => (low ? a[1] - b[1] : b[1] - a[1])).slice(0, 4),
        e = el('div', 'wall');
      e.append(el('b', '', 'On the wall: '), l.length ? l.map((q, i) => `${i + 1}. ${q[0]} ${show(q[1])}`).join('   ') : 'nobody yet');
      return e;
    }
    // a pixel picture that fills what room is left; draw(c, H) paints it, run(step) moves it until step says it is done
    function picture(w, draw) {
      const c = el('canvas'),
        x = c.getContext('2d'),
        p = {
          c,
          x,
          W: w,
          H: 100,
          draw() {
            x.setTransform(3, 0, 0, 3, 0, 0);
            x.imageSmoothingEnabled = false;
            x.clearRect(0, 0, w, p.H);
            draw(x, p.H);
          },
          fit() {
            const r = c.getBoundingClientRect();
            if (r.width < 9) return;
            const h = Math.max(40, Math.round((w * r.height) / r.width));
            if (h !== p.H || c.width !== w * 3) {
              p.H = h;
              c.width = w * 3;
              c.height = h * 3;
            } // (three to one: blocks stay blocks, small print stays sharp)
            p.draw();
          },
          at(e) {
            const r = c.getBoundingClientRect();
            return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * p.H];
          }
        };
      return p;
    }
    function run(step, then) {
      cancelAnimationFrame(raf);
      let was = 0;
      const f = t => {
        if (dead) return;
        const dt = was ? Math.min(0.05, (t - was) / 1000) : 1 / 60;
        was = t;
        if (step(dt) === false) {
          raf = 0;
          if (then) then();
        } else raf = requestAnimationFrame(f);
      };
      raf = requestAnimationFrame(f);
    }
    // a flick: hands over its direction and speed (pixels a millisecond, the last tenth of a second)
    function flick(c, f) {
      let l = null;
      c.onpointerdown = e => {
        l = [[e.clientX, e.clientY, e.timeStamp]];
        try {
          c.setPointerCapture(e.pointerId);
        } catch (x) {
          /* a test's finger */
        }
      };
      c.onpointermove = e => {
        if (l) l.push([e.clientX, e.clientY, e.timeStamp]);
      };
      c.onpointercancel = () => {
        l = null;
      };
      c.onpointerup = e => {
        if (!l) return;
        l.push([e.clientX, e.clientY, e.timeStamp]);
        const z = l[l.length - 1],
          a = l.find(q => z[2] - q[2] <= 110) || l[0],
          from = l[0],
          up = from[1] - z[1];   // (the way is the whole swipe's: a thumb curls at the end of one)
        l = null;
        const dx = z[0] - a[0],
          dy = a[1] - z[1],
          ms = Math.max(8, z[2] - a[2]);
        if (dy > 14 && up > 14) f((z[0] - from[0]) / up, Math.hypot(dx, dy) / ms);
      };
    }

    /* ---------- the tables ---------- */
    const human = () => !!T && T.ps.some(p => !p.bot && p.id !== ME);
    function send(d) {
      if (env.games) env.games.send(d);
    }
    function commit() {
      // (the host: the table changed)
      if (!hosting()) return;
      T.n++;
      changed = performance.now();
      if (env.games && (human() || (T.ph === 'open' && friends().length) || T.seen)) {
        T.seen = 1;
        send({ s: T });
        const n = T.n,
          id = T.id;
        setTimeout(() => {
          if (!dead && T && T.id === id && T.n === n) send({ s: T });
        }, 1300); // (once more, should that one be lost)
      }
      taken();
      think();
    }
    function hostRun() {
      clearInterval(hostT);
      let beat = performance.now();
      hostT = setInterval(() => {
        if (!hosting()) {
          clearInterval(hostT);
          return;
        }
        const now = performance.now(),
          here = new Set(env.list().map(p => p.id));
        if (T.seen && now - beat > LOOSE.beat && T.ph !== 'done') {
          beat = now;
          send({ s: T });
        }
        for (const p of T.ps) {
          if (p.bot || p.id === ME) continue;
          if (here.has(p.id)) last.set(p.id, now);
          else if (!last.has(p.id)) last.set(p.id, now);
          else if (now - last.get(p.id) > LOOSE.gone) {
            last.delete(p.id);
            drop(p.id);
            return;
          }
        }
        const p = T.ph === 'play' && T.ps[T.t];
        if (p && !p.bot && p.id !== ME && now - changed > LOOSE.idle && !(T.g === 'liar' && T.s.st !== 'bid')) drop(p.id);
      }, 3000);
    }
    function drop(id) {
      const i = T.ps.findIndex(p => p.id === id);
      if (i < 0 || T.ph === 'done' || T.ps[i].gone) return;   // (gone: once is enough)
      if (T.ph === 'open') T.ps.splice(i, 1);
      else {
        T.left = T.ps[i].name;
        T.ps[i].gone = 1;
        RULES[T.g].out(T, i);
      }
      commit();
    }
    function newTable(g) {
      leave();
      T = { id: uid(), g, host: ME, n: 0, k: 0, ph: 'open', ps: [{ id: ME, name: env.name }], t: 0, w: -1, s: {} };
      hostRun();
      if (!friends().length) {
        T.ps.push({ id: 'rachel', name: 'Rachel', bot: 'rachel' });
        if (g === 'liar' || g === 'pony') T.ps.push({ id: 'debra', name: 'Debra', bot: 'debra' });
        start();
        return;
      }
      env.bubble(ME, `${GAMES.find(q => q.id === g).name}? I’ve got a table open.`);
      commit();
    }
    function start() {
      if (!hosting() || T.ps.length < GAMES.find(q => q.id === T.g).min) return;
      T.ph = 'play';
      T.w = -1;
      delete T.left;
      RULES[T.g].start(T);
      commit();
    }
    function leave() {
      clearTimeout(botT);
      clearTimeout(stepT);
      clearInterval(hostT);
      pend = null;
      if (!T) return;
      const t = T;
      T = null;
      tables.delete(t.id);
      secret = null;
      botDice = {};
      if (t.host === ME) {
        if (t.seen) for (let i = 0; i < 2; i++) send({ x: t.id });
      } else if (t.ps.some(p => p.id === ME) && t.ph !== 'done') {
        // (twice: one may get lost, and the table would wait for me)
        for (let i = 0; i < 2; i++) send({ i: t.id, a: { out: 1 } });
      }
      env.badge();
    }
    // my move: played here if I am the host, else sent until the table shows it
    function act(a, done) {
      if (hosting()) {
        const i = mine();
        if (RULES[T.g].act(T, i, a)) commit();
        return;
      }
      const k = T.k,
        id = T.id,
        host = T.host;
      let n = 0;
      const q = (pend = { done: done || (() => T.k !== k) });
      (function go() {
        if (dead || pend !== q || !T || T.id !== id) return;
        if (q.done()) {
          pend = null;
          render();
          return;
        }
        if (n++ > 8) {
          pend = null;
          tell('No answer from the table.');
          render();
          return;
        }
        send({ i: id, k, to: host, a });
        setTimeout(go, 1800);
      })();
      render();
    }
    async function heard(from, d) {
      if (dead) return;
      if (typeof d.say === 'string') {
        env.bubble(from, d.say.slice(0, 80));
        return;
      }
      if (d.x) {
        const t = tables.get(d.x);
        if (t && t.T.host === from) {
          tables.delete(d.x);
          if (T && T.id === d.x) {
            refund(T);
            T = null;
            home();
            tell('The table was cleared.');
          }
          env.badge();
        }
        return;
      }
      if (d.s) {
        const t = d.s;
        if (!t || t.host !== from || !GAMES.some(g => g.id === t.g && g.table) || !Array.isArray(t.ps) || t.ps.length > 6 || typeof t.id !== 'string' || !t.s) return;
        t.ps = t.ps.map(p => ({ id: String(p.id), name: String(p.name).slice(0, 16), bot: p.bot === 'debra' || p.bot === 'rachel' ? p.bot : undefined }));
        const was = tables.get(t.id);
        if (was && was.T.n > t.n) return;
        if (!was && t.ph === 'open') env.bubble(from, `${GAMES.find(q => q.id === t.g).name}? I’ve got a table open.`);
        tables.set(t.id, { T: t, at: performance.now() });
        if (t.ph === 'done' && !(T && T.id === t.id)) tables.delete(t.id);
        if (T && T.id === t.id) {
          if (t.n > T.n) {
            T = t;
            gone = 0;
            taken();
          }
        } else if (view === 'home') render();
        env.badge();
        return;
      }
      if (!d.a || !hosting() || d.i !== T.id) return;
      const a = d.a,
        i = T.ps.findIndex(p => p.id === from);
      if (a.join) {
        if (i < 0 && T.ph === 'open' && T.ps.length < GAMES.find(q => q.id === T.g).max) {
          const p = env.list().find(q => q.id === from);
          if (p) {
            T.ps.push({ id: from, name: p.name });
            sound('blip');
            commit();
          }
        } else send({ s: T });
        return;
      }
      if (i < 0) return;
      if (a.out) {
        drop(from);
        return;
      }
      if (a.d && T.g === 'liar') {
        show(i, a);
        return;
      }
      if (T.ph !== 'play' || (!a.c && d.k !== T.k)) {
        send({ s: T });
        return;
      }
      if (RULES[T.g].act(T, i, a)) commit();
    }
    // a hand shown after a call: it must be the one that was marked before the bidding
    async function show(i, a) {
      const id = T.id,
        r = T.s.r;
      if (T.s.st !== 'show' || T.s.d[i] || !Array.isArray(a.d) || a.d.length !== 5) return;
      const d = a.d.map(int);
      if ((await mark(`${r}|${d.join('')}|${a.z}`)) !== T.s.c[i] || !T || T.id !== id || T.s.r !== r || T.s.st !== 'show') return;
      T.s.d[i] = d;
      allShown();
    }
    function allShown() {
      if (standing(T).every(j => T.s.d[j])) {
        RULES.liar.shown(T);
        commit();
      }
    }
    // the host's next step by itself: a bartender's move, a count after a round, hands that never came
    function think() {
      clearTimeout(botT);
      clearTimeout(stepT);
      if (!hosting() || T.ph !== 'play') return;
      const s = T.s,
        id = T.id,
        k = T.k,
        later = (ms, f) => {
          stepT = setTimeout(() => {
            if (!dead && T && T.id === id && T.k === k) f();
          }, ms);
        };
      if (T.g === 'liar') {
        if (s.st === 'roll') {
          let n = 0;
          T.ps.forEach((p, i) => {
            if (p.bot && alive(T, i) && !s.c[i]) {
              botDice[i] = roll5();
              RULES.liar.act(T, i, { c: 'bot', r: s.r });
              n++;
            }
          });
          if (n) {
            commit();
            return;
          }
          later(20000, () => late(i => !s.c[i]));
          return;
        }
        if (s.st === 'show') {
          T.ps.forEach((p, i) => {
            if (p.bot && alive(T, i)) s.d[i] = botDice[i];
          });
          if (standing(T).every(j => s.d[j])) {
            allShown();
            return;
          }
          later(20000, () => late(i => !s.d[i]));
          return;
        }
        if (s.st === 'end') {
          later(7500, () => {
            RULES.liar.after(T);
            commit();
          });
          return;
        }
      }
      if (s.end) {
        later(4200, () => {
          RULES.bags.after(T);
          commit();
        });
        return;
      }
      const p = T.ps[T.t];
      // (a roll is only luck: for somebody who is looking elsewhere the host's phone throws it, so the race goes on)
      if (p && !p.bot && T.g === 'pony')
        later(15000, () => {
          if (RULES.pony.act(T, T.t, { roll: 1 })) commit();
        });
      if (!p || !p.bot) return;
      botT = setTimeout(
        () => {
          if (dead || !T || T.id !== id || T.k !== k) return;
          if (RULES[T.g].act(T, T.t, BOT[T.g](T, T.t, botDice[T.t] || []))) commit();
        },
        T.g === 'liar' ? rnd(1900, 3800) : T.g === 'bags' ? rnd(2100, 2900) : T.g === 'pony' ? (T.s.st === 'scratch' ? 2300 : rnd(1300, 1600)) : rnd(1100, 1700)
      );
    }
    const late = f => {
      const i = standing(T).find(f);
      if (i === undefined) return;
      T.left = T.ps[i].name;
      RULES.liar.out(T, i);
      commit();
    };
    // every phone at the table, whenever it changed: my dice are thrown or shown by themselves
    async function taken() {
      if (pend && pend.done()) pend = null;
      const s = T.s,
        i = mine(),
        id = T.id,
        loan = pocket();
      if (T.g === 'liar' && T.ph === 'play' && i >= 0 && alive(T, i)) {
        if (s.st === 'roll' && (!secret || secret.id !== id || secret.r !== s.r)) {
          const q = (secret = { id, r: s.r, d: roll5(), z: uid() + uid() }),
            c = await mark(`${q.r}|${q.d.join('')}|${q.z}`);
          if (!T || T.id !== id || T.s.r !== q.r) return;
          sound('dice');
          act({ c, r: q.r }, () => T.s.r !== q.r || T.s.st !== 'roll' || !!T.s.c[i]);
          return;
        }
        if (s.st === 'show' && !s.d[i] && secret && secret.r === s.r) {
          if (hosting()) show(i, secret);
          else if (!pend || pend.r !== s.r) {
            act({ d: secret.d, z: secret.z }, () => T.s.r !== s.r || T.s.st !== 'show' || !!T.s.d[i]);
            if (pend) pend.r = s.r;
          }
        }
      }
      if (T && T.id === id) {
        remark();
        if (loan && view === 'pony') {
          const q = env.quote('broke', 'rachel');
          tell(`${q ? q.text : 'Here.'} (${loan} peanuts)`, 'Rachel');
        }
        render();
        env.badge();
      }
    }
    // what the table says about what just happened (each phone for itself)
    let told = '';
    function remark() {
      hush = !!view && view !== T.g;
      comment();
      hush = false;
    }
    function comment() {
      const s = T.s,
        key = T.id + T.k + T.ph;
      if (told === key) return;
      told = key;
      const bot = i => T.ps[i] && T.ps[i].bot,
        me = mine();
      if (T.g === 'pony' && T.ph !== 'open') {
        ponySays(me, bot);
        return;
      }
      if (T.ph === 'done') {
        const won = T.w === me,
          b = T.ps.find(p => p.bot),
          what = T.left ? `${T.left} left. ` : '';
        if (me < 0) {
          tell(`${what}${name(T.w)} won.`);
          return;
        }
        if (bot(T.w)) quip('game_win', bot(T.w));
        else if (b && won) quip('game_lose', b.bot);
        else tell(`${what}${won ? 'You win!' : name(T.w) + ' wins.'}`);
        sound(won ? 'win' : 'lose');
        const f = { liar: 'wl', bags: 'wb', darts: 'wd' }[T.g];
        if (won) brag({ [f]: int(save.rec[f]) + 1 });
        return;
      }
      if (T.ph !== 'play') {
        tell(T.ps.length > 1 ? 'Start when everyone is in.' : 'Waiting for somebody to sit down.');
        return;
      }
      if (T.g === 'liar') {
        if (s.st === 'roll') tell(s.r === 1 ? 'Dice are down. Ones are wild.' : `${T.left ? T.left + ' left. ' : ''}New dice.`);
        else if (s.st === 'show') {
          if (!bot(s.by) || !quip('liar_call', bot(s.by))) tell(`${name(s.by)} called it!`);
        } else if (s.st === 'end') {
          const l = s.lose,
            [q, f] = s.b || [1, 1],
            r = `${s.n === 1 ? 'There was' : 'There were'} ${face(s.n || 0, f).replace(/^ /, 'no ')}. `;
          if (bot(l)) {
            const z = env.quote('liar_lost', bot(l));
            tell(r + (z ? `${z.name}: “${z.text}”` : ''));
          } else tell(r + (s.n >= q ? 'The bid was good. ' : 'It was a lie. ') + (l === me ? 'You take a strike.' : name(l) + ' takes a strike.'));
        } else if (s.b) {
          const w = s.b[2];
          const z = bot(w) && Math.random() < 0.55 && env.quote('liar_bid', bot(w));
          tell(`${name(w)}: ${face(s.b[0], s.b[1])}.` + (z ? ` “${z.text}”` : '') + (T.t === me ? ' Your turn.' : ''));
        } else tell(T.t === me ? 'You open the bidding.' : `${name(T.t)} opens the bidding.`);
      } else if (T.g === 'bags') {
        if (s.end) {
          const net = bagNet(s.end),
            w = net[0] ? 0 : 1;
          tell(
            `Round ${s.r}: ${T.ps.map((p, i) => `${name(i)} ${s.end[i]}`).join(', ')}. ` +
              (net[w] ? `${name(w)} ${w === me ? 'get' : 'gets'} ${net[w]}.` : 'Nobody scores.')
          );
        }
        else if (!s.f) tell(s.r === 1 ? `${name(T.t)} ${T.t === me ? 'throw' : 'throws'} first.` : 'Board’s clear.');
        else {
          const w = s.f[3],
            b = s.b[s.b.length - 1];
          if (bot(w) && b[3] && Math.random() < 0.5) quip(b[3] === 1 ? 'throw_good' : 'throw_bad', bot(w));
          else tell(`${name(w)}: ${['on the board', 'in the hole!', 'off the board'][b[3]]}.`);
        }
      } else if (s.f) {
        const [w, v, n, bust] = s.f;
        if (bot(w) && (bust || v >= 50 || !v)) quip(v >= 50 && !bust ? 'throw_good' : 'throw_bad', bot(w));
        else tell(`${name(w)}: ${n}${bust ? '. Bust!' : n === 'Miss' ? '.' : `, ${v}.`}`);
      } else tell(`${name(T.t)} ${T.t === me ? 'throw' : 'throws'} first.`);
    }

    function ponySays(me, bot) {
      const s = T.s,
        left = T.left ? `${T.left} left. ` : '',
        rolls = i => `${name(i)} ${i === me ? 'roll' : 'rolls'}`,
        next = T.ph === 'play' && T.t === me ? ' Your roll.' : '';
      if (T.ph === 'done') {
        const q = s.f && s.f[3] === 'win' ? s.f[1] + s.f[2] : 0,
          l = s.won.map((v, i) => [v, i]).filter(v => v[0] > 0).sort((a, b) => b[0] - a[0]),
          won = me >= 0 && s.won[me] > 0,
          b = T.ps.find(p => p.bot),
          paid = l.map(v => bot(v[1])).find(Boolean),
          z = b && env.quote(paid ? 'race_won' : 'race_lost', paid || b.bot);
        later_(() => {
          tell(`${q ? `${PONIES[q - 2]} wins! ` : left}${l.map((v, k) => `${k && v[1] === me ? 'you' : name(v[1])} ${v[1] === me ? 'get' : 'gets'} ${v[0]}`).join(', ')}.` + (z ? ` ${z.name}: “${z.text}”` : ''));
          sound(won ? 'win' : 'lose');
          roomy();   // (three lines of it want a taller panel)
        });
        if (won) brag({ wp: int(save.rec.wp) + 1 });
        return;
      }
      if (!s.f) {
        if (s.st === 'race' || left) tell(`${left}${next ? next.trim() : rolls(T.t) + '.'}`);
        else tell(`The cards are dealt. Now four ponies get scratched.${next || ` ${rolls(T.t)} first.`}`);
        return;
      }
      const [i, a, b, what, n] = s.f,
        q = a + b,
        nm = PONIES[q - 2];
      // (the words wait for the dice)
      later_(() => {
        if (what === 'scratch') {
          const own = me >= 0 ? s.h[me][q - 2] : 0;
          tell(`${q}: ${nm} is scratched. ${me < 0 ? '' : own ? `Your ${own === 1 ? 'card costs' : own + ' cards cost'} you ${own * n}.` : 'You hold none.'}${s.st === 'race' ? ' And they’re off!' : ''}${next}`);
        } else if (what === 'pay') {
          const z = bot(i) && Math.random() < 0.5 && env.quote('race_pay', bot(i));
          tell(`${left}${rolls(i)} ${q}, scratched: ${n} in the pot.${z ? ` “${z.text}”` : ''}${next}`);
        } else {
          const go = PEGS[q - 2] - s.p[q - 2];
          tell(`${left}${rolls(i)} ${q}. ${nm} ${go === 1 ? 'has one peg to go!' : go === 2 ? 'is two from home.' : 'moves up.'}${next}`);
        }
      });
    }
    // once the dice of this roll have stopped, if the table still stands as it did
    function later_(f) {
      const key = T.id + T.k;
      setTimeout(
        () => {
          if (dead || !T || T.id + T.k !== key) return;
          hush = view !== 'pony';
          f();
          hush = false;
        },
        view === 'pony' && !panel.hidden ? 620 : 0
      );
    }

    /* ---------- what is on the panel ---------- */
    let pic = null,
      bidQ = 1,
      bidF = 2,
      bidK = '',   // (the table and the move the bid below was made ready for)
      drawn = null,
      aim = null;
    // dice, seats and buttons all in view: the panel grows by what does not fit, and keeps that height while the game is on
    let grow = 0;
    function roomy() {
      const more = panel.hidden || typing || panel.classList.contains('ruling') ? 0 : body.scrollHeight - body.clientHeight;
      if ((view !== 'liar' && view !== 'pony') || more < 1 || grow > 300) return;
      grow += more;
      if (env.size) env.size();
    }
    function open_(v) {
      cancelAnimationFrame(raf);
      raf = 0;
      view = v;
      pic = null;
      drawn = null;
      aim = null;
      body.replaceChildren();
      foot.replaceChildren();
      body.className = 'gb';
      const g = GAMES.find(q => q.id === v);
      title.textContent = g ? g.name : 'Games';
      bBack.style.display = bHow.style.display = g ? '' : 'none';
      ruling(false);
      grow = 0;
      if (env.size) env.size();
      if (g) tell(g.how);
      say.hidden = !g;
      body.scrollTop = 0;
    }
    function home() {
      open_('home');
      render();
    }
    function go(id) {
      const g = GAMES.find(q => q.id === id);
      if (!g) return;
      sound('blip');
      if (g.table) {
        if (!T || T.g !== id || T.ph === 'done') {
          open_(id);
          newTable(id);
        } else {
          open_(id);
          told = '';
          remark();
          render();
        }
      } else {
        open_(id);
        SOLO[id]();
        env.badge();
      }
    }
    function join(id) {
      const q = tables.get(id);
      if (!q) return;
      leave();
      T = q.T;
      open_(T.g);
      tell('Pulling up a stool...');
      if (T.ph === 'open') act({ join: 1 }, () => mine() >= 0 || T.ph !== 'open');
      else {
        told = '';
        remark();
      }
      render();
    }
    function render() {
      if (dead || panel.hidden) return;
      if (view === 'home') {
        body.className = 'gb roll';
        const grid = el('div', 'tiles'),
          l = [];
        for (const [id, q] of tables) {
          if (T && T.id === id) continue;
          const g = GAMES.find(x => x.id === q.T.g),
            own = q.T.ps[0];
          l.push(btn(`${own.name}’s ${g.name}: ${q.T.ph === 'open' && q.T.ps.length < g.max ? 'sit down' : 'watch'}`, () => join(id), 'join'));
        }
        if (T) l.unshift(btn(`Back to ${GAMES.find(x => x.id === T.g).name}`, () => go(T.g), 'join'));
        for (const g of GAMES) {
          const b = btn('', () => go(g.id)),
            c = el('canvas');
          c.width = 24;
          c.height = 20;
          TILE[g.id](c.getContext('2d'));
          b.append(c, g.name);
          grid.append(b);
        }
        const at = body.scrollTop;
        body.replaceChildren(...l, grid);
        body.scrollTop = at;
        return;
      }
      if (!T || view !== T.g) return;
      if (T.ph === 'open') return lobby();
      TABLE[T.g]();
      roomy();
      if (T.ph === 'done') {
        over();
        if (pic) pic.fit();
      }
    }
    function lobby() {
      const g = GAMES.find(q => q.id === T.g),
        seats = el('div', 'seats');
      body.className = 'gb roll';
      for (const p of T.ps) seats.append(el('div', 'seat', p.name));
      body.replaceChildren(seats);
      const l = [];
      if (hosting()) {
        if (T.ps.length < g.max)
          for (const [id, n] of [
            ['rachel', 'Rachel'],
            ['debra', 'Debra']
          ])
            if (!T.ps.some(p => p.id === id))
              l.push(
                btn('Add ' + n, () => {
                  T.ps.push({ id, name: n, bot: id });
                  commit();
                })
              );
        if (T.ps.length >= g.min) l.push(btn('Start', start));
      } else body.append(el('div', 'wall', `${T.ps[0].name} starts the game.`));
      foot.replaceChildren(...l);
    }
    function over() {
      const me = mine(),
        w = T.ps[T.w],
        l = [];
      if (me >= 0 && T.w !== me && w && !w.bot && env.list().some(p => p.id === w.id))
        l.push(
          btn(`Buy ${w.name} a beer`, e => {
            e.target.disabled = true;
            env.buy('beer', w.id);
          })
        );
      if (hosting())
        l.push(
          btn('Play again', () => {
            for (const p of T.ps.slice()) if (!p.bot && p.id !== ME && !env.list().some(q => q.id === p.id)) T.ps.splice(T.ps.indexOf(p), 1);
            if (T.ps.length < GAMES.find(q => q.id === T.g).min) {
              T.ph = 'open';
              commit();
            } else start();
          })
        );
      l.push(
        btn('Done', () => {
          leave();
          home();
        })
      );
      foot.replaceChildren(...l);
    }
    const die = (v, cls) => {
      const e = el('i', 'die' + (cls ? ' ' + cls : '')),
        k = /\bb\b/.test(cls || '') ? 42 : 28;
      e.style.cssText = `background-image:url("${env.url('dice')}");background-size:${k * 6}px ${k}px;background-position:${-k * (clamp(int(v), 1, 6) - 1)}px 0`;
      e.setAttribute('role', 'img');
      e.setAttribute('aria-label', String(v));
      return e;
    };
    const pts = (l, now) => {
      const e = el('div', 'pts');
      l.forEach(([n, v], i) => {
        const d = el('div', i === now ? 'now' : '', n);
        d.append(el('strong', '', String(v)));
        e.append(d);
      });
      return e;
    };
    function stage(w, draw) {
      if (pic && pic.g === view && pic.c.isConnected) return pic;
      body.className = 'gb';
      pic = picture(w, draw);
      pic.g = view;
      body.replaceChildren(pic.c);
      return pic;
    }
    // the board: a lane a pony, its number, my cards in it, the pegs, the finish. o: { h: my cards, p: pegs climbed, x: scratched, hit: the lane just rolled, win }
    function ponyDraw(c, H, o) {
      box(c, 0, 0, PW, H, '#14100e');
      if (!o || !o.p) return;
      const L = Math.floor((H - 4) / 11),
        y0 = Math.floor((H - L * 11) / 2),
        A = 45,
        Z = PW - 15;
      box(c, 1, y0 - 1, PW - 2, L * 11 + 2, '#5c3318');
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      for (let i = 0; i < 11; i++) {
        const y = y0 + i * L,
          mid = y + Math.floor(L / 2),
          k = o.x.indexOf(i);
        box(c, 2, y, PW - 4, L - 1, k >= 0 ? '#4a3626' : o.win === i ? '#ffd98a' : o.hit === i ? '#e8b468' : i % 2 ? '#c98d4a' : '#d49a56');
        box(c, 2, y + L - 2, PW - 4, 1, k >= 0 ? '#3c2a1c' : '#b0763a');
        // number
        box(c, 3, y, 13, L - 1, '#14100e');
        c.font = '700 8px Oswald,sans-serif';
        c.fillStyle = k >= 0 ? '#8c7a68' : '#fff3dc';
        c.fillText(String(i + 2), 9.5, mid + 0.4);
        // my cards
        for (let j = 0; o.h && j < o.h[i]; j++) {
          box(c, 18 + j * 5, y + 1, 4, L - 3, '#14100e');
          box(c, 18 + j * 5, y + 1, 3, L - 4, k >= 0 ? '#7a6650' : '#f2c84a');
        }
        if (k >= 0) {
          c.fillStyle = '#e0a088';
          c.font = '600 7px Oswald,sans-serif';
          c.fillText(`SCRATCHED: ${k + 1} PEANUT${k ? 'S' : ''} A ROLL`, (A + Z) / 2 + 2, mid + 0.4);
          continue;
        }
        // finish
        for (let a = 0; a < 2; a++) for (let b = 0; b < L - 1; b += 2) box(c, Z + 6 + a * 2, y + b, 2, Math.min(2, L - 1 - b), (a + b / 2) % 2 ? '#14100e' : '#fff3dc');
        for (let j = 0; j <= PEGS[i]; j++) {
          const x = Math.round(A + ((Z - A) * j) / PEGS[i]);
          box(c, x - 1, mid - 1, 2, 2, j <= o.p[i] ? '#7a4a20' : '#3a2010');
        }
      }
      // the ponies last, so a hop may reach into the next lane
      for (let i = 0; i < 11; i++) {
        if (o.x.includes(i)) continue;
        const up = o.hit === i ? o.hop || 0 : 0,
          x = A + ((Z - A) * o.p[i]) / PEGS[i];
        pony(c, Math.round(x - 8), y0 + (i + 1) * L - 13 - Math.round(up), COATS[i], up > 1);
      }
    }
    const TABLE = {
      liar() {
        const s = T.s,
          me = mine(),
          open = s.st === 'end' || T.ph === 'done',
          seats = el('div', 'seats');
        body.className = 'gb roll';
        T.ps.forEach((p, i) => {
          const e = el('div', `seat${T.ph === 'play' && s.st === 'bid' && T.t === i ? ' now' : ''}${alive(T, i) ? '' : ' out'}`, p.id === ME ? 'You' : p.name);
          e.append(el('u', '', '✕'.repeat(clamp(int(s.x[i]), 0, 3))));
          if (open && Array.isArray(s.d[i])) {
            const q = el('div', 'dice');
            for (const v of s.d[i].slice().sort()) q.append(die(v, s.b && (v === s.b[1] || v === 1) ? '' : 'no'));
            e.append(q);
          } else if (Array.isArray(s.l[i])) e.append(el('span', s.b && s.b[2] === i ? 'top1' : '', `${int(s.l[i][0])} × ${int(s.l[i][1])}`));
          seats.append(e);
        });
        const l = [seats];
        if (s.b && (s.st === 'show' || open)) {
          const b = el('div', 'bid', `${name(int(s.b[2]))} bid ${int(s.b[0])} ×`);
          b.append(die(s.b[1]));
          if (open && s.n >= 0) b.append(`found ${int(s.n)}`);
          l.push(b);
        }
        if (me >= 0 && alive(T, me) && secret && secret.id === T.id && secret.r === s.r && !open) {
          const m = el('div', 'mine');
          for (const v of secret.d.slice().sort()) m.append(die(v, 'b'));
          l.push(m);
        }
        body.replaceChildren(...l);
        if (T.ph !== 'play') return;
        if (s.st !== 'bid' || T.t !== me || me < 0) {
          foot.replaceChildren();
          return;
        }
        const most = standing(T).length * 5,
          good = () => !s.b || bidQ > s.b[0] || (bidQ === s.b[0] && bidF > s.b[1]);
        if (bidK !== T.id + T.k) {
          bidK = T.id + T.k;
          if (s.b) {
            bidQ = Math.min(most, int(s.b[0]));
            bidF = int(s.b[1]) + 1;
            if (bidF > 6) {
              bidF = 2;
              bidQ = Math.min(most, bidQ + 1);
            }
          } else {
            bidQ = Math.max(1, Math.round(most / 4));
            bidF = secret ? secret.d.slice().sort((a, b) => secret.d.filter(v => v === b).length - secret.d.filter(v => v === a).length)[0] : 2;
          }
        }
        const row = el('div', 'gf'),
          val = el('span', 'val', String(bidQ)),
          fv = el('span', 'val');
        fv.append(die(bidF));
        const set = (q, f) => {
          bidQ = clamp(q, 1, most);
          bidF = ((f + 5) % 6) + 1;
          render();
        };
        const b = (t, label, f) => {
          const e = btn(t, f, 'sm');
          e.setAttribute('aria-label', label);
          return e;
        };
        row.append(
          b('−', 'Fewer', () => set(bidQ - 1, bidF)),
          val,
          b('+', 'More', () => set(bidQ + 1, bidF)),
          b('‹', 'Lower face', () => set(bidQ, bidF - 1)),
          fv,
          b('›', 'Higher face', () => set(bidQ, bidF + 1))
        );
        body.append(row);
        requestAnimationFrame(() => {
          body.scrollTop = body.scrollHeight;
        });
        const bid = btn('Bid', () => act({ q: bidQ, f: bidF })),
          liar = btn('Liar!', () => {
            sound('dice');
            act({ l: 1 });
          });
        bid.disabled = !good() || !!pend;
        liar.disabled = !s.b || !!pend;
        foot.replaceChildren(bid, liar);
      },
      bags() {
        const s = T.s,
          me = mine(),
          p = stage(PW, (c, H) => bagDraw(c, H, aim && aim.list, aim && aim.fly)),
          fresh = drawn !== T.id + T.k;
        // the score counts the bags as they lie on the picture, so it moves as each one lands and not only when the round is over (s.p)
        const before = s.p.map((v, i) => int(v) - (s.end ? bagNet(s.end)[i] : 0)),
          score = base => {
            const l = T && T.ph === 'play' && T.s.b ? (aim && aim.list) || T.s.b : [],
              net = bagNet([bagPts(l, 0), bagPts(l, 1)]),
              v = T ? T.ps.map((q, i) => [name(i), base[i] + net[i]]) : [],
              turn = T && T.ph === 'play' && !T.s.end ? T.t : -1,
              head = body.querySelector('.pts'),
              key = JSON.stringify([v, turn]);
            if (!T || view !== 'bags' || (head && head.key === key)) return;
            const now = pts(v, turn);
            now.key = key;
            if (head) head.replaceWith(now);
            else body.prepend(now);
          };
        if (!aim || (fresh && !aim.busy && aim.own !== s.b.length)) aim = { list: fresh && s.f ? s.b.slice(0, -1) : s.b };
        score((aim.busy && aim.base) || before);
        if (T.ph === 'play') foot.replaceChildren();
        p.fit();
        if (!fresh) return;
        drawn = T.id + T.k;
        const shown = aim && aim.own === s.b.length;
        if (!aim || !aim.busy) aim = { list: s.b };
        if (s.f && s.b.length && !shown)
          fling(s.b.slice(0, -1), s.f, s.f[3], () => {
            aim = { list: T && T.s.b ? T.s.b : [] };
            p.draw();
          });
        else if (!aim.busy) {
          aim = { list: s.b };
          p.draw();
        }
        flick(p.c, (dir, v) => {
          if (!T || T.ph !== 'play' || T.t !== me || T.s.end || pend || (aim && aim.busy)) return;
          const d = Math.sign(dir) * Math.max(0, Math.abs(dir) - 0.05);   // (nearly straight is straight)
          const q = [r1(clamp(d * 26, -40, 40)), r1(clamp(20 + (v - 1.3) * 22, -12, 60)), r1(clamp(d * 14, -20, 20))],
            r = bagSim(T.s.b, q, me),
            n = T.s.b.length + 1;
          fling(T.s.b, q, me, () => {
            aim = { list: r.end, own: n };
            p.draw();
            act({ v: q, b: r.end });
          });
        });
        function fling(list, v, who, then) {
          const r = bagSim(list, v, who);
          let t = 0;
          aim = { list, busy: true, base: before };
          sound('whoosh');
          run(
            dt => {
              t += dt;
              const f = Math.min(1, t / 0.62);
              if (f < 1) {
                aim.fly = [v[0] * f, -70 + (v[1] + 70) * f, Math.sin(f * Math.PI) * 34, who];
              } else {
                if (aim.fly) sound('thud');
                aim.fly = null;
                aim.list = r.frames[Math.min(r.frames.length - 1, Math.floor((t - 0.62) * 60))];
              }
              p.draw();
              score(before);
              return t < 0.7 + r.frames.length / 60;
            },
            () => {
              if (r.end[r.end.length - 1][3] === 1) sound('cup');
              then();
              score(before);
            }
          );
        }
      },
      pony() {
        const s = T.s,
          me = mine(),
          many = T.ps.length > 4,
          key = T.id + T.k,
          fresh = drawn !== key,
          p = stage(PW, (c, H) => ponyDraw(c, H, aim)),
          // what the picture shows: the ponies as they stood before the last roll until its dice have stopped
          f = s.f,
          q = f ? f[1] + f[2] - 2 : -1,
          now = { h: me >= 0 ? s.h[me] : null, p: s.p.slice(), x: s.x.slice(), win: f && f[3] === 'win' ? q : -1 };
        p.c.style.minHeight = '202px';
        const words = dice => {
          const head = pts(
              T.ps.map((w, i) => [name(i), s.out[i] ? 'left' : (s.net[i] > 0 ? '+' : s.net[i] < 0 ? '−' : '') + Math.abs(int(s.net[i]))]),
              T.ph === 'play' ? T.t : -1
            ),
            rail = el('div', 'rail'),
            pot = el('span', '', 'Pot '),
            own = el('em', '', me >= 0 ? `Yours ${save.nuts}` : 'Watching');
          if (many) head.classList.add('many');
          pot.append(el('b', '', String(T.ph === 'done' && s.won ? s.won.reduce((a, b) => a + b, 0) : s.pot)));
          rail.append(pot, ...dice.map(v => die(v)), own);
          for (const e of body.querySelectorAll('.pts,.rail')) e.remove();
          body.prepend(head, rail);
        };
        const roll = btn(T.t === me ? 'Roll' : `${name(T.t)}...`, () => {
          roll.disabled = true;
          act({ roll: 1 });
        });
        roll.disabled = T.t !== me || !!pend;
        if (T.ph === 'play') {
          if (me >= 0) foot.replaceChildren(roll);
          else foot.replaceChildren();
        }
        if (!fresh) {
          if (!aim || !aim.busy) {
            aim = now;
            words(f ? [f[1], f[2]] : []);
          }
          p.fit();
          return;
        }
        drawn = key;
        if (!f || !aim || !aim.p) {
          aim = now;
          words(f ? [f[1], f[2]] : []);
          p.fit();
          return;
        }
        // the dice tumble, then the pony hops a peg, or is led off
        const was = now.p.slice(),
          out = f[3] === 'scratch' ? now.x.slice(0, -1) : now.x;
        if (f[3] === 'move' || f[3] === 'win') was[q]--;
        aim = { h: now.h, p: was, x: out, win: -1, busy: true };
        // (the peanuts change when the dice have stopped)
        const rail = body.querySelector('.rail'),
          d = [die(f[1]), die(f[2])];
        for (const e of rail.querySelectorAll('.die')) e.remove();
        rail.querySelector('span').after(...d);
        let t = 0,
          n = -1,
          landed = false;
        sound('dice');
        p.fit();
        run(
          dt => {
            t += dt;
            if (t < 0.5) {
              const m = Math.floor(t / 0.08);
              if (m !== n) {
                n = m;
                d.forEach((e, i) => (e.style.backgroundPositionX = -28 * ((m * (i ? 5 : 1) + i * 2 + 1) % 6) + 'px'));
              }
              return;
            }
            if (!landed) {
              landed = true;
              if (T && T.id + T.k === key) words([f[1], f[2]]);
              if (f[3] === 'pay') sound('clack');
              if (f[3] === 'scratch') sound('thud');
              aim.x = now.x;
              aim.hit = q;
            }
            const u = Math.min(1, (t - 0.5) / 0.32);
            if (f[3] === 'move' || f[3] === 'win') {
              aim.p[q] = now.p[q] - 1 + u;
              aim.hop = u < 1 ? Math.sin(u * Math.PI) * 4 : 0;
            }
            p.draw();
            return u < 1;
          },
          () => {
            if (f[3] === 'move') sound('clack');
            aim = Object.assign(now, { hit: q });
            p.draw();
          }
        );
      },
      darts() {
        const s = T.s,
          me = mine(),
          p = stage(240, (c, H) => dartDraw(c, H, T ? T.s.d : [], aim)),
          head = body.querySelector('.pts'),
          now = pts(
            T.ps.map((q, i) => [name(i), s.out[i] ? 'left' : int(s.p[i])]),
            T.ph === 'play' ? T.t : -1
          );
        if (head) head.replaceWith(now);
        else body.prepend(now);
        if (T.ph === 'play') foot.replaceChildren();
        p.fit();
        const c = p.c,
          can = () => T && T.ph === 'play' && T.t === me && !pend && !(aim && aim.own);   // (somebody else's dart still in the air does not hold me up)
        if (drawn !== T.id + T.k) {
          drawn = T.id + T.k;
          const q = s.f && s.d[s.d.length - 1];
          // (my own has flown already)
          if (q && !(aim && aim.fly && Math.hypot(aim.fly[0] - q[0], aim.fly[1] - q[1]) < 0.01)) hurl(q, () => (aim = null));
          else if (aim && aim.fly) aim = null;
          p.draw();
        } else if (aim && aim.t >= 1 && !pend) aim = null;
        // a dart's way to the board: big and near at first, then it sticks and quivers
        function hurl(q, then) {
          const a = (aim = { fly: q, t: 0, w: 0 });
          let t = 0;
          sound('whoosh');
          run(
            dt => {
              if (aim !== a) return false;
              t += dt;
              if (a.t < 1 && t >= 0.36) sound('thud');
              a.t = Math.min(1, t / 0.36);
              a.w = t > 0.36 ? Math.sin((t - 0.36) * 70) * Math.max(0, 1 - (t - 0.36) / 0.22) * 2 : 0;
              p.draw();
              return t < 0.58;
            },
            () => {
              if (aim !== a) return;
              then();
              if (!dead && view === 'darts') p.draw();
            }
          );
        }
        c.onpointerdown = e => {
          if (!can()) return;
          try {
            c.setPointerCapture(e.pointerId);
          } catch (x) {
            /* a test's finger */
          }
          const R = dartR(p.H),
            high = (80 / c.getBoundingClientRect().width) * 240,   // (so many of the phone's pixels above the thumb)
            at = q => [(q[0] - 120) / R, (q[1] - high - p.H / 2) / R];
          // (the sight drifts after one spot near the thumb, then another, so there is no rhythm to learn; after three seconds it strays farther)
          const w = [0, 0],
            v = [0, 0];
          let to = [0, 0],
            next = 0,
            held = 0;
          aim = { p: at(p.at(e)), s: [0, 0] };
          c.onpointermove = m => {
            if (aim && aim.p) aim.p = at(p.at(m));
          };
          run(dt => {
            if (!aim || !aim.p) return false;
            held += dt;
            next -= dt;
            if (next <= 0) {
              next = rnd(0.25, 0.7);
              const a = rnd(0, 6.283),
                q = WANDER * (1 + Math.min(2, Math.max(0, held - 3) * 0.25)) * rnd(0.35, 1);
              to = [Math.cos(a) * q, Math.sin(a) * q];
            }
            for (const j of [0, 1]) {
              v[j] += ((to[j] - w[j]) * 26 - v[j] * 6.5) * dt;
              w[j] += v[j] * dt;
            }
            aim.s = [aim.p[0] + w[0], aim.p[1] + w[1]];
            p.draw();
          });
        };
        c.onpointercancel = () => {
          if (aim && aim.fly) return;
          aim = null;
          p.draw();
        };
        c.onpointerup = () => {
          if (!aim || !aim.s) return;
          const q = aim.s;
          aim = null;
          c.onpointermove = null;
          cancelAnimationFrame(raf);
          raf = 0;
          p.draw();
          if (!can() || !(q[0] || q[1])) return;
          const d = [q[0] + bell() * 0.012, q[1] + bell() * 0.012];
          hurl(d, () => {
            if (aim) aim.own = false;
            if (T && T.ph === 'play' && T.t === me && !pend) act({ d });
            else aim = null;
          });
          aim.own = true;
        };
      }
    };
    function bagDraw(c, H, list, fly) {
      const top = Math.round(H * 0.3);
      box(c, 0, 0, PW, top, '#3a2217');
      for (let i = 0; i < 9; i++) box(c, i * 20, 0, 1, top, '#2a1810');
      box(c, 0, top, PW, H - top, '#8a5a34');
      for (let y = top; y < H; y += 7 + (y - top) / 9) box(c, 0, y, PW, 1, '#774b2a');
      const B = H * 0.93,
        K = Math.min(1.25, H / 125),
        at = (x, y, h = 0) => {
          const f = (365 / (110 + y)) * K;
          return [PW / 2 + x * f, B - (3.318 * K - f) * 62 - h * f, f];
        };
      const [, ya] = at(0, 0),
        [, yb] = at(0, 48);
      for (let y = Math.round(yb); y <= Math.round(ya); y++) {
        const f = 3.318 * K - (B - y) / 62,
          w = 12 * f;
        box(c, PW / 2 - w - 1, y, w * 2 + 2, 1, '#14100e');
        box(c, PW / 2 - w, y, w * 2, 1, (y & 7) === 3 ? '#b87e3e' : '#c98d4a');
      }
      box(c, PW / 2 - 12 * 3.318 * K - 1, ya + 1, 24 * 3.318 * K + 2, 5, '#6d4424');
      const h = at(0, BAG.hole);
      disc(c, h[0], h[1], 3.4 * h[2], 1.9 * h[2], '#14100e');
      const bag = (x, y, o, z) => {
        const [u, v, f] = at(x, y, z);
        if (z > 1) {
          const g = at(x, Math.max(-60, y));
          disc(c, g[0], g[1], 2.6 * f, 1.1 * f, 'rgba(0,0,0,.35)');
        }
        disc(c, u, v - 1, 3.1 * f, 1.9 * f, '#14100e');
        disc(c, u, v - 2, 2.8 * f, 1.5 * f, o ? '#e8641c' : '#3454b0');
        box(c, u - 1.5 * f, v - 2 - f * 0.7, 1.6 * f, 1, o ? '#ffa060' : '#7f9cf0');
      };
      for (const b of (list || []).filter(q => !q[3]).sort((a, q) => q[1] - a[1])) bag(b[0], b[1], b[2], 0);
      if (fly) bag(fly[0], fly[1], fly[3], fly[2]);
    }
    const dartR = H => Math.min(112, H / 2 - 5);
    // a dart from behind, its point at x, y; k its size, w how far its tail swings
    function dart(c, x, y, k, w) {
      const line = (x0, y0, x1, y1, b, col) => {
        c.strokeStyle = col;
        c.lineWidth = b * k;
        c.beginPath();
        c.moveTo(x + (x0 + (w * y0) / 10) * k, y + y0 * k);
        c.lineTo(x + (x1 + (w * y1) / 10) * k, y + y1 * k);
        c.stroke();
      };
      c.lineCap = 'butt';
      line(0, -0.5, 3, 8, 4, '#14100e');
      line(0.5, 9, 7.5, 9, 9, '#14100e');
      line(0, 0, 0.8, 2.2, 1.2, '#e8e8e8');
      line(0.8, 2, 2.4, 6.5, 2.2, '#f2b632');
      line(1.5, 9, 6.5, 9, 7, '#3a8ad8');
      line(4, 5.5, 4, 12.5, 1, '#bfe0ff');
      line(1.5, 9, 6.5, 9, 1, '#bfe0ff');
    }
    function dartDraw(c, H, list, a) {
      const R = dartR(H),
        X = 120,
        Y = H / 2;
      box(c, 0, 0, 240, H, '#3a2217');
      if (dartDraw.k !== R) {
        dartDraw.k = R;
        const q = (dartDraw.c = document.createElement('canvas')),
          n = Math.ceil(R * 2 + 10),
          x = q.getContext('2d');
        q.width = q.height = n;
        const m = n / 2;
        disc(x, m, m, R + 4, R + 4, '#14100e');
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const u = (i + 0.5 - m) / R,
              v = (j + 0.5 - m) / R,
              r = Math.hypot(u, v);
            if (r > 1) continue;
            const s = Math.round((Math.atan2(u, -v) / Math.PI) * 10 + 20) % 2;
            x.fillStyle = r < 0.05 ? '#d83018' : r < 0.1 ? '#3c8a3c' : r > 0.93 || (r > 0.57 && r < 0.645) ? (s ? '#3c8a3c' : '#c83020') : s ? '#f0dcb4' : '#1c1714';
            x.fillRect(i, j, 1, 1);
          }
      }
      c.drawImage(dartDraw.c, Math.round(X - dartDraw.c.width / 2), Math.round(Y - dartDraw.c.height / 2));
      c.font = '600 11px Oswald,sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#fff';
      c.lineWidth = 3;
      c.strokeStyle = '#14100e';
      RING.forEach((n, i) => {
        const q = dartAt(n, 0.8),
          x = X + q[0] * R,
          y = Y + q[1] * R;
        c.strokeText(n, x, y);
        c.fillText(n, x, y);
      });
      for (const d of list || []) {
        const x = X + clamp(d[0], -1.3, 1.3) * R,
          y = Y + clamp(d[1], -1.3, 1.3) * R;
        if (!(a && a.fly && Math.hypot(a.fly[0] - d[0], a.fly[1] - d[1]) < 0.01)) dart(c, x, y, 1, 0);
      }
      if (a && a.fly) {
        const f = a.t,
          e = 1 - (1 - f) * (1 - f),
          x = X + clamp(a.fly[0], -1.3, 1.3) * R,
          y = Y + clamp(a.fly[1], -1.3, 1.3) * R;
        dart(c, x + (1 - e) * 26, y + (1 - e) * (H + 16 - y) - Math.sin(f * Math.PI) * 12, 1 + (1 - e) * 3.2, a.w);
      }
      if (a && a.s) {
        const x = X + a.s[0] * R,
          y = Y + a.s[1] * R;
        for (const k of [
          [-9, 0, 6, 1],
          [4, 0, 6, 1],
          [0, -9, 1, 6],
          [0, 4, 1, 6]
        ]) {
          box(c, x + k[0] - 1, y + k[1] - 1, k[2] + 2, k[3] + 2, '#14100e');
          box(c, x + k[0], y + k[1], k[2], k[3], '#fff');
        }
      }
    }

    /* ---------- solo ---------- */
    const SOLO = {
      // seen from above, the pin in the middle, in feet: a line sweeps across and is stopped, then a spot runs up and down it and is stopped; the ball comes down
      // there, moved by the wind exactly as long as its arrow shows
      pin() {
        const d = day(),
          n = Math.floor(Date.parse(d) / 864e5),
          h = HOLES[n % HOLES.length],
          key = d + '/2',
          practice = () => save.pin === key;
        const seed = k => {
          const v = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453;
          return v - Math.floor(v);
        };
        const wx = (seed(2) < 0.5 ? -1 : 1) * Math.round(8 + seed(3) * 18),
          wz = Math.round(seed(1) * 32 - 16);
        // ph: wait | line | spot | fly | done
        let ph = 'wait',
          t = 0,
          ax = 0,
          az = 0,
          ball = null;
        const note = el('div', 'wall'),
          scaleOf = H => Math.min(1.1, (H - 8) / 104),
          p = stage(PW, (c, H) => scene(c, H));
        const scene = (c, H) => {
          const s = scaleOf(H),
            X = PW / 2,
            Y = H / 2,
            at = (x, z) => [X + x * s, Y - z * s];
          for (let i = 0; i < 12; i++) box(c, i * 15, 0, 15, H, i % 2 ? '#3f8f3a' : '#45973f');
          const sea = '#2f78b8';
          if (h.kind === 'island') box(c, 0, 0, PW, H, sea);
          if (h.kind === 'lake') box(c, 0, 0, X - (h.rx + 12) * s, H, sea);
          if (h.kind === 'creek') {
            box(c, 0, Y + h.rz * s + 2, PW, 18 * s, sea);
            box(c, 0, Y + h.rz * s + 1, PW, 1, '#8a6a42');
          }
          disc(c, X, Y, (h.rx + 4) * s, (h.rz + 4) * s, '#57ab4b');
          disc(c, X, Y, h.rx * s, h.rz * s, '#8fd66a');
          if (h.kind === 'bunker' || h.kind === 'creek') {
            disc(c, X - (h.rx + 11) * s, Y - 8 * s, 9 * s, 13 * s, '#f0dfae');
            disc(c, X + (h.rx + 11) * s, Y + 6 * s, 9 * s, 10 * s, '#f0dfae');
          }
          // the wind, as long as it will move the ball
          const word = (q, x, y, col) => {
            c.lineJoin = 'round';
            c.font = '600 9px Oswald,sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.lineWidth = 3;
            c.strokeStyle = '#14100e';
            c.strokeText(q, x, y);
            c.fillStyle = col;
            c.fillText(q, x, y);
          };
          const arrow = (x, y) => {
            const u = x + wx * s,
              v = y - wz * s,
              a = Math.atan2(v - y, u - x);
            for (const [w, col] of [
              [4, '#14100e'],
              [2, '#fff']
            ]) {
              c.strokeStyle = col;
              c.lineWidth = w;
              c.beginPath();
              c.moveTo(x, y);
              c.lineTo(u, v);
              c.moveTo(u - 5 * Math.cos(a - 0.6), v - 5 * Math.sin(a - 0.6));
              c.lineTo(u, v);
              c.lineTo(u - 5 * Math.cos(a + 0.6), v - 5 * Math.sin(a + 0.6));
              c.stroke();
            }
          };
          const wy = 22 + Math.max(0, wz * s);
          word('WIND', 22, 8, '#fff');
          arrow(22 - (wx * s) / 2, wy);
          box(c, X - 1, Y - 1, 3, 3, '#14100e');
          box(c, X, Y - 16, 1, 16, '#fff');
          box(c, X + 1, Y - 16, 8, 5, '#d83018');
          const sight = ph === 'spot' || ph === 'fly' || ph === 'done';
          if (ph === 'line' || ph === 'spot') {
            box(c, X + ax * s - 1, 0, 3, H, 'rgba(20,16,14,.55)');
            box(c, X + ax * s, 0, 1, H, '#f2b632');
          }
          if (sight) {
            const [u, v] = at(ax, az);
            for (const [w, col] of [
              [3, '#14100e'],
              [1.4, '#f2b632']
            ]) {
              c.strokeStyle = col;
              c.lineWidth = w;
              c.beginPath();
              c.arc(u, v, 5, 0, 7);
              c.moveTo(u - 8, v);
              c.lineTo(u + 8, v);
              c.moveTo(u, v - 8);
              c.lineTo(u, v + 8);
              c.stroke();
            }
          }
          if (ball) {
            const [u, v] = at(ball[0], ball[1]),
              r = 2.2 + ball[2] * 4;
            if (ball[2] > 0.02) disc(c, u + ball[2] * 7, v + ball[2] * 9, 2.2, 2.2, 'rgba(0,0,0,.4)');
            disc(c, u, v, r + 1, r + 1, '#14100e');
            disc(c, u, v, r, r, '#fff');
          }
          if (ph === 'wait' || ph === 'done') word(ph === 'done' || practice() ? 'TAP FOR A PRACTICE SWING' : 'TAP TO START', X, H - 9, '#f2b632');
        };
        const board = () => {
          const w = wall(r => (r.pn && r.pn[0] === d ? r.pn[1] : null), feet, true),
            o = body.querySelector('.wall.w');
          w.classList.add('w');
          if (o) o.replaceWith(w);
          else body.append(w);
        };
        const saw = v => 1 - 2 * Math.abs((v % 2) - 1);   // (-1 to 1 and back)
        function land() {
          const counted = !practice();
          ph = 'fly';
          sound('hit');
          if (counted) {
            save.pin = key;
            keep();
          }
          const x = ax + wx,
            z = az + wz,
            on = Math.hypot(x / h.rx, z / h.rz) <= 1,
            wet =
              !on &&
              ((h.kind === 'island' && Math.hypot(x / (h.rx + 4), z / (h.rz + 4)) > 1) ||
                (h.kind === 'creek' && z < -h.rz - 2 && z > -h.rz - 20) ||
                (h.kind === 'lake' && x < -h.rx - 12)),
            s = scaleOf(p.H),
            from = -(p.H / 2 + 12) / s;
          let q = 0;
          // (it flies at the spot and is blown off it)
          run(
            dt => {
              q += dt;
              const f = Math.min(1, q / 1.6);
              ball = [ax * f + wx * f * f, from + (az - from) * f + wz * f * f, Math.sin(f * Math.PI)];
              p.draw();
              return f < 1;
            },
            () => {
              const ft = Math.hypot(x, z),
                cm = wet ? null : ft < 1 ? 0 : Math.round(ft * 30.48);
              ph = 'done';
              sound(wet ? 'splash' : cm === 0 ? 'cup' : 'thud');
              ball = wet ? null : cm === 0 ? [0, 0, 0] : [x, z, 0];
              if (cm !== null && counted) brag({ pn: [d, cm] });
              const say_ = wet ? 'In the water.' : cm === 0 ? 'IN THE HOLE!' : `${feet(cm)} from the hole.`,
                l = env.quote(wet || cm > 760 ? 'pin_bad' : 'pin_good');
              tell(say_ + (l ? ` ${l.name}: “${l.text}”` : ''));
              if (counted) env.bubble(ME, `Closest to the pin: ${wet ? 'in the water' : cm ? feet(cm) : 'ACE!'}`, true);
              board();
              p.fit();
            }
          );
        }
        function tap() {
          if (ph === 'fly') return;
          if (ph === 'line') {
            ph = 'spot';
            t = 0.35;
            sound('blip');
            tell('Now tap to stop the spot. That’s where you hit it, then the wind moves it.');
            return;
          }
          if (ph === 'spot') {
            land();
            return;
          }
          ph = 'line';
          t = 0;
          ball = null;
          tell((practice() ? 'Practice. ' : 'This one counts. ') + 'Tap to stop the line.');
          run(dt => {
            // (there and back is 2, in 2.2 seconds; from the third time on each one is quicker, up to two and a half times)
            t += (dt / 1.1) * (t < 4 ? 1 : Math.min(2.5, 1 + 0.4 * (Math.floor(t / 2) - 1)));
            if (ph === 'line') ax = saw(t) * 72;
            else if (ph === 'spot') az = saw(t) * Math.min(50, (p.H / 2 - 4) / scaleOf(p.H));
            else return false;
            p.draw();
          });
        }
        note.append(el('b', '', `${h.n}, ${h.yd} yards. `), `Aim ${Math.abs(wx)} ft ${wx > 0 ? 'left' : 'right'}${wz ? ` and ${Math.abs(wz)} ft ${wz > 0 ? 'short' : 'long'}` : ''} of the flag: the wind brings it back.`);
        body.prepend(note);
        board();
        if (practice()) tell(`Your swing today: ${save.rec.pn && save.rec.pn[0] === d ? feet(save.rec.pn[1]) : 'in the water'}. Practice all you like.`);
        p.c.onpointerdown = tap;
        p.fit();
      },
      putt() {
        let n = 0,
          D,
          sl,
          ball = [0, 0],
          busy = false;
        const note = el('div', 'wall'),
          best = () => int(save.rec.pt),
          W_ = 0.6,
          p = stage(PW, (c, H) => {
            box(c, 0, 0, PW, H, '#8a5a34');
            const at = (x, y) => {
              const f = 1 / (1 + y * 0.07),
                b = H - 12;
              return [PW / 2 + x * f * 24, b - (1 - f) * (b - 10) * 1.4, f];
            };
            for (let i = -9; i <= 9; i++) {
              c.strokeStyle = '#774b2a';
              c.beginPath();
              const a = at(i * 1.1, 0),
                b = at(i * 1.1, 17);
              c.moveTo(a[0], a[1]);
              c.lineTo(b[0], b[1]);
              c.stroke();
            }
            // a pint glass lying on its side, its mouth to the player: rings from the thick foot (far) to the rim (near), then the look inside
            const g = at(0, D),
              w = W_ * g[2] * 24 + 2,
              mh = w * 0.84,
              len = Math.min(w * 2.1, g[1] - mh * 1.4 - 3),
              ring = k => [g[0], g[1] - len * k - mh * (1 - 0.34 * k), w * (1 - 0.34 * k), mh * (1 - 0.34 * k)],
              sweep = (from, to, grow, col) => {
                for (let k = from; k >= to; k -= 0.02) {
                  const q = ring(k);
                  disc(c, q[0], q[1], q[2] + grow, q[3] + grow, col);
                }
              };
            disc(c, g[0] + 3, g[1] - len * 0.35, w + 3, len * 0.5, 'rgba(40,20,8,.35)');
            sweep(1, 0, 1, '#2b1c14');
            sweep(1, 0.86, 0, '#eefaff');
            sweep(0.86, 0.8, 0, '#8fb4c2');
            sweep(0.8, 0, 0, '#a9c6cf');
            // (light along its upper side)
            for (let k = 0.74; k > 0.06; k -= 0.02) {
              const q = ring(k);
              box(c, q[0] - q[2] * 0.62, q[1] - q[3] * 0.72, 2, 1, '#f4fcff');
              box(c, q[0] + q[2] * 0.5, q[1] - q[3] * 0.82, 1, 1, '#d3e8ee');
            }
            const o = ring(0);
            disc(c, o[0], o[1], o[2], o[3], '#f4fcff');
            disc(c, o[0], o[1], o[2] - 1.4, o[3] - 1.4, '#6f8f9b');
            disc(c, o[0], o[1] - o[3] * 0.1, o[2] * 0.66, o[3] * 0.62, '#86a7b2');
            disc(c, o[0], o[1] - o[3] * 0.14, o[2] * 0.5, o[3] * 0.46, '#c9e2ea');
            const m = Math.round(Math.abs(sl) * 2.2) + 1,
              dir = Math.sign(sl);
            for (let i = 0; i < m; i++) for (let j = 0; j < 5; j++) box(c, PW / 2 + dir * (26 + i * 8 - Math.abs(j - 2) * 2), H - 30 + j, 2, 1, '#f2b632');
            const b = at(ball[0], ball[1]),
              r = Math.max(2, 4.6 * b[2]),
              roll = Math.hypot(ball[0], ball[1]) * 2.6;
            disc(c, b[0], b[1] + 1, r + 1, r * 0.6, 'rgba(0,0,0,.4)');
            disc(c, b[0], b[1] - r + 1, r + 0.8, r + 0.8, '#14100e');
            disc(c, b[0], b[1] - r + 1, r, r, '#fff');
            // (two marks that go round as it rolls)
            for (const o of [0, Math.PI]) if (Math.cos(roll + o) > 0) box(c, b[0] - 1, b[1] - r + 0.5 - Math.sin(roll + o) * r * 0.75, 2, 1, '#8d8d8d');
          });
        const next = () => {
          D = rnd(7, 9) + Math.min(5, n * 0.35);
          sl = (Math.random() < 0.5 ? -1 : 1) * rnd(0.3, 0.8 + Math.min(1, n * 0.08));
          ball = [0, 0];
          busy = false;
          head();
          p.fit();
        };
        const head = () => {
          note.replaceChildren(el('b', '', `In a row: ${n}. `), `Your best: ${best()}. ${Math.round(D)} feet, runs ${sl < 0 ? 'left' : 'right'}.`);
          const w = wall(r => (r.pt > 0 ? r.pt : null), String),
            o = body.querySelector('.wall.w');
          w.classList.add('w');
          if (o) o.replaceWith(w);
          else body.append(w);
        };
        body.prepend(note);
        next();
        flick(p.c, (dir, v) => {
          if (busy) return;
          busy = true;
          // (it sets off on the screen just where the finger went: a foot across is 24 pixels here, a foot away fewer)
          const L = clamp(D + 2.5 + (v - 1.1) * 4, 1.5, D + 14),
            A = 4;
          let u = Math.sqrt(2 * A * L),
            a = Math.atan((dir * (0.07 * (p.H - 22) * 1.4)) / 24),
            vx = Math.sin(a) * u,
            vy = Math.cos(a) * u,
            by = '',
            res = '';
          sound('tap');
          run(
            dt => {
              for (let i = 0; i < 4 && !res; i++) {
                const s = Math.hypot(vx, vy),
                  h = dt / 4,
                  k = Math.max(0, s - A * h) / (s || 1);
                vx = vx * k + sl * 1.8 * h;
                vy *= k;
                const y0 = ball[1];
                ball[0] += vx * h;
                ball[1] += vy * h;
                if (y0 < D && ball[1] >= D) {
                  if (Math.abs(ball[0]) < W_) res = vy > 8.8 ? 'out' : 'in';
                  else by = ball[0] < 0 ? 'left' : 'right';
                }
                if (vy < 0.3 || ball[1] > 17 || Math.abs(ball[0]) > 8) res = res || by || (Math.abs(ball[0]) > W_ * 2 ? 'wide' : 'short');
              }
              p.draw();
              return !res;
            },
            () => {
              if (res === 'in') {
                n++;
                ball[1] = D + 0.7;
                p.draw();
                sound('glass');
                if (n > best()) {
                  brag({ pt: n });
                  if (n === 5 || n % 10 === 0) {
                    quip('solo_best');
                    env.bubble(ME, `${n} putts in a row into the glass!`, true);
                  } else tell(`In! That’s ${n}, your best.`);
                } else tell(`In! That’s ${n}.`);
                setTimeout(() => {
                  if (!dead && view === 'putt') next();
                }, 700);
                return;
              }
              const q = env.quote('solo_miss');
              tell(`${{ out: 'Too hard, it jumped out.', left: 'Missed left.', right: 'Missed right.', wide: 'Wide.', short: 'Short.' }[res]}${n ? ` ${n} in a row.` : ''}${q ? ` ${q.name}: “${q.text}”` : ''}`);
              n = 0;
              setTimeout(() => {
                if (!dead && view === 'putt') next();
              }, 1100);
            }
          );
        });
      },
      flip() {
        let n = 1,
          ph = 'set',
          t = 0,
          held = 0,   // (how many the hand is still showing, just after a catch: a picture only, the next flip need not wait for it)
          bits = [];
        const best = () => int(save.rec.cf),
          note = el('div', 'wall'),
          AIR = 0.95,
          win = () => Math.max(0.035, 0.1 - n * 0.0042),
          p = stage(PW, (c, H) => {
            const edge = Math.round(H * 0.74),
              X = PW * 0.56;
            box(c, 0, 0, PW, H, '#3a2217');
            for (let i = 0; i < 9; i++) box(c, i * 20 + 9, 0, 1, H, '#2a1810');
            // the bar, its end under the coasters: glossy top, rounded lip, dark front with a panel
            box(c, 0, edge - 5, X - 1, 16, '#14100e');
            box(c, 0, edge - 4, X - 2, 8, '#f08a1c');
            box(c, 0, edge - 4, X - 2, 1, '#ffc35a');
            for (const [x, y, w] of [[6, 0, 20], [40, -2, 26], [70, 1, 14], [18, 2, 30]]) box(c, x, edge + y, w, 1, '#d06f10');
            box(c, 0, edge + 4, X - 2, 2, '#ffb040');
            box(c, 0, edge + 6, X - 2, 4, '#a84c10');
            box(c, 0, edge + 11, X - 9, H, '#14100e');
            box(c, 0, edge + 11, X - 10, H, '#6e3517');
            box(c, 0, edge + 11, X - 10, 2, '#43200f');
            for (const x of [8, 50]) {
              box(c, x, edge + 17, 34, H, '#43200f');
              box(c, x + 1, edge + 18, 33, H, '#7f401c');
            }
            box(c, 12, edge + 1, 38, 2, '#b85a10');
            mug(c, 14, edge + 2);
            const good = ph === 'up' && Math.abs(t - AIR) < win(),
              shut = held > 0 || ph === 'down',
              hx = held ? 80 : 101,
              hy = edge - 36;
            c.drawImage(flipHand(shut, good), hx, hy);
            if (ph === 'down') {
              for (const b of bits) mats(c, [[b.x, b.y, b.c]], 11, Math.abs(Math.cos(b.a)) * 9, Math.sin(b.a));
              return;
            }
            const f = t / AIR,
              up = ph === 'up',
              a = up ? f * Math.PI : 0,
              m = held || n,
              th = held ? Math.min(3, 12 / m) : Math.min(3, 40 / m),   // (squeezed in the hand)
              k = Math.cos(a),
              y = held ? edge - 6 + ((m - 1) * th) / 2 : up ? edge - 2 - Math.min(4, f * 16) - Math.sin(Math.min(1.1, f) * Math.PI) * (edge - 24) : edge - 2;
            const l = Array.from({ length: m }, (v, i) => [held ? X + 2 : X, y - (up ? (i - (m - 1) / 2) * th * k : i * th), i % 2]);
            mats(c, l, 14, Math.abs(Math.sin(a)) * 11 + 1.5, k);
            if (held) c.drawImage(flipHand(true, false), 0, 0, 36, 32, hx, hy, 36, 32);   // (the fingers close over them)
          });
        const head = () => {
          note.replaceChildren(el('b', '', `Coasters: ${n}. `), `Your best: ${best()}.`);
          const w = wall(r => (r.cf > 0 ? r.cf : null), String),
            o = body.querySelector('.wall.w');
          w.classList.add('w');
          if (o) o.replaceWith(w);
          else body.append(w);
        };
        const miss = () => {
          bits = Array.from({ length: n }, (v, i) => ({
            x: PW * 0.58 + rnd(-9, 9),
            y: p.H * 0.6,
            a: rnd(0, 6),
            vx: rnd(-60, 60),
            vy: rnd(-110, -20),
            w: rnd(-14, 14),
            c: i % 2
          }));
          ph = 'down';
          sound('clack');
          let s = 0;
          const was = n;
          run(
            dt => {
              s += dt;
              for (const b of bits) {
                b.x += b.vx * dt;
                b.y += b.vy * dt;
                b.vy += 300 * dt;
                b.a += b.w * dt;
              }
              p.draw();
              return s < 1.1;
            },
            () => {
              ph = 'set';
              t = 0;
              n = 1;
              p.draw();
              head();
            }
          );
          const q = env.quote('solo_miss');
          tell(`Dropped ${was === 1 ? 'it' : 'all ' + was}.${q ? ` ${q.name}: “${q.text}”` : ''}`);
        };
        function tap() {
          if (ph === 'down') return;
          if (ph === 'set') {
            held = 0;
            ph = 'up';
            t = 0;
            sound('whoosh');
            run(dt => {
              if (ph !== 'up') return false;
              t += dt;
              p.draw();
              if (t > AIR + win()) {
                miss();
                return;
              }
            });
            return;
          }
          if (Math.abs(t - AIR) < win()) {
            ph = 'set';
            cancelAnimationFrame(raf);
            raf = 0;
            sound('clack');
            const got = n;
            held = got;
            n++;
            t = 0;
            if (got > best()) {
              brag({ cf: got });
              if (got === 5 || got % 10 === 0) {
                quip('solo_best');
                env.bubble(ME, `${got} coasters in one flip!`, true);
              } else tell(`Caught ${got}. Your best!`);
            } else tell(`Caught ${got}.`);
            p.draw();
            head();
            let s = 0;
            run(
              dt => (s += dt) < 0.6,
              () => {
                held = 0;
                p.draw();
              }
            );
          } else miss();
        }
        body.prepend(note);
        head();
        p.c.onpointerdown = tap;
        p.fit();
      },
      pull() {
        let tab = null,
          prize = null,
          open = [0, 0, 0],
          on = -1;
        const note = el('div', 'wall'),
          img = env.img,
          p = stage(PW, (c, H) => {
            box(c, 0, 0, PW, H, '#3a2217');
            const w = 120,
              x = 30,
              h = H - 8;
            box(c, x - 1, 3, w + 2, h + 2, '#14100e');
            box(c, x, 4, w, h, '#f6e9d2');
            box(c, x, 4, w, 13, '#c04028');
            c.font = '700 10px Oswald,sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#fff3dc';
            c.fillText('THE BACK NINE', x + w / 2, 11);
            const rh = (h - 17) / 3;
            for (let i = 0; i < 3; i++) {
              const y = 19 + i * rh;
              if (tab) {
                box(c, x + 4, y, w - 8, rh - 3, '#fff');
                tab[i].forEach((s, j) => {
                  const k = Math.min(1.1, (rh - 3) / 20),
                    dw = Math.round(26 * k),
                    dh = Math.round(22 * k);
                  c.drawImage(img.icons, SYMS.indexOf(s) * 48, 0, 48, 40, Math.round(x + 22 + j * 38 - dw / 2), Math.round(y + (rh - 3 - dh) / 2), dw, dh);
                });
                if (prize && prize.row === i && open[i] >= 1) {
                  box(c, x + 6, y + rh / 2 - 2, w - 12, 1, '#c04028');
                }
              }
              const o = tab ? open[i] : 0;
              if (o < 1) {
                const s = Math.round((w - 8) * o);
                box(c, x + 4 + s, y, w - 8 - s, rh - 3, '#3c8a3c');
                if (s) box(c, x + 4 + s, y, 3, rh - 3, '#e8dcc0');
                for (let j = 0; j < 11; j++) if (j * 10 > s) box(c, x + 6 + j * 10, y + rh / 2 - 2, 4, 1, '#8fd06a');
              }
            }
          });
        const head = () => {
          note.replaceChildren(el('b', '', `Peanuts: ${save.nuts}. `), 'Three Chokers pay 250.');
          const done = !tab || open.every(v => v >= 1),
            b = btn(`${tab ? 'Another' : 'Buy a tab'} (${TABCOST} peanuts)`, buy);
          b.disabled = !done;
          foot.replaceChildren(b);
        };
        function buy() {
          if (save.nuts < TABCOST) {
            pity();
            head();
            return;
          }
          nuts(-TABCOST);
          sound('paper');
          let r = Math.random();
          prize = null;
          for (const q of PRIZES) {
            if (r < q.p) {
              prize = Object.assign({ row: (Math.random() * 3) | 0 }, q);
              break;
            }
            r -= q.p;
          }
          tab = [0, 1, 2].map(i => {
            if (prize && prize.row === i) return [prize.id, prize.id, prize.id];
            for (;;) {
              const a = [pick(SYMS), pick(SYMS), pick(SYMS)];
              if (a[0] !== a[1] || a[1] !== a[2]) return a;
            }
          });
          open = [0, 0, 0];
          tell('Swipe each strip open.');
          head();
          p.fit();
        }
        const end = () => {
          if (!open.every(v => v >= 1)) return;
          if (!prize) {
            quip('pull_none');
            head();
            return;
          }
          nuts(prize.nuts);
          sound(prize.big ? 'win' : 'cup');
          brag({ pw: int(save.rec.pw) + 1 });
          if (prize.serve) env.serve(prize.id);
          quip(prize.big ? 'pull_big' : 'pull_win');
          if (prize.big) env.bubble(ME, 'THREE CHOKERS! 250 peanuts! I won the big one!', true);
          else if (prize.id !== 'pretzel') env.bubble(ME, `Won a ${prize.id} on a pull tab!`, true);
          head();
        };
        let x0 = 0;
        p.c.onpointerdown = e => {
          if (!tab) return;
          const q = p.at(e),
            i = Math.floor((q[1] - 19) / ((p.H - 25) / 3));
          on = i >= 0 && i < 3 && open[i] < 1 ? i : -1;
          x0 = q[0];
          try {
            p.c.setPointerCapture(e.pointerId);
          } catch (x) {
            /* a test's finger */
          }
        };
        p.c.onpointermove = e => {
          if (on < 0) return;
          open[on] = Math.max(open[on], clamp((p.at(e)[0] - x0) / 85, 0, 1));
          if (open[on] > 0.97) {
            open[on] = 1;
            on = -1;
            sound('paper');
            p.draw();
            end();
          } else p.draw();
        };
        p.c.onpointerup = p.c.onpointercancel = () => {
          if (on >= 0 && open[on] > 0.55) {
            open[on] = 1;
            sound('paper');
            end();
          }
          on = -1;
          p.draw();
        };
        body.prepend(note);
        head();
        p.fit();
      },
      bets() {
        body.className = 'gb roll';
        const tv = env.tv();
        if (!tv) {
          tell('The TV’s off.');
          return;
        }
        const g = tv.game,
          info = el('div', 'wall'),
          l = [info];
        info.append(el('b', '', `Bears ${tv.score[0]}, Packers ${tv.score[1]}, ${['1st', '2nd', '3rd', '4th'][g.q]} quarter. `), `Peanuts: ${save.nuts}. Sacks this quarter: ${tv.sacks}.`);
        const row = el('div', 'mk'),
          sd = el('div');
        row.append(el('p', '', 'Your bet, in peanuts'), sd);
        for (const v of [5, 10, 25]) {
          const b = btn(String(v), () => {
            stake = v;
            SOLO.bets();
          });
          b.setAttribute('aria-pressed', String(stake === v));
          sd.append(b);
        }
        l.push(row);
        for (const m of BETS) {
          const q = el('div', 'mk'),
            d = el('div'),
            b0 = bets.find(b => b.id === m.id);
          q.append(el('p', '', b0 ? `${m.q}: you have ${b0.n} on ${b0.what}` : m.q), d);
          m.a.forEach(([n, pay, what], i) => {
            const b = btn(n, () => place(m, i, pay, what));
            b.append(el('small', '', `pays ${Math.round(stake * pay)}`));
            b.disabled = !!b0;
            if (b0) b.setAttribute('aria-pressed', String(b0.i === i));
            d.append(b);
          });
          l.push(q);
        }
        l.push(
          wall(
            r => (r.nut > START ? r.nut : null),
            v => String(v)
          )
        );
        const at = body.scrollTop;
        body.replaceChildren(...l);
        body.scrollTop = at;
      },
      juke() {
        let busy = false,
          sh = 0,
          glow = 0;
        const note = el('div', 'wall'),
          total = () => (env.games ? env.games.brags() : []).filter(q => q.pid !== env.pid).reduce((s, q) => s + Math.min(1e6, int(q.r && q.r.jk)), 0) + int(save.rec.jk),
          p = stage(PW, (c, H) => {
            box(c, 0, 0, PW, H, '#4a1c18');
            box(c, 0, H - 14, PW, 14, '#7a4a28');
            const k = (H - 10) / 100,
              X = PW / 2 + sh,
              b = (x, y, w, h, col) => box(c, X + x * k, 6 + y * k, w * k, h * k, col),
              R = 31 * k;
            disc(c, X, 6 + 33 * k, R + 2, R + 2, '#14100e');
            b(-33, 33, 66, 65, '#14100e');
            disc(c, X, 6 + 33 * k, R, R, glow > 0.5 ? '#ffe28a' : '#b8862a');
            b(-31, 33, 62, 63, '#8a2c18');
            disc(c, X, 6 + 33 * k, R * 0.8, R * 0.8, '#58301c');
            b(-25, 33, 50, 14, '#58301c');
            disc(c, X, 6 + 30 * k, R * 0.5, R * 0.5, '#14100e');
            disc(c, X, 6 + 30 * k, R * 0.17, R * 0.17, glow > 0.5 ? '#f86000' : '#7c2413');
            b(-25, 50, 50, 13, glow > 0.5 ? '#9fd8ff' : '#2c4a66');
            for (let i = 0; i < 8; i++) b(-22 + i * 6, 53, 4, 2, glow > 0.5 ? '#fff' : '#56789a');
            b(-25, 66, 50, 24, '#3a1410');
            for (let i = 0; i < 6; i++) b(-22 + i * 8, 68, 4, 20, '#c98d4a');
            b(-31, 33, 3, 60, glow > 0.5 ? '#ff7a50' : '#a04428');
            b(28, 33, 3, 60, glow > 0.5 ? '#ff7a50' : '#a04428');
            b(8, 79, 17, 9, '#f6e9d2');
            c.font = `600 ${5.2 * k}px Oswald,sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#14100e';
            c.fillText('BROKE', X + 16.5 * k, 6 + 83.8 * k);
          });
        const head = () => note.replaceChildren(el('b', '', `Kicks by this crowd: ${total()}. `), `Yours: ${int(save.rec.jk)}.`);
        let heard_ = [];
        function kick() {
          if (busy) return;
          busy = true;
          sound('clank');
          brag({ jk: int(save.rec.jk) + 1 });
          head();
          let s = 0;
          const lit = Math.random() < 0.5;
          run(
            dt => {
              s += dt;
              sh = Math.sin(s * 50) * 5 * Math.max(0, 1 - s * 2);
              glow = lit && s > 0.3 && s < 1.1 ? Math.random() : 0;
              p.draw();
              return s < 1.2;
            },
            () => {
              busy = false;
              sh = glow = 0;
              p.draw();
            }
          );
          const fresh = KICKS.filter(k => !heard_.includes(k)),
            t = pick(fresh.length ? fresh : KICKS);
          heard_ = fresh.length > 1 ? heard_.concat(t) : [t];
          if (Math.random() < 0.3) quip('juke');
          else tell(t);
          if (total() % 100 === 0) env.bubble(ME, `Kick number ${total()} for the jukebox!`, true);
        }
        body.prepend(note);
        head();
        p.c.onpointerdown = kick;
        p.fit();
      }
    };
    function pity() {
      if (save.nuts >= TABCOST || bets.length) {
        tell('Not enough peanuts.');
        return;
      }
      save.nuts = PITY;
      brag({});
      const q = env.quote('broke');
      tell(`${q ? q.text : 'Here.'} (${PITY} peanuts)`, q ? q.name : 'Rachel');
    }

    /* ---------- the football bets: settled by what the TV tells, even while another game is open ---------- */
    function place(m, i, pay, what) {
      const tv = env.tv();
      if (!tv || bets.some(b => b.id === m.id)) return;
      tv.sync();
      if (bets.some(b => b.id === m.id)) return;
      if (save.nuts < stake) {
        if (save.nuts < 5) pity();
        else tell('Not that many peanuts.');
        SOLO.bets();
        return;
      }
      nuts(-stake);
      bets.push({ id: m.id, i, pay, what, n: stake, no: tv.no, qn: tv.qn + 1 });
      sound('blip');
      tell(`${stake} on ${what}.`);
      env.bubble(ME, `${stake} peanuts on ${what}!`, true);
      SOLO.bets();
    }
    function settle(b, won) {
      bets = bets.filter(q => q !== b);
      const v = Math.round(b.n * b.pay);
      if (won) {
        nuts(v);
        env.bubble(ME, `Called it: ${b.what}! ${v} peanuts!`, true);
        if (!panel.hidden) sound('cup');
      }
      if (view === 'bets' && !panel.hidden) {
        const q = env.quote(won ? 'bet_win' : 'bet_lose');
        tell(`${won ? `You win ${v}.` : `No: you lose ${b.n}.`}${q ? ` ${q.name}: “${q.text}”` : ''}`);
      }
    }
    function tvSays(k, o) {
      for (const b of bets.slice()) {
        if (k === 'new') {
          bets = bets.filter(q => q !== b);
          nuts(b.n);
        } else if (b.id === 'sack' && k === 'play' && o.o === 1 && o.no > b.no && o.kind !== 'punt') settle(b, o.kind === 'sack');
        else if (b.id === 'score' && k === 'score' && o.no > b.no) settle(b, b.i === (o.who ? 2 : o.pts === 7 ? 0 : 1));
        else if (b.id === 'count' && k === 'quarter' && o.qn === b.qn) settle(b, b.i === Math.min(3, o.sacks));
      }
      if (view === 'bets' && !panel.hidden && !dead) SOLO.bets();
    }

    /* ---------- for bar.js ---------- */
    const undo = env.games
      ? [
          env.games.on((f, d) => {
            heard(f, d).catch(e => console.warn(e));
          }),
          env.games.onBrag(() => {})
        ]
      : [];
    const clean = setInterval(() => {
      // (tables whose host has gone quiet)
      const now = performance.now(),
        here = new Set(env.list().map(p => p.id));
      let n = 0;
      for (const [id, q] of tables)
        if (now - q.at > 40000 && !(T && T.id === id)) {
          tables.delete(id);
          n++;
        }
      if (T && T.host !== ME) {
        if (here.has(T.host)) gone = 0;
        else if (!gone) gone = now;
        else if (now - gone > LOOSE.gone && T.ph !== 'done') {
          tables.delete(T.id);
          refund(T);
          T = null;
          n++;
          if (GAMES.some(g => g.table && g.id === view)) {
            home();
          }
        }
      }
      if (n) {
        env.badge();
        if (view === 'home') render();
      }
    }, 5000);
    const api = {
      el: panel,
      get open() {
        return !panel.hidden;
      },
      settle: tvSays,
      // what stands on the Games button: my turn first, then a table to sit down at
      get call() {
        if (T && T.ph === 'play' && T.ps[T.t] && T.ps[T.t].id === ME && !(T.g === 'liar' && T.s.st !== 'bid')) return 'turn';
        return [...tables.values()].some(q => q.T.ph === 'open' && !(T && T.id === q.T.id)) ? 'table' : '';
      },
      show() {
        panel.hidden = false;
        if (!view) home();
        else if (view === 'home') render();
        else if (pic) {
          render();
          pic.fit();
        } else if (view === 'bets') SOLO.bets();
        else render();
      },
      hide() {
        panel.hidden = true;
      },
      back() {
        if (view === 'home') return false;
        if (T && T.ph === 'done') leave();
        home();
        return true;
      },
      fit() {
        if (pic && !panel.hidden) pic.fit();
      },
      get grow() {
        return grow;
      },
      get playing() {
        return !panel.hidden && view !== 'home';
      },
      chat(l) {
        gl.replaceChildren(
          ...l.slice(-8).map(m => {
            const e = el('p', m.mine ? 'me' : '');
            e.append(el('b', '', m.name), m.text);
            return e;
          })
        );
      },
      // (typing: the keyboard is up, and the game makes way for the chat until it is gone)
      look(tight, up) {
        typing = up;
        bShut.textContent = up ? 'Back to the game' : 'Close';
        panel.classList.toggle('tight', tight);
        panel.classList.toggle('typing', up);
      },
      // (bets still running are handed back)
      stop() {
        leave();
        for (const b of bets) save.nuts += b.n;
        bets = [];
        keep();
        dead = true;
        cancelAnimationFrame(raf);
        clearInterval(clean);
        clearTimeout(bragT);
        if (env.games && save.rec.nut !== undefined) {
          save.rec.nut = save.nuts;
        }
        for (const f of undo) f();
      },
      get state() {
        return { T, view, save, bets, secret, tables, pend };
      },
      go,
      home,
      test: a => act(a)
    };
    return api;
  }
  window.BarGames = { css, make, GAMES, RULES, BOT, PEGS, bagSim, dartPts, atLeast };
})();
