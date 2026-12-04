/* Chalet Hills Golf Club's own code (courses.json `code: true`): loaded with its course data by courseLoad in index.html, cached by sw.js,
   run in the game's global scope (lbx, mergeParts, gableRoof, C.h, DEG...). It registers its clubhouse style in CLUB_STYLES (index.html),
   which buildClubhouse looks up by scene.clubhouse.style, so it never overwrites another course's hooks.
     BUILDINGS    the clubhouse ('chalet') */

/* ===== BUILDINGS ===== */
/* --- The clubhouse (scene.clubhouse.style 'chalet'), after the user's photographs of its front and back (2026-12-03). A lodge in taupe
   board-and-batten siding on fieldstone, under dark asphalt shingles.
   Front (the drive and the car park, scene.clubhouse.front): a fieldstone wainscot, an entry porch on fieldstone piers with dark square posts
   and its own gable, two dark doors, a paver walk; at one end an octagonal turret of tall windows under an eight-sided pointed roof with a
   finial; two small gabled dormers on the roof. Back (the course, 18's green and 1's tee): the ground falls away, so a fieldstone walk-out
   storey with its own windows carries a timber deck the length of the building, edged by fieldstone piers that rise to the rail and a black
   railing, with tan umbrellas over the tables; above it a great-room cross gable that is a wall of glass up to its peak, a second, smaller
   gable, and a tall fieldstone chimney between them. The club's logo hangs in the porch gable. Every size is a guess from the photographs. --- */
