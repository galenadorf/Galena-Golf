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
function mkBlob(n, size, seed) {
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
  const o = mkGeo(new THREE.IcosahedronGeometry(1, 1), 0.7, 0.46, cards);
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
  mkGeoCache[k] || (mkGeoCache[k] = k === 'bN' ? mkBlob(210, 0.5, 3) : k === 'bF' ? mkBlob(38, 0.85, 5) : k === 'cN' ? mkCone(13, 15, 7) : mkCone(7, 8, 8));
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
function mkPine(seed, near) {
  const r = mulberry32(seed),
    parts = [],
    n = near ? 13 : 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r(),
      u = i / (n - 1),
      o = i === n - 1 ? 0 : (0.3 + 0.5 * r()) * (1 - u * 0.45),
      w = (0.34 + 0.16 * r()) * (near ? 1 : 1.3),
      h = w * 0.55,
      b = mkBlob(near ? 30 : 12, 0.85, seed + i),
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
/* ===== HOOKS ===== */
HX = {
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
  pineMat: () => mkLeafMat(false),
  trunkCol: 0x857a6c
};
