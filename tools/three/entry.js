// The "New" version's three.js: r187 as one classic script with a global THREE, as the r128 file gives (r160 dropped the plain script
// build). Rebuild with build.sh. Only what the game needs to run on both versions is changed here; the looks are in index.html
// (Standard) and gfx/high.js (High).
import * as T from 'three';

const THREE = { ...T };   // (a plain object: gfx/high.js swaps some of its classes)
THREE.ColorManagement.enabled = false;   // colours stay as the game writes them, as in r128
// r128 names r187 no longer has
THREE.WebGLMultisampleRenderTarget = class extends T.WebGLRenderTarget {};
THREE.LuminanceFormat = T.RedFormat;   // (one channel, and the shaders read .r)
// r128 starts every instance at zero size (not drawn until it is set) and never culls an instanced mesh unless asked; r187 starts them full
// size at the origin and culls them
THREE.InstancedMesh = class extends T.InstancedMesh {
  constructor(g, m, n) { super(g, m, n); this.instanceMatrix.array.fill(0); this.frustumCulled = false; }
  // r128 culls an instanced mesh by its geometry's sphere, which the game sets for the whole patch (splitInstanced)
  computeBoundingSphere() {
    const g = this.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    this.boundingSphere = (this.boundingSphere || new T.Sphere()).copy(g.boundingSphere);
  }
};
window.THREE = THREE;
