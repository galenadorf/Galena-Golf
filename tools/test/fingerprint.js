// fingerprint.js <out.json> [keys]: a hash per hole of what the game builds and plays, on every listed course (or the comma-separated
// keys), then the practice green and the driving range. Run it before and after a change and compare the two (compare.py): equal means
// nothing moved. Per hole: the ground, surface, water level and bounds on a 49 x 49 grid over C.inner (tf); the cup, start and green centre
// (sc); every mesh of the built scene: type, vertices, instances, a sample of positions, world place, material (sf); C.treeHit on the grid
// at 4 heights (cf); 12 simulateShot results from the tee (sh). Math.random is seeded per hole and the pins are fixed, so a rerun matches.
const fs = require('fs');
const { open } = require('./browser');

(async () => {
  const outF = process.argv[2], only = process.argv[3] ? process.argv[3].split(',') : null;
  if (!outF) { console.error('usage: run.sh fingerprint.js <out.json> [keys]'); process.exit(2); }
  const { browser, p, errors } = await open();
  const keys = await p.evaluate(() => Object.keys(COURSES));
  const res = {};
  // the page side: hash helpers and the per-hole fingerprint
  await p.evaluate(() => {
    window.__H = () => {
      let h = 0x811c9dc5;
      return {
        add(v) {
          const s = typeof v === 'number' ? (Number.isFinite(v) ? v.toFixed(5) : String(v)) : String(v);
          for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
          h ^= 44; return this;
        },
        get v() { return (h >>> 0).toString(16); }
      };
    };
    window.__seed = n => {
      let a = n >>> 0;
      Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    };
    window.__terrain = C => {
      const I = C.inner, N = 48, tf = __H(), sc = __H();
      for (let a = 0; a <= N; a++) for (let c = 0; c <= N; c++) {
        const x = I.minX + (I.maxX - I.minX) * a / N, z = I.minZ + (I.maxZ - I.minZ) * c / N;
        tf.add(C.h(x, z)).add(C.surf(x, z)).add(C.wl ? C.wl(x, z) : 0).add(C.inBounds(x, z) ? 1 : 0).add(C.isOB(x, z) ? 1 : 0);
      }
      for (const k of ['cup', 'startPos', 'greenCenter']) { const o = C[k]; if (o) for (const f of ['x', 'y', 'z']) sc.add(o[f]); }
      for (const cp of C.cups || []) sc.add(cp.x).add(cp.z);
      sc.add(JSON.stringify([C.planBox || null, C.spots || null, !!C.noCup]));
      return { tf: tf.v, sc: sc.v };
    };
    window.__scene = C => {
      const I = C.inner, N = 48; let meshes = 0, verts = 0; const objs = [];
      W.holeGroup.updateMatrixWorld(true);
      W.holeGroup.traverse(o => {
        if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return;
        meshes++;
        const g = o.geometry, pa = g && g.attributes && g.attributes.position, n = pa ? pa.count : 0, ic = o.isInstancedMesh ? o.count : 1;
        verts += n * ic;
        let pos = '';
        if (pa) {   // a sample of the vertex positions, summed
          const a = pa.array, st = 3 * Math.max(1, Math.floor(a.length / 3000)); let sx = 0, sy = 0, sz = 0;
          for (let k = 0; k < a.length; k += st) { sx += a[k]; sy += a[k + 1]; sz += a[k + 2]; }
          pos = [sx, sy, sz].map(v => v.toFixed(2)).join(',');
        }
        let inst = '';
        if (o.isInstancedMesh) { const a = o.instanceMatrix.array; let s = 0; for (let k = 0; k < o.count * 16; k++) s += a[k] * ((k % 7) + 1); inst = s.toFixed(2); }
        const e = o.matrixWorld.elements, m = o.material;
        objs.push([o.type, n, ic, pos, inst, e[12].toFixed(2), e[13].toFixed(2), e[14].toFixed(2), (m && (m.type + (m.color ? m.color.getHexString() : ''))) || ''].join('|'));
      });
      objs.sort();
      const sf = __H(); for (const s of objs) sf.add(s);
      const cf = __H();
      if (C.treeHit) for (let a = 0; a <= N; a++) for (let c = 0; c <= N; c++) {
        const x = I.minX + (I.maxX - I.minX) * a / N, z = I.minZ + (I.maxZ - I.minZ) * c / N, gy = C.h(x, z);
        for (const dy of [.5, 2, 5, 10]) { const id = C.treeHit(x, gy + dy, z, false); cf.add(id).add(id >= 0 ? HIT.kind : ''); }
      }
      return { sf: sf.v, cf: cf.v, meshes, verts, colN: C.colNames ? Object.keys(C.colNames).length : 0 };
    };
    window.__shots = C => {
      const sh = __H(), s = C.startPos, cup = C.cup || C.greenCenter;
      for (let k = 0; k < 12; k++) {
        const ang = Math.atan2(cup.x - s.x, cup.z - s.z) + (k - 6) * .06, sp = 20 + k * 5, el = (8 + k * 2) * Math.PI / 180;
        const r = simulateShot(C, { x: s.x, y: C.h(s.x, s.z) + .05, z: s.z, v: [Math.sin(ang) * Math.cos(el) * sp, Math.sin(el) * sp, Math.cos(ang) * Math.cos(el) * sp], w: [0, 0, -300 + k * 10], flag: true });
        const fr = r.frames, n = fr.length;
        sh.add(n).add(fr[n - 4]).add(fr[n - 3]).add(fr[n - 2]).add(r.holed ? 1 : 0).add(r.water ? 1 : 0).add(r.ob ? 1 : 0);
        for (const e of r.events) sh.add(e.type).add(e.t).add(e.id == null ? '' : e.id);
      }
      return sh.v;
    };
  });
  for (const key of keys) {
    if (only && !only.includes(key)) continue;
    const t0 = Date.now();
    const r = await p.evaluate(async key => {
      await courseLoad(key); setCourse(key);
      const out = [];
      for (let i = 0; i < HOLE_DEFS.length; i++) {
        G.pins = HOLE_DEFS.map((d, k) => k % 4); G.hole = i;
        __seed(1000 + i); const C = courseFor(i);
        const t = __terrain(C);
        __seed(2000 + i); G.C = C; buildHole(C);
        out.push({ h: i + 1, ...t, ...__scene(C), sh: __shots(C) });
      }
      return out;
    }, key).catch(e => ({ error: String(e).slice(0, 300) }));
    res[key] = r;
    console.log(key, ((Date.now() - t0) / 1000).toFixed(0) + 's', r.error || '');
  }
  if (!only) {   // the practice green and the driving range (Woodbine's data, scenes of their own)
    res._practice = await p.evaluate(async () => {
      const out = {};
      for (const rg of [false, true]) {
        await courseLoad(PRACTICE_COURSE); __seed(rg ? 3001 : 3000); startPuttingGreen(rg);
        await new Promise(z => setTimeout(z, 1500));
        out[rg ? 'range' : 'green'] = { ...__terrain(G.C), cups: (G.C.cups || []).length };
      }
      return out;
    }).catch(e => ({ error: String(e).slice(0, 300) }));
    console.log('practice green and range', res._practice.error || '');
  }
  res._errors = errors;
  fs.writeFileSync(outF, JSON.stringify(res, null, 1));
  console.log('page errors', errors.length, errors.slice(0, 8));
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
