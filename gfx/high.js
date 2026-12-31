/* gfx/high.js: "Graphics: High" (the New version only, three.js r187). Loaded before boot when this device has it on (GFX, index.html) and
   never otherwise. It shares the game's global scope and fills in HX, the hooks index.html calls; without it HX is null and the game draws its
   Standard look. Nothing here touches play: the ground, the colliders and the flight are the engine's own.
   What to cut next if it runs hot on a phone: leaves (mkTree), antialiasing (mkPost, samples). Cut on 2026-12-17: the shadow map (4096 to 2048, as in
   Standard) and the ambient occlusion (16 reads to 8, its softening 16 reads a pixel to 4, nothing past 120 m). */
/* ===== MATERIALS ===== */
{
  // colours are kept as the game writes them (sRGB) and made linear in the shaders, so every tint and texture keeps its value; greens lose some blue
  const C = THREE.ShaderChunk,
    lin = v => `\n${v} = pow( max( ${v}, 0. ), vec3( 2.2 ) );\n`;
  C.color_fragment +=
    `
{ float gg = clamp( ( diffuseColor.g - max( diffuseColor.r, diffuseColor.b ) ) * 4., 0., 1. ); diffuseColor.rgb *= mix( vec3( 1. ), vec3( 1.04, .88, .66 ), gg ); }
` + lin('diffuseColor.rgb');
  C.emissivemap_fragment += lin('totalEmissiveRadiance');
  // a sliver seen exactly edge-on can come out as no number at all, which the tone map shows as a white flash: it is drawn black instead
  C.opaque_fragment =
    'if ( ! ( dot( outgoingLight, vec3( 1. ) ) >= 0. && dot( outgoingLight, vec3( 1. ) ) < 1e4 ) ) outgoingLight = vec3( 0. );\n' + C.opaque_fragment;
  // the game's Lambert and Phong materials become physically based ones, lit by the sky as well as the sun
  const clean = p => {
    const q = { ...p };
    delete q.specular;
    delete q.shininess;
    return q;
  };
  // matte things (leaves, turf, bark, everything the game made Lambert) keep only a trace of the sun's sheen: facing a low sun, the full sheen of a
  // rough surface at a grazing angle washed whole crowns and the rough out to beige
  C.lights_fragment_end += '\n#ifdef MK_MATTE\nreflectedLight.directSpecular *= .12;\n#endif\n';
  THREE.MeshLambertMaterial = class extends THREE.MeshStandardMaterial {
    constructor(p) {
      super({ roughness: 0.92, metalness: 0, ...clean(p) });
      this.defines = { MK_MATTE: '' };
    }
  };
  THREE.MeshPhongMaterial = class extends THREE.MeshStandardMaterial {
    constructor(p = {}) {
      super({ roughness: p.shininess > 10 ? 0.35 : 0.97, metalness: 0, ...clean(p) });
    }
  };
}
/* ===== SKY, LIGHT AND POST ===== */
const MK_SUN = new THREE.Vector3(SUN_OFF[0], SUN_OFF[1], SUN_OFF[2]).normalize();
const MK_NOISE = `
float mh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mh(i), mh(i+vec2(1,0)), f.x), mix(mh(i+vec2(0,1)), mh(i+vec2(1,1)), f.x), f.y); }
float mf(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * mn(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= .5; } return s; }
`;
function mkSkyMat() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uSun: { value: MK_SUN }, uCl: { value: 0.35 }, uG: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader:
      MK_NOISE +
      `varying vec3 vD; uniform vec3 uSun; uniform float uCl, uG, uT;
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
        vec3 c = mix(vec3(.80,.66,.50), vec3(.36,.52,.72), smoothstep(0., .22, y)); c = mix(c, vec3(.09,.21,.46), smoothstep(.15, .85, y));
        c += vec3(1.,.55,.22) * (pow(s, 6.) * .35 + pow(s, 60.) * .9);
        vec2 p = d.xz / (y + .12) * 1.15 + vec2(uT, 0.);
        float n = mf(p + vec2(3.1, 8.7)), cov = mix(.62, .34, uCl), a = smoothstep(cov, cov + .22, n) * smoothstep(.015, .16, y);
        float lit = clamp((n - mf(p + vec2(3.1, 8.7) + normalize(uSun.xz) * .16)) * 2.6 + .62, 0., 1.);
        c = mix(c, mix(vec3(.40,.41,.47), vec3(1.25,1.02,.78), lit), a * .88);
        c = mix(c, vec3(.36,.39,.42) * (.75 + .5 * n), uG * .9);
        c = mix(c, vec3(.16,.19,.09), smoothstep(0., -.12, d.y));
        gl_FragColor = vec4(c, 1.);
      }`
  });
  m.color = new THREE.Color(); // (updateWeatherVisuals tints the old dome)
  return m;
}
const MK_HAZE = new THREE.Color(0.66, 0.58, 0.46),
  MK_HAZEG = new THREE.Color(0.38, 0.41, 0.44),
  MK_WARM = new THREE.Color(1, 0.7, 0.38),
  MK_GREY = new THREE.Color(0.8, 0.88, 1);
