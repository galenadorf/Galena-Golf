/* Augusta National's own code (courses.json `code: true`): loaded with its course data by courseLoad in index.html, cached by sw.js, and
   run in the same global scope as the game, so it uses the engine's helpers directly (lbx, mergeParts, lambert, groundY, RDC, G, W, SFX...).
   The game reaches it only through the hooks it fills in at the end (SC in index.html), and every one of them checks for itself that Augusta's
   scene is the one in play. In this file, in order:
     BUILDINGS    the clubhouse, the cabins (Ike's, Butler), the white cottages
     GROUNDS      Founders Circle, the main leader board, the stone stairs, the umbrella tables
     SCOREBOARDS  buildLeaderBoard (each board registers its colliders in C.boards; the core's boardColliders makes them solid)
     DRESSING     the Masters week dressing: TV towers, grandstands, ropes and patrons, trash cans, the on-course boards
     GALLERY      the crowd parting round a ball at rest, flinching when hit, walking back
     FIELD        the scoreboards' real field: each player's best posted round on the course
     CROWD        the crowd's sounds: murmur, applause, roars, gasps, groans */

/* ===== BUILDINGS ===== */
/* --- Augusta National (scene.clubhouse.style 'augusta'). The clubhouse: the 1854 house built for Dennis Redmond and later the Berckmans' home, "one of the first
   cement houses in the South", "pristinely white", with broad two-storey verandas all the way round both floors under a hipped roof, and on top the cupola
   about 11 ft (3.4 m) square, the Crow's Nest (National Park Service; Golf Monthly; augusta.com). The front after a photograph of it from Founders Circle: a broad
   hipped roof of warm grey shingles, two white chimneys with dark caps, the white cupola with two small windows a face between black shutters and a finial; tall
   windows with black shutters on both floors, square white posts five bays across, a white balustrade along the upper veranda, French doors above the front door,
   a green-and-white striped awning over it, hanging baskets of red flowers, and clipped boxwood domes along the front. It faces Founders Circle
   (scene.clubhouse.front). The OSM outline holds the whole clubhouse with the wings added behind it since 1938: those are raised from the real footprint as
   white two-storey blocks under a flat grey roof, and the house stands at the front of them. --- */
