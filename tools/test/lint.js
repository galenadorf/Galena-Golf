// lint.js: index.html's inline script and every scenes/*.js: syntax, ESLint no-undef, no-unused-vars, no-redeclare and the like (a scene file shares the game's
// global scope, so it sees the core's top-level names), a scene file declaring a top-level name the core already has (a const twice in one
// global scope is an error at load), and lines over 240 characters in those files and sw.js (see CLAUDE.md, Line length: the long template
// strings, data URIs and the like are allowed, so this part only reports). Exits 1 on any ESLint finding or duplicate name.
const fs = require('fs'), path = require('path');
const { Linter } = require('eslint'), globals = require('globals'), acorn = require('acorn');

const R = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8');
const si = html.lastIndexOf('<script>'), core = html.slice(si + 8, html.indexOf('</script>', si));
const coreLine0 = html.slice(0, si).split('\n').length - 1;   // (to report index.html's own line numbers)
const scenes = fs.readdirSync(path.join(R, 'scenes')).filter(f => f.endsWith('.js')).map(f => ['scenes/' + f, fs.readFileSync(path.join(R, 'scenes', f), 'utf8')]);
scenes.push(['gfx/high.js', fs.readFileSync(path.join(R, 'gfx/high.js'), 'utf8')]);   // (Graphics: High shares the game's scope the same way)

for (const f of ['bar/bar.js', 'bar/net.js', 'bar/tv.js', 'bar/lines.js', 'bar/games.js']) scenes.push([f, fs.readFileSync(path.join(R, f), 'utf8')]);

const topNames = src => {
  const out = [];
  for (const n of acorn.parse(src, { ecmaVersion: 2022 }).body) {
    if (n.type === 'FunctionDeclaration') out.push(n.id.name);
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.name) out.push(d.id.name);
  }
  return out;
};
const linter = new Linter();
// (no-redeclare: two top-level functions of one name load without an error and the later silently wins)
const rules = { 'no-undef': 2, 'no-unused-vars': [1, { vars: 'local', args: 'none' }], 'no-redeclare': [2, { builtinGlobals: false }],
  'no-dupe-keys': 2, 'no-dupe-else-if': 2, 'no-duplicate-case': 2, 'no-unreachable': 2, 'no-self-assign': 2, 'no-self-compare': 2 };
const base = Object.assign({}, globals.browser, { THREE: 'readonly', GFX: 'readonly', COURSE_DATA: 'readonly' });
let bad = 0;
const lint = (name, src, extra, off) => {
  for (const m of linter.verify(src, { parserOptions: { ecmaVersion: 2022 }, env: { es2022: true }, globals: Object.assign({}, base, extra), rules })) {
    bad++; console.log(`${name}:${m.line + off} ${m.ruleId || 'syntax'} ${m.message}`);
  }
};
lint('index.html', core, {}, coreLine0);
const coreTop = new Set(topNames(core)), shared = Object.fromEntries([...coreTop].map(n => [n, 'writable']));
for (const [name, src] of scenes) {
  lint(name, src, shared, 0);
  for (const n of topNames(src)) if (coreTop.has(n)) { bad++; console.log(`${name}: declares ${n}, which index.html already declares`); }
}
for (const [name, src] of [['index.html', html], ...scenes, ['sw.js', fs.readFileSync(path.join(R, 'sw.js'), 'utf8')]]) {
  const long = src.split('\n').map((l, i) => [i + 1, l.length]).filter(x => x[1] > 240);
  console.log(`${name}: ${long.length} line(s) over 240 characters${long.length ? ': ' + long.map(x => 'L' + x[0]).join(' ') : ''}`);
}
console.log(bad ? `${bad} finding(s)` : 'clean');
process.exit(bad ? 1 : 0);
