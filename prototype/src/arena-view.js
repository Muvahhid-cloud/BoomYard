// Draws the arena as one mesh: soft shading in the corners, bevelled edges, a pixel grain and burn marks.
import * as THREE from 'three';
import { Arena, SIZE, HEIGHT, MIDDLE } from '../../packages/core/src/index.ts';
export const COLORS = [null, '#efc07f', '#e0a263', '#ff5a2b', '#ffcf1a', '#1ba3a0', '#137271', '#fff0d6', '#46384f', '#79d437', '#c93a20'].map((c) => c && new THREE.Color(c));
// normal, and the two directions along the face
const FACES = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
const MAX = 26000, SHADE = [0.42, 0.62, 0.82, 1];
export class ArenaView {
  constructor(scene) {
    const g = (this.geo = new THREE.BufferGeometry()), a = (n, s, T = Float32Array) => { const b = new THREE.BufferAttribute(new T(MAX * 4 * s), s); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; };
    this.p = a('position', 3); this.n = a('normal', 3); this.c = a('color', 3); this.u = a('aU', 3); this.v = a('aV', 3); this.t = a('aT', 3); this.burn = new Float32Array(SIZE * SIZE * HEIGHT);
    const idx = new Uint32Array(MAX * 6); this.idx = new THREE.BufferAttribute(idx, 1); g.setIndex(this.idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(MIDDLE, 5, MIDDLE), 60);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    this.edge = { value: 99 }; this.blink = { value: 0 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uEdge = this.edge; s.uniforms.uBlink = this.blink;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aU,aV,aT;varying vec3 vU,vV,vT,vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=normalMatrix*aU;vV=normalMatrix*aV;vT=aT;vW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vU,vV,vT,vW;uniform float uEdge,uBlink;float h21(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 e=vT.xy*2.-1.;float near=1.-smoothstep(.03,.14,fwidth(vT.x)+fwidth(vT.y));float id=floor(vT.z+.5);diffuseColor.rgb*=1.+near*(.13*h21(floor(vT.xy*8.)+id*7.)-.065);float rim=max(abs(e.x),abs(e.y));diffuseColor.rgb*=1.-near*.38*smoothstep(.93,1.,rim);diffuseColor.rgb*=1.+near*.16*smoothstep(.78,.84,rim)*(1.-smoothstep(.9,.93,rim));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.06,.02),step(uEdge-.01,max(abs(vW.x-28.),abs(vW.z-28.)))*uBlink);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 bv=smoothstep(vec2(.8),vec2(1.),abs(e))*sign(e)*near;normal=normalize(normal+(normalize(vU)*bv.x+normalize(vV)*bv.y)*.75);');
    };
    this.mesh = new THREE.Mesh(g, m); this.mesh.castShadow = this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  scorch(p, r) { const R = Math.ceil(r * 1.5); for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) { const X = Math.floor(p.x) + x, Y = Math.floor(p.y) + y, Z = Math.floor(p.z) + z; if (X < 0 || Y < 0 || Z < 0 || X >= SIZE || Y >= HEIGHT || Z >= SIZE) continue; const d = Math.hypot(X + 0.5 - p.x, Y + 0.5 - p.y, Z + 0.5 - p.z) / (r * 1.5), i = Arena.index(X, Y, Z); if (d < 1) this.burn[i] = Math.min(0.62, this.burn[i] + (1 - d) * (0.3 + Math.random() * 0.45)); } }
  rebuild(arena) {
    const { p, n, c, u, v, t, idx, burn } = this, B = arena.blocks, L = SIZE * SIZE, full = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < SIZE && y < HEIGHT && z < SIZE && B[x + z * SIZE + y * L] > 0; let k = 0;
    for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
      const i = x + z * SIZE + y * L, kind = B[i]; if (!kind) continue; const col = COLORS[kind], seed = (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) % 97, tone = (0.93 + seed / 690) * (1 - burn[i]);
      for (let f = 0; f < 6; f++) {
        const [N, U, V] = FACES[f], nx = x + N[0], ny = y + N[1], nz = z + N[2]; if (full(nx, ny, nz) || k >= MAX) continue;
        const ao = []; for (let q = 0; q < 4; q++) {
          const su = q === 1 || q === 2 ? 1 : -1, sv = q > 1 ? 1 : -1, a = full(nx + U[0] * su, ny + U[1] * su, nz + U[2] * su), b = full(nx + V[0] * sv, ny + V[1] * sv, nz + V[2] * sv), d = full(nx + U[0] * su + V[0] * sv, ny + U[1] * su + V[1] * sv, nz + U[2] * su + V[2] * sv), s = SHADE[a && b ? 0 : 3 - a - b - d]; ao.push(s);
          const j = (k * 4 + q) * 3; for (let w = 0; w < 3; w++) { p.array[j + w] = (w === 0 ? x : w === 1 ? y : z) + 0.5 + N[w] * 0.5 + U[w] * su * 0.5 + V[w] * sv * 0.5; n.array[j + w] = N[w]; u.array[j + w] = U[w]; v.array[j + w] = V[w]; }
          c.array[j] = col.r * tone * s; c.array[j + 1] = col.g * tone * s; c.array[j + 2] = col.b * tone * (s * 0.85 + 0.15 * Math.sqrt(s)); t.array[j] = su * 0.5 + 0.5; t.array[j + 1] = sv * 0.5 + 0.5; t.array[j + 2] = seed;
        }
        const o = k * 4, w = k * 6; idx.array.set(ao[0] + ao[2] > ao[1] + ao[3] ? [o, o + 1, o + 2, o, o + 2, o + 3] : [o + 1, o + 2, o + 3, o + 1, o + 3, o], w); k++;
      }
    }
    for (const a of [p, n, c, u, v, t]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * 12); a.needsUpdate = true; } idx.clearUpdateRanges(); idx.addUpdateRange(0, k * 6); idx.needsUpdate = true; this.geo.setDrawRange(0, k * 6); this.faces = k;
  }
}