function hipPart(parts, cx, cz, w, d, ey0, rise, col) {
  const rl = Math.max(0, (w - d) / 2), V = [[cx - w / 2, ey0, cz - d / 2], [cx + w / 2, ey0, cz - d / 2], [cx + w / 2, ey0, cz + d / 2], [cx - w / 2, ey0, cz + d / 2], [cx - rl, ey0 + rise, cz], [cx + rl, ey0 + rise, cz]], pos = [];
  for (const v of V) pos.push(v[0], v[1], v[2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex([3, 2, 5, 3, 5, 4, 1, 0, 4, 1, 4, 5, 0, 3, 4, 2, 1, 5]); parts.push({ g, c: col });
}
const ANGC_WHITE = 0xf5f3ee, ANGC_TRIM = 0xffffff, ANGC_ROOF = 0x55595e, ANGC_SHINGLE = ANGC_ROOF, ANGC_GLASS = 0x2e3a40, ANGC_SHUTTER = 0x1c1e1d;
function buildClubhouseANGC(C, grp, b, ch) {
  const parts = [];
  // the wings: the real outline, extruded (world frame)
  const P = b.pts, yb = b.lo - .8, Hw = 8.4, ytop = b.lo + Hw;
  {
    const sh = new THREE.Shape(P.map(q => new THREE.Vector2(q[0], -q[1]))),
      eg = new THREE.ExtrudeGeometry(sh, { depth: ytop - yb, bevelEnabled: false });
    eg.rotateX(-Math.PI / 2);
    eg.translate(0, yb, 0);
    parts.push({ g: eg, c: ANGC_WHITE });
    const rg = new THREE.ShapeGeometry(sh);
    rg.rotateX(-Math.PI / 2);
    rg.translate(0, ytop + .02, 0);
    parts.push({ g: rg, c: ANGC_ROOF });
  }
  // the house: at the outline's edge nearest Founders Circle, facing it
  const q = C.loc(ch.front[0], ch.front[1]), fx = q[0], fz = -q[1];
  let e = P[0],
    dm = 1e9;
  for (let k = 0; k < P.length; k++) {
    const p0 = P[k],
      p1 = P[(k + 1) % P.length],
      ex = p1[0] - p0[0],
      ez = p1[1] - p0[1],
      L2 = ex * ex + ez * ez || 1,
      t = clamp(((fx - p0[0]) * ex + (fz - p0[1]) * ez) / L2, 0, 1),
      px = p0[0] + ex * t,
      pz = p0[1] + ez * t,
      d2 = (px - fx) ** 2 + (pz - fz) ** 2;
    if (d2 < dm) {
      dm = d2;
      e = [px, pz];
    }
  }
  const ux = fx - e[0], uz = fz - e[1], ul = Math.hypot(ux, uz) || 1, a = Math.atan2(ux / ul, uz / ul);   // the house's front (+z) looks toward the circle
  const HW = 25, HD = 16, VR = 3.4, Fl = 4.3, Hh = 8.4, y0 = C.h(e[0] + ux / ul * 4, e[1] + uz / ul * 4) + .3, hp = [], hb = (w, h, d, x, y, z, c) => hp.push(lbx(w, h, d, x, y, z, c));
  const zc = -HD / 2 + 2, zf = zc + HD / 2;   // (the house's back runs 6 m into the wings; zf: its front wall)
  hb(HW, Hh + (y0 - yb), HD, 0, (yb + y0 + Hh) / 2, zc, ANGC_WHITE);
  // windows: tall, six over six, dark glass in white frames with black louvred shutters either side, two floors, on the front and the sides
  const winF = (x, fy, z) => {
    hb(1.5, 2.6, .1, x, y0 + fy + 1.65, z + .05, ANGC_TRIM);
    hb(1.25, 2.35, .12, x, y0 + fy + 1.65, z + .07, ANGC_GLASS);
    hb(.06, 2.35, .14, x, y0 + fy + 1.65, z + .08, ANGC_TRIM);
    for (const k of [-1, 0, 1]) hb(1.25, .05, .14, x, y0 + fy + 1.65 + k * .75, z + .08, ANGC_TRIM);
    for (const sx of [-1, 1]) hb(.62, 2.6, .08, x + sx * 1.1, y0 + fy + 1.65, z + .09, ANGC_SHUTTER);
  };
  const winS = (sx, fy, z) => { hb(.1, 2.35, 1.25, sx * (HW / 2 + .05), y0 + fy + 1.65, z, ANGC_GLASS); for (const sz of [-1, 1]) hb(.08, 2.6, .62, sx * (HW / 2 + .09), y0 + fy + 1.65, z + sz * 1.1, ANGC_SHUTTER); };
  for (const fy of [0, Fl]) {
    for (const x of [-9.6, -5.2, 5.2, 9.6]) winF(x, fy, zf);
    for (const sx of [-1, 1]) for (let z = zc - HD / 2 + 3; z <= zf - 2.5; z += 4.2) winS(sx, fy, z);
  }
  // the doors: the front door under the awning; above it the French doors onto the upper veranda, with a transom
  hb(2.4, 2.9, .12, 0, y0 + 1.45, zf + .06, ANGC_TRIM); hb(2.0, 2.7, .14, 0, y0 + 1.4, zf + .08, 0x2a2a26);
  hb(2.4, 3.2, .12, 0, y0 + Fl + 1.6, zf + .06, ANGC_TRIM); hb(2.0, 2.4, .14, 0, y0 + Fl + 1.35, zf + .08, ANGC_GLASS); hb(2.0, .45, .14, 0, y0 + Fl + 2.85, zf + .08, ANGC_GLASS); hb(.08, 2.4, .16, 0, y0 + Fl + 1.35, zf + .09, ANGC_TRIM);
  // the verandas: two floors round the front and both sides, the floors and the white band between them; square white posts, five bays across the front
  const OW = HW + 2 * VR, OZ0 = zc - HD / 2 + 1, OZ1 = zf + VR;
  hb(OW, .2, VR, 0, y0 + .1, zf + VR / 2, 0xe9e6de);
  for (const sx of [-1, 1]) hb(VR, .2, OZ1 - OZ0 - VR, sx * (HW / 2 + VR / 2), y0 + .1, (OZ0 + OZ1 - VR) / 2, 0xe9e6de);
  hb(OW, .55, VR + .1, 0, y0 + Fl - .05, zf + VR / 2, ANGC_WHITE);   // the upper floor and the band under it
  for (const sx of [-1, 1]) hb(VR + .1, .55, OZ1 - OZ0 - VR, sx * (HW / 2 + VR / 2), y0 + Fl - .05, (OZ0 + OZ1 - VR) / 2, ANGC_WHITE);
  const post = (x, z) => hb(.5, Hh, .5, x, y0 + Hh / 2, z, ANGC_TRIM);
  for (let k = 0; k <= 5; k++) post(-OW / 2 + .3 + k * (OW - .6) / 5, OZ1 - .3);
  for (const sx of [-1, 1]) for (let z = OZ0 + .3; z < OZ1 - 1; z += (OZ1 - OZ0 - .6) / 3) post(sx * (OW / 2 - .3), z);
  // the upper railing: a top rail, a bottom rail and close white balusters, front and sides
  const rail = Fl + 1.0;
  hb(OW, .12, .14, 0, y0 + rail, OZ1 - .3, ANGC_TRIM); hb(OW, .1, .1, 0, y0 + Fl + .3, OZ1 - .3, ANGC_TRIM);
  for (const sx of [-1, 1]) { hb(.14, .12, OZ1 - OZ0, sx * (OW / 2 - .3), y0 + rail, (OZ0 + OZ1) / 2, ANGC_TRIM); hb(.1, .1, OZ1 - OZ0, sx * (OW / 2 - .3), y0 + Fl + .3, (OZ0 + OZ1) / 2, ANGC_TRIM); }
  for (let x = -OW / 2 + .5; x < OW / 2 - .3; x += .22) if (Math.abs(x) > .2) hb(.045, .66, .045, x, y0 + Fl + .64, OZ1 - .3, ANGC_TRIM);
  for (const sx of [-1, 1]) for (let z = OZ0 + .5; z < OZ1 - .4; z += .22) hb(.045, .66, .045, sx * (OW / 2 - .3), y0 + Fl + .64, z, ANGC_TRIM);
  hb(OW + .6, .4, .4, 0, y0 + Hh - .15, OZ1 - .3, ANGC_TRIM);   // the eave beam
  // hanging baskets of flowers from the upper veranda's ceiling, one in each window bay
  for (const x of [-9.6, -5.2, 5.2, 9.6]) {
    hb(.04, .5, .04, x, y0 + Hh - .55, zf + 1.2, 0x2a2a26);
    hp.push({ g: new THREE.SphereGeometry(.42, 7, 5), c: 0x3f6f34, m: new THREE.Matrix4().makeTranslation(x, y0 + Hh - 1.05, zf + 1.2) });
    for (const k of [0, 1, 2])
      hp.push({
        g: new THREE.SphereGeometry(.16, 5, 4),
        c: 0xc8283a,
        m: new THREE.Matrix4().makeTranslation(x + (k - 1) * .28, y0 + Hh - .8, zf + 1.2 + (k === 1 ? .3 : .1))
      });
  }
  // the striped green-and-white awning over the front door
  for (let k = 0; k < 13; k++) {
    const x = -3.6 + k * .6,
      m = new THREE.Matrix4().makeRotationX(.42);
    m.setPosition(x, y0 + 3.15, zf + .95);
    hp.push({ g: new THREE.BoxGeometry(.6, .05, 1.9), c: k % 2 ? 0xf4f4f0 : 0x1f6a3e, m });
    hb(.6, .32, .05, x, y0 + 2.65, zf + 1.82, k % 2 ? 0xf4f4f0 : 0x1f6a3e);
  }
  // the broad hipped roof of grey shingles over house and verandas, two white chimneys with dark caps, and the cupola: white, two small windows a face between
  // black shutters, a grey hipped roof and a finial
  const rz = (OZ0 + OZ1) / 2, RISE = 4.6;
  hipPart(hp, 0, rz, OW + 1.4, OZ1 - OZ0 + 1.4, y0 + Hh, RISE, ANGC_SHINGLE);
  for (const sx of [-1, 1]) { hb(1.6, 6.8, 1.6, sx * HW * .3, y0 + Hh + 3.4, rz - 1.5, ANGC_WHITE); hb(1.8, .3, 1.8, sx * HW * .3, y0 + Hh + 6.9, rz - 1.5, 0x2a2a28); }
  const cy = y0 + Hh + RISE - .6, cs = 3.4;
  hb(cs, 2.6, cs, 0, cy + 1.3, rz, ANGC_WHITE);
  for (const k of [0, 1, 2, 3]) {
    const sx = [0, 1, 0, -1][k], sz = [1, 0, -1, 0][k];
    for (const o of [-.48, .48]) { const wx = sz ? o : sx * (cs / 2 + .04), wz = rz + (sx ? o : sz * (cs / 2 + .04)); hb(sz ? .72 : .08, .9, sx ? .72 : .08, wx, cy + 1.45, wz, ANGC_GLASS); }
    for (const o of [-1.25, 1.25]) { const wx = sz ? o : sx * (cs / 2 + .06), wz = rz + (sx ? o : sz * (cs / 2 + .06)); hb(sz ? .4 : .06, 1.05, sx ? .4 : .06, wx, cy + 1.45, wz, ANGC_SHUTTER); }
  }
  hipPart(hp, 0, rz, cs + .8, cs + .8, cy + 2.6, 1.5, ANGC_SHINGLE);
  hb(.12, 1.6, .12, 0, cy + 4.3, rz, ANGC_TRIM); hp.push({ g: new THREE.SphereGeometry(.14, 6, 5), c: ANGC_TRIM, m: new THREE.Matrix4().makeTranslation(0, cy + 5.1, rz) });
  // clipped boxwood domes in a row along the front, and two big clipped domes either side of the entrance
  for (let x = -OW / 2 + 1; x <= OW / 2 - 1; x += 1.25) {
    if (Math.abs(x) < 4.2) continue;
    const r = .7;
    hp.push({
      g: new THREE.SphereGeometry(r, 8, 6),
      c: [0x5d8a3a, 0x648f3e, 0x57843a][Math.abs(Math.round(x * 4)) % 3],
      m: new THREE.Matrix4().makeScale(1, .95, 1).setPosition(x, y0 + .55, OZ1 + 1.1)
    });
  }
  for (const sx of [-1, 1]) hp.push({ g: new THREE.SphereGeometry(1.5, 9, 7), c: 0x2f5530, m: new THREE.Matrix4().makeScale(1, 1.35, 1).setPosition(sx * 5.2, y0 + 1.9, OZ1 + 1.3) });
  const hg = new THREE.Group(); hg.add(new THREE.Mesh(mergeParts(hp), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })));
  hg.position.set(e[0] - ux / ul * 2, 0, e[1] - uz / ul * 2); hg.rotation.y = a; grp.add(hg);   // (the house's front wall, local z = 2, stands on the outline's edge; the verandas stand out in front of it)
  const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }));
  grp.add(m);
  for (const o of [m, hg]) o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
  C._clubFront = [fx, fz];
}
// Butler Cabin and Eisenhower Cabin (scene.cabins): white, dark shutters, a gabled roof and a white chimney (golfcompendium.com: "white with dark shutters and a
// gabled roof"; "painted white with a chimney"). Butler Cabin is one storey and a half; Eisenhower Cabin is drawn the same (no source describes it further).
function buildCabinANGC(C, grp, b) {
  const parts = [], bx = (w, h, d, x, y, z, c) => parts.push(lbx(w, h, d, x, y, z, c)), long = b.w >= b.d, W = long ? b.w : b.d, D = long ? b.d : b.w, a = -b.rot * DEG - (long ? 0 : Math.PI / 2);
  const yb = b.lo - .6, y0 = b.hi + .3, He = 4.2, rise = Math.min(4.5, D * .32);
  bx(W, y0 + He - yb, D, 0, (yb + y0 + He) / 2, 0, ANGC_WHITE);
  for (const sz of [1, -1])
    for (let x = -W / 2 + 2; x <= W / 2 - 2; x += 3.2) {
      bx(1.1, 1.6, .1, x, y0 + 1.9, sz * (D / 2 + .04), ANGC_GLASS);
      for (const sx of [-1, 1]) bx(.5, 1.7, .08, x + sx * .85, y0 + 1.9, sz * (D / 2 + .07), ANGC_SHUTTER);
    }
  const rf = new THREE.Mesh(gableRoof(W, D, rise, .5), new THREE.MeshLambertMaterial({ color: ANGC_ROOF, side: THREE.DoubleSide })); rf.position.y = y0 + He;
  bx(1.3, rise + 2.2, 1.3, W / 2 - 2.2, y0 + He + (rise + 2.2) / 2 - .6, -D * .15, ANGC_WHITE);   // the chimney
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }))); g.add(rf);
  g.position.set(b.x, 0, b.z); g.rotation.y = a; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); grp.add(g);
}
// Eisenhower Cabin (scene.cabins entry [e, n, 'ike', front e, front n]), after a photograph of its front: a white painted-brick Cape Cod of one and a half storeys under
// a steep side-gabled roof of near-black shingles with a dark chimney on the ridge, two white gabled dormers and a larger front-facing gable at one end, twelve-pane
// windows in white frames with black shutters, and a portico of four white columns under a pediment bearing the gold presidential seal ("the iconic white cabin with a
// gold presidential seal above the front porch", Stars and Stripes), with steps, white rocking chairs and red hanging baskets; a clipped hedge and round topiaries in
// front. Which way it faces is not known from any source: toward the 10th tee, its neighbour (the front point in scene.cabins).
function buildIkeCabin(C, grp, b, cb) {
  const parts = [], bx = (w, h, d, x, y, z, c, rx, ry, rz) => parts.push(lbx(w, h, d, x, y, z, c, rx, ry, rz)), long = b.w >= b.d, W = long ? b.w : b.d, D = Math.min(long ? b.d : b.w, 11);
  let a = -b.rot * DEG - (long ? 0 : Math.PI / 2);
  const q = C.loc(cb[3], cb[4]), fx = q[0] - b.x, fz = -q[1] - b.z; if (fx * Math.sin(a) + fz * Math.cos(a) < 0) a += Math.PI;   // the front (+z) toward the given point
  const ROOFK = ANGC_ROOF, BRICK = 0xf3f2ee, yb = b.lo - .6, y0 = b.hi + .45, He = 3.4, zf = D / 2, rise = D * .46;
  bx(W, y0 + He - yb, D, 0, (yb + y0 + He) / 2, 0, BRICK);
  // the steep side-gabled roof (ridge along the length), its two gable ends white
  const rp = [], ri = [], ex = W / 2 + .35, ez = D / 2 + .55, ey = y0 + He;
  rp.push(-ex, ey, ez, ex, ey, ez, ex, ey + rise, 0, -ex, ey + rise, 0, -ex, ey, -ez, ex, ey, -ez); ri.push(0, 1, 2, 0, 2, 3, 5, 4, 3, 5, 3, 2);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri); parts.push({ g: rg, c: ROOFK });
  for (const sx of [-1, 1]) {
    const gg = new THREE.BufferGeometry();
    gg.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([(sx * W) / 2, ey, D / 2, (sx * W) / 2, ey, -D / 2, (sx * W) / 2, ey + (rise * (D / 2)) / ez, 0], 3)
    );
    gg.setIndex([0, 1, 2]);
    parts.push({ g: gg, c: BRICK });
  }
  bx(1.1, 2.2, 1.1, W * .12, ey + rise - .4, -.6, 0x3a3532);   // the chimney
  const zAt = h => ez - h / rise * ez;   // a point on the front roof slope at height h above the eaves
  // the front-facing gable at the left end, and the two dormers
  const gable = (cx, gw, gh, depth) => {
    const z1 = zf + .1, z0 = z1 - depth, pts = [-gw / 2, 0, z1, gw / 2, 0, z1, 0, gh, z1, -gw / 2, 0, z0, gw / 2, 0, z0, 0, gh, z0], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.map((v, k) => k % 3 === 0 ? v + cx : k % 3 === 1 ? v + ey : v), 3)); g.setIndex([0, 1, 2]); parts.push({ g, c: BRICK });
    for (const sx of [-1, 1]) { const L = Math.hypot(gw / 2, gh); bx(L + .4, .14, depth, cx + sx * gw / 4, ey + gh / 2 + .05, z1 - depth / 2, ROOFK, 0, 0, -sx * Math.atan2(gh, gw / 2)); }
  };
  gable(-W / 2 + 3.2, 5.6, 3.6, ez + .2);
  for (const dx of [-.5, 2.6]) {
    const dw = 1.9, dh = 2.0, cx = dx, h0 = rise * .25, zd = zAt(h0) + .1;
    bx(dw, dh, 1.6, cx, ey + h0 + dh / 2 - .2, zd - .8, BRICK); bx(.9, 1.25, .08, cx, ey + h0 + .75, zd + .02, ANGC_GLASS); bx(1.05, 1.4, .05, cx, ey + h0 + .75, zd, ANGC_TRIM);
    for (const sx of [-1, 1]) bx(Math.hypot(dw / 2 + .2, .9) + .1, .1, 1.9, cx + sx * (dw / 4 + .05), ey + h0 + dh - .2 + .45, zd - .85, ROOFK, 0, 0, -sx * Math.atan2(.9, dw / 2 + .2));
  }
  // windows: twelve panes, white frames, black shutters
  const win = x => {
    bx(1.25, 1.75, .1, x, y0 + 1.55, zf + .04, ANGC_TRIM);
    bx(1.05, 1.55, .12, x, y0 + 1.55, zf + .06, ANGC_GLASS);
    bx(.05, 1.55, .14, x, y0 + 1.55, zf + .07, ANGC_TRIM);
    bx(1.05, .05, .14, x, y0 + 1.55, zf + .07, ANGC_TRIM);
    for (const sx of [-1, 1]) bx(.5, 1.75, .08, x + sx * .9, y0 + 1.55, zf + .09, ANGC_SHUTTER);
  };
  for (const x of [-W / 2 + 1.9, -W / 2 + 4.6, -.3, W / 2 - 1.6]) win(x);
  // the portico: four columns, a pediment with the gold seal, steps, two rocking chairs, hanging baskets
  const px = W / 2 - 5.6, pw = 5.4, pd = 2.6, pz = zf + pd / 2;
  bx(pw + .4, .3, pd + .3, px, y0 - .05, pz, 0xe8e5de); for (let k = 0; k < 3; k++) bx(1.6, .18, .4, px + 1.2, y0 - .25 - k * .18, zf + pd + .25 + k * .4, 0xe0ddd6);
  for (const k of [0, 1, 2, 3]) parts.push({ g: new THREE.CylinderGeometry(.16, .19, He, 10), c: ANGC_TRIM, m: new THREE.Matrix4().makeTranslation(px - pw / 2 + .3 + k * (pw - .6) / 3, y0 + He / 2, zf + pd - .2) });
  bx(pw + .5, .35, pd + .3, px, ey - .1, pz, ANGC_TRIM);
  {
    const g = new THREE.BufferGeometry(),
      hw = pw / 2 + .35,
      ph = 1.5,
      z1 = zf + pd + .15;
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [px - hw, ey + .05, z1, px + hw, ey + .05, z1, px, ey + .05 + ph, z1, px - hw, ey + .05, zf, px + hw, ey + .05, zf, px, ey + .05 + ph, zf],
        3
      )
    );
    g.setIndex([0, 1, 2, 3, 5, 4]);
    parts.push({ g, c: ANGC_TRIM });
    for (const sx of [-1, 1])
      bx(Math.hypot(hw, ph) + .25, .14, pd + .45, px + (sx * hw) / 2, ey + .05 + ph / 2 + .07, pz, ROOFK, 0, 0, -sx * Math.atan2(ph, hw));
    bx(.75, .4, .06, px, ey + .55, z1 + .03, 0xc9a23a);
    bx(.3, .3, .07, px, ey + .6, z1 + .04, 0xe0bd55);
  }   // the gold seal
  bx(1.1, 2.2, .1, px + .6, y0 + 1.1, zf + .05, 0xe9e6e0);   // the front door
  for (const sx of [-1, 1]) { bx(.55, .9, .55, px + sx * 1.3, y0 + .45, zf + 1.1, ANGC_TRIM); bx(.55, .7, .08, px + sx * 1.3, y0 + .95, zf + .85, ANGC_TRIM); }   // white rocking chairs
  for (const sx of [-1, 1]) {
    parts.push({
      g: new THREE.SphereGeometry(.35, 7, 5),
      c: 0x3f6f34,
      m: new THREE.Matrix4().makeTranslation(px + sx * (pw / 2 - 1), ey - .9, zf + pd - .5)
    });
    for (const k of [0, 1, 2])
      parts.push({
        g: new THREE.SphereGeometry(.14, 5, 4),
        c: 0xc8283a,
        m: new THREE.Matrix4().makeTranslation(px + sx * (pw / 2 - 1) + (k - 1) * .22, ey - .7, zf + pd - .3)
      });
  }
  // the clipped hedge along the front and the round topiaries
  bx(W * .45, 1.0, 1.1, -W * .05, y0 + .1, zf + 1.6, 0x2c4a2a); bx(W * .22, .9, 1.0, W / 2 - 1.2, y0 + .05, zf + 1.8, 0x2c4a2a);
  for (const tx of [-W / 2 + 6.4, W / 2 + .8]) { bx(.25, 1.4, .25, tx, y0 + .7, zf + 2.2, 0x5a4330); parts.push({ g: new THREE.SphereGeometry(1.8, 9, 7), c: 0x2f5530, m: new THREE.Matrix4().makeTranslation(tx, y0 + 2.8, zf + 2.2) }); }
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })));
  g.position.set(b.x, 0, b.z); g.rotation.y = a; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); grp.add(g);
}
// Butler Cabin (scene.cabins entry [e, n, 'butler', front e, front n]), after a photograph of its front: white painted brick, one and a half storeys under a
// side-gabled slate roof, one gabled dormer at the left and a wide white chimney with a dark cap rising from the front slope; a white door with glass panes and side
// lights under a flat cornice, a black lantern either side, short steps with a white rail; a shuttered twelve-pane window at the left of the door and a white bay
// window at its right, more shuttered windows beyond; lower wings at both ends; clipped hedges along the front and azaleas at the corner. Which way it faces is not
// known from any source: toward the clubhouse.
function buildButlerCabin(C, grp, b, cb) {
  const parts = [], bx = (w, h, d, x, y, z, c, rx, ry, rz) => parts.push(lbx(w, h, d, x, y, z, c, rx, ry, rz)), long = b.w >= b.d, Wt = long ? b.w : b.d, D = Math.min(long ? b.d : b.w, 10);
  let a = -b.rot * DEG - (long ? 0 : Math.PI / 2);
  const q = C.loc(cb[3], cb[4]), fx = q[0] - b.x, fz = -q[1] - b.z; if (fx * Math.sin(a) + fz * Math.cos(a) < 0) a += Math.PI;
  const yb = b.lo - .6, y0 = b.hi + .45, He = 3.3, zf = D / 2, W = Wt * .64, wing = (Wt - W) / 2, rise = D * .44;
  // the main block and its side-gabled roof
  bx(W, y0 + He - yb, D, 0, (yb + y0 + He) / 2, 0, ANGC_WHITE);
  const roof = (cx, w, d, ey, rs) => {
    const ex = w / 2 + .3,
      ez = d / 2 + .5,
      rp = [cx - ex, ey, ez, cx + ex, ey, ez, cx + ex, ey + rs, 0, cx - ex, ey + rs, 0, cx - ex, ey, -ez, cx + ex, ey, -ez],
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 5, 4, 3, 5, 3, 2]);
    parts.push({ g, c: ANGC_ROOF });
    for (const sx of [-1, 1]) {
      const gg = new THREE.BufferGeometry();
      gg.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([cx + (sx * w) / 2, ey, d / 2, cx + (sx * w) / 2, ey, -d / 2, cx + (sx * w) / 2, ey + (rs * (d / 2)) / ez, 0], 3)
      );
      gg.setIndex([0, 1, 2]);
      parts.push({ g: gg, c: ANGC_WHITE });
    }
  };
  const ey = y0 + He; roof(0, W, D, ey, rise);
  // the lower wings at both ends, a little set back
  for (const sx of [-1, 1]) { const cx = sx * (W / 2 + wing / 2), dw = D * .82, hw = He - .5; bx(wing, y0 + hw - yb, dw, cx, (yb + y0 + hw) / 2, -D * .05, ANGC_WHITE); roof(cx, wing, dw, y0 + hw, dw * .34); }
  // the dormer at the left and the wide white chimney on the front slope
  { const cx = -W * .22, h0 = rise * .3, zd = (D / 2 + .5) * (1 - h0 / rise) + .1, dw = 1.9, dh = 1.9;
    bx(dw, dh, 1.6, cx, ey + h0 + dh / 2 - .2, zd - .8, ANGC_WHITE); bx(.95, 1.1, .08, cx, ey + h0 + .7, zd + .02, ANGC_GLASS); bx(1.1, 1.25, .05, cx, ey + h0 + .7, zd, ANGC_TRIM);
    for (const sx of [-1, 1]) bx(Math.hypot(dw / 2 + .2, .9) + .1, .1, 1.9, cx + sx * (dw / 4 + .05), ey + h0 + dh - .2 + .45, zd - .85, ANGC_ROOF, 0, 0, -sx * Math.atan2(.9, dw / 2 + .2)); }
  bx(2.0, rise + 3.2, 1.5, W * .12, ey + (rise + 3.2) / 2 - .3, D * .12, ANGC_WHITE); bx(2.2, .25, 1.7, W * .12, ey + rise + 2.95, D * .12, 0x2a2a28);
  // the entrance: door with glass panes and side lights under a flat cornice, lanterns, steps with a white rail
  const dx0 = -.3;
  bx(2.6, 2.9, .1, dx0, y0 + 1.45, zf + .04, ANGC_TRIM); bx(1.0, 2.3, .12, dx0, y0 + 1.25, zf + .06, ANGC_WHITE); for (const sx of [-1, 1]) bx(.38, 2.1, .12, dx0 + sx * .78, y0 + 1.2, zf + .06, ANGC_GLASS);
  bx(3.0, .3, .35, dx0, y0 + 3.0, zf + .15, ANGC_TRIM); for (const sx of [-1, 1]) { bx(.22, .38, .22, dx0 + sx * 1.9, y0 + 2.1, zf + .15, 0x1c1e1d); bx(.25, 2.8, .2, dx0 + sx * 1.35, y0 + 1.45, zf + .1, ANGC_TRIM); }
  for (let k = 0; k < 3; k++) bx(2.0, .18, .38, dx0, y0 - .1 - k * .18, zf + .2 + k * .38, 0xd8d4cc);
  for (const sx of [-1, 1]) bx(.06, .9, 1.2, dx0 + sx * 1.05, y0 + .25, zf + .7, ANGC_TRIM);
  // windows: shuttered twelve-pane at the left, the white bay window at the right, shuttered ones on the wings' fronts
  const win = (x, z) => {
    bx(1.25, 1.75, .1, x, y0 + 1.55, z + .04, ANGC_TRIM);
    bx(1.05, 1.55, .12, x, y0 + 1.55, z + .06, ANGC_GLASS);
    bx(.05, 1.55, .14, x, y0 + 1.55, z + .07, ANGC_TRIM);
    for (const k of [-1, 1]) bx(1.05, .05, .14, x, y0 + 1.55 + k * .5, z + .07, ANGC_TRIM);
    for (const sx of [-1, 1]) bx(.5, 1.75, .08, x + sx * .9, y0 + 1.55, z + .09, ANGC_SHUTTER);
  };
  win(-W * .3, zf);
  bx(2.6, 2.1, .7, W * .25, y0 + 1.5, zf + .35, ANGC_TRIM);
  bx(2.3, 1.75, .74, W * .25, y0 + 1.5, zf + .36, ANGC_GLASS);
  for (const k of [-.75, 0, .75]) bx(.07, 1.75, .78, W * .25 + k, y0 + 1.5, zf + .37, ANGC_TRIM);
  bx(2.9, .25, .9, W * .25, y0 + 2.65, zf + .35, ANGC_ROOF);
  for (const sx of [-1, 1]) win(sx * (W / 2 + wing / 2), D * .82 / 2 - D * .05);
  // clipped hedges along the front, azaleas in bloom at the left corner
  bx(W * .38, 1.0, 1.1, -W * .27, y0 - .05, zf + 1.6, 0x2c4a2a); bx(W * .4 + wing, 1.2, 1.3, W * .3 + wing * .3, y0 + .05, zf + 1.8, 0x2c4a2a);
  for (let k = 0; k < 6; k++)
    parts.push({
      g: new THREE.SphereGeometry(.6, 7, 5),
      c: [0xbf3a93, 0xec7393, 0xf2c0db][k % 3],
      m: new THREE.Matrix4().makeScale(1.2, .7, 1.2).setPosition(-Wt / 2 - .5 + (k % 3) * 1.1, y0 - .1, zf + 1.4 + (k > 2 ? 1 : 0))
    });
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide })));
  g.position.set(b.x, 0, b.z); g.rotation.y = a; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); grp.add(g);
}
/* ===== GROUNDS ===== */
// Founders Circle (scene.founders: the lawn inside the roundabout at the end of Magnolia Lane; golfcompendium.com, augusta.com): the club's main flagpole flying
// the US flag (OSM node 9657142859), the two bronze plaques to Bobby Jones (dedicated 1978) and Clifford Roberts (1977) on concrete slabs in the grass at its base,
// and the two bright yellow flower beds in the shape of the Masters logo (pansies, November to April), their outlines from OSM. And the main leader board
// (scene.leaderboard: OSM node 13578459351, facing `face` degrees from north), after a photograph of it.
function buildGroundsANGC(C, grp) {
  const sc = RDC.scene, I = C.inner, at = en => { const q = C.loc(en[0], en[1]); return [q[0], -q[1]]; }, inView = p => p[0] > I.minX - 260 && p[0] < I.maxX + 260 && p[1] > I.minZ - 260 && p[1] < I.maxZ + 260;
  const F = sc.founders;
  if (F && inView(at(F.flag))) {
    const [px, pz] = at(F.flag), py = groundY(px, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .11, 18, 8), lambert(0xf2f2f2)); pole.position.set(px, py + 9, pz); pole.castShadow = true; grp.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), lambert(0xc9a94a)); ball.position.set(px, py + 18.1, pz); grp.add(ball);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.7, 6, 1), new THREE.MeshLambertMaterial({ map: flagTexture(), side: THREE.DoubleSide })); fl.geometry.translate(1.6, 0, 0);
    fl.position.set(px, py + 17, pz); grp.add(fl);
    for (const sx of [-1, 1]) {   // the two plaques, a few feet apart at the foot of the pole
      const x = px + sx * 1.4, z = pz + 1.2, y = groundY(x, z);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.1, .12, .8), lambert(0xc9c5bb)); slab.position.set(x, y + .04, z); grp.add(slab);
      const pl = new THREE.Mesh(new THREE.BoxGeometry(.7, .05, .5), lambert(0x7a5a2e)); pl.position.set(x, y + .12, z); pl.rotation.x = -.25; grp.add(pl);
    }
    for (const ring of F.beds || []) {   // the beds: pansies, bright yellow, over dark soil
      const pts = []; for (let i = 0; i < ring.length; i += 2) pts.push(at([ring[i], ring[i + 1]]));
      const tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []), v = []; for (const p of pts) v.push(p[0], groundY(p[0], p[1]) + LOT_LIFT + .06, p[1]);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gg.setIndex(tri.flat()); gg.computeVertexNormals();
      const m = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ color: 0xe8c41c, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); m.receiveShadow = true; grp.add(m);
      const r = mulberry32(ring.length * 31), n = 70, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.09, 0), lambert(0xffffff), n), M = new THREE.Matrix4(), cc = new THREE.Color();
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      im.count = 0;
      for (let k = 0; k < 900 && im.count < n; k++) {
        const x = lerp(x0, x1, r()),
          z = lerp(z0, z1, r());
        let ins = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
          if (pts[i][1] > z !== pts[j][1] > z && x < ((pts[j][0] - pts[i][0]) * (z - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) ins = !ins;
        if (!ins) continue;
        M.makeScale(1, .45, 1);
        M.setPosition(x, groundY(x, z) + .14, z);
        im.setMatrixAt(im.count, M);
        im.setColorAt(im.count, cc.setHex([0xf6d21e, 0xf2c40f, 0xfadf45][k % 3]));
        im.count++;
      }
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; grp.add(im);
    }
  }
  const LB = sc.leaderboard;
  if (LB && inView(at(LB.at))) buildLeaderBoard(C, grp, LB.at, LB.face, 1, LB.field, LB.post);
  // stone stairs (scene.stairs: [{a, b, w}], local E/N from the foot to the top; the user's photograph of the 15th green, the flight up the hill beyond it to
  // the 6th tee): pale stone treads following the ground from a to b, low cheek walls each side. Scenery: the ball passes through
  const parts = [];
  for (const st of sc.stairs || []) {
    const [ax, az] = at(st.a), [bx, bz] = at(st.b); if (!inView([ax, az]) && !inView([bx, bz])) continue;
    // each tread sits just above the ground under it and never below the one before (the hill is convex: a straight ramp would run underground)
    const L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az), w = st.w || 3, n = Math.max(4, Math.round(L / .42)), dl = L / n; let top = -1e9;
    for (let k = 0; k < n; k++) {
      const u = (k + .5) / n, x = lerp(ax, bx, u), z = lerp(az, bz, u), gy = Math.max(groundY(x - Math.cos(ry) * w / 2, z + Math.sin(ry) * w / 2), groundY(x, z), groundY(x + Math.cos(ry) * w / 2, z - Math.sin(ry) * w / 2));
      top = Math.max(top + .04, gy + .16); const g0 = groundY(x, z) - .5;
      parts.push(lbx(w, top - g0, dl + .02, x, (top + g0) / 2, z, k % 2 ? 0xa9a8a2 : 0xb2b0a9, 0, ry, 0));
      for (const sd of [-1, 1]) { const cx = x + Math.cos(ry) * sd * (w / 2 + .2), cz = z - Math.sin(ry) * sd * (w / 2 + .2); parts.push(lbx(.4, top + .45 - g0, dl + .02, cx, (top + .45 + g0) / 2, cz, 0x9c9a92, 0, ry, 0)); }
    }
  }
  // the green and white umbrellas over the tables on the lawn under the Big Oak, by the clubhouse (scene.umbrellas: [e, n], after the user's photograph of the
  // 9th green): an eight-panel canopy, a pole, a round white table and four green chairs
  for (const u of sc.umbrellas || []) {
    const [x, z] = at(u); if (!inView([x, z])) continue;
    const y = groundY(x, z), R = 1.5, top = y + 2.6, rim = y + 2.1;
    parts.push(lbx(.06, 2.7, .06, x, y + 1.35, z, 0xf2f2ee));
    for (let i = 0; i < 8; i++) {
      const a0 = i / 8 * TAU, a1 = (i + 1) / 8 * TAU, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x, top, z, x + Math.cos(a1) * R, rim, z + Math.sin(a1) * R, x + Math.cos(a0) * R, rim, z + Math.sin(a0) * R], 3));
      parts.push({ g, c: i % 2 ? 0xf4f4ef : 0x1f6b3e });
    }
    parts.push({ g: new THREE.CylinderGeometry(.55, .55, .05, 12), c: 0xf4f4ef, m: new THREE.Matrix4().makeTranslation(x, y + .74, z) }, lbx(.08, .72, .08, x, y + .36, z, 0xf4f4ef));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + .4,
        cx = x + Math.cos(a) * .95,
        cz = z + Math.sin(a) * .95;
      parts.push(
        lbx(.45, .45, .45, cx, y + .23, cz, 0x24573a, 0, -a, 0),
        lbx(.45, .45, .08, cx + Math.cos(a) * .2, y + .6, cz + Math.sin(a) * .2, 0x24573a, 0, Math.PI / 2 - a, 0)
      );
    }
  }
  if (parts.length) { const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true; grp.add(m); }
}
/* ===== SCOREBOARDS ===== */
// a leader board (the smaller ones round the course, and the big ones by 11 and 18, which stand on taller posts, `post`): after photographs of them, a wide dark-green base beam on one thick round green
// post; on it the main board (white, LEADERS on a raised cap) and two lower side panels, THRU at the left and a blank one at the right
function buildLeaderBoard(C, grp, en, face, k, field, post = 3.2, paired = false) {
  const at = p => { const q = C.loc(p[0], p[1]); return [q[0], -q[1]]; };
  {
    const [x, z] = at(en),
      y = groundY(x, z),
      f2 = at([en[0] + Math.sin(face * DEG), en[1] + Math.cos(face * DEG)]),
      a = Math.atan2(f2[0] - x, f2[1] - z); // the face looks along the compass bearing `face`
    const g = new THREE.Group(),
      green = lambert(0x24573a),
      white = lambert(0xf4f4f0),
      Wm = 10.4,
      Hm = field ? FIELD_H : 5.2,
      ws = 2.6,
      hs = 2.4,
      Wb = field ? 17.6 : Wm + 2 * ws + .7,
      hb = field ? 1.1 : .9;
    const pm = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, post, 16), green);
    pm.position.set(0, post / 2, -.2);
    g.add(pm);
    if (post > 4) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, Math.hypot(1.7, post - .6), 6), green);
      st.position.set(-1.1, (post - .6) / 2, -.2);
      st.rotation.z = -Math.atan2(1.7, post - .6);
      g.add(st);
    } // the stay beside a tall post
    const beam = new THREE.Mesh(new THREE.BoxGeometry(Wb, hb, .8), green);
    beam.position.set(0, post + hb / 2, -.2);
    g.add(beam);
    const by = post + hb,
      backs = [],
      back = (w, h, cx, cy, tilt = 0) => backs.push(new THREE.BoxGeometry(w, h, .02).rotateZ(tilt).translate(cx, cy, -.39)),
      panel = (w, h, cx, cy, tex, frame) => {
        back(w + .3, h + .3, cx, cy);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(w + .3, h + .3, .35), frame || white);
        fr.position.set(cx, cy, -.2);
        g.add(fr);
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        );
        m.position.set(cx, cy, .06);
        g.add(m);
      }; // (the face 8 cm proud of its frame and drawn in front of it: at 1.5 cm the two fought for the depth test far off and the frame flickered through)
    // the backs are painted green; two boards back to back (`paired`) have no backs and stand a panel's depth apart, or each one's frame would hide the other's face
    // the ball bounces off the board and its post (boardColliders): the board's whole width and height above the post, as a box at least .7 m deep so a fast ball cannot step through it
    const solid = (lx, lz, hw, hd, y0, y1, t) =>
      (C.boards || (C.boards = [])).push({
        x: x + Math.sin(a) * (paired ? .34 * k : 0) + k * (lx * Math.cos(a) + lz * Math.sin(a)),
        z: z + Math.cos(a) * (paired ? .34 * k : 0) + k * (-lx * Math.sin(a) + lz * Math.cos(a)),
        c: Math.cos(a),
        s: Math.sin(a),
        hw,
        hd,
        y0,
        y1,
        t
      });
    solid(0, -.2, (k * Wb) / 2, Math.max(.35, k * .45), y + k * post, y + k * (by + Hm + (field ? .9 : 1)), 400003);
    solid(0, -.2, k * .6, k * .6, y - 1, y + k * post, 400004);
    const place = () => {
      if (!paired && !field) g.add(new THREE.Mesh(mergeGeos(backs), green));
      const off = paired ? .34 * k : 0;
      g.scale.setScalar(k);
      g.position.set(x + Math.sin(a) * off, y, z + Math.cos(a) * off);
      g.rotation.y = a;
      g.traverse(o => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      grp.add(g);
    };
    if (field) {
      panel(Wb - .3, FIELD_H, 0, by + FIELD_H / 2, fieldTexture(), green);
      mastersTop(g, Wb, by + FIELD_H + .15);
      place();
      return;
    } // the whole field's board, by the 1st fairway
    const T = leaderTexture();
    panel(Wm, Hm, 0, by + Hm / 2, T.main);
    panel(ws, hs, -Wm / 2 - ws / 2 - .25, by + hs / 2, T.left);
    panel(ws, hs, Wm / 2 + ws / 2 + .25, by + hs / 2, T.right);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(Wm * .55, .9, .35), white);
    cap.position.set(0, by + Hm + .45, -.2);
    g.add(cap);
    back(Wm * .55, .9, 0, by + Hm + .45);
    const capT = new THREE.Mesh(
      new THREE.PlaneGeometry(Wm * .55, .9),
      new THREE.MeshLambertMaterial({ map: T.cap, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    capT.position.set(0, by + Hm + .45, .06);
    g.add(capT);
    for (const sx of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(Wm * .23, .25, .35), white);
      sh.position.set(sx * Wm * .36, by + Hm + .1, -.15);
      sh.rotation.z = sx * -.1;
      g.add(sh);
      back(Wm * .23, .25, sx * Wm * .36, by + Hm + .1, sx * -.1);
    } // the cap's shoulders
    place();
  }
}
/* ===== DRESSING ===== */
/* --- the Masters dressing (scene.dressing, Augusta): what stands on the course in tournament week. Green, to blend with the woods, is the rule there: "the
   scoreboards and the camera towers", the trash cans and the patrons' folding chairs are all green (GOLF.com). Only the hole in play and its surroundings get it,
   in a handful of merged or instanced meshes, and none of it moves.
     towers   the TV camera towers, OSM's 12 (man_made=tower): dark-green scaffolding, four legs with cross braces, a railed platform under a canopy and a camera
     boards   the on-course leader boards, OSM's (tourism=information with a direction): the main board's design at 0.62 scale, back to back where OSM gives two
     stands   grandstands (fan guides: behind the 7th green, behind the 12th tee, both sides of the 15th green): green steel tiers full of seated patrons
     ropes    gallery ropes on both sides of the hole, a few metres outside the fairway, and round the back of the green and the tee: green stakes every 4 m and a
              white rope (the colour of the ropes is not in any source found)
     patrons  standing behind the ropes, thickest round the green and the tee; at the green a row of them seated in green folding chairs
     cans     green trash cans by the tee --- */