// initThree, once the game's own scene is made: the sky, its light and the sharper shadows
function mkInit() {
  const ren = W.ren;
  W.sun.shadow.radius = 1.5; // (the map is Standard's 2048)
  W.sky.material = mkSkyMat();
  W.cloudIM.visible = false;
  W.mkEnvSc = new THREE.Scene();
  W.mkEnvSc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), W.sky.material));
  W.mkPM = new THREE.PMREMGenerator(ren);
  W.mkEnv = -1;
}
// updateWeatherVisuals, after its own colours: g is how grey the sky is (0-1)
function mkWeather(g) {
  const u = W.sky.material.uniforms;
  u.uCl.value = G.cloud;
  u.uG.value = g * 0.9;
  W.sky.position.copy(W.cam.position);
  W.sun.intensity = 6.4 * (1 - 0.8 * g);
  W.sun.color.copy(MK_WARM).lerp(MK_GREY, g);
  W.hemi.intensity = 0.25;
  W.hemi.color.setRGB(0.8, 0.85, 1);
  W.hemi.groundColor.setRGB(0.3, 0.34, 0.14);
  W.scene.fog.color.copy(MK_HAZE).lerp(MK_HAZEG, g);
  W.scene.fog.near = 90;
  W.scene.fog.far = 2300 - 900 * g;
  if (Math.abs(W.mkEnv - G.cloud) > 0.08) {
    W.mkEnv = G.cloud;
    const o = W.mkEnvRT;
    W.mkEnvRT = W.mkPM.fromScene(W.mkEnvSc, 0, 0.1, 100);
    W.scene.environment = W.mkEnvRT.texture;
    if (o) o.dispose();
    W.scene.environmentIntensity = 0.62;
  }
}
// post: HDR target with depth -> half-size ambient occlusion -> tilt-shift blur (gentler) + tone map
function mkPost() {
  const s = W.ren.getDrawingBufferSize(new THREE.Vector2()),
    dt = new THREE.DepthTexture(s.x, s.y, THREE.UnsignedIntType);
  const rt = new THREE.WebGLRenderTarget(s.x, s.y, { samples: 4, type: THREE.HalfFloatType, depthTexture: dt });
  const ao = new THREE.WebGLRenderTarget(s.x >> 1, s.y >> 1, { depthBuffer: false }),
    rt2 = new THREE.WebGLRenderTarget(s.x, s.y, { depthBuffer: false, type: THREE.HalfFloatType });
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    quad = m => {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m),
        sc = new THREE.Scene();
      q.frustumCulled = false;
      sc.add(q);
      return sc;
    };
  const off = { depthTest: false, depthWrite: false };
  const aoMat = new THREE.ShaderMaterial({
    ...off,
    uniforms: { tZ: { value: dt }, iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Matrix4() }, tx: { value: new THREE.Vector2(2 / s.x, 2 / s.y) } },
    vertexShader: vs,
    fragmentShader: `
    uniform sampler2D tZ; uniform mat4 iP, P; uniform vec2 tx; varying vec2 vUv;
    // a point from the depth, read at the middle of its depth pixel: this target is half size, so each of its pixels sits on the line between two
    // depth pixels, and which one was read flipped from row to row with rounding, drawing straight lines of shade fixed on the screen
    vec3 vp(vec2 u){ vec2 S = 2. / tx; u = (floor(u * S) + .5) / S; vec4 q = iP * vec4(vec3(u, texture2D(tZ, u).r) * 2. - 1., 1.); return q.xyz / q.w; }
    void main(){
      vec3 p = vp(vUv); if (-p.z > 120.) { gl_FragColor = vec4(1.); return; }
      vec3 n = normalize(cross(dFdx(p), dFdy(p))); float R = clamp(-p.z * .05, .25, 2.2), o = 0.;
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
      for (int i = 0; i < 8; i++) {
        float fi = float(i) + .5, a = fi * 2.39996 + j, r = sqrt(fi / 8.) * R;
        vec4 c = P * vec4(p + vec3(cos(a), sin(a), 0.) * r, 1.); vec3 q = vp(c.xy / c.w * .5 + .5), v = q - p; float l = length(v);
        o += max(dot(n, v) / (l + 1e-4) - .12, 0.) * smoothstep(R * 2.2, R * .4, l);
      }
      gl_FragColor = vec4(vec3(mix(clamp(1. - o / 8. * 2.4, 0., 1.), 1., smoothstep(80., 120., -p.z))), 1.);
    }`
  });
  const mat = new THREE.ShaderMaterial({
    ...off,
    uniforms: {
      tD: { value: rt.texture },
      tA: { value: ao.texture },
      px: { value: new THREE.Vector2() },
      fy: { value: 0.55 },
      band: { value: 0.11 },
      fall: { value: 0.34 },
      maxR: { value: 5 }
    },
    vertexShader: vs,
    fragmentShader: `
    uniform sampler2D tD, tA; uniform vec2 px; uniform float fy, band, fall, maxR; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main(){
      float r = smoothstep(band, band + fall, abs(vUv.y - fy)) * maxR; vec3 c = min(texture2D(tD, vUv).rgb, 12.);
      if (r > .35) { float w = 1.; for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, rr = sqrt((float(i) + .5) / 16.) * r; c += min(texture2D(tD, vUv + vec2(cos(a), sin(a)) * rr * px).rgb, 12.); w += 1.; } c /= w; }
      float ao = 0.; for (int i = -1; i < 2; i += 2) for (int j = -1; j < 2; j += 2) ao += texture2D(tA, vUv + vec2(float(i), float(j)) * 2. * px).r; ao /= 4.;   // (each read is already the mean of four)
      c *= mix(vec3(1.), mix(vec3(.10, .13, .16), vec3(1.), ao), .8);
      c = aces(c * .80); c = pow(c, vec3(1. / 2.2));
      c *= 1. - .16 * smoothstep(.45, .95, length(vUv - .5));
      // dither against banding, from a hash without sin(): phone GPUs work sin() of large numbers out coarsely, which left faint lines fixed on the screen
      vec3 h3 = fract(gl_FragCoord.xyx * .1031); h3 += dot(h3, h3.yzx + 33.33);
      gl_FragColor = vec4(c + (fract((h3.x + h3.y) * h3.z) - .5) / 255., 1.);
    }`
  });
  const mbMat = new THREE.ShaderMaterial({
    ...off,
    uniforms: { tD: { value: rt.texture }, k: { value: 0 }, ctr: { value: new THREE.Vector2(0.5, 0.5) } },
    vertexShader: vs,
    fragmentShader: `uniform sampler2D tD; uniform float k; uniform vec2 ctr; varying vec2 vUv;
    void main(){ vec2 dv = vUv - ctr; float w = smoothstep(.12, .75, length(dv * vec2(1., .8))); vec3 c = vec3(0.); for (int i = 0; i < 12; i++) c += texture2D(tD, ctr + dv * (1. - k * w * float(i) / 11.)).rgb; gl_FragColor = vec4(c / 12., 1.); }`
  });
  W.post = {
    rt,
    ao,
    aoMat,
    aoSc: quad(aoMat),
    mat,
    sc: quad(mat),
    cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    fy: 0.55,
    v: new THREE.Vector3(),
    lp: new THREE.Vector3(),
    rt2,
    mbMat,
    mbSc: quad(mbMat),
    prev: new THREE.Vector3(),
    t0: 0,
    spd: 0,
    mb: 0
  };
  resizeTiltShift();
}
function mkResize(P) {
  P.ao.setSize(P.rt.width >> 1, P.rt.height >> 1);
  P.aoMat.uniforms.tx.value.set(2 / P.rt.width, 2 / P.rt.height);
  P.mat.uniforms.maxR.value *= 0.5;
}
function mkAO() {
  const P = W.post;
  P.aoMat.uniforms.P.value.copy(W.cam.projectionMatrix);
  P.aoMat.uniforms.iP.value.copy(W.cam.projectionMatrixInverse);
  W.ren.setRenderTarget(P.ao);
  W.ren.render(P.aoSc, P.cam);
}
/* ===== TURF, TREES, WATER ===== */
function mkCanvas(n, f) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  f(c.getContext('2d'), n, mulberry32(9));
  return c;
}
// turf from above: thousands of short strokes, tileable. r = blades, g = soft clumps
function mkTurfTex() {
  const cv = mkCanvas(512, (g, n, r) => {
    g.fillStyle = 'rgb(96,96,96)';
    g.fillRect(0, 0, n, n);
    g.lineCap = 'round';
    for (let i = 0; i < 26000; i++) {
      const x = r() * n,
        y = r() * n,
        a = r() * TAU,
        l = 4 + r() * 9,
        v = (50 + 180 * Math.min(1, (i / 26000) * 0.7 + r() * 0.4)) | 0;
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = 0.8 + r() * 1.1;
      for (const ox of [0, x < 14 ? n : x > n - 14 ? -n : 0])
        for (const oy of [0, y < 14 ? n : y > n - 14 ? -n : 0]) {
          g.beginPath();
          g.moveTo(x + ox, y + oy);
          g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
          g.stroke();
          if (!ox && !oy) continue;
        }
    }
  });
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
let _mkTurf = null;
const mkTurf = () => _mkTurf || (_mkTurf = { value: mkTurfTex() });
const MK_TERR =
  MK_NOISE +
  `
uniform sampler2D tTurf; uniform float mkHayOn; vec3 mkN; float mkHay = 0., mkDeep = 0.;   // mkDeep: regular deep rough, kept a deep green
// golden fescue from above and afar: its floor is dark green, so the amber blades standing in it stand out; where they thin out with distance, and
// at a low angle, the ground takes on the colour of the seed heads itself. h: how much of this pixel is fescue
vec3 mkFescue(vec3 col, float h, float a, float b, float mid, float d){
  float up = normalize(cameraPosition - vWPos).y, tips = mix(.82, .42, smoothstep(.12, .7, up)) * mix(.05, 1., smoothstep(9., 32., d));
  tips *= smoothstep(.22, .62, mid * .75 + b * .45);
  vec3 low = vec3(.13, .27, .09) * (.65 + .7 * a), top = mix(vec3(.65, .55, .28), vec3(.80, .70, .40), b) * (.8 + .4 * a);   // (cooler than wheat: the low sun warms them)
  return mix(col, mix(low, top, clamp(tips, 0., 1.)), h);
}
vec3 mkDetail(vec3 col, float isGreen, float isShort, float isSand, float isPath){
  vec2 p = vWPos.xz; float d = length(cameraPosition - vWPos), rough = (1. - isShort) * (1. - isSand) * (1. - isPath);
  float k = mix(1.1, 2.1, isShort); k = mix(k, 3.2, isGreen);
  vec2 q = p * k; float e = .004;
  float a = texture2D(tTurf, q * .5).r, b = texture2D(tTurf, q.yx * .173 + .37).r, big = mf(p * .11), mid = mf(p * .7);
  float ax = texture2D(tTurf, q * .5 + vec2(e, 0.)).r, az = texture2D(tTurf, q * .5 + vec2(0., e)).r, nr = 1. - smoothstep(8., 45., d);
  float amp = mix(1.05, .55, isShort); amp = mix(amp, .32, isGreen); amp *= 1. - isSand; amp *= 1. - isPath;
  float l = dot(col, vec3(.3, .59, .11)); col = mix(col, vec3(l), .10 * (1. - isSand)); 
  vec3 wm = mix(vec3(1.04, .80, .66), vec3(.70, .84, .64), smoothstep(-.12, -.02, col.r - col.g)); wm = mix(wm, vec3(.80, .80, .56), mkDeep);   // (dry olive rough is not warmed)
  col *= mix(mix(wm, vec3(.82, .755, .62), isShort), vec3(1.0, .95, .86), max(isSand, isPath));          // a little less candy green
  vec3 g = col * (1. + amp * ((a - .5) * 1.1 * mix(.25, 1., nr) + (b - .5) * .7));
  g *= 1. + (big - .48) * mix(.55, .22, isShort); g = mix(g, g * vec3(1.18, 1.04, .72), rough * (1. - mkDeep) * (1. - smoothstep(-.04, .02, col.r - col.g)) * smoothstep(.45, .75, mid) * .4);   // (not on dry, olive rough: it would turn orange)
  g = mkFescue(g, mkHay * rough, a, b, mid, d);
  float gr = mh(floor(p * 90.)), rk = sin((p.x * .8 + p.y * .6 + mid * .35) * 42.) * .5 + .5;
  vec3 sd = col * (1. + (gr - .5) * .16 * nr + (mid - .48) * .22) * mix(1., .93 + .1 * rk, nr);
  col = mix(g, mix(sd, col * (1. + (gr - .5) * .14 * nr), isPath), max(isSand, isPath));
  mkN = vec3(a - ax, 0., a - az) * mix(2.4, 1.2, isShort) * amp * nr + vec3(.8, 0., .6) * cos((p.x * .8 + p.y * .6 + mid * .35) * 42.) * .12 * isSand * nr;
  return col;
}`;
// foliage: a crown is a dark core with leaf cards over it, every card lit as part of the round crown
function mkLeafTex(needle) {
  const cv = mkCanvas(256, (g, n, r) => {
    g.clearRect(0, 0, n, n);
    if (needle) {
      g.lineCap = 'round';
      for (let i = 0; i < 1500; i++) {
        const t = r(),
          x = n * t,
          w = n * 0.46 * (1 - t * 0.72),
          s = r() < 0.5 ? -1 : 1,
          y = n / 2,
          o = r(),
          v = (110 + 145 * r()) | 0;
        g.strokeStyle = `rgb(${v},${v},${v})`;
        g.lineWidth = 1.6 + r() * 1.4;
        g.beginPath();
        g.moveTo(x, y + s * o * w * 0.8);
        g.lineTo(x + 12 + r() * 10, y + s * (o * w * 0.8 + 8 + r() * 12));
        g.stroke();
      }
    } else
      for (let i = 0; i < 420; i++) {
        const a = r() * TAU,
          d = Math.pow(r(), 0.62) * n * 0.43,
          x = n / 2 + Math.cos(a) * d,
          y = n / 2 + Math.sin(a) * d,
          v = (95 + 160 * Math.min(1, (i / 420) * 0.6 + r() * 0.4)) | 0;
        g.save();
        g.translate(x, y);
        g.rotate(r() * TAU);
        g.fillStyle = `rgb(${v},${v},${(v * 0.86) | 0})`;
        g.beginPath();
        g.ellipse(0, 0, 8 + r() * 4, 4 + r() * 2.2, 0, 0, TAU);
        g.fill();
        g.restore();
      }
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 5, 5); // an opaque texel for the cores
  });
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}
// the plain crown a stepped-aside tree's faint silhouette is drawn with (userData.ghost, buildRealTrees): the leaf cards have no leaves in that
// flat see-through material, and their bare overlapping squares tore across each other as the camera moved
function mkGhost(g, sx, sy, y) {
  g.scale(sx, sy, sx);
  g.translate(0, y, 0);
  return g;
}
function mkGeo(core, coreS, coreShade, cards) {
  const P = [],
    N = [],
    U = [],
    K = [],
    g = core.index ? core.toNonIndexed() : core.clone(),
    pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pa, i),
      n = v.clone().normalize();
    P.push(v.x * coreS, v.y * coreS, v.z * coreS);
    N.push(n.x, n.y, n.z);
    U.push(0.006, 0.994);
    K.push(coreShade, coreShade, coreShade);
  }
  for (const c of cards)
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = c.q[i],
        n = c.n(q);
      P.push(q.x, q.y, q.z);
      N.push(n.x, n.y, n.z);
      U.push(i === 1 || i === 2 ? 0.97 : 0.03, i > 1 ? 0.97 : 0.03); // (inside the edge: the corner holds the cores' opaque texel)
      K.push(c.s, c.s, c.s);
    }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  o.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  o.userData.leaf = 1;
  return o;
}
// (core: the detail of the solid lump inside the leaves, 0 for one seen only from afar: 20 triangles, not 80)
function mkBlob(n, size, seed, core = 1) {
  const r = mulberry32(seed),
    cards = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n,
      a = i * 2.39996 + r(),
      rr = Math.sqrt(1 - y * y),
      d = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    const lump = 0.8 + 0.14 * Math.sin(a * 3 + seed) * rr + 0.1 * (r() - 0.5),
      c = d.clone().multiplyScalar(lump),
      f = d
        .clone()
        .add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5))
        .normalize();
    const u = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(f).normalize(),
      v = f.clone().cross(u),
      s = size * (0.75 + 0.5 * r());
    const at = (p, q) =>
      c
        .clone()
        .addScaledVector(u, p * s)
        .addScaledVector(v, q * s);
    cards.push({
      q: [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)],
      n: q =>
        q
          .clone()
          .normalize()
          .addScaledVector(f, f.dot(d) > 0 ? 0.25 : -0.25)
          .normalize(),
      s: (0.72 + 0.28 * (y * 0.5 + 0.5)) * (0.82 + 0.3 * r())
    });
  }
  const o = mkGeo(new THREE.IcosahedronGeometry(1, core), core ? 0.7 : 0.76, 0.46, cards);
  o.userData.ghost = mkGhost(new THREE.SphereGeometry(1, 24, 16), 1, 1, 0);
  return o;
}
function mkCone(rows, n0, seed) {
  const r = mulberry32(seed),
    cards = [];
  for (let j = 0; j < rows; j++) {
    const h = (j + 0.3) / rows,
      n = Math.max(4, Math.round(n0 * (1 - h * 0.7)));
    for (let i = 0; i < n; i++) {
      const a = ((i + r() * 0.6) / n) * TAU + j,
        R = (1 - h) * (1 + 0.22 * (r() - 0.4)) + 0.07,
        w = 0.62 * R + 0.05,
        d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
        t = new THREE.Vector3(-d.z, 0, d.x),
        dr = -0.1 - 0.08 * r(),
        y = h + 0.1;
      const at = (o, q, k) =>
        d
          .clone()
          .multiplyScalar(o * R)
          .addScaledVector(t, q * w)
          .add(new THREE.Vector3(0, y + o * dr + k, 0));
      cards.push({
        q: [at(0.0, -0.5, -0.02), at(1.05, -0.5, -0.03), at(1.05, 0.5, -0.03), at(0.0, 0.5, -0.02)],
        n: () =>
          d
            .clone()
            .multiplyScalar(0.8)
            .add(new THREE.Vector3(0, 0.6, 0))
            .normalize(),
        s: 0.7 + 0.45 * r()
      });
    }
  }
  const core = new THREE.ConeGeometry(1, 1, 8, 1, true); // (open: the middle of a bottom cap has no direction to be lit from, and flashed white edge-on)
  core.translate(0, 0.5, 0);
  const o = mkGeo(core, 0.62, 0.3, cards);
  o.userData.ghost = new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, 0.5, 0);
  return o;
}
const MK_LEAF = {};
function mkLeafMat(needle) {
  const k = needle ? 'n' : 'l';
  if (!MK_LEAF[k]) MK_LEAF[k] = mkLeafTex(needle);
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: MK_LEAF[k], alphaTest: 0.42, side: THREE.DoubleSide });
  m.alphaToCoverage = true;
  m.envMapIntensity = 0.8;
  m.userData.leaf = 1;
  m.onBeforeCompile = sh => {
    sh.uniforms.uSunW = { value: MK_SUN };
    sh.fragmentShader =
      'uniform vec3 uSunW;\n' +
      sh.fragmentShader
        .replace(
          '#include <normal_fragment_begin>',
          'float faceDirection = 1.; diffuseColor.rgb *= vec3( 2.15, 1.95, 1.6 ); vec3 normal = normalize( vNormal / max( length( vNormal ), 1e-4 ) + ( viewMatrix * vec4( uSunW, 0. ) ).xyz * .35 + 1e-5 ); vec3 nonPerturbedNormal = normal;'
        )
        // a card seen edge-on smears its leaves into long streaks that tear as the camera turns: it fades out instead (never the core, whose
        // map coordinates are the corner texel). Far away the smaller maps thin the leaves, so their cover is kept up by the map's level
        .replace(
          '#include <alphatest_fragment>',
          `{ vec3 fe = cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ); float ed = abs( dot( normalize( fe + 1e-9 ), normalize( vViewPosition ) ) );
          vec2 tx = vMapUv * 256.; float lv = max( 0., .5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) + 1e-6 ) );
          if ( vMapUv.x > .02 ) diffuseColor.a = min( diffuseColor.a * ( 1. + lv * .22 ), 1. ) * smoothstep( .10, .42, ed ); }
          #include <alphatest_fragment>`
        )
        // light through the leaves when the sun is on the far side
        .replace(
          '#include <opaque_fragment>',
          'float tr = pow( max( dot( normalize( vViewPosition ), -( viewMatrix * vec4( uSunW, 0. ) ).xyz ), 0. ), 2. ); outgoingLight += diffuseColor.rgb * vec3( 1.1, 1., .35 ) * tr * .5;\n#include <opaque_fragment>'
        );
  };
  m.customProgramCacheKey = () => 'mk-leaf';
  return m;
}
const mkGeoCache = {};
const mkTree = k =>
  mkGeoCache[k] || (mkGeoCache[k] = k === 'bN' ? mkBlob(210, 0.5, 3) : k === 'bF' ? mkBlob(38, 0.85, 5, 0) : k === 'cN' ? mkCone(13, 15, 7) : mkCone(7, 8, 8));
