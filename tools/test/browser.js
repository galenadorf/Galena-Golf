// browser.js: the shared start of every browser test: headless Chromium (swiftshader), an iPhone 15's screen (portrait, touch: the only
// kind of device the game is made for; its 3x pixels are left out, Swiftshader is slow), the network blocked but localhost, the page's
// errors collected (MQTT and blocked requests are expected), and the player name filled in so the game is past its first screen.
const { chromium } = require('playwright');

const BASE = 'http://localhost:8765/';
const ignorable = t => /WebSocket|mqtt|ERR_|net::|Failed to load resource/i.test(t);

async function open(page = 'index.html', o = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  if (process.env.GFX) await p.addInitScript(g => localStorage.setItem('ssg-gfx', g), process.env.GFX);   // '{"g":"high"}': Graphics High
  const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  p.on('console', m => { if (m.type() === 'error' && !ignorable(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
  await p.route('**/*', r => (/^http:\/\/localhost:8765\//.test(r.request().url()) ? r.continue() : r.abort()));
  // p.route does not cover WebSockets: without this a test joined the real public lobbies. Every socket goes to a dead local port instead
  // (not p.routeWebSocket: a socket opened as the browser closes then throws where no test can catch it)
  await p.addInitScript(() => { const W = window.WebSocket; window.WebSocket = class extends W { constructor(u, q) { super('ws://localhost:1/', q); } }; });
  await p.goto(BASE + page);
  await p.waitForTimeout(o.wait || 3000);
  if (o.play !== false) {
    await p.fill('#nameIn', 'T').catch(() => {});
    await p.click('#btnPlay').catch(() => {});
    await p.waitForTimeout(500);
  }
  return { browser, p, errors };
}

module.exports = { open };