const PATRON_SHIRT = [0xf2f2ee, 0x2f5d8a, 0x1f6a3e, 0xd9cfae, 0xe8a3b8, 0x9cc3e6, 0x3c3c40, 0xc94f45, 0xf2e2a0, 0x7aa36a, 0xffffff, 0x4b6fa8],
  PATRON_LEGS = [0xc8b78e, 0x2c3440, 0xd9d2c0, 0x6b7a8c, 0x2f2f33],
  PATRON_SKIN = [0xf1c9a5, 0xd9a77e, 0xb07a52, 0x7d5236, 0xf4d6bd];
function buildDressingANGC(C, grp) {
  const D = RDC.scene.dressing, I = C.inner, r = mulberry32(C.def.seed + 4040), at = p => { const q = C.loc(p[0], p[1]); return [q[0], -q[1]]; };
  const inView = (p, m) => p[0] > I.minX - m && p[0] < I.maxX + m && p[1] > I.minZ - m && p[1] < I.maxZ + m;
  const GRN = 0x23432c, parts = [], bx = (w, h, d, x, y, z, c, ry) => parts.push(lbx(w, h, d, x, y, z, c, 0, ry || 0, 0));
  const hole = C.def.rh, ln = hole.line.map(p => at(p));
  const clearAt = (x, z) =>
    !C.isOB(x, z) &&
    C.wl(x, z) < C.h(x, z) - .05 &&
    C.fieldAt(C.F.green, x, z) > 4 &&
    C.fieldAt(C.F.tee, x, z) > 2 &&
    C.fieldAt(C.F.sand, x, z) > 1 &&
    C.fieldAt(C.F.fair, x, z) > 2 &&
    !(C.treeHit && C.treeHit(x, groundY(x, z) + 1, z, false) >= 0);
  // what the pieces share. r is one seeded stream drawn on in this order (stands, ropes, the green's arc, patrons): keep the order, or the patrons move.
  // parts: the static pieces, merged into one mesh below; solid: what the ball bounces off (dressingColliders); seated, stand, chairs: where patrons go;
  // stakes: the rope's stakes and ['rope', a, b] segments between them
  const K = { C, grp, D, r, at, inView, GRN, parts, bx, hole, ln, clearAt, solid: [], seated: [], stakes: [], stand: [], chairs: [] };
  dressTowers(K);
  dressStands(K);
  dressRopes(K);
  const GAL = dressGallery(K);
  dressWalls(K);
  dressCans(K);
  if (parts.length) { const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true })); m.castShadow = true; m.receiveShadow = true; grp.add(m); }
  // the on-course leader boards
  for (const bd of D.boards || []) { const [x, z] = at(bd.at); if (!inView([x, z], 200)) continue; for (const f of bd.face) buildLeaderBoard(C, grp, bd.at, f, bd.k || .62, false, bd.post, bd.face.length > 1); }
  dressPatrons(K, GAL);
}
// the TV towers (D.towers): green scaffolding, a railed platform under a canopy, a camera on it
function dressTowers(K) {
  const { D, at, inView, GRN, parts, bx } = K;
  // the towers
  for (const t of D.towers || []) {
    const [x, z] = at(t); if (!inView([x, z], 220)) continue;
    const y = groundY(x, z), H = 9 + 3 * hash2(Math.round(t[0]), Math.round(t[1]), 3), s = 1.6, ry = hash2(Math.round(t[0]), 1, 7) * TAU, c = Math.cos(ry), sn = Math.sin(ry), P = (u, v) => [x + u * c - v * sn, z + u * sn + v * c];
    for (const [u, v] of [[-s, -s], [s, -s], [s, s], [-s, s]]) { const [px, pz] = P(u, v); bx(.14, H, .14, px, y + H / 2, pz, GRN, ry); }
    for (let h = 1.5; h < H - .5; h += 2.2)
      for (const [u, v, w, rr] of [
        [0, -s, 2 * s, 0],
        [0, s, 2 * s, 0],
        [-s, 0, 2 * s, Math.PI / 2],
        [s, 0, 2 * s, Math.PI / 2]
      ]) {
        const [px, pz] = P(u, v);
        bx(w, .1, .1, px, y + h, pz, GRN, ry + rr);
      }
    for (const [u, v, rr] of [
      [0, -s, 0],
      [0, s, 0],
      [-s, 0, Math.PI / 2],
      [s, 0, Math.PI / 2]
    ])
      for (let h = 1.5; h < H - 2.5; h += 2.2) {
        const [px, pz] = P(u, v);
        parts.push({
          g: new THREE.BoxGeometry(Math.hypot(2 * s, 2.2), .08, .08),
          c: GRN,
          m: new THREE.Matrix4().makeRotationFromEuler(_le.set(0, ry + rr, Math.atan2(2.2, 2 * s))).setPosition(px, y + h + 1.1, pz)
        });
      }
    bx(2 * s + .8, .2, 2 * s + .8, x, y + H, z, GRN, ry);                                                           // the platform
    for (const [u, v, w, rr] of [
      [0, -s - .4, 2 * s + .8, 0],
      [0, s + .4, 2 * s + .8, 0],
      [-s - .4, 0, 2 * s + .8, Math.PI / 2],
      [s + .4, 0, 2 * s + .8, Math.PI / 2]
    ]) {
      const [px, pz] = P(u, v);
      bx(w, .08, .08, px, y + H + 1.0, pz, GRN, ry + rr);
    }
    for (const [u, v] of [[-s - .4, -s - .4], [s + .4, -s - .4], [s + .4, s + .4], [-s - .4, s + .4]]) { const [px, pz] = P(u, v); bx(.08, 2.4, .08, px, y + H + 1.2, pz, GRN, ry); }
    bx(2 * s + 1.4, .14, 2 * s + 1.4, x, y + H + 2.45, z, 0x1d3a26, ry);                                                // the canopy
    const [cx, cz] = P(.4, 0); bx(.7, .45, .4, cx, y + H + .85, cz, 0x2a2c2e, ry); bx(.35, .9, .35, cx, y + H + .3, cz, 0x2a2c2e, ry);   // the camera on its tripod head
  }
}
// the grandstands (D.stands, only the hole in play's): green tiers, seated patrons in them, a collider each; and where the crowd is (C.crowdAt, for crowdLevel)
function dressStands(K) {
  const { C, D, r, at, GRN, bx, hole, seated, solid } = K;
  // the grandstands: green tiers, the front row low, rising away from the play
  C.crowdAt = []; // where the crowd is, for crowdLevel: [x, z, radius, weight] for the green, the tee and each stand
  for (const st of D.stands || []) {
    if (st.hole - 1 !== G.hole && !(st.also || []).includes(G.hole + 1)) continue;
    const h = RDS[COURSE.key].data.holes[st.hole - 1],
      L = h.line,
      end = st.at === 'tee' ? L[0] : L[L.length - 1],
      prev = st.at === 'tee' ? L[1] : L[L.length - 2];
    const [ex, ez] = at(end),
      [px, pz] = at(prev);
    let ux = ex - px,
      uz = ez - pz;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    let dx = ux,
      dz = uz;
    if (st.side === 'left') {
      dx = -uz;
      dz = ux;
    } else if (st.side === 'right') {
      dx = uz;
      dz = -ux;
    }
    if (st.at === 'tee' && st.side !== 'behind') {
      dx = -dx;
      dz = -dz;
    }
    const cx = ex + dx * st.off,
      cz = ez + dz * st.off,
      ry = Math.atan2(-dx, -dz),
      rows = st.rows || 8,
      W = st.w || 28,
      y0 = groundY(cx, cz); // the stand faces back toward the play (-d)
    for (let k = 0; k < rows; k++) {
      const rz = k * .85,
        ty = .35 + k * .45,
        ox = cx + dx * rz,
        oz = cz + dz * rz;
      bx(W, .1, .85, ox, y0 + ty, oz, 0x2c5a3a, ry);
      bx(W, .1, .35, ox - dx * .1, y0 + ty + .42, oz - dz * .1, 0x2f6a40, ry); // the tread and the seat plank
      bx(W, .45, .06, ox - dx * .42, y0 + ty - .2, oz - dz * .42, 0x1f3f2a, ry);
      for (let n = 0; n < W / .62; n++)
        if (r() < .82) {
          const u = -W / 2 + .3 + n * .62;
          seated.push([ox + Math.cos(ry) * u - dx * .05, y0 + ty + .47, oz - Math.sin(ry) * u - dz * .05, ry]);
        }
    }
    for (const sgn of [-1, 1])
      for (let k = 0; k <= rows; k += 2) {
        const ox = cx + dx * k * .85 + (Math.cos(ry) * sgn * W) / 2,
          oz = cz + dz * k * .85 - (Math.sin(ry) * sgn * W) / 2,
          hh = .35 + k * .45 + 1;
        bx(.16, hh, .16, ox, y0 + hh / 2, oz, GRN, ry);
      }
    const bk = rows * .85;
    bx(W, 1.2, .08, cx + dx * bk, y0 + .35 + rows * .45 + .6, cz + dz * bk, 0x1f3f2a, ry); // the back rail
    C.crowdAt.push([cx + (dx * bk) / 2, cz + (dz * bk) / 2, 60, 1.1]);
    solid.push({
      x: cx + (dx * bk) / 2,
      z: cz + (dz * bk) / 2,
      c: Math.cos(ry),
      s: Math.sin(ry),
      hw: W / 2 + .2,
      hd: bk / 2 + .4,
      y1: y0 + .35 + rows * .45 + 1.4,
      t: 400002
    });
  }
  {
    const ln0 = hole.line.map(p => at(p));
    C.crowdAt.push([ln0[ln0.length - 1][0], ln0[ln0.length - 1][1], 75, 1]);
    if (!(D.quiet || {})[G.hole + 1]) C.crowdAt.push([ln0[0][0], ln0[0][1], 45, .6]);
  } // (D.quiet: a tee with no fans round it, hole 13)   // the crowd round the green and the tee (crowdLevel); the stands add theirs below
}
// the ropes along both sides of the hole and round the back of the green, and the patrons standing and seated behind them
function dressRopes(K) {
  const { C, D, r, ln, clearAt, stakes, stand, chairs } = K;
  // the ropes and the patrons along them: both sides of the hole line, the first spot past the fairway's edge (+5 m), from 40 m out to the green
  let total = 0; const segs = []; for (let i = 1; i < ln.length; i++) { const l = Math.hypot(ln[i][0] - ln[i - 1][0], ln[i][1] - ln[i - 1][1]); segs.push([ln[i - 1], ln[i], l, total]); total += l; }
  const along = d => {
    for (const [a, b, l, t0] of segs)
      if (d <= t0 + l) {
        const f = (d - t0) / l;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
      }
    const [a, b, l] = segs[segs.length - 1];
    return [b[0], b[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (const sd of [-1, 1]) {
    let prev = null;
    // the rope's distance from the hole line at each stake: where the fairway's edge lets it stand, then evened out along the hole (the widest edge within 16 m, then averaged over 32 m),
    // so the rope runs in long straight-ish lines instead of following every wobble of the fairway's edge
    const dsA = [],
      offA = [];
    const quietD = (D.quiet || {})[G.hole + 1] || 0,
      tsd = ((D.teeSide || {})[G.hole + 1] || {})[sd < 0 ? 'left' : 'right'] || {}; // quietD: no rope or patron within this many m of the tee; teeSide: how thick (k) the crowd is by the tee on a side, and where its rope starts (from)
    for (let d = Math.max(tsd.from != null ? tsd.from : 40, quietD); d < total - 6; d += 4) {
      const [x0, z0, ux, uz] = along(d),
        nx = -uz * sd,
        nz = ux * sd;
      let oo = null;
      for (let o = 8; o < 60; o += 1.5) {
        const x = x0 + nx * o,
          z = z0 + nz * o;
        if (C.fieldAt(C.F.fair, x, z) > 5 && C.fieldAt(C.F.green, x, z) > 6) {
          oo = o;
          break;
        }
      }
      dsA.push(d);
      offA.push(oo);
    }
    const offS = offA.map((v, i) => {
      if (v == null) return null;
      let mx = v;
      for (let j = Math.max(0, i - 4); j <= Math.min(offA.length - 1, i + 4); j++) if (offA[j] != null && offA[j] > mx) mx = offA[j];
      return mx;
    });
    const offF = offS.map((v, i) => {
      if (v == null) return null;
      let sum = 0,
        n = 0;
      for (let j = Math.max(0, i - 4); j <= Math.min(offS.length - 1, i + 4); j++)
        if (offS[j] != null) {
          sum += offS[j];
          n++;
        }
      return sum / n;
    });
    for (let di = 0; di < dsA.length; di++) {
      const d = dsA[di],
        [x0, z0, ux, uz] = along(d),
        nx = -uz * sd,
        nz = ux * sd;
      let got = null;
      if (offF[di] != null) got = [x0 + nx * offF[di], z0 + nz * offF[di]];
      if (!got || !clearAt(got[0], got[1])) {
        prev = null;
        continue;
      }
      const sx = got[0],
        sz = got[1],
        y = groundY(sx, sz),
        st = [sx, y, sz];
      stakes.push(st);
      if (prev && Math.hypot(sx - prev[0], sz - prev[2]) < 7) stakes.push(['rope', prev, st]);
      prev = st;
      const nearG = total - d < 70,
        nearT = d < 90,
        dens = nearG ? 2.2 : nearT ? 1.4 * (tsd.k != null ? tsd.k : 1) : .55;
      for (let k = 0; k < dens * 2 + r(); k++) {
        const o2 = 1.3 + r() * (nearG ? 5 : 3.2),
          q = (r() - .5) * 3.6,
          x = sx + nx * o2 + ux * q,
          z = sz + nz * o2 + uz * q;
        if (clearAt(x, z)) stand.push([x, groundY(x, z), z, Math.atan2(-nx, -nz) + (r() - .5) * .9]);
      }
      if (nearG && r() < .55) {
        const o2 = .8,
          q = (r() - .5) * 3,
          x = sx + nx * o2 + ux * q,
          z = sz + nz * o2 + uz * q;
        if (clearAt(x, z)) chairs.push([x, groundY(x, z), z, Math.atan2(-nx, -nz)]);
      }
    }
  }
  // round the back of the green: an arc of rope 14 m past its edge, patrons packed behind it
  { const [gx, gz] = ln[ln.length - 1], [qx, qz] = ln[ln.length - 2], a0 = Math.atan2(gx - qx, gz - qz); let prev = null;
    for (let t = -1.9; t <= 1.9; t += .07) {
      const a = a0 + t;
      let got = null;
      for (let o = 10; o < 60; o += 1) {
        const x = gx + Math.sin(a) * o,
          z = gz + Math.cos(a) * o;
        if (C.fieldAt(C.F.green, x, z) > 10 && C.fieldAt(C.F.sand, x, z) > 2) {
          got = [x, z];
          break;
        }
      }
      if (!got || !clearAt(got[0], got[1])) {
        prev = null;
        continue;
      }
      const y = groundY(got[0], got[1]),
        st = [got[0], y, got[1]];
      stakes.push(st);
      if (prev && Math.hypot(got[0] - prev[0], got[1] - prev[2]) < 7) stakes.push(['rope', prev, st]);
      prev = st;
      for (let k = 0; k < 4; k++) {
        const o2 = 1.2 + r() * 6,
          x = got[0] + Math.sin(a) * o2 + (r() - .5) * 2,
          z = got[1] + Math.cos(a) * o2 + (r() - .5) * 2;
        if (clearAt(x, z)) stand.push([x, groundY(x, z), z, a + Math.PI + (r() - .5) * .6]);
      }
      if (r() < .5) {
        const x = got[0] + Math.sin(a) * .9,
          z = got[1] + Math.cos(a) * .9;
        if (clearAt(x, z)) chairs.push([x, groundY(x, z), z, a + Math.PI]);
      }
    } }
}
// the stakes and rope as two instanced meshes (W.gallery), so the gallery can move them (galleryPart)
function dressGallery(K) {
  const { grp, GRN, stakes } = K;
  // the stakes and the ropes between them: instanced (one draw call each), so the marshals can move a stretch back when a ball comes to rest in the
  // gallery (galleryPart); each stake is { x, y, z, ox, oz (where it was set), ri (its instance) }, each rope segment joins two of them
  const GAL = { pats: [], stakes: [], segs: [], moving: new Set(), parted: false, back: 0, dirty: new Map() }, sMap = new Map();
  for (const s0 of stakes) if (s0[0] !== 'rope') { const o = { x: s0[0], y: s0[1], z: s0[2], ox: s0[0], oz: s0[2], ri: GAL.stakes.length }; sMap.set(s0, o); GAL.stakes.push(o); }
  for (const s0 of stakes) if (s0[0] === 'rope' && sMap.has(s0[1]) && sMap.has(s0[2])) GAL.segs.push({ a: sMap.get(s0[1]), b: sMap.get(s0[2]), ri: GAL.segs.length });
  if (GAL.stakes.length) {
    GAL.stakeIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .95, .06).translate(0, .45, 0), lambert(GRN), GAL.stakes.length);
    GAL.ropeIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .035, .035), lambert(0xf4f4f0), Math.max(1, GAL.segs.length)); GAL.ropeIM.count = GAL.segs.length;
    for (const m of [GAL.stakeIM, GAL.ropeIM]) { m.castShadow = true; m.receiveShadow = true; grp.add(m); }
    for (const o of GAL.stakes) galStake(GAL, o); for (const g of GAL.segs) galSeg(GAL, g);
    GAL.stakeIM.instanceMatrix.needsUpdate = GAL.ropeIM.instanceMatrix.needsUpdate = true; GAL.dirty.clear();
  }
  W.gallery = GAL;
  return GAL;
}
// low stone walls round a tee (D.walls) and benches (D.benches), the hole in play's only
function dressWalls(K) {
  const { C, D, at, bx } = K;
  // low stone-and-mortar walls round a tee (hole 13's: behind it and along both sides, azaleas beyond) and a bench: courses of stone blocks over a dark mortar core
  for (const wl of D.walls || []) {
    if (wl.hole - 1 !== G.hole) continue;
    const P = wl.pts.map(at), t = wl.t || .5, H = wl.h || .55, nc = 3, STONE = [0x8f8c80, 0x9a968a, 0x7f7c72, 0xa39e90, 0x88857a], rw = mulberry32(C.def.seed + 1313);
    for (let i = 1; i < P.length; i++) {
      const [x0, z0] = P[i - 1],
        [x1, z1] = P[i],
        L = Math.hypot(x1 - x0, z1 - z0),
        ux = (x1 - x0) / L,
        uz = (z1 - z0) / L,
        ry = Math.atan2(-uz, ux);
      for (let k = 0; k < nc; k++) {
        let s0 = k % 2 ? .3 : 0;
        while (s0 < L) {
          const bl = Math.min(L - s0, .55 + rw() * .5),
            mid = s0 + bl / 2,
            x = x0 + ux * mid,
            z = z0 + uz * mid,
            gy = groundY(x, z) - .15,
            ch = (H + .15) / nc;
          if (bl > .12) bx(bl - .035, ch - .03, t, x, gy + ch * (k + .5), z, STONE[(rw() * STONE.length) | 0], ry);
          s0 += bl;
        }
      }
      for (let s0 = 0; s0 < L; s0 += 1.2) {
        const bl = Math.min(1.2, L - s0),
          mid = s0 + bl / 2,
          x = x0 + ux * mid,
          z = z0 + uz * mid;
        bx(bl, H + .15, t - .06, x, groundY(x, z) - .15 + (H + .15) / 2, z, 0x6e6b62, ry);
      } // (the mortar behind the blocks)
      for (let s0 = 0; s0 < L; s0 += 1.2) {
        const bl = Math.min(1.2, L - s0),
          mid = s0 + bl / 2,
          x = x0 + ux * mid,
          z = z0 + uz * mid;
        bx(bl - .03, .07, t + .08, x, groundY(x, z) + H - .035, z, 0x9d998c, ry);
      } // (the coping)
    }
  }
  for (const bn of D.benches || []) {
    if (bn.hole - 1 !== G.hole) continue;
    const [x, z] = at(bn.at), ry = bn.ang * Math.PI / 180, c = Math.cos(ry), sn = Math.sin(ry), y = groundY(x, z);
    bx(1.7, .06, .42, x, y + .45, z, 0xb9a98a, ry);
    for (const u of [-.7, .7]) bx(.08, .45, .38, x + c * u, y + .22, z - sn * u, 0x8c7f66, ry);
  }
}
function dressCans(K) {
  const { parts, ln, clearAt } = K;
  // green trash cans by the tee
  {
    const [tx, tz] = ln[0],
      [nx2, nz2] = ln[1],
      ul2 = Math.hypot(nx2 - tx, nz2 - tz) || 1,
      px2 = -(nz2 - tz) / ul2,
      pz2 = (nx2 - tx) / ul2;
    for (const sd of [-1, 1]) {
      const x = tx + px2 * sd * 12,
        z = tz + pz2 * sd * 12;
      if (clearAt(x, z)) {
        const y = groundY(x, z);
        parts.push({ g: new THREE.CylinderGeometry(.32, .3, .9, 10), c: 0x1f5a35, m: new THREE.Matrix4().makeTranslation(x, y + .45, z) });
      }
    }
  }
}
// the patrons, instanced; their colliders and the grandstands' (dressingColliders)
function dressPatrons(K, GAL) {
  const { C, grp, r, seated, solid, stand, chairs } = K;
  // the patrons: standing (legs, shirt, head, and a cap or a hat on some), seated (in stands and in the green folding chairs), as instanced parts
  const all = stand.map(p => [p, 0]).concat(chairs.map(p => [p, 1]), seated.map(p => [[p[0], p[1], p[2], p[3]], 2]));
  if (!all.length) return;
  const N = Math.min(all.length, 2600),
    mk = geo => {
      const m = new THREE.InstancedMesh(geo, lambert(0xffffff), N);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
      m.count = 0;
      m.castShadow = true;
      grp.add(m);
      return m;
    };
  const legs = mk(new THREE.BoxGeometry(.34, .82, .22).translate(0, .41, 0)),
    body = mk(new THREE.BoxGeometry(.44, .62, .26).translate(0, 1.13, 0)),
    head = mk(new THREE.SphereGeometry(.12, 7, 5).translate(0, 1.58, 0)),
    cap = mk(new THREE.CylinderGeometry(.13, .13, .08, 8).translate(0, 1.7, .02));
  const chairM = mk(new THREE.BoxGeometry(.5, .45, .48).translate(0, .22, 0)),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    V = new THREE.Vector3(),
    Sc = new THREE.Vector3(1, 1, 1),
    cc = new THREE.Color(),
    Y = new THREE.Vector3(0, 1, 0);
  let PI = null;   // the patron being put: its pieces (instance, index, height above its feet, height scale), so it can walk (galleryTick)
  const put = (im, x, y, z, ry, col, sy) => {
    if (im.count >= N) return;
    Q.setFromAxisAngle(Y, ry);
    M.compose(V.set(x, y, z), Q, Sc.set(1, sy || 1, 1));
    im.setMatrixAt(im.count, M);
    im.setColorAt(im.count, cc.setHex(col));
    if (PI) PI.inst.push([im, im.count, y - PI.y, sy || 1]);
    im.count++;
  };
  for (let i = 0; i < N; i++) {
    const [[x, y, z, ry], kind] = all[i], hs = .92 + r() * .14, sit = kind > 0, sh = PATRON_SHIRT[(r() * PATRON_SHIRT.length) | 0];
    PI = kind === 2 ? null : { kind, x, y, z, ry, ox: x, oz: z, ory: ry, inst: [], col: null }; if (PI) GAL.pats.push(PI);   // (in the grandstands they stay put)
    if (kind === 1) put(chairM, x, y, z, ry, 0x1f5a35);   // the Masters' own green folding chair
    const dy = sit ? -.4 : 0;
    put(legs, x, y + (sit ? .02 : 0), z, ry, PATRON_LEGS[(r() * PATRON_LEGS.length) | 0], sit ? .5 : hs);
    put(body, x, y + dy * hs + (hs - 1) * 1.1, z, ry, sh, 1);
    put(head, x, y + dy * hs + (hs - 1) * 1.5, z, ry, PATRON_SKIN[(r() * PATRON_SKIN.length) | 0], 1);
    if (r() < .55) put(cap, x, y + dy * hs + (hs - 1) * 1.5, z, ry, [0xf2f2ee, 0x1f5a35, 0x2f4f7a, 0xd9cfae][(r() * 4) | 0], 1);
  }
  for (const m of [legs, body, head, cap, chairM]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (!m.count) m.visible = false; }
  // the ball bounces off the patrons and the grandstands (the ropes it passes through): a body-sized box for each patron drawn, standing or seated
  let pk = 0;
  for (let i = 0; i < N; i++) {
    const [[x, y, z, ry], kind] = all[i];
    if (kind === 2) continue;
    const c = { x, z, c: Math.cos(ry), s: Math.sin(ry), hw: .27, hd: .2, y1: y + (kind ? 1.3 : 1.75), h1: kind ? 1.3 : 1.75, t: 400001 };
    solid.push(c);
    GAL.pats[pk++].col = c;
  }
  GAL.rehash = dressingColliders(C, solid);
}
function dressingColliders(C, solid) {
  if (!solid.length) return;
  C.colNames[400001] = 'You killed a guy!'; C.colNames[400002] = 'Off the grandstand!';
  const cell = 8, hash = new Map();
  const fill = () => {
    hash.clear();
    solid.forEach((c, i) => {
      const r = Math.hypot(c.hw, c.hd) + .5;
      for (let gx = Math.floor((c.x - r) / cell); gx <= Math.floor((c.x + r) / cell); gx++)
        for (let gz = Math.floor((c.z - r) / cell); gz <= Math.floor((c.z + r) / cell); gz++) {
          const k = gx * 73856 + gz;
          if (!hash.has(k)) hash.set(k, []);
          hash.get(k).push(i);
        }
    });
  };
  fill();
  const base = C.treeHit;
  C.treeHit = (x, y, z, noTrunk) => {
    const a = hash.get(Math.floor(x / cell) * 73856 + Math.floor(z / cell));
    if (a) for (const i of a) { const c = solid[i], dx = x - c.x, dz = z - c.z; if (y < c.y1 && Math.abs(dx * c.c - dz * c.s) < c.hw && Math.abs(dx * c.s + dz * c.c) < c.hd) { HIT.kind = 'box'; return c.t; } }
    return base ? base(x, y, z, noTrunk) : -1;
  };
  return fill;   // (galleryTick calls it again once patrons have moved)
}

