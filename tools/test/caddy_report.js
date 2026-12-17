// caddy_report.js <caddy.json> [-v]: reads caddy.js's output and lists every hole whose suggested tee shot is not safe: a pure shot that hits a tree,
// goes in water or out of bounds, or ends anywhere but the fairway, first cut, green or fringe (a bad lie); and, as a lesser mark, a slight miss
// (2 degrees either side) that hits a tree or goes in the water or out. -v lists every hole.
const d = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')), v = process.argv.includes('-v');
const GOOD = new Set(['FAIR', 'FIRST', 'GREEN', 'FRINGE', 'TEE', 'PATH']);
const bad = s => s.trees > 0 || s.water || s.ob || !GOOD.has(s.surf);
const tag = s => (s.trees ? 'TREE ' : '') + (s.water ? 'WATER ' : '') + (s.ob ? 'OB ' : '') + (GOOD.has(s.surf) ? '' : s.surf + ' ');
let nPure = 0, nMiss = 0, n = 0;
for (const [k, holes] of Object.entries(d)) {
  if (holes.err) { console.log(k, 'ERROR', holes.err); continue; }
  for (const h of holes) {
    n++;
    const pure = h.shots[0], misses = h.shots.filter(s => Math.abs(s.off) === 2), mb = misses.filter(s => s.trees || s.water || s.ob);
    if (bad(pure)) nPure++; else if (mb.length) nMiss++;
    if (bad(pure) || mb.length || v) {
      console.log(`${bad(pure) ? 'PURE ' : mb.length ? 'miss ' : 'ok   '} ${k} ${h.h} par ${h.par} ${h.club} ${h.yaw}deg pin ${h.pin}m: pure ${tag(pure) || 'ok '}(${pure.surf} ${pure.end}m)` +
        (mb.length ? ' | miss ' + mb.map(s => (s.off > 0 ? '+' : '') + s.off + ':' + tag(s)).join(' ') : ''));
    }
  }
}
console.log(`${n} holes: ${nPure} with an unsafe pure shot, ${nMiss} more with an unsafe slight miss`);