// water: sky reflection broken by moving ripples
const MK_T = { value: 0 };
function mkWater() {
  const m = new THREE.MeshPhongMaterial({ color: 0x2c5560, transparent: true, opacity: 0.95, shininess: 70 });
  m.roughness = 0.12;
  m.envMapIntensity = 0; // (its own sky, below)
  m.onBeforeCompile = sh => {
    sh.uniforms.uT = MK_T;
    sh.uniforms.uG = W.sky.material.uniforms.uG;
    sh.vertexShader = 'varying vec3 vWw;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWw = position;');
    sh.fragmentShader =
      'varying vec3 vWw; uniform float uT, uG;\n' +
      MK_NOISE +
      sh.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec2 w = vWw.xz; float e = .12, t = uT; float d = length( cameraPosition - vWw );
      #define RP(q) ( mn( (q) * 1.3 + vec2( t * .5, t * .3 ) ) + .5 * mn( (q) * 3.1 - vec2( t * .6, -t * .4 ) ) )
      float h0 = RP( w ); vec3 wn = normalize( vec3( ( h0 - RP( w + vec2( e, 0. ) ) ) * .3, 1., ( h0 - RP( w + vec2( 0., e ) ) ) * .3 ) * vec3( 1. / ( 1. + d * .07 ), 1., 1. / ( 1. + d * .07 ) ) );
      normal = normalize( ( viewMatrix * vec4( wn, 0. ) ).xyz );`
        )
        .replace(
          '#include <opaque_fragment>',
          `
      // the sky in the water: a pond seen low mirrors the hazy horizon, which is grey, but its small waves tip most of it toward the blue higher up
      vec3 Vw = normalize( cameraPosition - vWw ), Rw = reflect( -Vw, wn ); float up = clamp( abs( Rw.y ) * .9 + .14 + ( h0 - .75 ) * .16, 0., 1. );
      vec3 skyW = mix( vec3( .22, .38, .58 ), vec3( .05, .17, .40 ), smoothstep( .08, .65, up ) ); skyW = mix( skyW, vec3( .34, .38, .42 ), uG );
      float fr = min( .06 + .94 * pow( 1. - max( dot( Vw, wn ), 0. ), 4. ), .78 );
      outgoingLight = mix( mix( vec3( .018, .085, .105 ), vec3( .05, .075, .08 ), uG ) + outgoingLight * .22, skyW, fr );
      #include <opaque_fragment>`
        );
  };
  return m;
}
// golden fescue standing up: green and thick at the ground, amber wheat at the tips. Any sandy-coloured blade (its own colour redder than green)
// is recoloured by its height over the ground, as a share of `top` (m, or 1 for a unit-high blade); green grass is left as it is
function mkSway(sh, top) {
  sh.vertexShader = sh.vertexShader.replace(
    '#include <project_vertex>',
    `#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
      { float hh = clamp( position.y / ${top.toFixed(2)}, 0., 1. ), hay = step( .015, vColor.r - vColor.g ) * step( .06, vColor.g - vColor.b );
        float l = dot( vColor.rgb, vec3( .3, .59, .11 ) ) / .62;
        vec3 w = mix( vec3( .10, .23, .07 ), vec3( .34, .42, .16 ), smoothstep( .06, .34, hh ) ); w = mix( w, vec3( .95, .77, .41 ), smoothstep( .22, .62, hh ) );
        vColor.rgb = mix( vColor.rgb, w * clamp( l, .75, 1.2 ), hay ); }
    #endif
    #include <project_vertex>`
  );
}
// the engine's scattered tufts (cones in Standard) as small sheaves of blades
let _mkTuft = null;
function mkTuft() {
  if (!_mkTuft) {
    const P = [],
      N = [],
      r = mulberry32(12);
    for (let i = 0; i < 22; i++) {
      const a = r() * TAU,
        o = r() * 0.14,
        x = Math.cos(a) * o,
        z = Math.sin(a) * o,
        w = 0.012 + r() * 0.008,
        h = 0.3 + r() * 0.2,
        b = 0.05 + r() * 0.12;
      for (const t of [
        [-Math.sin(a) * w, 0, Math.cos(a) * w],
        [Math.sin(a) * w, 0, -Math.cos(a) * w],
        [Math.cos(a) * b, h, Math.sin(a) * b]
      ]) {
        P.push(x + t[0], t[1], z + t[2]);
        N.push(0, 1, 0);
      }
    }
    _mkTuft = new THREE.BufferGeometry();
    _mkTuft.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    _mkTuft.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  }
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    mkSway(sh, 0.45);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'float faceDirection = 1.; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;'
    );
  };
  m.customProgramCacheKey = () => 'mk-tuft';
  return [_mkTuft, m];
}
// rough with real blades near the camera
function mkGrassInit() {
  const P = [],
    K = [],
    N = [],
    r = mulberry32(4);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU,
      o = r() * 0.13,
      x = Math.cos(a * 3) * o,
      z = Math.sin(a * 3) * o,
      w = 0.0075,
      h = 0.55 + r() * 0.5,
      b = (0.25 + r() * 0.35) * 0.5,
      cx = Math.cos(a),
      cz = Math.sin(a);
    const tri = [
      [-cz * w, 0, cx * w, 0.45],
      [cz * w, 0, -cx * w, 0.45],
      [cx * b * 0.12 + 0, h, cz * b * 0.12, 1.15]
    ];
    for (const t of tri) {
      P.push(x + t[0], t[1], z + t[2]);
      K.push(t[3], t[3], t[3]);
      N.push(0, 1, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'float faceDirection = 1.; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;'
    );
  };
  const sway = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    sway(sh);
    mkSway(sh, 1);
  };
  m.customProgramCacheKey = () => 'mk-blades';
  const im = new THREE.InstancedMesh(g, m, 26000);
  im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(26000 * 3), 3);
  im.frustumCulled = false;
  im.receiveShadow = true;
  im.count = 0;
  W.scene.add(im);
  W.mkGr = { im, x: 1e9, z: 0, C: null };
}
function mkGrass() {
  if (!W.mkGr) mkGrassInit();
  const Q = W.mkGr,
    C = G.C,
    c = W.cam.position,
    B = W.ball.position;
  if (!C) return;
  const f = W.cam.getWorldDirection(new THREE.Vector3()),
    fx = c.x + f.x * 9,
    fz = c.z + f.z * 9;
  Q.im.visible = c.y - C.h(c.x, c.z) < 12;
  if (!Q.im.visible) return;
  if (Q.C === C && (G.state === 'flight' || (Math.hypot(fx - Q.x, fz - Q.z) < 3 && Math.hypot(B.x - Q.bx, B.z - Q.bz) < 0.1))) return;
  Q.C = C;
  Q.bx = B.x;
  Q.bz = B.z;
  Q.x = fx;
  Q.z = fz;
  const M = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    V = new THREE.Vector3(),
    Sc = new THREE.Vector3(),
    col = new THREE.Color(),
    st = 0.17,
    R = 17;
  let n = 0;
  const pc = PAL_HSL[S.ROUGH];
  for (let a = Math.floor((fx - R) / st); a * st < fx + R; a++)
    for (let b = Math.floor((fz - R) / st); b * st < fz + R; b++) {
      const x = (a + hash2(a, b, 1)) * st,
        z = (b + hash2(a, b, 2)) * st,
        d = Math.hypot(x - fx, z - fz) / R;
      if (d > 1 || hash2(a, b, 3) < d * d || n >= 26000 || Math.hypot(x - B.x, z - B.z) < 0.22) continue;
      const sf = C.surf(x, z),
        dp = sf === S.DEEP && RDC.fescue,
        hay = dp && goldAt(C, x, z);
      if ((sf !== S.ROUGH && !dp) || (hay && Math.hypot(x - c.x, z - c.z) < 1.5) || inBed(C, x, z)) continue;
      const hh = (hay ? 0.5 : dp ? 0.3 : 0.085) * (0.7 + 0.7 * hash2(a, b, 5)) * (1 - d * 0.5);
      q.setFromAxisAngle(up, hash2(a, b, 4) * TAU);
      M.compose(V.set(x, groundY(x, z) - 0.005, z), q, Sc.set(1, hh, 1));
      Q.im.setMatrixAt(n, M);
      if (dp) col.setHex((hay ? FESCUE_COLS : LONG_COLS)[(hash2(a, b, 6) * 9) | 0]).multiplyScalar(0.85 + 0.3 * hash2(a, b, 7));
      else col.setHSL(pc[0] - 0.012 + 0.03 * (hash2(a, b, 6) - 0.5), pc[1] * 0.85, pc[2] * (1.02 + 0.4 * (hash2(a, b, 7) - 0.5)));
      Q.im.setColorAt(n++, col);
    }
  Q.im.count = n;
  Q.im.instanceMatrix.needsUpdate = true;
  Q.im.instanceColor.needsUpdate = true;
}
let _mkBark = null;
function mkBarkMat() {
  if (!_mkBark) {
    _mkBark = new THREE.CanvasTexture(
      mkCanvas(128, (g, n, r) => {
        g.fillStyle = '#aaa';
        g.fillRect(0, 0, n, n);
        for (let i = 0; i < 700; i++) {
          const v = (70 + 170 * r()) | 0;
          g.fillStyle = `rgba(${v},${v},${v},.6)`;
          g.fillRect(r() * n, r() * n, 1 + r() * 3, 8 + r() * 26);
        }
      })
    );
    _mkBark.wrapS = _mkBark.wrapT = THREE.RepeatWrapping;
    _mkBark.repeat.set(2, 5);
  }
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: _mkBark });
  return m;
}