function buildClubhouseCHGC(C, grp, b, ch) {
  const long = b.w >= b.d, W = long ? b.w : b.d, D = long ? b.d : b.w, yb = b.lo - .8, Hw = 3.8, over = .7, parts = [];
  const q = C.loc(ch.front[0], ch.front[1]), dx = q[0] - b.x, dz = -q[1] - b.z, a = -b.rot * DEG - (long ? 0 : Math.PI / 2);
  const flip = dx * Math.sin(a) + dz * Math.cos(a) < 0, fs = flip ? -1 : 1;
  const wz = (lx, lz) => [b.x + lx * Math.cos(a) + fs * lz * Math.sin(a), b.z - lx * Math.sin(a) + fs * lz * Math.cos(a)];
  const fp = wz(0, D / 2 + 6), bp = wz(0, -D / 2 - 7), y0 = C.h(fp[0], fp[1]) + .15;   // the floor is level with the front walk
  const yk = Math.min(C.h(bp[0], bp[1]), y0 - .3) - .2;   // the ground behind, where the walk-out storey stands
  const bx = (w, h, d, x, y, z, c, rx, ry, rz) => parts.push(lbx(w, h, d, x, y, z, c, rx, ry, rz));
  const geo = (g, c, m) => parts.push({ g, c, m });
  const sid = 0xa3967c, bat = 0x8d8069, stone = 0x9a9184, stoneD = 0x7e766a, roof = 0x3b3c3e, trim = 0x2c2d2f, glass = 0x2e3a42, wood = 0x8b6a48, rail = 0x1d1e1f;
  const tri = (pts, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); geo(g, c); };
  const win = (x, y, z, w, h, sz) => { bx(w + .2, h + .2, .08, x, y, z, trim); bx(w, h, .1, x, y, z + sz * .02, glass); bx(.08, h, .12, x, y, z + sz * .03, trim); };
  const rise = Math.min(5.5, D / 2 * .7), ey = y0 + Hw, zb = -D / 2;
  // the body: fieldstone to the floor (the walk-out storey behind), the main floor in siding with battens, a fieldstone wainscot in front
  bx(W, y0 - yb, D, 0, (yb + y0) / 2, 0, stone);
  bx(W, Hw, D, 0, y0 + Hw / 2, 0, sid);
  for (const sz of [1, -1]) for (let k = 1, n = Math.floor(W / .7); k < n; k += 2) bx(.1, Hw - .3, .06, -W / 2 + k * W / n, y0 + Hw / 2 + .2, sz * (D / 2 + .03), bat);
  bx(W + .12, 1.0, .3, 0, y0 + .5, D / 2 + .1, stone); bx(W + .2, .12, .4, 0, y0 + 1.02, D / 2 + .1, stoneD);
  for (const sx of [-1, 1]) bx(.3, 1.0, D, sx * (W / 2 + .1), y0 + .5, 0, stone);
  // the main roof, gabled along the length, and its gable ends in siding
  geo(gableRoof(W, D, rise, over), roof, new THREE.Matrix4().makeTranslation(0, ey, 0));
  for (const sx of [-1, 1]) tri([[sx * W / 2, ey, D / 2], [sx * W / 2, ey, -D / 2], [sx * W / 2, ey + rise, 0]], sid);
  for (const sz of [1, -1]) bx(W + 2 * over, .25, .16, 0, ey - .05, sz * (D / 2 + over), trim);
  // front: windows either side of the porch, two dormers on the roof
  const px = -W * .06;
  for (const x of [px - 7, px - 12, px + 6.5]) if (Math.abs(x) < W / 2 - 6) win(x, y0 + 2.2, D / 2 + .04, 1.5, 1.7, 1);
  for (const x of [px - 6.5, px + 4.5]) {
    const dz = D / 2 - 2.2, dh = 1.9, dw = 2.6, dy = ey + rise * .3;
    bx(dw, dh, 2.6, x, dy + dh / 2, dz, sid);
    geo(gableRoof(3.0, dw, 1.1, .3), roof, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, dy + dh, dz));
    tri([[x - dw / 2, dy + dh, dz + 1.31], [x + dw / 2, dy + dh, dz + 1.31], [x, dy + dh + 1.1, dz + 1.31]], sid);
    win(x, dy + .95, dz + 1.33, 1.3, 1.1, 1);
  }
  // the entry porch: fieldstone piers, dark posts, its own gable reaching out over the walk, the logo in the gable; double doors, pavers
  const pw = 5.4, pd = 3.2, pz = D / 2 + pd - .5;
  for (const sx of [-1, 1]) {
    bx(1.0, 1.15 + (y0 - yb), 1.0, px + sx * (pw / 2 - .5), (yb + y0 + 1.15) / 2, pz, stone); bx(1.15, .14, 1.15, px + sx * (pw / 2 - .5), y0 + 1.2, pz, stoneD);
    bx(.32, 2.0, .32, px + sx * (pw / 2 - .5), y0 + 2.25, pz, trim);
    bx(.7, 2.35, .1, px + sx * .62, y0 + 1.18, D / 2 + .05, 0x26292c); bx(.4, 1.3, .12, px + sx * .62, y0 + 1.5, D / 2 + .06, glass);
  }
  bx(pw, .3, .3, px, y0 + 3.2, pz, trim);
  const pr = 2.1, pl = pd + .6, pzc = D / 2 + pl / 2 - .3;
  geo(gableRoof(pl, pw, pr, .45), roof, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(px, y0 + 3.35, pzc));
  const gz = pzc + pl / 2 + .02;
  tri([[px - pw / 2, y0 + 3.35, gz], [px + pw / 2, y0 + 3.35, gz], [px, y0 + 3.35 + pr, gz]], sid);
  bx(pw + .9, .22, .15, px, y0 + 3.3, gz + .1, trim);
  bx(2.6, .08, 8, px, y0 + .04, D / 2 + 4, 0x8a6a58);
  // the turret at the front end: eight sides of tall windows over a fieldstone base, an eight-sided spire with a finial
  const tx = W / 2 - 3.6, tz = D / 2 - 1.2, tr = 3.4, th = Hw + 1.0, oct = new THREE.Matrix4();
  const cyl = (r, h, y, c) => geo(new THREE.CylinderGeometry(r, r, h, 8), c, oct.clone().makeRotationY(Math.PI / 8).setPosition(tx, y, tz));
  cyl(tr + .08, y0 + 1.0 - yb, (yb + y0 + 1.0) / 2, stone); cyl(tr, th - 1.0, y0 + 1.0 + (th - 1.0) / 2, sid);
  geo(new THREE.ConeGeometry(tr + .7, 4.6, 8), roof, new THREE.Matrix4().makeRotationY(Math.PI / 8).setPosition(tx, y0 + th + 2.3, tz));
  bx(.12, 1.2, .12, tx, y0 + th + 5.0, tz, trim);
  for (let k = 0; k < 8; k++) {
    const an = k * Math.PI / 4, ox = Math.sin(an), oz = Math.cos(an);
    if (oz < -.5) continue;   // (the faces into the building)
    const r = tr * Math.cos(Math.PI / 8) + .05, m = new THREE.Matrix4().makeRotationY(an);
    for (const [w, h, dd, c, y] of [[1.9, 2.5, .08, trim, y0 + 2.4], [1.7, 2.3, .1, glass, y0 + 2.4], [1.5, .5, .1, glass, y0 + 4.3]]) {
      const p = lbx(w, h, dd, 0, 0, 0, c); p.m.premultiply(m).premultiply(new THREE.Matrix4().makeTranslation(tx + ox * r, y, tz + oz * r)); parts.push(p);
    }
  }
  // back: the walk-out storey runs out under the deck, fieldstone with windows; the deck on top, edged by piers to the rail and a black railing
  const dd = 4.2, dkz = zb - dd / 2, dW = W - 2;
  if (y0 - yk > .6) {
    bx(dW, y0 - yk, dd, 0, (yk + y0) / 2, dkz, stone);
    if (y0 - yk > 2.2) for (let x = -dW / 2 + 3; x < dW / 2 - 2; x += 5.5) win(x, yk + 1.5, zb - dd - .05, 2.6, 1.6, -1);
  }
  bx(dW + .3, .28, dd + .3, 0, y0 - .14, dkz, wood);
  const nP = Math.max(3, Math.round(dW / 5.5));
  for (let k = 0; k <= nP; k++) {
    const x = -dW / 2 + k * dW / nP;
    bx(1.2, y0 + 1.1 - Math.min(yk, y0 - .3), 1.2, x, (Math.min(yk, y0 - .3) + y0 + 1.1) / 2, zb - dd + .3, stone); bx(1.35, .14, 1.35, x, y0 + 1.15, zb - dd + .3, stoneD);
  }
  bx(dW, .08, .08, 0, y0 + 1.0, zb - dd + .3, rail); bx(dW, .06, .06, 0, y0 + .18, zb - dd + .3, rail);
  for (let x = -dW / 2 + .3; x < dW / 2; x += .32) bx(.035, .82, .035, x, y0 + .59, zb - dd + .3, rail);
  for (const sx of [-1, 1]) { bx(.08, .08, dd, sx * dW / 2, y0 + 1.0, dkz, rail); for (let z = zb - .2; z > zb - dd; z -= .32) bx(.035, .82, .035, sx * dW / 2, y0 + .59, z, rail); }
  // the umbrellas and tables along the deck
  for (let k = 0, n = Math.max(3, Math.round(dW / 5)); k < n; k++) {
    const x = -dW / 2 + (k + .5) * dW / n, z = zb - dd * .55;
    bx(.07, 2.5, .07, x, y0 + 1.25, z, 0x4a3b2e);
    geo(new THREE.ConeGeometry(1.45, .5, 10, 1, true), 0xb07a48, new THREE.Matrix4().makeTranslation(x, y0 + 2.6, z));
    geo(new THREE.CylinderGeometry(.55, .55, .06, 10), 0x3a3530, new THREE.Matrix4().makeTranslation(x, y0 + .78, z));
  }
  // the great-room gable: a cross wing out to the deck, its end a wall of glass to the peak; a smaller gable; the chimney between them
  const gable = (gx, gw, gp, gr, full) => {
    const gzc = zb - gp / 2, L = D / 2 + gp;
    bx(gw, Hw, gp, gx, y0 + Hw / 2, gzc, sid);
    geo(gableRoof(L, gw, gr, over * .8), roof, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(gx, ey, -L / 2));
    const fz = zb - gp - .02, iw = gw - .9, top = ey + gr - .5;
    tri([[gx - gw / 2, ey, fz], [gx + gw / 2, ey, fz], [gx, ey + gr, fz]], sid);
    bx(gw + 2 * over * .8, .25, .16, gx, ey - .05, fz - .1, trim);
    if (full) {   // glass from the deck to the peak, framed by mullions every 1.2 m
      bx(iw, Hw - .3, .08, gx, y0 + (Hw - .3) / 2 + .15, fz - .02, glass);
      tri([[gx - iw / 2, ey + .1, fz - .05], [gx + iw / 2, ey + .1, fz - .05], [gx, top, fz - .05]], glass);
      for (let x = -iw / 2; x <= iw / 2 + .01; x += iw / Math.round(iw / 1.2)) {
        const ht = (ey + .1 + (top - ey - .1) * (1 - Math.abs(x) / (iw / 2))) - y0 - .15;
        bx(.12, ht, .14, gx + x, y0 + .15 + ht / 2, fz - .07, trim);
      }
      bx(iw, .14, .14, gx, ey + .05, fz - .07, trim);
    } else { win(gx, y0 + 2.0, fz - .04, gw * .55, 2.0, -1); win(gx, ey + gr * .35, fz - .04, gw * .3, 1.0, -1); }
  };
  const g1 = -W * .1, g1w = Math.min(12, W * .38);
  gable(g1, g1w, 2.4, Math.min(5.6, g1w / 2 * .95), true);
  gable(W * .3, Math.min(8, W * .24), 1.2, 3.6, false);
  const cx = g1 + g1w / 2 + 1.6, ct = ey + rise + 1.6;
  bx(2.0, ct - yb, 1.6, cx, (yb + ct) / 2, zb - .5, stone); bx(2.3, .25, 1.9, cx, ct, zb - .5, stoneD);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  const g = new THREE.Group(), cg = new THREE.Group(); cg.add(new THREE.Mesh(mergeParts(parts), mat));
  // the club's logo in the porch gable
  const lg = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.42), new THREE.MeshLambertMaterial({ map: new THREE.TextureLoader().load('img/chalet_hills.webp'), transparent: true }));
  lg.position.set(px, y0 + 3.35 + pr * .38, gz + .06); cg.add(lg);
  cg.rotation.y = flip ? Math.PI : 0; g.add(cg);
  g.position.set(b.x, 0, b.z); g.rotation.y = a; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); grp.add(g);
}

/* ===== HOOKS ===== */
CLUB_STYLES.chalet = buildClubhouseCHGC;