/* ===== GALLERY ===== */
/* --- The gallery moves (Augusta's dressing). A ball that comes to rest among the patrons: the crowd parts round it, everyone within GAL_R steps back
   to the edge of a clear ring and turns to watch, and the stakes inside the ring are carried out to its edge, the rope with them, as the marshals do
   for a recovery shot (galleryPart, from finishShot). A patron the ball hits flinches, and those beside him step away from where it struck
   (galleryHit, from the flight's 'tree' event 400001), coming back a few seconds later. A parted crowd walks back to its places once the next shot is
   struck (galleryLeave, from impact). The patrons' collision boxes go with them, so the next shot plays from the cleared ground. --- */
const GAL_R = 4.6, GAL_WALK = 1.3, _gM = new THREE.Matrix4(), _gQ = new THREE.Quaternion(), _gV = new THREE.Vector3(), _gS = new THREE.Vector3(), _gY = new THREE.Vector3(0, 1, 0), _gE = new THREE.Euler();
function galDirty(GAL, im, i) { const d = GAL.dirty.get(im); if (d) { d[0] = Math.min(d[0], i); d[1] = Math.max(d[1], i); } else GAL.dirty.set(im, [i, i]); }
function galStake(GAL, o) { o.y = groundY(o.x, o.z); _gM.makeTranslation(o.x, o.y, o.z); GAL.stakeIM.setMatrixAt(o.ri, _gM); galDirty(GAL, GAL.stakeIM, o.ri); }
function galSeg(GAL, g) {
  const a = g.a, b = g.b, dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, l = Math.max(.01, Math.hypot(dx, dz));
  _gQ.setFromEuler(_gE.set(0, -Math.atan2(dz, dx), Math.atan2(dy, l))); _gM.compose(_gV.set((a.x + b.x) / 2, (a.y + b.y) / 2 + .85, (a.z + b.z) / 2), _gQ, _gS.set(Math.hypot(l, dy), 1, 1));
  GAL.ropeIM.setMatrixAt(g.ri, _gM); galDirty(GAL, GAL.ropeIM, g.ri);
}
// a patron drawn at (x, z) turned ry, bobbing by `bob` as he walks: every piece of him (and his chair) recomposed
function galPose(GAL, p, x, z, ry, bob) {
  const y = groundY(x, z) + bob; _gQ.setFromAxisAngle(_gY, ry);
  for (const [im, i, dy, sy] of p.inst) { _gM.compose(_gV.set(x, y + dy, z), _gQ, _gS.set(1, sy, 1)); im.setMatrixAt(i, _gM); galDirty(GAL, im, i); }
  p.x = x; p.z = z; p.ry = ry; p.y = y - bob;
}
// send someone (a patron or a stake) to (tx, tz) [turned try], starting after `wait` s, taking `dur` s
function galGo(GAL, o, tx, tz, tr, wait, dur) {
  const now = performance.now() / 1000; Object.assign(o, { fx: o.x, fz: o.z, fr: o.ry, tx, tz, tr: tr == null ? o.ry : tr, t0: now + (wait || 0), dur: dur || GAL_WALK }); GAL.moving.add(o);
}
const galDry = (x, z) => G.C && !G.C.isOB(x, z) && G.C.wl(x, z) < G.C.h(x, z) - .05;
// a spot a patron may step to: dry, in bounds, off the greens, tees and bunkers, and on the gallery side of the rope: farther from the hole's centre
// line than the nearest stretch of rope (as it was strung) is at that point, so nobody steps through the rope onto the course
const GAL_ROPE_NEAR = 25;
function galSpot(GAL, x, z) {
  const C = G.C; if (!galDry(x, z) || C.fieldAt(C.F.green, x, z) < 4 || C.fieldAt(C.F.tee, x, z) < 2 || C.fieldAt(C.F.sand, x, z) < 1 || C.fieldAt(C.F.fair, x, z) < 2) return false;
  let fx = 0, fz = 0, nd = GAL_ROPE_NEAR;   // (within GAL_ROPE_NEAR m of a rope a spot must be on its gallery side; a spot 7 m inside a rope was allowed when this was 6)
  for (const g of GAL.segs) {
    const ax = g.a.ox, az = g.a.oz, ux = g.b.ox - ax, uz = g.b.oz - az, l2 = ux * ux + uz * uz || 1e-6, u = clamp(((x - ax) * ux + (z - az) * uz) / l2, 0, 1), px = ax + ux * u, pz = az + uz * u, d = Math.hypot(x - px, z - pz);
    if (d < nd) { nd = d; fx = px; fz = pz; }
  }
  return nd >= GAL_ROPE_NEAR || polyQ(C.center, x, z, 600).d >= polyQ(C.center, fx, fz, 600).d + .3;
}
// out from (cx, cz) along (dx, dz) to distance k, or if that spot is not allowed, the nearest of a fan of directions either side of it (along the crowd)
function galAway(GAL, cx, cz, dx, dz, k) {
  for (const a of [0, .45, -.45, .9, -.9, 1.35, -1.35]) { const ca = Math.cos(a), sa = Math.sin(a), ux = dx * ca - dz * sa, uz = dx * sa + dz * ca, x = cx + ux * k, z = cz + uz * k; if (galSpot(GAL, x, z)) return [x, z]; }
  return null;
}
// out from (cx, cz) to at least R, never giving up: the fan along the crowd first (galAway), then every way round at growing distances, and if no allowed spot
// is that near (the rope, water, a green or the edge of the course in the way), straight out from the hole's line, away from the course, until clear
// (a patron left standing beside the ball looked wrong)
function galFar(GAL, cx, cz, dx, dz, R) {
  for (const k of [0, 2, 5]) { const to = galAway(GAL, cx, cz, dx, dz, R + k + .8 * Math.random()); if (to) return to; }
  const a0 = Math.atan2(dz, dx);
  for (const k of [0, 4, 9, 15, 24]) for (let j = 1; j < 24; j++) { const a = a0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * Math.PI / 12, x = cx + Math.cos(a) * (R + k), z = cz + Math.sin(a) * (R + k); if (galSpot(GAL, x, z)) return [x, z]; }
  const C = G.C, q = polyQ(C.center, cx, cz, 600), sg = q.d < 1e5 ? C.center.segs[q.seg] : null; let ox = dx, oz = dz;
  if (sg) { const px = sg.ax + (sg.bx - sg.ax) * q.u, pz = sg.az + (sg.bz - sg.az) * q.u; if (Math.hypot(cx - px, cz - pz) > .5) { ox = cx - px; oz = cz - pz; } }
  const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
  for (let t = R; t < R + 60; t += 1.5) { const x = cx + ox * t, z = cz + oz * t; if (galDry(x, z) && C.fieldAt(C.F.fair, x, z) > 2 && C.fieldAt(C.F.green, x, z) > 4) return [x, z]; }
  return null;
}
function galleryPart(bx, bz) {
  const GAL = W.gallery; if (!GAL || !GAL.pats.length) return;
  // "among the patrons": one within 1.5 m of the ball, or two within 3 m
  let n3 = 0, n15 = 0; for (const p of GAL.pats) { const d = Math.hypot(p.x - bx, p.z - bz); if (d < 3) n3++; if (d < 1.5) n15++; }
  if (!n15 && n3 < 2) return;
  GAL.parted = true; GAL.back = 0;
  for (const p of GAL.pats) {
    let dx = p.x - bx, dz = p.z - bz; const d = Math.hypot(dx, dz); if (d >= GAL_R) continue;
    if (d < .05) { const a = Math.random() * TAU; dx = Math.sin(a); dz = Math.cos(a); } else { dx /= d; dz /= d; }
    const to = galFar(GAL, bx, bz, dx, dz, GAL_R + .25 + .9 * (d / GAL_R) + .35 * Math.random()); if (!to) continue;
    galGo(GAL, p, to[0], to[1], Math.atan2(bx - to[0], bz - to[1]), .15 + .55 * Math.random(), GAL_WALK + .4 * Math.random());   // (they turn to watch the shot)
  }
  for (const o of GAL.stakes) {
    let dx = o.x - bx, dz = o.z - bz; const d = Math.hypot(dx, dz); if (d >= GAL_R + .4) continue;
    if (d < .05) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    const tx = bx + dx * (GAL_R + .4), tz = bz + dz * (GAL_R + .4); if (galDry(tx, tz)) galGo(GAL, o, tx, tz, null, .3, 1.1);
  }
}
// the clear ground round a player (Augusta): nobody within GAL_CLEAR (20 yd) of the ball, and nobody in the strips GAL_HALF either side of the default aim
// (GAL_LINE long) and of the line to the hole (all the way to it, and a little past). Called once the aim is set (hole start, after each shot): a patron whose
// place is in that ground steps out of it (turning to watch), those who stepped aside for an earlier shot and whose places are clear go back.
// GAL.clr keeps it, so a crowd walking home (galleryHome) never walks back into it.
const GAL_LINE = 55, GAL_HALF = 2.4, GAL_CLEAR = 18.3;
function galTarget(GAL, p) {
  const c = GAL.clr; if (!c) return [p.ox, p.oz, p.ory];
  const bx = c.bx, bz = c.bz; let x = p.ox, z = p.oz, moved = false;
  const d = Math.hypot(x - bx, z - bz);
  if (d < GAL_CLEAR) {   // out along the way it lies from the ball, to the edge of the ring
    const dx = d < .05 ? 1 : (x - bx) / d, dz = d < .05 ? 0 : (z - bz) / d, to = galFar(GAL, bx, bz, dx, dz, GAL_CLEAR + .5 + 1.2 * Math.random());
    if (to) { x = to[0]; z = to[1]; moved = true; }
  }
  for (const [ux, uz, len] of c.lines) {
    const hx = x - bx, hz = z - bz, t = hx * ux + hz * uz, s = hx * -uz + hz * ux;
    if (t <= 1 || t >= len || Math.abs(s) >= GAL_HALF) continue;
    const sg = Math.abs(s) < .15 ? (Math.random() < .5 ? -1 : 1) : Math.sign(s); let to = null;
    for (const [side, extra] of [[sg, 0], [-sg, 0], [sg, 1.2], [-sg, 1.2], [sg, 2.6], [-sg, 2.6], [sg, 5], [-sg, 5], [sg, 9], [-sg, 9]]) {
      const w = Math.max(GAL_HALF + .5 + extra + .8 * Math.random(), t < GAL_CLEAR + .5 ? Math.sqrt((GAL_CLEAR + .5) ** 2 - t * t) : 0), qx = bx + ux * t - uz * w * side, qz = bz + uz * t + ux * w * side;
      if (galSpot(GAL, qx, qz)) { to = [qx, qz]; break; }
    }
    if (to) { x = to[0]; z = to[1]; moved = true; }
  }
  return moved ? [x, z, Math.atan2(bx - x, bz - z)] : [p.ox, p.oz, p.ory];
}
function galleryClear() {
  const GAL = W.gallery; if (!GAL || !GAL.pats.length || !G.ball || G.pg) return;
  const bx = G.ball.x, bz = G.ball.z, lines = [[Math.sin(G.yaw), -Math.cos(G.yaw), GAL_LINE]], C = G.C;
  if (C && C.cup) { const dx = C.cup.x - bx, dz = C.cup.z - bz, d = Math.hypot(dx, dz); if (d > 1) lines.push([dx / d, dz / d, d + 8]); }
  GAL.clr = { bx, bz, lines }; GAL.parted = false;
  for (const p of GAL.pats) {
    const [tx, tz, tr] = galTarget(GAL, p);
    if (Math.abs(p.x - tx) > .05 || Math.abs(p.z - tz) > .05) galGo(GAL, p, tx, tz, tr, .1 + .6 * Math.random(), GAL_WALK + .5 + .5 * Math.random());
  }
}
function galleryHit(hx, hz) {
  const GAL = W.gallery; if (!GAL || !GAL.pats.length) return;
  for (const p of GAL.pats) {
    let dx = p.x - hx, dz = p.z - hz; const d = Math.hypot(dx, dz); if (d > 2.6) continue;
    if (d < .05) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    const to = galAway(GAL, p.x, p.z, dx, dz, 1 + .7 * Math.random() + (d < .6 ? .5 : 0)); if (!to) continue;
    galGo(GAL, p, to[0], to[1], Math.atan2(hx - to[0], hz - to[1]), d < .6 ? 0 : .1 + .25 * Math.random(), .7 + .3 * Math.random());   // (quick: a flinch, not a stroll)
  }
  if (!GAL.parted) GAL.back = performance.now() / 1000 + 5;   // they drift back in a few seconds
}
// everyone who has moved walks back to where they stood
function galleryHome() {
  const GAL = W.gallery; if (!GAL) return; GAL.parted = false; GAL.back = 0;
  for (const p of GAL.pats) {
    const [tx, tz, tr] = galTarget(GAL, p);   // (home, unless the clear ground round the ball still covers it)
    if (p.x !== tx || p.z !== tz || p.ry !== tr) galGo(GAL, p, tx, tz, tr, .2 + .8 * Math.random(), GAL_WALK + .5 * Math.random());
  }
  for (const o of GAL.stakes) if (o.x !== o.ox || o.z !== o.oz) galGo(GAL, o, o.ox, o.oz, null, .6, 1.2);
}
// the swing: the crowd's colliders are where the patrons are drawn now (a walk still under way finishes at once), and a parted crowd goes home behind the ball
function galleryLeave() {
  const GAL = W.gallery; if (!GAL) return;
  if (GAL.moving.size) galleryTick(1e9, true);
  if (GAL.parted) { GAL.parted = false; GAL.back = performance.now() / 1000 + 2.5; }
}
function galleryTick(nowMs, snap) {   // snap: every walk under way ends where it is going, now
  const GAL = W.gallery; if (!GAL) return;
  const now = nowMs / 1000;
  if (!snap && GAL.back && now >= GAL.back) galleryHome();
  if (!GAL.moving.size) return;
  const ropes = new Set();
  for (const o of [...GAL.moving]) {
    const u = clamp((now - o.t0) / o.dur, 0, 1); if (u <= 0) continue;
    const e = smooth(0, 1, u), x = o.fx + (o.tx - o.fx) * e, z = o.fz + (o.tz - o.fz) * e;
    if (o.inst) {
      let dr = o.tr - o.fr; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      galPose(GAL, o, x, z, o.fr + dr * smooth(0, .45, u), u < 1 ? .035 * Math.abs(Math.sin(u * Math.PI * 5)) : 0);   // (they turn first, and bob as they walk)
      const c = o.col; if (c) { c.x = x; c.z = z; c.c = Math.cos(o.ry); c.s = Math.sin(o.ry); c.y1 = o.y + c.h1; }
    } else { o.x = x; o.z = z; galStake(GAL, o); ropes.add(o); }
    if (u >= 1) GAL.moving.delete(o);
  }
  if (ropes.size) for (const g of GAL.segs) if (ropes.has(g.a) || ropes.has(g.b)) galSeg(GAL, g);
  for (const [im, [a, b]] of GAL.dirty) { const at = im.instanceMatrix; at.updateRange.offset = a * 16; at.updateRange.count = (b - a + 1) * 16; at.needsUpdate = true; }   // (only the stretch that moved goes to the GPU)
  GAL.dirty.clear();
  if (!GAL.moving.size && GAL.rehash) GAL.rehash();   // everyone has arrived: the collision grid follows them
}
/* ===== FIELD ===== */
/* --- the scoreboards' real field (Augusta): each player's best posted round on the course, one per player, from the world board (Board.gh); the hole by
   hole scores of that round from the player's own year file (rounds/<id>/<year>.json on raw.githubusercontent, the same as the stats), fetched once and kept
   in localStorage FIELD_KEY with the rows, so the boards still show them offline. A round with no per-hole data (filed before it existed) shows its total.
   Boards already built redraw when the data comes in (LB_LIVE: their draw functions, emptied when a hole is built). --- */