// a pine crown: flat tufts of needle cards at the ends of unseen limbs
// (thin: a tier of the common pine, fewer and smaller tufts)
function mkPine(seed, near, thin) {
  const r = mulberry32(seed),
    parts = [],
    n = near ? (thin ? 8 : 13) : thin ? 5 : 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r(),
      u = i / (n - 1),
      o = i === n - 1 ? 0 : (0.3 + 0.5 * r()) * (1 - u * 0.45),
      w = (0.34 + 0.16 * r()) * (near ? 1 : 1.3) * (thin ? 0.88 : 1),
      h = w * 0.55,
      b = mkBlob(near ? 30 : 12, 0.85, seed + i, near ? 1 : 0),
      m = new THREE.Matrix4().makeScale(w, h, w);
    m.setPosition(Math.cos(a) * o, 0.15 + u * 1.3, Math.sin(a) * o);
    b.applyMatrix4(m);
    parts.push(b);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, z] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 3]
  ]) {
    const A = [];
    for (const q of parts) for (const v of q.attributes[k].array) A.push(v);
    if (k === 'color')
      for (let i = 0; i < A.length; i += 3) {
        A[i] *= 0.3;
        A[i + 1] *= 0.4;
        A[i + 2] *= 0.22;
      }
    g.setAttribute(k, new THREE.Float32BufferAttribute(A, z));
  }
  g.userData.leaf = 1;
  g.userData.ghost = mkGhost(new THREE.SphereGeometry(1, 24, 16), 0.85, 0.85, 0.8);
  return g;
}
/* ===== ANIMALS ===== */
// The High animals: smooth tapered bodies with shaded coats in place of the boxes and balls, on the same pivots as the Standard ones, so the
// walking, grazing and hit boxes are untouched. A part is a tube through stations [x, y, z, half width, half depth, colour, belly colour, back colour].
function mkHide(tubes, segs = 14) {
  const P = [], N = [], K = [], X = new THREE.Vector3(1, 0, 0), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color(),
    d = new THREE.Color();
  for (const st of tubes) {
    const V = st.map(s => new THREE.Vector3(s[0], s[1], s[2]));
    let prev = null;
    const rings = st.map((s, i) => {
      t.subVectors(V[Math.min(i + 1, st.length - 1)], V[Math.max(i - 1, 0)]).normalize();
      a.copy(X).addScaledVector(t, -t.x).normalize(); b.crossVectors(t, a).normalize();
      // b points up, or forward on an upright part, at the first ring; each ring after follows the one before, or the tube twists where it leans past vertical
      if (prev ? b.dot(prev) < 0 : b.y < -.01 || (Math.abs(b.y) <= .01 && b.z < 0)) b.negate();
      prev = b.clone();
      return Array.from({ length: segs + 1 }, (_, k) => {
        const th = k / segs * TAU, cs = Math.cos(th), sn = Math.sin(th);
        const p = V[i].clone().addScaledVector(a, cs * s[3]).addScaledVector(b, sn * s[4]);
        const n = a.clone().multiplyScalar(cs / Math.max(s[3], .004)).addScaledVector(b, sn / Math.max(s[4], .004)).normalize();
        if (Array.isArray(s[5])) c.setRGB(...s[5]); else c.setHex(s[5]);   // (birds: plain numbers, tinted per bird)
        if (s[6] != null) c.lerp(d.setHex(s[6]), smooth(.35, .85, -sn));
        if (s[7] != null) c.lerp(d.setHex(s[7]), smooth(.55, 1, sn));   // a darker back
        return { p, n, k: [c.r, c.g, c.b] };
      });
    });
    const put = v => { P.push(v.p.x, v.p.y, v.p.z); N.push(v.n.x, v.n.y, v.n.z); K.push(...v.k); };
    const tri = (u, v, w) => {   // wound to face out
      const f = new THREE.Vector3().subVectors(v.p, u.p).cross(new THREE.Vector3().subVectors(w.p, u.p));
      put(u); if (f.dot(u.n) + f.dot(v.n) + f.dot(w.n) < 0) { put(w); put(v); } else { put(v); put(w); }
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < segs; k++) {
      const u = rings[i][k], v = rings[i][k + 1], w = rings[i + 1][k], z = rings[i + 1][k + 1];
      tri(u, v, w); tri(v, z, w);
    }
    for (const [i, sg] of [[0, -1], [rings.length - 1, 1]]) {   // the ends closed
      const n = new THREE.Vector3().subVectors(V[i], V[i - sg]).normalize(), mid = { p: V[i], n, k: rings[i][0].k };
      for (let k = 0; k < segs; k++) tri(mid, { ...rings[i][k], n }, { ...rings[i][k + 1], n });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  return g;
}
// a rounded lump (an ellipsoid sx, sy, sz at x, y, z) and a limb through points [x, y, z, radius], as tubes
const mkLump = (x, y, z, sx, sy, sz, c, belly, back) => [-1, -.87, -.55, 0, .55, .87, 1].map(u => { const k = Math.max(.06, Math.sqrt(1 - u * u)); return [x, y,
  z + u * sz, sx * k, sy * k, c, belly, back]; });
const mkLimb = (c, ...pts) => pts.map(p => [p[0], p[1], p[2], p[3], p[3], p[4] == null ? c : p[4]]);
const mkEye = (x, y, z, r) => mkLump(x, y, z, r, r, r, 0x0b0908);
function mkDeer(kind) {
  const fawn = kind === 'fawn', buck = kind === 'buck';
  const coat = fawn ? 0xa06c3e : buck ? 0x7a5638 : 0x8a6440, top = fawn ? 0x8a5a32 : 0x6b4a30, pale = 0xe9dfcc, dark = 0x4a3422, hoof = 0x1d1815, horn = 0xcab28a;
  const girth = buck ? 1.07 : fawn ? .9 : 1;
  const barrel = [   // rump to brisket
    [0, 1.0, -.66, .05, .07, coat], [0, .99, -.6, .15, .17, coat, pale], [0, .98, -.46, .2, .235, coat, pale], [0, .95, -.26, .19, .225, coat, pale],
      [0, .935, -.02, .18, .215, coat, pale],
    [0, .945, .2, .195, .245, coat, pale], [0, .97, .38, .19, .265, coat, pale], [0, .99, .52, .14, .21, coat, coat], [0, 1.02, .61, .05, .08, coat]
  ].map(s => [s[0], s[1], s[2], s[3] * girth, s[4], s[5], s[6], top]);
  const tubes = [barrel];
  if (fawn) for (let k = 0; k < 18; k++) {   // two broken rows of spots each side of the spine
    const sd = k % 2 ? 1 : -1, z = -.46 + (k >> 1) * .1 + (k % 3) * .015, y = 1.13 - (k % 4) * .018;
    tubes.push([[sd * (.11 + (k % 4) * .012), y - .012, z, .012, .012, pale], [sd * (.125 + (k % 4) * .012), y, z + .015, .024, .02, pale],
      [sd * (.11 + (k % 4) * .012), y + .01, z + .03, .01, .01, pale]]);
  }
  const body = mkHide(tubes, 18);
  // neck and head, from the pivot at the top of the chest
  const hp = [
    [[0, -.08, -.08, .12 * girth, .15, coat], [0, .08, .02, .095 * girth, .12, coat, pale], [0, .24, .09, .072 * girth, .085, coat, pale],
      [0, .37, .15, .062 * girth, .072, coat, pale], [0, .44, .18, .065, .07, coat]],
    // skull to muzzle
    [[0, .46, .1, .04, .05, coat], [0, .47, .17, .082, .085, coat], [0, .455, .27, .078, .078, coat, pale], [0, .425, .35, .05, .055, coat, pale],
      [0, .405, .43, .037, .04, coat, pale], [0, .4, .47, .034, .034, pale],
      [0, .4, .5, .028, .028, hoof], [0, .398, .515, .008, .008, hoof]]
  ];
  for (const sd of [-1, 1]) {
    hp.push([[sd * .066, .475, .27, .006, .006, hoof], [sd * .074, .475, .285, .017, .017, hoof], [sd * .066, .475, .3, .006, .006, hoof]]);   // eye
    // the ear: a cupped leaf out and up, pale inside
    hp.push([[sd * .055, .52, .16, .018, .018, coat], [sd * .11, .585, .15, .048, .016, coat, pale], [sd * .16, .64, .14, .042, .013, coat, pale],
      [sd * .2, .69, .13, .006, .006, dark]]);
    if (buck) {   // a beam out, up and forward, with three tines
      hp.push([[sd * .045, .53, .2, .018, .018, dark], [sd * .12, .66, .17, .016, .016, horn], [sd * .2, .77, .2, .014, .014, horn],
        [sd * .22, .83, .3, .012, .012, horn], [sd * .17, .86, .42, .004, .004, horn]]);
      for (const [x, y, z, h] of [[.09, .61, .19, .12], [.18, .75, .19, .18], [.22, .83, .29, .13]])
        hp.push([[sd * x, y, z, .011, .011, horn], [sd * (x + .005), y + h * .6, z + .01, .008, .008, horn], [sd * x, y + h, z + .03, .002, .002, horn]]);
    }
  }
  const head = mkHide(hp);
  // legs hang from their pivots, 0.8 m to the ground; the hind one has its hock
  const foot = z => [[0, -.73, z, .024, .028, dark], [0, -.755, z + .012, .03, .036, hoof], [0, -.8, z + .022, .034, .044, hoof]];
  const leg = mkHide([[[0, .1, 0, .04, .06, coat], [0, -.04, .005, .058, .085, coat], [0, -.2, .01, .036, .05, coat], [0, -.36, .012, .026, .032, coat],
    [0, -.41, .022, .029, .036, coat], [0, -.47, .012, .019, .022, dark], ...foot(.005)]], 10);
  const legB = mkHide([[[0, .14, .02, .05, .08, coat], [0, -.02, .03, .07, .13, coat], [0, -.18, .02, .046, .082, coat], [0, -.33, -.04, .028, .045, coat],
    [0, -.42, -.065, .027, .04, coat], [0, -.53, -.045, .018, .024, dark], ...foot(-.012)]], 10);
  const tail = mkHide([[[0, .02, .03, .045, .03, coat], [0, -.06, -.02, .065, .032, coat, pale], [0, -.16, -.035, .052, .026, coat, pale],
    [0, -.23, -.04, .008, .008, pale]]], 10);
  return { body, head, leg, legB, tail };
}
function mkElk(kind) {
  const bull = kind === 'bull-elk', coat = 0xa07b52, dark = bull ? 0x3f2b1e : 0x4f372a, pale = 0xdcc9a4, hoof = 0x241d18, horn = 0xd9c8a2;
  const body = mkHide([[
    [0, 1.0, -.68, .06, .08, pale], [0, .99, -.6, .17, .19, pale], [0, .98, -.46, .21, .25, coat, 0xc4ab82], [0, .95, -.26, .2, .24, coat, 0xc4ab82],
      [0, .935, -.02, .19, .23, coat, 0xc4ab82],
    [0, .945, .2, .2, .26, coat, 0xc4ab82, 0x8a6844], [0, .975, .38, .2, .285, coat, dark, 0x8a6844], [0, 1.0, .53, .15, .23, dark], [0, 1.03, .63, .05, .08, dark]
  ]], 18);
  const hp = [
    [[0, -.1, -.08, .13, .17, dark], [0, .08, .03, .11, .15, dark], [0, .25, .1, .085, .12, dark], [0, .39, .16, .072, .095, dark], [0, .46, .19, .07, .08, dark]],
    [[0, .47, .1, .04, .05, dark], [0, .48, .18, .09, .095, dark], [0, .465, .29, .085, .085, 0x6a4c36, pale], [0, .435, .38, .058, .062, 0x6a4c36, pale],
      [0, .415, .47, .045, .048, 0x6a4c36],
      [0, .42, .53, .033, .033, hoof], [0, .42, .55, .008, .008, hoof]]
  ];
  for (const sd of [-1, 1]) {
    hp.push(mkEye(sd * .08, .495, .3, .018), [[sd * .065, .54, .18, .02, .02, dark], [sd * .13, .57, .17, .052, .017, dark, pale],
      [sd * .2, .6, .16, .04, .012, dark, pale], [sd * .25, .62, .15, .006, .006, dark]]);
    if (bull) {   // the rack: a beam sweeping up and back with five tines
      const beam = [[.05, .55, .2], [.11, .75, .17], [.17, .93, .11], [.22, 1.08, 0], [.25, 1.17, -.14]];
      hp.push(beam.map((p, i) => [sd * p[0], p[1], p[2], .026 - i * .0045, .026 - i * .0045, horn]));
      for (const [x, y, z, len] of [[.08, .66, .19, .26], [.11, .76, .17, .24], [.16, .9, .12, .26], [.21, 1.05, .03, .3], [.24, 1.13, -.09, .18]])
        hp.push([[sd * x, y, z, .014, .014, horn], [sd * (x + .03), y + len * .45, z + len * .35, .01, .01, horn],
          [sd * (x + .02), y + len * .9, z + len * .38, .002, .002, horn]]);
    }
  }
  const foot = z => [[0, -.73, z, .028, .032, dark], [0, -.755, z + .012, .036, .042, hoof], [0, -.8, z + .024, .042, .05, hoof]];
  const leg = mkHide([[[0, .1, 0, .048, .075, dark], [0, -.05, .005, .068, .1, dark], [0, -.22, .01, .042, .06, dark], [0, -.37, .012, .031, .038, dark],
    [0, -.42, .022, .035, .043, dark], [0, -.49, .012, .023, .027, dark], ...foot(.005)]], 10);
  const legB = mkHide([[[0, .14, .02, .06, .095, coat], [0, -.02, .03, .082, .15, coat], [0, -.18, .02, .055, .095, dark], [0, -.33, -.035, .034, .052, dark],
    [0, -.42, -.06, .032, .046, dark], [0, -.53, -.04, .022, .029, dark], ...foot(-.012)]], 10);
  return { body, head: mkHide(hp), leg, legB, tail: mkHide([[[0, .03, .02, .03, .02, coat], [0, -.05, -.01, .045, .025, pale], [0, -.12, -.02, .008, .008, pale]]], 8) };
}
function mkTurkey(tom) {
  const dk = tom ? 0x3d2a1b : 0x5a4330, wing = tom ? 0x2c1e14 : 0x45331f, tip = tom ? 0xb98a52 : 0x8a6c47, skin = tom ? 0x7d9bc4 : 0x9fa7b0, legC = 0xb98f87,
    front = tom ? 0x4a3322 : 0x6a523c;
  const body = [[[0, .53, -.42, .04, .04, dk], [0, .52, -.3, .17, .15, dk], [0, .47, -.08, .255, .23, dk, front], [0, .46, .12, .25, .235, dk, front],
    [0, .44, .3, .17, .18, front], [0, .43, .42, .04, .05, front]]];
  for (const sd of [-1, 1]) body.push(   // a folded wing and its barred tips
    [[sd * .2, .54, .2, .03, .05, wing], [sd * .25, .52, .02, .035, .12, wing], [sd * .23, .49, -.2, .03, .1, wing], [sd * .17, .47, -.36, .006, .02, wing]],
    [[sd * .245, .45, .04, .008, .012, tip], [sd * .262, .445, -.1, .01, .032, tip], [sd * .22, .445, -.27, .008, .022, tip], [sd * .18, .45, -.35, .004, .004, wing]]);
  const feather = (a, len, y0, z0, lean, c, end) => {   // one tail feather: a flat leaf out from the root at angle a from upright
    const at = t => [Math.sin(a) * len * t, y0 + Math.cos(a) * len * t * Math.cos(lean), z0 - len * t * Math.sin(lean)];
    return [[...at(0), .018, .006, c], [...at(.45), .052, .006, c], [...at(.82), .062, .005, c], [...at(.9), .055, .004, end], [...at(1), .02, .003, end]];
  };
  if (tom) {
    for (let k = -6; k <= 6; k++) body.push(feather(k * .2, .62 - Math.abs(k) * .006, .5, -.36, .35 + (k % 2) * .03, k % 2 ? 0x6a4a2c : 0x4a3220, 0xd9c9a6));
    body.push(mkLimb(0x1c1410, [0, .43, .37, .02], [0, .33, .42, .016], [0, .24, .43, .006]));   // the beard
  } else for (let k = -2; k <= 2; k++) body.push([[k * .03, .52, -.34, .03, .012, dk], [k * .07, .5, -.52, .05, .01, k % 2 ? 0x6a5236 : 0x543f2b],
    [k * .1, .46, -.7, .02, .004, tip]]);
  const head = [mkLimb(skin, [0, -.02, -.01, .08, dk], [0, .08, .02, .045], [0, .2, .08, .035], [0, .28, .11, .042]), mkLump(0, .32, .14, .06, .06, .085, skin),
    mkLimb(0xd8c9a0, [0, .315, .2, .028], [0, .3, .25, .012], [0, .29, .275, .003]), mkLimb(0xc8302a, [0, .29, .19, .014], [0, .23, .16, .022], [0, .18, .14, .007]),
    mkEye(-.05, .34, .17, .012), mkEye(.05, .34, .17, .012)];
  if (tom) head.push(mkLump(0, .39, .14, .028, .035, .03, 0xc8302a));
  const toe = x => mkLimb(legC, [0, -.31, .0, .02], [x * .6, -.322, .06, .016], [x, -.328, .12, .005]);
  const leg = [mkLimb(legC, [0, .06, -.01, .06, dk], [0, -.08, 0, .033, dk], [0, -.17, .01, .02], [0, -.31, 0, .019]), toe(0), toe(.075), toe(-.075)];
  return { body: mkHide(body, 14), head: mkHide(head, 10), leg: mkHide(leg, 8) };
}
function mkCoyote() {
  const gray = 0x9aa0a8, dark = 0x5a5f66, pale = 0xf2f2ee, tan = 0xa9a79f, black = 0x1f1c1a;
  const body = [[[0, .57, -.45, .03, .04, gray], [0, .57, -.37, .1, .12, gray, pale, dark], [0, .555, -.2, .12, .14, gray, pale, dark],
    [0, .55, 0, .115, .135, gray, pale, dark], [0, .555, .2, .135, .165, gray, pale, dark],
    [0, .56, .36, .12, .15, gray, pale], [0, .55, .46, .05, .07, pale]]];
  const head = [mkLimb(gray, [0, -.05, -.03, .09], [0, .08, .08, .065], [0, .19, .17, .058]), mkLump(0, .235, .2, .09, .082, .11, gray, pale),
    [[0, .215, .25, .058, .05, tan, pale], [0, .185, .34, .036, .034, tan, pale], [0, .18, .43, .026, .025, tan, pale], [0, .185, .465, .019, .018, black],
      [0, .185, .48, .005, .005, black]]];
  for (const sd of [-1, 1]) head.push([[sd * .05, .29, .17, .034, .016, gray], [sd * .065, .36, .17, .03, .012, gray, pale], [sd * .082, .43, .165, .004, .004, dark]],
    mkEye(sd * .058, .265, .285, .015));
  const leg = [mkLimb(gray, [0, .06, 0, .045], [0, -.08, .004, .042], [0, -.24, 0, .025, tan], [0, -.29, .008, .025, tan], [0, -.49, .012, .018, tan],
    [0, -.53, .028, .026, black], [0, -.55, .06, .016, black])];
  const tail = [mkLimb(gray, [0, .02, .03, .035], [0, -.03, -.14, .06], [0, -.06, -.3, .078], [0, -.07, -.45, .065], [0, -.07, -.56, .045, black],
    [0, -.07, -.63, .006, black])];
  return { body: mkHide(body, 16), head: mkHide(head, 12), leg: mkHide(leg, 8), tail: mkHide(tail, 10) };
}
function mkBear() {
  const c0 = 0x241d17, c1 = 0x1b1511, c2 = 0x2f261f, c3 = 0x120e0b, tan = 0x8f6e47, tanD = 0x6c5034, claw = 0xb9b09e, nose = 0x0a0908;
  const body = [[[0, .62, -.8, .06, .07, c1], [0, .63, -.66, .25, .25, c1, c3], [0, .62, -.45, .33, .31, c1, c3, c0], [0, .59, -.18, .3, .29, c0, c3, c2],
    [0, .61, .06, .29, .3, c0, c3, c2], [0, .69, .26, .29, .31, c2, c3],
    [0, .63, .45, .24, .27, c0, c3], [0, .58, .58, .12, .15, c0], [0, .57, .63, .03, .04, c0]], mkLump(0, .68, -.79, .055, .06, .05, c1)];
  const head = [[[0, .02, -.1, .14, .15, c0], [0, 0, .03, .2, .2, c0], [0, -.005, .15, .19, .185, c0], [0, -.005, .26, .14, .135, c1],
    [0, -.04, .34, .086, .08, tan, tanD], [0, -.045, .43, .066, .058, tan, tanD],
    [0, -.035, .49, .046, .038, nose], [0, -.035, .52, .012, .01, nose]]];
  for (const sd of [-1, 1]) head.push(mkLump(sd * .13, .15, .16, .062, .068, .03, c2), mkLump(sd * .128, .148, .182, .034, .04, .016, tanD), mkEye(sd * .092, .045, .33,
    .019));
  const leg = hind => {
    // a thick upper leg that swells into the shoulder or haunch and tapers to the paw: [y, z, half width, half depth, colour]
    const w = hind ? 1.2 : 1, z0 = hind ? -.02 : 0, up = hind ? c2 : c0;
    const run = hind
      ? [[.14, -.04, .11, .15, up], [.02, -.04, .14, .2, up], [-.12, -.02, .125, .17, up], [-.26, .015, .095, .11, c1], [-.38, .01, .08, .088, c1], [-.46, .03, .083, .095, c3]]
      : [[.2, -.02, .08, .11, up], [.08, -.01, .125, .165, up], [-.08, 0, .12, .15, up], [-.24, .005, .094, .11, c1], [-.38, .012, .076, .086, c1], [-.46, .03, .08, .092, c3]];
    const parts = [run.map(q => [0, q[0], q[1] + z0 * .5, q[2], q[3], q[4]])];
    parts.push([[0, -.455, -.03, .05 * w, .04, c3], [0, -.462, .08, .082 * w, .046, c3], [0, -.47, hind ? .2 : .17, .072 * w, .032, c3],
      [0, -.475, hind ? .23 : .2, .03, .012, c3]]);
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * .032, z = hind ? .2 : .17; parts.push(mkLimb(claw, [x, -.47, z, .009], [x, -.478, z + .055, .006],
      [x, -.495, z + .08, .001])); }
    return mkHide(parts, 12);
  };
  return { body: mkHide(body, 20), head: mkHide(head, 16), fleg: leg(false), hleg: leg(true) };
}
function mkSquirrel(fox) {
  const fur = fox ? 0x9a6238 : 0x7f7c76, pale = fox ? 0xd9a06a : 0xe2ddd2, dark = 0x2a2420;
  const body = [[[0, .095, -.14, .012, .014, fur], [0, .09, -.09, .058, .062, fur, pale], [0, .095, 0, .062, .066, fur, pale], [0, .12, .08, .048, .056, fur, pale],
    [0, .15, .11, .034, .038, fur, pale]],
    mkLump(0, .17, .135, .047, .047, .06, fur, pale), mkLimb(dark, [0, .162, .18, .016], [0, .16, .2, .004])];
  for (const sd of [-1, 1]) body.push(mkLimb(fur, [sd * .028, .2, .115, .016], [sd * .034, .235, .11, .009],
    [sd * .036, .255, .108, .001]), mkEye(sd * .036, .182, .165, .01),
    mkLimb(fur, [sd * .035, .09, .06, .022], [sd * .042, .02, .085, .012],
      [sd * .042, .008, .11, .008]), mkLump(sd * .05, .065, -.06, .032, .052, .062, fur), mkLimb(fur, [sd * .05, .03, -.06, .018], [sd * .05, .008, 0, .01]));
  const tail = [[[0, .01, .02, .016, .016, fur], [0, .03, -.06, .045, .048, fur, pale], [0, .09, -.11, .062, .06, fur, pale], [0, .16, -.11, .068, .064, fur, pale],
    [0, .22, -.075, .056, .052, fur, pale], [0, .245, -.02, .034, .032, pale], [0, .24, .015, .004, .004, pale]]];
  return { body: mkHide(body, 10), tail: mkHide(tail, 12) };
}
function mkBirdParts() {
  const bk = [.62, .62, .66], nk = [.55, .55, .6], under = [.9, .9, .92], tl = [.35, .35, .38], beak = [1, .71, .23];
  const body = mkHide([[[0, .005, -.19, .02, .012, bk], [0, 0, -.11, .072, .062, bk, under], [0, 0, .02, .1, .09, bk, under], [0, .02, .12, .072, .07, bk, under],
    [0, .055, .18, .05, .05, nk], [0, .062, .23, .057, .057, nk], [0, .056, .28, .026, .026, nk]],
    [[0, .055, .275, .017, .014, beak], [0, .05, .33, .002, .002, beak]], [[0, .005, -.16, .03, .012, tl], [0, 0, -.27, .058, .008, tl], [0, 0, -.36, .07, .004, tl]],
      mkLump(-.042, .08, .245, .009, .009, .009, [.02, .02, .02]), mkLump(.042, .08, .245, .009, .009, .009, [.02, .02, .02])], 8);
  // the wing: a rounded leading edge and fingered flight feathers at the tip
  const lead = [[0, .11], [.18, .13], [.36, .09], [.52, .03], [.62, -.05]], trail = [[0, -.13], [.18, -.14], [.3, -.11], [.34, -.15], [.42, -.09], [.47, -.13],
    [.53, -.08], [.6, -.11]];
  const out = [...lead, ...trail.slice().reverse()], P = [], K = [], shade = x => { const t = clamp(x / .62, 0, 1); return [.7 - .4 * t, .7 - .4 * t, .74 - .4 * t]; };
  for (const f of THREE.ShapeUtils.triangulateShape(out.map(q => new THREE.Vector2(q[0],
    q[1])), [])) for (const i of f) { const [x, z] = out[i]; P.push(x, .03 * Math.sin(Math.PI * clamp(x / .62, 0, 1)), z); K.push(...shade(x)); }
  const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wing.setAttribute('color',
    new THREE.Float32BufferAttribute(K, 3)); wing.computeVertexNormals();
  return { body, wing };
}
function mkCow(coat) {
  const base = coat === 'brown' ? 0x6e4527 : coat === 'black' ? 0x211f1e : 0xf3f1ea, pale = 0xe9c9c0, dark = 0x1e1c1b, horn = 0xe8e0c8, holstein = coat === 'holstein';
  const barrel = [[0, 1.14, -1.02, .06, .08, base], [0, 1.12, -.92, .3, .33, base], [0, 1.07, -.64, .41, .41, base], [0, 1.0, -.25, .42, .46, base],
    [0, 1.0, .15, .41, .45, base], [0, 1.08, .55, .39, .42, base], [0, 1.12, .85, .28, .33, base], [0, 1.15, .98, .08, .1, base]];
  if (coat === 'brown') barrel.forEach(s => (s[6] = 0x8c5c36));
  const fine = barrel.flatMap((s, i) => (i + 1 < barrel.length ? [0, .25, .5, .75].map(t => s.map((v, k) => (k < 5 ? lerp(v, barrel[i + 1][k], t) : v))) : [s]));
  const bp = [holstein ? fine : barrel, mkLump(0, .63, -.45, .17, .13, .19, pale)];
  for (const sd of [-1, 1]) bp.push(mkLimb(pale, [sd * .07, .58, -.4, .03], [sd * .08, .5, -.38, .018]));
  const body = mkHide(bp, holstein ? 48 : 24);
  if (holstein) {   // the black patches, painted onto the hide
    const p = body.attributes.position, k = body.attributes.color, spots = [[.4, 1.2, .15, .34], [-.38, 1.12, -.5, .34], [.34, .92, .55, .28], [-.42, 1.0, .12, .2],
      [0, 1.45, -.1, .26], [-.3, 1.35, .7, .24], [.3, 1.3, -.75, .25]], c = new THREE.Color(dark);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), wob = .05 * Math.sin(x * 17 + z * 11) * Math.sin(y * 13 - z * 7);
      if (y > .75 && spots.some(q => Math.hypot(x - q[0], y - q[1], z - q[2]) < q[3] + wob)) k.setXYZ(i, c.r, c.g, c.b);
    }
  }
  const face = holstein ? dark : base;
  const hp = [mkLimb(base, [0, -.1, -.08, .24], [0, .04, .18, .17], [0, .02, .42, .14]), [[0, 0, .34, .09, .09, face], [0, -.03, .45, .16, .16, face],
    [0, -.12, .6, .13, .14, face], [0, -.19, .74, .11, .09, face], [0, -.2, .8, .115, .085, pale], [0, -.21, .875, .07, .05, pale]]];
  for (const sd of [-1, 1]) hp.push([[sd * .11, .06, .44, .04, .03, base], [sd * .24, .1, .44, .085, .03, base, pale], [sd * .36, .08, .44, .012, .008, base]],
    mkLimb(horn, [sd * .09, .12, .41, .032], [sd * .17, .19, .41, .022],
      [sd * .19, .26, .45, .004]), mkEye(sd * .135, -.02, .58, .024), mkEye(sd * .06, -.2, .865, .014));
  const sock = holstein ? 0xf3f1ea : base;
  const leg = [mkLimb(base, [0, .12, 0, .1], [0, -.14, 0, .105], [0, -.42, .005, .066], [0, -.52, .015, .068, sock], [0, -.86, .005, .048, sock],
    [0, -.95, .012, .062, sock], [0, -.96, .014, .07, dark], [0, -1.03, .025, .082, dark])];
  const tail = [mkLimb(base, [0, .03, .04, .04], [0, -.35, -.02, .028], [0, -.66, -.02, .022]), mkLimb(coat === 'brown' ? 0x3a2412 : dark, [0, -.62, -.02, .03],
    [0, -.76, -.02, .085], [0, -.95, -.02, .01])];
  return { body, head: mkHide(hp, 14), leg: mkHide(leg, 10), tail: mkHide(tail, 8) };
}
function mkPdog() {
  const fur = 0xb99a6b, belly = 0xe2d2ac, dark = 0x2a2118;
  const body = [[[0, 0, 0, .05, .05, fur], [0, .05, 0, .072, .07, fur, belly], [0, .13, .005, .068, .062, fur, belly], [0, .2, .01, .052, .048, fur, belly],
    [0, .26, .015, .035, .034, fur]]];
  // (the tube runs upward, so its front is the belly side of the ellipse: the pale bib is a lump of its own)
  body.push(mkLump(0, .12, .045, .045, .085, .03, belly));
  for (const sd of [-1, 1]) body.push(mkLump(sd * .035, .015, .035, .03, .02, .05, fur), mkLimb(fur, [sd * .05, .19, .03, .02], [sd * .055, .15, .07, .012],
    [sd * .035, .13, .09, .009]));
  const head = [mkLump(0, 0, .01, .056, .052, .062, fur, belly), mkLump(0, -.015, .058, .032, .027, .038, belly), mkLump(0, -.003, .097, .012, .01, .01, dark)];
  for (const sd of [-1, 1]) head.push(mkEye(sd * .037, .016, .05, .012), mkLump(sd * .043, .05, -.005, .015, .018, .009, fur));
  return { body: mkHide(body, 10), head: mkHide(head, 10), tail: mkHide([mkLimb(fur, [0, 0, .01, .012], [0, 0, -.06, .018], [0, 0, -.1, .018, dark],
    [0, 0, -.135, .003, dark])], 8) };
}
function mkGopher() {
  const brown = 0x8a6238, cream = 0xc9a672, dark = 0x6e4c2b;
  const mound = mkHide([mkLump(0, -.02, 0, .82, .15, .82, 0x7d5c3b), mkLump(0, .12, 0, .44, .05, .44, 0x1d140d)], 20);
  const body = [mkLump(0, .3, 0, .2, .32, .18, brown), mkLump(0, .28, .09, .14, .22, .1, cream)];
  for (const sd of [-1, 1]) body.push(mkLimb(dark, [sd * .17, .43, .04, .055], [sd * .2, .3, .13, .04],
    [sd * .17, .21, .17, .035]), mkLump(sd * .17, .2, .18, .05, .035, .055, cream));
  const head = [mkLump(0, 0, 0, .15, .14, .16, brown), mkLump(-.045, -.035, .12, .06, .055, .08, cream), mkLump(.045, -.035, .12, .06, .055, .08, cream), mkLump(0, .005,
    .215, .03, .025, .024, 0x2a1a14)];
  for (const sd of [-1, 1]) head.push([[sd * .019, -.07, .212, .016, .006, 0xfdfbf0], [sd * .019, -.13, .212, .015, .006, 0xfdfbf0]],
    mkEye(sd * .07, .045, .14, .022), mkLump(sd * .115, .12, -.01, .042, .05, .022, dark));
  return { mound, body: mkHide(body, 16), head: mkHide(head, 12) };
}
function mkReindeer(nose) {
  const fur = 0x8a5a34, tan = 0xb98c5e, horn = 0xd8c39a, black = 0x1d1b1c, r = nose ? .11 : .05;
  const P = [[[0, .02, -.76, .06, .08, tan], [0, .02, -.6, .24, .27, fur, tan], [0, 0, -.25, .29, .32, fur, tan], [0, 0, .2, .3, .34, fur, tan],
    [0, .03, .55, .23, .28, fur, tan], [0, .06, .72, .08, .1, fur]],
    mkLimb(fur, [0, .08, .45, .17], [0, .36, .63, .12], [0, .6, .78, .11]), [[0, .66, .7, .09, .09, fur], [0, .66, .86, .17, .18, fur],
      [0, .62, 1.02, .12, .12, fur, tan], [0, .6, 1.16, .075, .075, tan], [0, .61, 1.22, .03, .03, tan]],
    mkLump(0, .63, 1.22, r, r, r, nose ? 0xff2a1a : black), mkLimb(0xb81f24, [0, .24, .5, .17], [0, .3, .6, .17])];
  for (const sd of [-1, 1]) P.push(mkLimb(horn, [sd * .08, .8, .8, .035], [sd * .16, 1.05, .74, .028], [sd * .24, 1.24, .76, .016], [sd * .27, 1.36, .72, .004]),
    mkLimb(horn, [sd * .18, 1.08, .75, .022], [sd * .3, 1.16, .88, .004]), mkLimb(horn, [sd * .12, .95, .77, .022], [sd * .17, 1.05, .9, .004]),
    [[sd * .1, .76, .76, .03, .02, fur], [sd * .2, .83, .74, .05, .018, fur, tan], [sd * .27, .87, .73, .006, .006, fur]], mkEye(sd * .125, .7, .99, .026));
  const legs = [];
  for (const sd of [-1, 1]) legs.push(mkLimb(fur, [sd * .17, .06, 0, .085], [sd * .17, -.22, .02, .055], [sd * .17, -.32, -.01, .042], [sd * .17, -.58, 0, .036],
    [sd * .17, -.62, .02, .06, black], [sd * .17, -.69, .04, .07, black]));
  return { body: mkHide(P, 14), legs: mkHide(legs, 8) };
}
const MK_ANIMALS = { deer: mkDeer, elk: mkElk, turkey: mkTurkey, coyote: mkCoyote, bear: mkBear, squirrel: mkSquirrel, bird: mkBirdParts, cow: mkCow, pdog: mkPdog,
  gopher: mkGopher, reindeer: mkReindeer };