const FIELD_KEY = 'ssg-augfield', LB_LIVE = [];
let FIELD_C = null, fieldBusy = false, fieldAgain = false; const fieldTried = new Set();
function fieldCache() { if (!FIELD_C) { const c = lsGet(FIELD_KEY, null); FIELD_C = c && typeof c === 'object' && c.hs ? c : { hs: {}, rows: {} }; } return FIELD_C; }
function fieldRounds(key) {
  const c = fieldCache(), g = Board.gh[key], n = COURSES[key] ? COURSES[key].pars.length : 18;
  let rows = c.rows[key] || [];
  if (Array.isArray(g) && g.length) {
    const best = {};
    for (const r of sortRounds(g)) {
      const id = r.pid || r.name;
      if (!best[id]) best[id] = { name: r.name, pid: r.pid, toPar: r.toPar, strokes: r.strokes, at: r.at, n: 0 };
      best[id].n++;
    }
    rows = Object.values(best);
    c.rows[key] = rows;
  }
  return rows.map(r => {
    const hs = c.hs[r.pid + '|' + r.at];
    return {
      nm: String(r.name).toUpperCase().slice(0, 11),
      pid: r.pid,
      toPar: r.toPar,
      strokes: r.strokes,
      at: r.at,
      n: r.n || 1,
      sc: Array.isArray(hs) && hs.length === n ? hs : null
    };
  });
}
function fieldRedraw() { for (const f of LB_LIVE) try { f(); } catch (e) { } }
async function fieldLoad(key) {
  if (fieldBusy) { fieldAgain = true; return; } fieldBusy = true; fieldAgain = false;
  try {
    await loadWorld(false, key); const c = fieldCache();
    for (const r of fieldRounds(key)) {
      const k = r.pid + '|' + r.at; if (r.sc || !r.pid || fieldTried.has(k)) continue; fieldTried.add(k);
      try {
        const res = await fetch(`https://raw.githubusercontent.com/${GH_REPO}/main/rounds/${encodeURIComponent(r.pid)}/${new Date(r.at).getUTCFullYear()}.json`, { cache: 'no-store' }); if (!res.ok) continue;
        const a = await res.json(), m = Array.isArray(a) && a.find(x => x && x.course === key && x.at === r.at && Array.isArray(x.hs));
        if (m && m.hs.every(h => Array.isArray(h) && Number.isFinite(+h[0]))) { c.hs[k] = m.hs.map(h => +h[0]); }
      } catch (e) { }
    }
    lsSet(FIELD_KEY, c); fieldRedraw();
  } catch (e) { } finally { fieldBusy = false; if (fieldAgain) fieldLoad(key); }
}
// the leader board's faces (canvas textures): the main board's HOLE and PAR rows and ten player rows, the scores the Masters way, over and under par through each
// hole (red under par, green level, black over; the photograph shows the same), names in dark capitals; the THRU panel; a blank panel; the LEADERS cap
function leaderTexture() {
  const pars = COURSE.pars, n = pars.length, mk = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'); x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, w, h); return [cv, x]; };
  const tex = cv => { const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t; }, col = tp => tp < 0 ? '#c3202a' : tp === 0 ? '#1f7a3a' : '#1b1b1b';
  const CW = 1536, CH = 768, [cv, x] = mk(CW, CH), pc = 64, c0 = 394, cw = (CW - c0 - 14) / n, rh = CH / 12, mainT = tex(cv);
  // the main panel: the ten best players by their best round here (fieldRounds), ranked, the running score through each hole; the THRU panel is the golfer's own round
  const drawMain = () => {
  const rows = sortRounds(fieldRounds(COURSE.key)).slice(0, 10);
  x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, CW, CH);
  x.strokeStyle = '#a9b7c4'; x.lineWidth = 2;
  x.lineWidth = 3; for (let r = 0; r <= 12; r++) { x.beginPath(); x.moveTo(10, r * rh + 1); x.lineTo(CW - 10, r * rh + 1); x.stroke(); }
  for (let h = 0; h <= n; h++) { x.beginPath(); x.moveTo(c0 + h * cw, 0); x.lineTo(c0 + h * cw, CH); x.stroke(); }
  for (const lx0 of [10, pc]) { x.beginPath(); x.moveTo(lx0, 0); x.lineTo(lx0, CH); x.stroke(); }
  x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#1b1b1b'; x.font = '700 50px Arial, sans-serif';
  x.fillText('HOLE', (pc + c0) / 2, rh / 2); x.fillText('PAR', (pc + c0) / 2, rh * 1.5);
  x.font = '700 22px Arial, sans-serif'; [...'PRIOR'].forEach((ch, i) => x.fillText(ch, (10 + pc) / 2, 16 + i * 24)); x.font = '700 50px Arial, sans-serif';
  for (let h = 0; h < n; h++) { x.fillText(String(h + 1), c0 + (h + .5) * cw, rh / 2, cw * .9); x.fillText(String(pars[h]), c0 + (h + .5) * cw, rh * 1.5); }   // (a two-digit hole number squeezed to its cell)
  rows.forEach((rw, k) => {
    const yy = rh * (2.5 + k); let tp = 0;
    x.fillStyle = '#1b1b1b'; x.font = '700 46px Arial, sans-serif'; x.fillText(rw.nm, (pc + c0) / 2, yy, c0 - pc - 16); x.font = '700 50px Arial, sans-serif'; x.fillStyle = col(0); x.fillText('0', (10 + pc) / 2, yy);
    if (!rw.sc) { x.fillStyle = col(rw.toPar); x.fillText(String(Math.abs(rw.toPar)), c0 + (n - .5) * cw, yy); return; }   // (no per-hole data: the total under the last hole)
    for (let h = 0; h < n; h++) { tp += rw.sc[h] - pars[h]; x.fillStyle = col(tp); x.fillText(String(Math.abs(tp)), c0 + (h + .5) * cw, yy); }
  });
  mainT.needsUpdate = true;
  };
  drawMain(); LB_LIVE.push(drawMain);
  let lastTp = null, thru = 0, tp0 = 0;
  (G.scores || []).forEach((st, h) => { if (st == null) return; tp0 += st - pars[h]; thru = h + 1; }); if (thru) lastTp = tp0;
  const [lc, lx] = mk(256, 236); lx.strokeStyle = '#a9b7c4'; lx.lineWidth = 2; for (let r = 1; r < 5; r++) { lx.beginPath(); lx.moveTo(6, r * 39 + 1); lx.lineTo(250, r * 39 + 1); lx.stroke(); }
  lx.fillStyle = '#1b1b1b'; lx.textBaseline = 'middle'; lx.textAlign = 'center'; lx.font = '700 28px Arial, sans-serif'; lx.fillText('THRU ' + thru, 128, 20);
  if (lastTp != null) {
    lx.textAlign = 'left';
    lx.font = '700 22px Arial, sans-serif';
    lx.fillText(playerName().toUpperCase().slice(0, 12), 12, 59);
    lx.textAlign = 'center';
    lx.fillStyle = col(lastTp);
    lx.fillText(String(Math.abs(lastTp)), 228, 59);
  }
  const [rc] = mk(256, 236);
  const [cc, cx2] = mk(512, 84); cx2.fillStyle = '#1b1b1b'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle'; cx2.font = '700 52px Georgia, serif'; cx2.fillText('LEADERS', 256, 46);
  return { main: mainT, left: tex(lc), right: tex(rc), cap: tex(cc) };
}
// the board by the 1st fairway (scene.leaderboard.field), after a photograph of it: a green face with two groups of white cards, a player to each block (name,
// the day of the round in red, the front nine's row over the back nine's), in alphabetical order, a list at the right of how many rounds each has posted
// here, a white arched MASTERS top and a row of national flags. The players are the real ones: each one's best round here (fieldRounds). Below the cards,
// each name under the score of that round (GOLF.com: finishers under the score they shot; the photograph does not reach that far down)
const FIELD_H = 8;
function fieldTexture() {
  const pars = COURSE.pars, n = pars.length, par = pars.reduce((s, p) => s + p, 0), W2 = 2048, H2 = 940, cv = document.createElement('canvas'), x = cv.getContext('2d');
  cv.width = W2; cv.height = H2; const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
  const col = tp => tp < 0 ? '#c3202a' : tp === 0 ? '#1f7a3a' : '#1b1b1b', line = (a, b, c, d) => { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const draw = () => {
  x.fillStyle = '#2f6b47'; x.fillRect(0, 0, W2, H2); x.textBaseline = 'middle';
  const all = fieldRounds(COURSE.key).sort((a, b) => a.nm.localeCompare(b.nm)), COLS = 10, per = Math.max(4, Math.ceil(all.length / COLS)), cw = 180, y0 = 14, head = 70, bh = (620 - y0 - head) / per, cell = (cw - 8) / 9;
  x.strokeStyle = '#a9b7c4'; x.lineWidth = 1.5; x.textAlign = 'center';
  for (let c = 0; c < COLS; c++) {
    const cx = 14 + c * (cw + 4) + (c >= 5 ? 40 : 0);
    x.fillStyle = '#fbfbf8'; x.fillRect(cx, y0, cw, head - 6); x.fillRect(cx, y0 + head, cw, bh * per);
    x.font = '700 13px Arial, sans-serif';
    for (let k = 0; k < 2; k++)
      for (let h = 0; h < 9; h++) {
        const hx = cx + 4 + (h + .5) * cell,
          hy = y0 + 9 + k * 31;
        x.fillStyle = '#1b1b1b';
        x.fillText(String(k * 9 + h + 1), hx, hy, cell - 2);
        x.fillStyle = '#c3202a';
        x.fillText(String(pars[k * 9 + h]), hx, hy + 15);
      }
    for (let i = 0; i < per; i++) {
      const p = all[c * per + i], yy = y0 + head + i * bh, r1 = yy + 46, rh = (bh - 52) / 2; let tp = 0;
      line(cx, yy, cx + cw, yy); line(cx, r1, cx + cw, r1); line(cx, r1 + rh, cx + cw, r1 + rh); line(cx, r1 + 2 * rh, cx + cw, r1 + 2 * rh);
      for (let h = 0; h <= 9; h++) line(cx + 4 + h * cell, r1, cx + 4 + h * cell, r1 + 2 * rh);
      if (!p) continue;
      x.textAlign = 'left'; x.fillStyle = '#1b1b1b'; x.font = '700 20px Arial, sans-serif'; x.fillText(p.nm, cx + 5, yy + 14, cw - 10);
      x.textAlign = 'right'; x.fillStyle = '#c3202a'; x.font = '15px Arial, sans-serif'; x.fillText(new Date(p.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase(), cx + cw - 5, yy + 33); x.textAlign = 'center';
      x.font = '700 21px Arial, sans-serif';
      if (!p.sc) { x.fillStyle = col(p.toPar); x.fillText(String(Math.abs(p.toPar)), cx + 4 + 8.5 * cell, r1 + 1.5 * rh); continue; }   // (no per-hole data: the total under the 18th)
      for (let h = 0; h < n; h++) { tp += p.sc[h] - pars[h]; x.fillStyle = col(tp); x.fillText(String(Math.abs(tp)), cx + 4 + (h % 9 + .5) * cell, r1 + ((h / 9 | 0) + .5) * rh); }
    }
  }
  // the rounds each player has posted here
  const px = 14 + COLS * (cw + 4) + 44, pw = W2 - px - 8;
  x.fillStyle = '#fbfbf8'; x.fillRect(px, y0, pw, 620 - y0); x.fillStyle = '#1b1b1b'; x.font = '700 13px Arial, sans-serif'; x.fillText('ROUNDS', px + pw / 2, y0 + 14); x.fillText('POSTED', px + pw / 2, y0 + 31);
  all
    .slice()
    .sort((a, b) => b.n - a.n || a.nm.localeCompare(b.nm))
    .slice(0, 13)
    .forEach((p, i) => {
      const yy = y0 + 58 + i * 42;
      line(px, yy - 16, px + pw, yy - 16);
      x.textAlign = 'left';
      x.fillStyle = '#1b1b1b';
      x.font = '700 15px Arial, sans-serif';
      x.fillText(p.nm, px + 5, yy - 5, pw - 10);
      x.textAlign = 'right';
      x.fillStyle = '#c3202a';
      x.font = '700 15px Arial, sans-serif';
      x.fillText(String(p.n), px + pw - 5, yy + 13);
    });
  x.textAlign = 'center';
  // every player under the score of that best round
  const lo = Math.min(par - 6, ...all.map(p => p.strokes)), cols = 12, sw = (W2 - 28) / cols, top = 640;
  x.fillStyle = '#fbfbf8'; x.fillRect(14, top, W2 - 28, H2 - top - 14);
  for (let c = 0; c < cols; c++) {
    const t = lo + c, here = all.filter(p => c === cols - 1 ? p.strokes >= t : p.strokes === t), cx = 14 + (c + .5) * sw;
    x.fillStyle = col(t - par); x.font = '700 38px Arial, sans-serif'; x.fillText(String(t) + (c === cols - 1 ? '+' : ''), cx, top + 32);
    x.fillStyle = '#1b1b1b'; x.font = '700 22px Arial, sans-serif'; here.slice(0, 9).forEach((p, i) => x.fillText(p.nm, cx, top + 72 + i * 25, sw - 10));
    if (c) line(14 + c * sw, top + 4, 14 + c * sw, H2 - 18);
  }
  tex.needsUpdate = true;
  };
  draw(); LB_LIVE.push(draw); return tex;
}
// the main board's top, from the same photograph: a white arch lettered MASTERS and, along it, 18 national flags on black poles with gold knobs (w: the board's
// width, y: the top of its face). The flags are one atlas and one mesh, the poles and knobs another
const FLAG_N = 18;
function flagAtlas() {
  const cv = document.createElement('canvas'), x = cv.getContext('2d'), W = 120, H = 80; cv.width = W * 6; cv.height = H * 3;
  const R = '#c8202f', B = '#17357a', G = '#157a45', Y = '#f4c430', K = '#16161a', P = '#f7f7f4';
  const box = (c, a, b, w, h) => {
      x.fillStyle = c;
      x.fillRect(a, b, w, h);
    },
    v = (...c) => c.forEach((k, i) => box(k, (i * W) / c.length, 0, W / c.length + 1, H)),
    hz = (...c) => c.forEach((k, i) => box(k, 0, (i * H) / c.length, W, H / c.length + 1));
  const disc = (c, a, b, r) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); };
  const nordic = (bg, c1, c2) => { box(bg, 0, 0, W, H); box(c1, 32, 0, 20, H); box(c1, 0, 30, W, 20); if (c2) { box(c2, 37, 0, 10, H); box(c2, 0, 35, W, 10); } };
  const jack = (w, h) => {
    box(B, 0, 0, w, h);
    x.save();
    x.beginPath();
    x.rect(0, 0, w, h);
    x.clip();
    for (const [c, t] of [
      [P, h * .22],
      [R, h * .08]
    ]) {
      x.strokeStyle = c;
      x.lineWidth = t;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(w, h);
      x.moveTo(w, 0);
      x.lineTo(0, h);
      x.stroke();
    }
    box(P, w * .4, 0, w * .2, h);
    box(P, 0, h * .34, w, h * .32);
    box(R, w * .44, 0, w * .12, h);
    box(R, 0, h * .4, w, h * .2);
    x.restore();
  };
  [
    () => {
      for (let i = 0; i < 13; i++) box(i % 2 ? P : R, 0, (i * H) / 13, W, H / 13 + 1);
      box(B, 0, 0, 52, (H * 7) / 13);
      for (let i = 0; i < 20; i++) disc(P, 6 + (i % 5) * 10, 6 + ((i / 5) | 0) * 10, 2);
    }, // USA
    () => {
      box(B, 0, 0, W, H);
      jack(60, 40);
      for (const [a, b] of [
        [30, 62],
        [90, 16],
        [78, 36],
        [104, 32],
        [90, 64]
      ])
        disc(P, a, b, 4);
    }, // Australia
    () => hz(R, P, R),
    () => v(K, Y, R), // Austria, Belgium
    () => {
      v(R, P, P, R);
      disc(R, 60, 40, 15);
    }, // Canada
    () => {
      hz(P, R);
      box(B, 0, 0, 40, 40);
      disc(P, 20, 20, 8);
    }, // Chile
    () => {
      box(R, 0, 0, W, H);
      disc(Y, 24, 22, 11);
      for (const [a, b] of [
        [44, 10],
        [52, 22],
        [52, 36],
        [44, 46]
      ])
        disc(Y, a, b, 3);
    }, // China
    () => nordic(R, P), // Denmark
    () => {
      box('#68bfe5', 0, 0, W, H);
      jack(60, 40);
      box(P, 76, 28, 26, 32);
      box(R, 86, 28, 6, 32);
    }, // Fiji
    () => hz(K, R, Y),
    () => v(G, P, '#ff8a2a'),
    () => v(G, P, R), // Germany, Ireland, Italy
    () => {
      box(P, 0, 0, W, H);
      disc(R, 60, 40, 23);
    }, // Japan
    () => {
      v(G, P, R);
      disc('#8a6a30', 60, 40, 9);
    }, // Mexico
    () => nordic(R, P, B), // Norway
    () => {
      hz(R, B);
      const w = (c, t) => {
        x.strokeStyle = c;
        x.lineWidth = t;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(54, 40);
        x.lineTo(0, 80);
        x.moveTo(54, 40);
        x.lineTo(W, 40);
        x.stroke();
      };
      w(P, 34);
      w(G, 22);
      x.fillStyle = K;
      x.beginPath();
      x.moveTo(0, 16);
      x.lineTo(32, 40);
      x.lineTo(0, 64);
      x.fill();
    }, // South Africa
    () => {
      hz(R, Y, Y, R);
      box(R, 28, 30, 12, 20);
    }, // Spain
    () => jack(W, H) // Britain
  ].forEach((f, i) => {
    x.save();
    x.translate((i % 6) * W, ((i / 6) | 0) * H);
    x.beginPath();
    x.rect(0, 0, W, H);
    x.clip();
    f();
    x.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; return t;
}
function mastersTop(g, w, y) {
  const lo = .8, hi = 2.4, arch = u => lo + (hi - lo) * Math.cos(u * Math.PI / 2) ** .8;   // the top edge's height, u -1..1 across
  const cv = document.createElement('canvas'), x = cv.getContext('2d'), CW = 2048, CH = Math.round(CW * hi / w); cv.width = CW; cv.height = CH;
  x.beginPath(); x.moveTo(0, CH); for (let i = 0; i <= 64; i++) x.lineTo(i / 64 * CW, CH - arch(Math.min(1, Math.abs(i / 32 - 1))) / hi * CH); x.lineTo(CW, CH); x.closePath();
  x.fillStyle = '#fbfbf8'; x.fill(); x.strokeStyle = '#24573a'; x.lineWidth = 16; x.stroke();
  x.fillStyle = '#2c7048'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = '700 215px Oswald, "Arial Narrow", Arial, sans-serif'; x.fillText('MASTERS', CW / 2, CH - 34, CW * .5);
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
  for (const back of [false, true]) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, hi),
      new THREE.MeshLambertMaterial(back ? { map: tex, color: 0x2a5038, alphaTest: .5 } : { map: tex, alphaTest: .5 })
    );
    m.position.set(0, y + hi / 2, back ? -.4 : .06);
    if (back) m.rotation.y = Math.PI;
    g.add(m);
  }
  const poles = [], flags = [], FW = 1.35, FH = .95;
  for (let i = 0; i < FLAG_N; i++) {
    const u = (i + .5) / FLAG_N * 2 - 1, px = u * w / 2 * .96, foot = y + arch(u) - .15, top = foot + 2.7;
    poles.push(
      { g: new THREE.CylinderGeometry(.035, .035, 2.7, 6), c: 0x17181a, m: new THREE.Matrix4().makeTranslation(px, foot + 1.35, -.2) },
      { g: new THREE.SphereGeometry(.08, 8, 6), c: 0xd8b24a, m: new THREE.Matrix4().makeTranslation(px, top + .05, -.2) }
    );
    const f = new THREE.PlaneGeometry(FW, FH, 6, 1), p = f.attributes.position, uv = f.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const t = p.getX(k) / FW + .5;
      p.setXYZ(k, px + t * FW * .92, top - FH / 2 + p.getY(k) - t * t * .55, -.2 + Math.sin(t * 7 + i) * .13 * t);
      uv.setXY(k, ((i % 6) + uv.getX(k)) / 6, (2 - ((i / 6) | 0) + uv.getY(k)) / 3);
    }
    f.computeVertexNormals(); flags.push(f);
  }
  g.add(new THREE.Mesh(mergeParts(poles), new THREE.MeshLambertMaterial({ vertexColors: true })));
  g.add(new THREE.Mesh(mergeGeos(flags), new THREE.MeshLambertMaterial({ map: flagAtlas(), side: THREE.DoubleSide })));
}

/* ===== CROWD ===== */
/* ---------- the crowd (courses with scene.crowd: Augusta) ----------
   Synthesised, no recordings (the music is made the same way); every sound is built by a function that takes the audio context, an output node
   and a start time, so the same code renders into an OfflineAudioContext to be checked or listened to. What a hole's crowd is, and where it stands, comes from the dressing
   (C.crowdAt: the green, the tee, the grandstands, each with a radius).
     murmur   a low bed of voices that swells near the green, the tee and the stands and fades down the fairway
     polite   the Masters' own applause: claps ramping up and away, a soft "ooh" under them
     roar     a swell of voices with dense clapping and a few whoops
     gasp     the sharp intake of breath and a few "oh!"s: the ball hits a patron, or a putt under 6 ft is missed
     groan    a sympathetic "ohhh": the ball goes in the water by the crowd, or a makeable putt (under 26 ft) lips out or stops within a foot of the hole
     far      a muffled roar from another hole (the back nine mostly: Augusta's roars carry), now and then
   A great moment (a hole-out from off the green, a birdie or better, a putt of 20 ft or more, an approach inside 8 ft) is cheered with polite applause or a roar, the dice
   rolled each time (CROWD.roarP). Nothing is stored or sent. */
const CROWD = { roarP: .5, vol: 2.5, murmurVol: .0045, murRecVol: .01, last: 0, farAt: 0, farHole: -1, ac: null, out: null, mur: null, noise: null };
// (RDC: none yet before a course is chosen, and crowdTick runs from page load)
const crowdOn = () => !!(settings.sound && settings.crowd !== false && RDC && RDC.scene && RDC.scene.crowd && !document.hidden && AC && AC.state === 'running');
function crowdNoise(a) {
  if (a._crNoise) return a._crNoise;
  const n = Math.floor(a.sampleRate * 3),
    b = a.createBuffer(1, n, a.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return (a._crNoise = b);
}
// a stretch of filtered noise, shaped by an envelope [[time s, gain], ...] (linear between the points), panned
function crNoise(a, out, t, dur, type, f, q, env, pan) {
  const s = a.createBufferSource(); s.buffer = crowdNoise(a); s.loop = true; const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(0, t); for (const [u, v] of env) g.gain.linearRampToValueAtTime(v, t + u); g.gain.linearRampToValueAtTime(0, t + dur);
  let n = g; s.connect(fl).connect(g); if (pan && a.createStereoPanner) { const pn = a.createStereoPanner(); pn.pan.value = pan; g.connect(pn); n = pn; } n.connect(out);
  s.start(t, Math.random() * 2); s.stop(t + dur + .05);
}
// one clap: a few ms of noise, band-passed
function crClap(a, out, t, v, pan) { crNoise(a, out, t, .012 + Math.random() * .02, 'bandpass', 1400 + Math.random() * 2400, 1.1, [[.002, v]], pan); }
// a voice: a sawtooth with a little vibrato through formant filters ([[Hz, Q, gain], ...]), gliding f0 -> f1
function crVoice(a, out, t, f0, f1, dur, v, fm, att) {
  const o = a.createOscillator(), vb = a.createOscillator(), vg = a.createGain(), g = a.createGain(), mix = a.createGain(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur); vb.frequency.value = 4.8 + Math.random() * 1.6; vg.gain.value = f0 * .016; vb.connect(vg).connect(o.frequency);
  for (const [f, q, gn] of fm) { const b = a.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const bg = a.createGain(); bg.gain.value = gn; o.connect(b).connect(bg).connect(mix); }
  const A = att == null ? dur * .25 : att; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + A); g.gain.setValueAtTime(v, t + Math.max(A, dur * .6)); g.gain.linearRampToValueAtTime(0, t + dur);
  let n = g; mix.connect(g); if (a.createStereoPanner) { const pn = a.createStereoPanner(); pn.pan.value = Math.random() * 1.4 - .7; g.connect(pn); n = pn; } n.connect(out);
  o.start(t); vb.start(t); o.stop(t + dur + .05); vb.stop(t + dur + .05);
}
const CR_OH = [[520, 5, 1], [930, 6, .7], [2400, 5, .15]], CR_AH = [[780, 5, 1], [1200, 6, .6], [2600, 5, .15]], CR_OO = [[330, 6, 1], [800, 6, .45]];
const crSpread = () => Math.random() * 1.6 - .8;
// the user's two recordings of polite applause (sounds/crowdpolite1-2.mp3, a polite cheer and soft clapping, about 13 s each, level baked in); the synthesised
// applause below is the fallback until it is loaded
const CROWD_POLITE_POOL = { n: ['crowdpolite1', 'crowdpolite2'], noRepeat: true };
function crowdPolite(a, out, t) {
  const rk = poolReady(CROWD_POLITE_POOL);
  if (rk) { const s = a.createBufferSource(); s.buffer = SND[rk]; s.connect(out); s.start(t); const d = s.buffer.duration; poolUsed(CROWD_POLITE_POOL); return d; }
  const D = 3.8; crNoise(a, out, t, D, 'bandpass', 2300, .7, [[.8, .012], [1.6, .03], [2.6, .02]], 0); crNoise(a, out, t, D, 'bandpass', 700, .6, [[.5, .01], [1.4, .016]], 0);
  for (let i = 0; i < 4; i++) crVoice(a, out, t + Math.random() * .25, 200 + Math.random() * 120, 190 + Math.random() * 100, .7 + Math.random() * .5, .012, CR_AH, .18);   // the soft "ahh" of a crowd that likes what it saw
  const n = 95;
  for (let i = 0; i < n; i++) {
    const u = Math.random(),
      k = .2 + 3.2 * u,
      env = Math.sin(Math.PI * Math.pow(u, .75));
    if (Math.random() < .18 + .8 * env) crClap(a, out, t + k, .02 + .05 * Math.random() * (.4 + env), crSpread());
  }
  return D;
}
// the user's cheer (sounds/crowdroar.mp3, 16 s, faded in and out, level baked in) and groan (crowdgroan.mp3, 1.6 s); the synthesised ones below play until they
// are loaded
const CROWD_ROAR_POOL = { n: ['crowdroar'] }, CROWD_GROAN_POOL = { n: ['crowdgroan'] };
function crowdRoar(a, out, t, far) {
  const rk = poolReady(CROWD_ROAR_POOL);
  if (rk) {   // far off: the same recording, muffled, quiet and cut at 7 s
    const s = a.createBufferSource(); s.buffer = SND[rk]; let d = s.buffer.duration;
    if (far) {
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      lp.Q.value = .4;
      const g = a.createGain();
      g.gain.setValueAtTime(.32, t);
      g.gain.setValueAtTime(.32, t + 5);
      g.gain.linearRampToValueAtTime(0, t + 7);
      s.connect(lp).connect(g).connect(out);
      s.start(t);
      s.stop(t + 7.05);
      d = 7;
    } else {
      s.connect(out);
      s.start(t);
    }
    poolUsed(CROWD_ROAR_POOL); return d;
  }
  const D = far ? 6.2 : 5.6, at = far ? 1.4 : .45;
  const body = a.createGain(); body.gain.value = 1; let dst = out;
  if (far) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = .4; const fg = a.createGain(); fg.gain.value = .32; body.connect(lp).connect(fg).connect(out); dst = body; } else body.connect(out);
  const wob = () => Math.random() * .25 - .12;
  crNoise(a, dst, t, D, 'bandpass', 640, .55, [[at, .09], [at + .9, .105 + wob() * .1], [at + 2.0, .095], [D * .72, .06]], -.3);
  crNoise(a, dst, t, D, 'bandpass', 1500, .6, [[at, .07], [at + 1.1, .08], [at + 2.2, .06], [D * .72, .035]], .3);
  crNoise(a, dst, t, D, 'highpass', 3200, .5, [[at + .3, .012], [at + 1.4, .02], [D * .7, .006]], 0);
  if (!far) {
    for (let i = 0; i < 7; i++)
      crVoice(
        a,
        dst,
        t + .12 + Math.random() * 1.1,
        260 + Math.random() * 280,
        (260 + Math.random() * 280) * (1.05 + Math.random() * .25),
        .35 + Math.random() * .45,
        .024,
        Math.random() < .5 ? CR_OH : CR_AH,
        .1
      ); // the whoops
    for (let i = 0; i < 130; i++) {
      const u = Math.random(),
        k = .25 + 4.2 * u,
        env = u < .5 ? .6 + u : 1.3 - u;
      crClap(a, dst, t + k, (.02 + .05 * Math.random()) * env, crSpread());
    }
  }
  return D;
}
function crowdGaspSnd(a, out, t) {
  crNoise(a, out, t, .55, 'bandpass', 2800, 1.3, [[.09, .05], [.2, .035]], crSpread() * .5);   // the intake of breath
  for (let i = 0; i < 4; i++) crVoice(a, out, t + .04 + i * .035 + Math.random() * .05, 230 + Math.random() * 170, (230 + Math.random() * 170) * .86, .32 + Math.random() * .2, .03, CR_OH, .05);   // "oh!"
  return .9;
}
function crowdGroanSnd(a, out, t) {
  const gk = poolReady(CROWD_GROAN_POOL);
  if (gk) { const s = a.createBufferSource(); s.buffer = SND[gk]; s.connect(out); s.start(t); const d = s.buffer.duration; poolUsed(CROWD_GROAN_POOL); return d; }
  crNoise(a, out, t, 1.8, 'bandpass', 800, .8, [[.3, .012], [1.0, .016]], 0);
  for (let i = 0; i < 6; i++) { const f = 150 + Math.random() * 130; crVoice(a, out, t + Math.random() * .2, f * 1.05, f * .82, 1.2 + Math.random() * .5, .03, CR_OO, .3); }   // "ohhhh", sinking
  return 1.9;
}
function crowdBus(a) {
  if (CROWD.ac !== a || !CROWD.out) {
    CROWD.ac = a;
    const c = a.createDynamicsCompressor();
    c.threshold.value = -20;
    c.knee.value = 18;
    c.ratio.value = 4;
    c.attack.value = .01;
    c.release.value = .25;
    const g = a.createGain();
    g.gain.value = CROWD.vol;
    g.connect(c).connect(a.destination);
    CROWD.out = g;
    CROWD.mur = null;
  }
  return CROWD.out;
}
function crowdPlay(fn, ...args) {
  const a = AC; if (!a) return 0; const out = crowdBus(a), d = fn(a, out, a.currentTime + .05, ...args);
  BIRD.hold = Math.max(BIRD.hold, performance.now() + d * 1000 + 600);   // the birds wait for it
  return d;
}
// the crowd round a point: 1 at the middle of the green, the tee or a stand, 0 outside its radius (C.crowdAt: [x, z, radius, weight])
function crowdLevel(x, z) {
  const C = G.C; if (!C || !C.crowdAt) return 0; let m = 0;
  for (const [cx, cz, r, w] of C.crowdAt) { const d = Math.hypot(x - cx, z - cz); if (d < r) { const u = 1 - d / r; m = Math.max(m, w * u * (2 - u)); } }
  return m;
}
function crowdAfterShot(sh, r) {
  if (!crowdOn() || G.pg) return;
  const C = G.C,
    par = C.def.par,
    put = sh.L.putt,
    now = performance.now(),
    pd = Math.hypot(C.cup.x - G.prev.x, C.cup.z - G.prev.z); // pd: how far from the hole the stroke was played
  if (now - CROWD.last < 2500) return;
  const cheer = () => {
    CROWD.last = now;
    const roar = Math.random() < CROWD.roarP;
    setTimeout(() => {
      if (crowdOn()) crowdPlay(roar ? crowdRoar : crowdPolite, false);
    }, 250);
  };
  if (r.holed) {
    const sc = G.strokes - par;
    if ((!put && pd > 6) || sc <= -1 || (put && pd >= 6.1)) cheer(); // a hole-out from off the green, a birdie or better, a putt of 20 ft or more
  } else if (put) {
    const fd = Math.hypot(r.final.x - C.cup.x, r.final.z - C.cup.z),
      lip = (r.events || []).some(e => e.type === 'lip');
    if (pd < 1.8288 && !r.water && !r.ob) {
      CROWD.last = now;
      setTimeout(() => {
        if (crowdOn()) crowdPlay(crowdGaspSnd);
      }, 150);
    } // a miss from inside 6 ft: the gasp
    else if (!r.water && !r.ob && pd < 8 && (lip || fd < .3)) {
      CROWD.last = now;
      setTimeout(() => {
        if (crowdOn()) crowdPlay(crowdGroanSnd);
      }, 250);
    } // a makeable putt that lips out or dies within a foot of the hole: the groan
  } else if (
    !r.water &&
    !r.ob &&
    r.final &&
    C.surf(r.final.x, r.final.z) === S.GREEN &&
    Math.hypot(r.final.x - C.cup.x, r.final.z - C.cup.z) < 2.44 &&
    Math.hypot(r.final.x - G.prev.x, r.final.z - G.prev.z) > 35
  )
    cheer(); // an approach that finishes inside 8 ft
}
function crowdGasp() { if (!crowdOn()) return; const now = performance.now(); if (now - CROWD.last < 1500) return; CROWD.last = now; crowdPlay(crowdGaspSnd); }
function crowdGroan(x, z) { if (!crowdOn() || crowdLevel(x, z) < .12) return; const now = performance.now(); if (now - CROWD.last < 2500) return; CROWD.last = now; setTimeout(() => { if (crowdOn()) crowdPlay(crowdGroanSnd); }, 450); }
// the murmur and the far roars, checked a few times a second
function crowdTick() {
  if (ACT.sleep && settings.sound && settings.crowd !== false && RDC && RDC.scene && RDC.scene.crowd && !document.hidden && G.state !== 'title' && G.C) acWake();
  const a = AC, on = crowdOn() && G.state !== 'title' && G.C;
  if (!on) { if (CROWD.mur) { try { const m = CROWD.mur; m.g.gain.setTargetAtTime(0, a.currentTime, .3); setTimeout(() => { try { m.src.forEach(x => x.stop()); } catch (e) { } }, 1500); } catch (e) { } CROWD.mur = null; } return; }
  const out = crowdBus(a), nowp = performance.now(); poolNext(CROWD_POLITE_POOL, nowp); poolNext(CROWD_ROAR_POOL, nowp); poolNext(CROWD_GROAN_POOL, nowp);
  if (!SND.s_crowdmurmur && !CROWD.murReq) { CROWD.murReq = true; sndFetch(a, 'crowdmurmur', () => { CROWD.murReq = false; }); }
  if (CROWD.mur && !CROWD.mur.rec && SND.s_crowdmurmur) { const m = CROWD.mur; CROWD.mur = null; try { m.g.disconnect(); m.src.forEach(x => x.stop()); } catch (e) { } }   // the recording is in: swap the synthesised hum for it
  if (!CROWD.mur && SND.s_crowdmurmur) {   // the user's murmur, muffled and looped seamlessly (sounds/crowdmurmur.mp3)
    const g = a.createGain(); g.gain.value = 0; g.connect(out); const s = a.createBufferSource(); s.buffer = SND.s_crowdmurmur; s.loop = true; s.connect(g); s.start(0, Math.random() * s.buffer.duration);
    CROWD.mur = { g, src: [s], rec: true };
  }
  if (!CROWD.mur) {   // two layers of looped noise, each breathing slowly: a low hum of voices and a brighter chatter
    const g = a.createGain(); g.gain.value = 0; g.connect(out); const src = [];
    for (const [f, q, v, rate] of [
      [420, .7, 1, .17],
      [1100, .8, .55, .29]
    ]) {
      const s = a.createBufferSource();
      s.buffer = crowdNoise(a);
      s.loop = true;
      const fl = a.createBiquadFilter();
      fl.type = 'bandpass';
      fl.frequency.value = f;
      fl.Q.value = q;
      const lg = a.createGain();
      lg.gain.value = v;
      const lf = a.createOscillator(),
        lfg = a.createGain();
      lf.frequency.value = rate;
      lfg.gain.value = v * .3;
      lf.connect(lfg).connect(lg.gain);
      s.connect(fl).connect(lg).connect(g);
      s.start(0, Math.random() * 2);
      lf.start();
      src.push(s, lf);
    }
    CROWD.mur = { g, src };
  }
  const lv = crowdLevel(G.ball.x, G.ball.z); CROWD.mur.g.gain.setTargetAtTime((CROWD.mur.rec ? CROWD.murRecVol : CROWD.murmurVol) * Math.pow(lv, 1.3), a.currentTime, 1.2);
  // a roar from another hole: back nine mostly (11-16 every minute or two), now and then elsewhere
  const now = performance.now(), hole = G.hole + 1;
  if (CROWD.farHole !== G.hole) { CROWD.farHole = G.hole; const hot = hole >= 11 && hole <= 16; CROWD.farAt = now + (hot ? 25000 + Math.random() * 60000 : 90000 + Math.random() * 150000); }
  if (now >= CROWD.farAt) {
    if (G.state === 'flight' || SW.phase === 'back' || SW.phase === 'down' || now - CROWD.last < 5000) CROWD.farAt = now + 4000;
    else { crowdPlay(crowdRoar, true); const hot = hole >= 11 && hole <= 16; CROWD.farAt = now + (hot ? 70000 + Math.random() * 90000 : 180000 + Math.random() * 240000); }
  }
}