/* ===== PEOPLE AND CARTS ===== */
// The High golf cart and people: rounded bodywork and jointed figures in place of the Standard boxes, the same size and in the same places. They are
// parts for mergeParts with `smooth` set, which keeps their own normals. Nothing here is solid: the colliders are the engine's.
const mkPart = (g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => ({ g, c, smooth: true,
  m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)) });
// a box with rounded edges (radius r, k steps round each edge)
function mkRBox(w, h, d, r, k = 3) {
  const n = 2 * k + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n), P = g.attributes.position, N = g.attributes.normal, v = [0, 0, 0], q = [0, 0, 0], size = [w, h, d];
  for (let i = 0; i < P.count; i++) {
    for (let a = 0; a < 3; a++) {
      const half = size[a] / 2, rr = Math.min(r, half), j = Math.round(([P.getX(i), P.getY(i), P.getZ(i)][a] + .5) * n);
      v[a] = j <= k ? -half + rr * j / k : half - rr * (n - j) / k;
      q[a] = clamp(v[a], rr - half, half - rr);
    }
    const dx = v[0] - q[0], dy = v[1] - q[1], dz = v[2] - q[2], l = Math.hypot(dx, dy, dz) || 1, rr = Math.min(r, w / 2, h / 2, d / 2);
    P.setXYZ(i, q[0] + dx / l * rr, q[1] + dy / l * rr, q[2] + dz / l * rr); N.setXYZ(i, dx / l, dy / l, dz / l);
  }
  return g;
}
const mkRB = (w, h, d, r, x, y, z, c, rx, ry, rz) => mkPart(mkRBox(w, h, d, r), c, x, y, z, rx, ry, rz);
const mkBall = (sx, sy, sz, x, y, z, c, seg = 12) => mkPart(new THREE.SphereGeometry(1, seg, Math.max(6, seg - 4)), c, x, y, z, 0, 0, 0, sx, sy, sz);
// a round bar from a to b
function mkBar(a, b, r, c, seg = 10) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, seg);
  const Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return { g, c, smooth: true, m: new THREE.Matrix4().compose(A.addScaledVector(d, L / 2), Q, new THREE.Vector3(1, 1, 1)) };
}
// bodywork: a side profile [z, y]... given its width, the edges rounded over
function mkShell(pts, width, c, bev = .06) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bev, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 4, curveSegments: 4 });
  return mkPart(g, c, width / 2 - bev, 0, 0, 0, -Math.PI / 2);
}
// a seated person facing +z: the hips at (x, .72 + dy, -.08 + dz), the hands at `hands` [dx from x, y, z]
function mkSeated({ x = 0, dy = 0, dz = 0, shirt, pants, cap, skin = CART_SKIN, hair = CART_HAIR, hands = [.12, .94, .34] }) {
  const Y = y => y + dy, Z = z => z + dz, shoe = 0x1c1c1e, T = [], P = [];
  const at = (px, y, z, ...more) => [x + px, Y(y), Z(z), ...more];
  // torso (hips to neck), with a belt
  T.push([at(0, .69, -.09, .12, .085, pants), at(0, .76, -.1, .165, .115, pants), at(0, .83, -.1, .158, .11, pants), at(0, .85, -.1, .156, .108, 0x23201d),
    at(0, .87, -.1, .156, .108, shirt), at(0, 1.04, -.11, .17, .115, shirt), at(0, 1.2, -.1, .2, .127, shirt), at(0, 1.3, -.09, .19, .11, shirt),
    at(0, 1.36, -.08, .1, .078, shirt), at(0, 1.38, -.078, .055, .055, shirt)]);
  T.push(mkLimb(skin, at(0, 1.33, -.08, .055), at(0, 1.44, -.065, .05)));
  for (const s of [-1, 1]) {
    const h = [s * hands[0], hands[1], hands[2]], el = [s * .285, (1.25 + h[1]) / 2 - .09, (h[2] - .09) / 2 - .02];
    // thigh, shin
    T.push(mkLimb(pants, at(s * .085, .74, -.09, .088), at(s * .093, .735, .1, .08), at(s * .097, .72, .3, .064)));
    T.push(mkLimb(pants, at(s * .097, .73, .3, .064), at(s * .098, .56, .34, .057), at(s * .098, .39, .4, .043)));
    // short sleeve, then the bare arm to the wrist
    T.push(mkLimb(shirt, at(s * .15, 1.26, -.1, .062), at(s * .24, 1.23, -.09, .054), at((s * .24 + el[0]) / 2, (1.24 + el[1]) / 2, (el[2] - .09) / 2, .048)));
    T.push(mkLimb(skin, at((s * .24 + el[0]) / 2, (1.24 + el[1]) / 2, (el[2] - .09) / 2, .041), at(el[0], el[1], el[2], .039),
      at((el[0] + h[0]) / 2, (el[1] + h[1]) / 2, (el[2] + h[2]) / 2, .035), at(h[0], h[1], h[2] - .03, .026)));
    P.push(mkBall(.032, .028, .045, x + h[0], Y(h[1]), Z(h[2]), skin, 10));
    P.push(mkRB(.105, .08, .24, .037, x + s * .098, Y(.345), Z(.45), shoe));
    P.push(mkBall(.018, .03, .022, x + s * .103, Y(1.485), Z(-.06), skin, 8), mkBall(.012, .009, .006, x + s * .036, Y(1.505), Z(.045), 0x241a15, 8));
  }
  P.push({ g: mkHide(T, 12), c: 0xffffff, smooth: true });
  // head: skull, jaw, nose, hair at the back and sides, then the cap and its brim
  P.push(mkBall(.103, .122, .11, x, Y(1.505), Z(-.058), skin, 18), mkBall(.082, .062, .085, x, Y(1.45), Z(-.032), skin, 14));
  P.push(mkBall(.019, .03, .026, x, Y(1.478), Z(.052), skin, 8), mkBall(.11, .11, .1, x, Y(1.51), Z(-.088), hair, 16));
  P.push(mkPart(new THREE.SphereGeometry(1, 18, 8, 0, TAU, 0, Math.PI / 2), cap, x, Y(1.555), Z(-.06), -.08, 0, 0, .118, .09, .128));
  P.push(mkRB(.15, .022, .13, .01, x, Y(1.552), Z(.085), cap, .1));
  return P;
}
function mkCartBody(riders) {
  const body = 0xfcfbf6, black = 0x1a1a1c, seat = 0xb89f6e, post = 0x2a2b2e, chrome = 0xc7cbd0, trim = 0x3a7a52, P = [];
  P.push(mkRB(1.04, .11, 2.15, .045, 0, .26, 0, black));   // chassis and floor
  P.push(mkShell([[.42, .36], [1.2, .36], [1.25, .47], [1.21, .6], [1.08, .72], [.88, .81], [.66, .86], [.54, .85], [.46, .74], [.42, .55]], 1.14, body, .08));
  P.push(mkShell([[-.3, .34], [-1.2, .34], [-1.25, .5], [-1.21, .67], [-1.08, .73], [-.4, .73], [-.3, .66]], 1.16, body, .07));
  P.push(mkRB(.96, .07, .2, .03, 0, .855, .57, black));   // the dash and its cup holders
  for (const x of [-.33, .33]) P.push(mkBar([x, .86, .57], [x, .905, .57], .045, post, 12));
  P.push(mkRB(1.12, .15, .13, .06, 0, .33, 1.23, black), mkRB(1.14, .17, .15, .065, 0, .36, -1.24, black));   // bumpers
  for (const x of [-.37, .37]) {   // lamps
    P.push(mkRB(.15, .06, .03, .014, x, .57, 1.232, 0xf4f1dc), mkRB(.17, .08, .02, .009, x, .57, 1.228, post), mkRB(.13, .09, .04, .018, x * 1.24, .57, -1.232, 0xb8231c));
  }
  for (const s of [-1, 1]) {
    P.push(mkRB(.07, .22, 1.3, .033, s * .57, .47, -.1, body), mkRB(.09, .06, 1.0, .025, s * .58, .34, .05, black));   // side panel and step
    P.push(mkBar([s * .55, .7, .72], [s * .56, 1.84, .58], .022, post), mkBar([s * .55, .7, -.78], [s * .57, 1.84, -.9], .022, post));
    P.push(mkBar([s * .56, 1.84, .58], [s * .57, 1.84, -.9], .02, post));
    P.push(mkBar([s * .55, .62, -.3], [s * .55, .9, -.27], .018, chrome), mkBar([s * .55, .9, -.27], [s * .55, .87, .02], .02, chrome));   // hip rest
    for (const z of [.85, -.78]) P.push(mkPart(new THREE.TorusGeometry(.295, .045, 10, 24, Math.PI), body, s * .57, .23, z, 0, Math.PI / 2, 0, 1, 1, 2.6));
  }
  P.push(mkRB(1.34, .09, 2.02, .042, 0, 1.875, -.11, black), mkRB(1.18, .05, 1.82, .025, 0, 1.93, -.11, 0x262628));   // the canopy
  P.push(mkRB(1.02, .14, .46, .065, 0, .565, -.02, seat), mkRB(1.02, .4, .12, .057, 0, .84, -.3, seat, -.08));
  P.push(mkRB(.012, .11, .46, .005, 0, .59, -.02, 0x98825a), mkRB(.012, .34, .13, .005, 0, .84, -.296, 0x98825a, -.08));   // the seam between the two seats
  P.push(mkRB(1.12, .3, .34, .08, 0, .42, -.12, body));
  for (const [bx, c] of [[-.29, 0x24364f], [.29, 0x6a2a2e]]) {   // two golf bags: the body, a pocket, the collar, a strap and clubs
    P.push(mkPart(new THREE.CylinderGeometry(.135, .11, .84, 18), c, bx, .98, -1.04, -.12), mkRB(.17, .36, .09, .04, bx, .86, -1.14, c, -.12));
    P.push(mkPart(new THREE.TorusGeometry(.132, .022, 8, 18), trim, bx, 1.39, -1.09, Math.PI / 2 - .12), mkBar([bx - .1, 1.3, -1.2], [bx - .07, .8, -1.16], .012, black, 6));
    for (let i = 0; i < 6; i++) {
      const hx = bx + (i % 3 - 1) * .065, hz = -1.09 + (i < 3 ? -.045 : .045), top = 1.55 + (i * 37 % 5) * .025;
      P.push(mkBar([hx, 1.34, hz], [hx, top, hz - .03], .007, chrome, 6));
      if (i < 3) P.push(mkBall(.042, .033, .05, hx, top + .015, hz - .02, i === 1 ? trim : black, 10));
      else P.push(mkRB(.025, .04, .085, .01, hx, top, hz - .005, chrome, .3));
    }
  }
  P.push(mkBar([CART_RIDERS[0].x, .76, .56], [CART_RIDERS[0].x, .9, .38], .022, black));   // steering column and wheel
  P.push(mkPart(new THREE.TorusGeometry(.14, .018, 8, 24), black, CART_RIDERS[0].x, .91, .37, -.47));
  for (const a of [0, 2.1, -2.1]) P.push(mkBar([CART_RIDERS[0].x, .91, .37], [CART_RIDERS[0].x + .13 * Math.sin(a), .91 + .116 * Math.cos(a), .37 - .058 * Math.cos(a)], .01,
    black, 6));
  if (riders) for (const [i, R] of CART_RIDERS.entries()) {
    P.push(...mkSeated({ x: R.x, shirt: R.shirt, cap: R.shirt, pants: CART_PANTS, hands: i ? [.09, .85, .16] : [.12, .95, .33] }));
  }
  const geo = mergeParts(P); for (const p of P) p.g.dispose(); return geo;
}
// a wheel, its axle along y: a rounded tyre, a dished silver rim with five spokes (so its spin shows)
function mkCartWheel() {
  const tyre = [[.135, -.078], [.17, -.092], [.205, -.088], [.226, -.064], [.232, -.02], [.232, .02], [.226, .064], [.205, .088], [.17, .092], [.135, .078], [.135, -.078]];
  const P = [mkPart(new THREE.LatheGeometry(tyre.map(p => new THREE.Vector2(p[0], p[1])), 32), 0x18181a)];
  P.push(mkPart(new THREE.CylinderGeometry(.14, .14, .11, 28), 0x6d7075), mkPart(new THREE.TorusGeometry(.128, .014, 8, 28), 0xd5d8dc, 0, .078, 0, Math.PI / 2),
    mkPart(new THREE.TorusGeometry(.128, .014, 8, 28), 0xd5d8dc, 0, -.078, 0, Math.PI / 2), mkPart(new THREE.CylinderGeometry(.048, .048, .18, 16), 0xc7cbd0));
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    P.push(mkRB(.1, .165, .032, .012, Math.cos(a) * .082, 0, -Math.sin(a) * .082, 0xc7cbd0, 0, a));
  }
  const geo = mergeParts(P); for (const p of P) p.g.dispose(); return geo;
}
// an Augusta patron: the four instanced pieces of dressPatrons, each tinted whole (few sides: there can be thousands)
function mkPatron() {
  const one = tubes => mkHide(tubes, 7), W = 0xffffff;
  const legs = one([-1, 1].map(s => mkLimb(W, [s * .085, .82, 0, .088], [s * .09, .45, .01, .062], [s * .092, .09, 0, .05], [s * .092, .03, .04, .062],
    [s * .092, .025, .13, .02])));
  const body = one([[[0, .8, 0, .16, .11, W], [0, 1.02, 0, .165, .115, W], [0, 1.27, 0, .22, .13, W], [0, 1.4, 0, .19, .1, W], [0, 1.47, 0, .05, .05, W]],
    ...[-1, 1].map(s => mkLimb(W, [s * .18, 1.37, 0, .065], [s * .265, 1.24, 0, .052], [s * .285, 1.08, .005, .042]))]);
  // (the head carries the bare skin: neck, face, forearms and hands)
  const head = one([[[0, 1.44, 0, .048, .048, W], [0, 1.5, .01, .09, .095, W], [0, 1.58, 0, .112, .118, W], [0, 1.66, -.005, .095, .1, W], [0, 1.7, -.005, .04, .045, W]],
    ...[-1, 1].map(s => mkLimb(W, [s * .285, 1.09, .005, .037], [s * .29, .94, .025, .03], [s * .29, .87, .04, .033], [s * .29, .82, .045, .016]))]);
  const cap = mergeParts([mkPart(new THREE.SphereGeometry(1, 10, 4, 0, TAU, 0, Math.PI / 2), W, 0, 1.64, 0, 0, 0, 0, .128, .09, .134),
    mkPart(new THREE.CylinderGeometry(.11, .11, .016, 10), W, 0, 1.648, .09, .08, 0, 0, 1, 1, .9)]);
  return { legs, body, head, cap };
}
// the grounds crew's machines, the sizes of the Standard ones (rollerGeo, mowerGeo)
const mkDone = P => { const geo = mergeParts(P); for (const p of P) p.g.dispose(); return geo; };
// a tyre and hub, its axle along x, resting on the ground at (x, z)
function mkTyre(x, z, r, w, dk, hub) {
  const h = w / 2, pts = [[r * .55, -h * .85], [r * .82, -h], [r * .95, -h * .8], [r, -h * .45], [r, h * .45], [r * .95, h * .8], [r * .82, h], [r * .55, h * .85],
    [r * .55, -h * .85]];
  const P = [mkPart(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 24), dk, x, r, z, 0, 0, Math.PI / 2),
    mkPart(new THREE.CylinderGeometry(r * .58, r * .58, w * .72, 20), hub, x, r, z, 0, 0, Math.PI / 2),
    mkPart(new THREE.CylinderGeometry(r * .2, r * .2, w * 1.04, 12), 0x9a9da2, x, r, z, 0, 0, Math.PI / 2)];
  return P;
}
function mkRoller() {
  const red = 0xc93a22, redD = 0xa52e1b, dk = 0x1d1e21, steel = 0x9a9da2, pale = 0xe6e6e2, P = [];
  for (const x of [-.72, .72]) {
    P.push(mkPart(new THREE.CylinderGeometry(.118, .118, 1.14, 24), 0x34363a, x, .12, 0, Math.PI / 2));
    for (const z of [-.58, .58]) P.push(mkPart(new THREE.TorusGeometry(.098, .022, 8, 24), dk, x, .12, z), mkBall(.045, .045, .04, x, .12, z * 1.02, steel, 10));
    P.push(mkRB(.36, .14, 1.22, .06, x, .29, 0, red), mkRB(.24, .05, 1.06, .022, x, .37, 0, redD));
    for (const z of [-.6, .6]) P.push(mkRB(.1, .2, .05, .022, x, .2, z, red));
    P.push(mkBar([x, .36, -.5], [x, .52, -.5], .018, steel, 8), mkBar([x, .36, .5], [x, .52, .5], .018, steel, 8), mkBar([x, .52, -.5], [x, .52, .5], .018, steel, 8));
  }
  P.push(mkRB(1.16, .1, .5, .045, 0, .36, -.04, red), mkRB(.56, .05, .34, .022, 0, .42, .36, dk));
  P.push(mkRB(.36, .28, .34, .07, 0, .55, -.14, redD), mkRB(.46, .1, .4, .048, 0, .73, -.14, pale), mkRB(.46, .42, .1, .048, 0, .96, -.36, pale, -.1));
  P.push(mkRB(.46, .34, .42, .1, -.48, .62, -.3, dk), mkRB(.34, .12, .32, .055, -.48, .84, -.3, 0x34363a));   // the engine and its tank
  P.push(mkBall(.05, .03, .05, -.48, .915, -.3, steel, 10), mkBar([-.66, .66, -.44], [-.66, .98, -.5], .032, steel, 10));
  P.push(mkRB(.22, .66, .16, .065, 0, .72, .43, red), mkBar([0, 1.02, .41], [0, 1.14, .34], .028, dk, 10));
  P.push(mkPart(new THREE.TorusGeometry(.17, .022, 10, 28), dk, 0, 1.14, .34, -Math.PI / 2 + .45));
  for (const a of [.3, 2.4, -1.8]) P.push(mkBar([0, 1.14, .34], [.165 * Math.sin(a), 1.14 + .072 * Math.cos(a), .34 + .15 * Math.cos(a)], .012, dk, 6));
  P.push(...mkSeated({ dy: .12, dz: -.04, shirt: 0x2f5fa8, pants: 0x6d6c52, cap: 0x6f7378, skin: 0xc98f66, hands: [.16, 1.03, .34] }));
  return mkDone(P);
}
// a cutting reel: end discs, a spindle and twisted blades under a curved hood
function mkReel(P, x, z, wd, body) {
  const steel = 0xb9bec4, dk = 0x222326, a = wd / 2;
  P.push(mkBar([x - a, .15, z], [x + a, .15, z], .03, dk, 8));
  for (const s of [-1, 1]) P.push(mkPart(new THREE.CylinderGeometry(.15, .15, .035, 20), dk, x + s * a, .15, z, 0, 0, Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    const pt = k => [x - a + wd * k / 4, .15 + .13 * Math.cos(i / 6 * TAU + k * .32), z + .13 * Math.sin(i / 6 * TAU + k * .32)];
    for (let k = 0; k < 4; k++) P.push(mkBar(pt(k), pt(k + 1), .011, steel, 5));
  }
  P.push(mkRB(wd + .08, .1, .3, .047, x, .33, z - .02, body), mkRB(wd, .06, .06, .028, x, .08, z - .19, dk));
}
function mkMower(kind) {
  if (kind === 'green') return mkRoller();
  const M = MOWERS[kind], dk = 0x222326, steel = 0x9a9da2, P = [];
  for (const s of [-1, 1]) {
    P.push(...mkTyre(s * .55, .45, .3, .22, dk, M.trim));
    P.push(mkPart(new THREE.TorusGeometry(.355, .04, 10, 24, Math.PI), M.body, s * .53, .3, .45, 0, Math.PI / 2, 0, 1, 1, 3));
  }
  P.push(...mkTyre(0, -.75, .22, .18, dk, M.trim));
  P.push(mkRB(.8, .28, 1.45, .1, 0, .52, -.12, M.body), mkRB(.76, .07, .62, .03, 0, .66, .16, dk));
  P.push(mkShell([[-.9, .6], [-.3, .6], [-.3, .9], [-.4, .96], [-.7, .97], [-.86, .9], [-.92, .76]], .74, M.body, .08));   // the engine hood
  P.push(mkRB(.5, .04, .36, .018, 0, .975, -.56, M.trim));
  for (let i = 0; i < 5; i++) P.push(mkRB(.46, .025, .02, .008, 0, .68 + i * .045, -.918, dk));
  P.push(mkBar([.26, .9, -.72], [.26, 1.3, -.72], .032, dk, 10), mkBall(.045, .02, .045, .26, 1.31, -.72, steel, 10));
  for (const s of [-1, 1]) P.push(mkBall(.05, .045, .03, s * .24, .72, -.915, 0xf4f1dc, 10), mkRB(.05, .05, .5, .02, s * .42, .42, .42, dk));
  P.push(mkRB(.42, .11, .4, .05, 0, .82, -.12, dk), mkRB(.42, .42, .1, .048, 0, 1.03, -.34, dk, -.08));   // the seat
  P.push(mkBar([0, .66, .46], [0, 1.18, .3], .03, dk, 10), mkPart(new THREE.TorusGeometry(.16, .022, 10, 28), dk, 0, 1.2, .29, -Math.PI / 2 + .35));
  for (const a of [.3, 2.4, -1.8]) P.push(mkBar([0, 1.2, .29], [.155 * Math.sin(a), 1.2 + .053 * Math.cos(a), .29 + .147 * Math.cos(a)], .011, dk, 6));
  if (kind === 'fair') {
    mkReel(P, 0, 1.05, .85, M.body); mkReel(P, -.88, .7, .75, M.body); mkReel(P, .88, .7, .75, M.body);
    P.push(mkBar([0, .42, .55], [0, .34, 1], .035, dk, 8));
    for (const s of [-1, 1]) P.push(mkBar([s * .35, .45, .3], [s * .88, .36, .66], .035, dk, 8));
  } else {   // a wide rotary deck: three cutting domes and anti-scalp rollers
    P.push(mkRB(2.05, .17, 1, .08, 0, .23, .75, M.body), mkRB(1.7, .07, .66, .032, 0, .34, .75, M.trim));
    for (const x of [-.66, 0, .66]) P.push(mkBall(.2, .09, .2, x, .36, .75, M.body, 18), mkBall(.06, .04, .06, x, .45, .75, steel, 10));
    for (const x of [-.95, .95]) P.push(mkPart(new THREE.CylinderGeometry(.08, .08, .08, 14), dk, x, .09, 1.22, 0, 0, Math.PI / 2));
  }
  P.push(...mkSeated({ dy: .13, dz: -.03, shirt: M.vest, pants: 0x3c4658, cap: M.trim, skin: 0xd9a178, hands: [.15, 1.09, .3] }));
  return mkDone(P);
}
// Santa in his sleigh (sleighGeo): curved sides on gold runners that curl up in front, the sack and presents behind
function mkSleigh() {
  const red = 0xb81f24, dark = 0x7d1418, gold = 0xd9ae3c, white = 0xf4f2ec, skin = 0xe8b591, black = 0x1d1b1c, sack = 0x7a5a34, P = [];
  const tube = (pts, r, c) => P.push(mkPart(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 48, r, 8), c));
  const side = [[-1.45, .06], [.75, .06], [1.08, .28], [1.26, .72], [1.3, 1.02], [1.16, 1.14], [1.02, 1.0], [.82, .72], [.35, .56], [-.55, .56], [-1.05, .8], [-1.3, 1.34],
    [-1.55, 1.44], [-1.66, 1.28], [-1.58, .5]];
  for (const s of [-1, 1]) {
    const p = mkShell(side, .13, red, .045);
    p.m.premultiply(new THREE.Matrix4().makeTranslation(s * .72, 0, 0)); P.push(p);
    tube(side.slice(3).map(q => [s * .72, q[1] + .012, q[0]]), .034, gold);
    tube([[s * .66, -.4, -1.75], [s * .66, -.52, -1.3], [s * .66, -.53, 0], [s * .66, -.5, 1.2], [s * .66, -.34, 1.65], [s * .66, -.05, 1.86], [s * .66, .14, 1.7],
      [s * .66, .02, 1.55]], .048, gold);
    for (const z of [-1, .7]) P.push(mkBar([s * .66, -.52, z], [s * .7, .1, z], .035, gold, 8));
  }
  P.push(mkRB(1.45, .18, 2.3, .07, 0, .13, -.3, dark), mkRB(1.46, .8, .16, .07, 0, .55, .98, red, -.25), mkRB(1.46, 1.1, .18, .08, 0, .74, -1.48, red, .2));
  P.push(mkBar([-.72, 1.35, -1.6], [.72, 1.35, -1.6], .06, gold, 10), mkBar([-.72, .95, 1.09], [.72, .95, 1.09], .045, gold, 10));
  // Santa: coat with white trim and a belt, mittened hands out to the reins, the beard, the hat flopping back
  P.push({ g: mkHide([[[0, .3, -.3, .36, .32, red], [0, .65, -.3, .45, .38, red], [0, .95, -.31, .4, .34, red], [0, 1.15, -.3, .34, .27, red],
    [0, 1.27, -.28, .16, .15, red]]], 20), c: 0xffffff, smooth: true });
  P.push(mkPart(new THREE.TorusGeometry(.42, .055, 8, 32), black, 0, .66, -.3, Math.PI / 2, 0, 0, 1.05, .9, 1.2), mkRB(.17, .14, .04, .015, 0, .66, .08, gold),
    mkRB(.08, .06, .02, .008, 0, .66, .1, black));
  P.push(mkBar([0, .72, .08], [0, 1.1, .02], .035, white, 8));
  P.push(mkBall(.21, .22, .21, 0, 1.4, -.26, skin, 18), mkBall(.045, .045, .05, 0, 1.39, -.045, 0xd98a72, 10));
  for (const s of [-1, 1]) P.push(mkBall(.025, .025, .015, s * .075, 1.46, -.065, black, 8), mkBall(.1, .04, .05, s * .075, 1.33, -.06, white, 10),
    mkBall(.075, .03, .03, s * .08, 1.515, -.065, white, 8), mkBall(.09, .12, .1, s * .18, 1.34, -.24, white, 10));
  for (const [x, y, z, r] of [[0, 1.2, -.08, .14], [-.11, 1.25, -.11, .11], [.11, 1.25, -.11, .11], [0, 1.09, -.07, .09], [-.07, 1.13, -.07, .09], [.07, 1.13, -.07, .09]])
    P.push(mkBall(r, r, r * .7, x, y, z, white, 12));
  P.push({ g: mkHide([[[0, 1.56, -.27, .2, .2, red], [0, 1.74, -.3, .14, .14, red], [0, 1.9, -.4, .085, .085, red], [0, 1.95, -.56, .05, .05, red],
    [0, 1.9, -.68, .03, .03, red]]], 16), c: 0xffffff, smooth: true });
  P.push(mkPart(new THREE.TorusGeometry(.2, .055, 10, 28), white, 0, 1.575, -.265, Math.PI / 2 - .1), mkBall(.085, .085, .085, 0, 1.87, -.72, white, 12));
  for (const s of [-1, 1]) {
    P.push({ g: mkHide([mkLimb(red, [s * .3, 1.1, -.29, .14], [s * .46, .94, -.12, .11], [s * .44, .9, .14, .09], [s * .42, .87, .3, .085])], 12), c: 0xffffff,
      smooth: true });
    P.push(mkPart(new THREE.TorusGeometry(.075, .032, 8, 20), white, s * .42, .87, .3), mkBall(.085, .08, .11, s * .42, .86, .39, black, 12));
  }
  P.push(mkBall(.62, .7, .52, 0, .98, -1.05, sack, 22), mkPart(new THREE.CylinderGeometry(.2, .12, .24, 14), sack, .05, 1.74, -1.1, 0, 0, -.25),
    mkPart(new THREE.TorusGeometry(.14, .025, 8, 20), gold, .02, 1.66, -1.1, Math.PI / 2, -.25));
  for (const [w, x, y, z, c, rz, ry] of [[.34, -.42, 1.55, -1.02, 0x1f7a3a, .3, .5], [.3, .42, 1.6, -.9, 0x2a5fc8, -.2, -.4]]) {
    const q = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1));
    for (const [bw, bh, bd, col] of [[w, w, w, c], [w * 1.03, w * 1.03, w * .16, gold], [w * .16, w * 1.035, w * 1.035, gold]])
      P.push({ g: mkRBox(bw, bh, bd, .025), c: col, m: q, smooth: true });
    for (const s of [-1, 1]) P.push({ g: new THREE.TorusGeometry(w * .14, w * .04, 8, 16), c: gold, smooth: true,
      m: q.clone().multiply(new THREE.Matrix4().makeRotationZ(s * .6).setPosition(s * w * .13, w * .62, 0)) });
  }
  return mkDone(P);
}
/* ===== HOOKS ===== */
HX = {
  mower: mkMower,
  sleigh: mkSleigh,
  cartBody: mkCartBody,
  cartWheel: mkCartWheel,
  patron: mkPatron,
  animal: (kind, arg) => MK_ANIMALS[kind](arg),
  init: mkInit,
  weather: mkWeather,
  post: mkPost,
  resize: mkResize,
  ao: mkAO,
  frame() {
    MK_T.value = (performance.now() / 1000) % 1000;
    mkGrass();
  },
  uniforms(u) {
    u.tTurf = mkTurf();
    u.mkHayOn = { value: RDC.fescue && !RDC.longRough ? 1 : 0 }; // (golden fescue; long rough is dark green)
  },
  tuft: mkTuft,
  sway: sh => mkSway(sh, 0.6),
  water: mkWater,
  // the terrain shader with the turf's detail: mkDetail on the finished surface colour, its normal in mkN
  terrain: src =>
    src
      // the rest of the course beyond the hole's own fields: the same turf, so the two meet without a seam
      .replace('mix(mix(cDeep, cGold, goldW), cRough, ins(deep))', 'mix(mix(cDeep, cRough, max(mkHayOn, goldW)), cRough, ins(deep))') // (no old tan showing round a patch)
      .replace('else if (c < 10.5) col = cDeep; else { col = cGold; goldW = 1.; }', 'else { col = cDeep; mkHay = max(mkHayOn, step(10.5, c)); mkDeep = 1. - mkHay; }')
      .replace('else if (c < 5.5) col = cSand;', 'else if (c < 5.5) { col = cSand; mkFarS = 1.; }')
      .replace(
        'else if (c < 2.5) col = cFairA; else if (c < 3.5) col = cGreenA;',
        'else if (c < 2.5) { col = cFairA; mkFarF = 1.; } else if (c < 3.5) { col = cGreenA; mkFarF = 1.; }'
      )
      .replace('return farColor();', '{ vec3 far = farColor(); return mkDetail(far, 0., mkFarF, mkFarS, 0.); }')
      .replace('vec3 farColor() {', MK_TERR + '\nfloat mkFarS = 0., mkFarF = 0.;\nvec3 farColor() {')
      .replace(
        /return col;\n}$/,
        'mkHay = max(mkHayOn, goldW) * (1. - ins(deep)) * inF * (1. - ins(vWPos.y - (wl + .15)) * hasW);\nmkDeep = (1. - ins(deep)) * inF * (1. - max(mkHayOn, goldW));\nfloat shortG = max(max(ins(fw), ins(first)), max(ins(tee), ins(gr - frW)));\ncol = mkDetail(col, ins(gr), shortG, ins(sand), ins(path));\nreturn col;\n}'
      ),
  // a tree part (buildRealTrees): k is 'bN' 'bF' (round crown, near and far), 'cN' 'cF' (cone), 'trunk'
  tree: (k, geo) => (k === 'trunk' ? [geo, mkBarkMat()] : [mkTree(k), mkLeafMat(k[0] === 'c')]),
  pines() {
    if (!PINE_GEO.near) {
      PINE_GEO.near = [11, 23, 37, 53].map(q => mkPine(q, true));
      PINE_GEO.far = [71, 89].map(q => mkPine(q, false));
    }
    return PINE_GEO;
  },
  pineThin: mkPine,
  pineMat: () => mkLeafMat(false),
  trunkCol: 0x857a6c
};