/* ===== HOOKS: what the game calls (SC in index.html) ===== */
Object.assign(SC, {
  buildScene(C, grp) {
    LB_LIVE.length = 0;
    const sc = RDC.scene;
    if (sc.founders || sc.leaderboard || sc.stairs || sc.umbrellas) buildGroundsANGC(C, grp);
    if (sc.dressing) buildDressingANGC(C, grp);
    if (LB_LIVE.length && !COURSE.alpha) fieldLoad(COURSE.key);   // (the scoreboards' real field: fills them in when it arrives)
  },
  clubhouse(C, grp, b, ch) { if (ch.style !== 'augusta') return false; buildClubhouseANGC(C, grp, b, ch); return true; },
  building(C, grp, b, near) {
    const cab = RDC.scene.cabins || [], bc = RDC.scene.bldColors, cb = cab.find(k => near(b, k, 8));
    if (cb) { if (cb[2] === 'ike') buildIkeCabin(C, grp, b, cb); else if (cb[2] === 'butler') buildButlerCabin(C, grp, b, cb); else buildCabinANGC(C, grp, b); return true; }
    if (bc && bc.cottage && b.area < bc.cottage) { buildCabinANGC(C, grp, b); return true; }   // scene.bldColors.cottage: every smaller building (the members' cabins, the shops) a white cottage
    return false;
  },
  boardsIn(key) { if (LB_LIVE.length && key === COURSE.key && Array.isArray(Board.gh[key])) fieldLoad(key); },   // (the board arrived after the hole's scoreboards were built: fill them in)
  galleryClear, galleryLeave, galleryPart, galleryHit, galleryTick,
  crowdGasp, crowdGroan, crowdAfterShot, crowdTick
});
