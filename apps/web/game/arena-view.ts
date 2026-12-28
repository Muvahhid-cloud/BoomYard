// Draws the arena as one mesh: soft shading in the corners, bevelled edges, a pixel grain and burn marks.
import * as THREE from 'three';
import { Arena, HEIGHT, MIDDLE, SIZE, type Vec3 } from '@boomyard/core';
import { COLORS, LEAVES, PAVING } from './block-colors';
import { blockTextures, MATERIALS, VARIANTS } from './block-textures';
import { Plants } from './plants';
// normal, and the two directions along the face
const FACES = [
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
];
const MAX = 26000,
  SHADE = [0.42, 0.62, 0.82, 1];
export class ArenaView {
  /** Blocks farther from the middle than this blink red */ edge = { value: 99 };
  blink = { value: 0 };
  /** How burnt every block is, from 0 to 1 */ burn = new Float32Array(SIZE * SIZE * HEIGHT);
  private geo = new THREE.BufferGeometry();
  private mesh: THREE.Mesh;
  private idx: THREE.BufferAttribute;
  private p;
  private n;
  private c;
  private u;
  private v;
  private t;
  /** Picture number, open edges, roughness and metalness */ private k;
  private plants: Plants;

  constructor(scene: THREE.Scene) {
    const g = this.geo,
      a = (n: string, s: number) => {
        const b = new THREE.BufferAttribute(new Float32Array(MAX * 4 * s), s);
        b.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(n, b);
        return b;
      };
    this.p = a('position', 3);
    this.n = a('normal', 3);
    this.c = a('color', 3);
    this.u = a('aU', 3);
    this.v = a('aV', 3);
    this.t = a('aT', 3);
    this.k = a('aK', 4);
    this.plants = new Plants(scene);
    const idx = new Uint32Array(MAX * 6);
    this.idx = new THREE.BufferAttribute(idx, 1);
    g.setIndex(this.idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(MIDDLE, 5, MIDDLE), 60);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uEdge = this.edge;
      s.uniforms.uBlink = this.blink;
      s.uniforms.uBlocks = { value: blockTextures(4) };
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec3 aU,aV,aT; attribute vec4 aK; varying vec3 vU,vV,vT,vW; varying vec4 vK;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvU=normalMatrix*aU; vV=normalMatrix*aV; vT=aT; vW=position; vK=aK;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2DArray uBlocks; uniform float uEdge, uBlink;
          varying vec3 vU, vV, vT, vW; varying vec4 vK;
          // 1 when this side of the block is open, so its edge catches the light
          float open(float bit) { return step(0.5, mod(floor(floor(vK.y + 0.5) / bit), 2.0)); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float layer = floor(vK.x + 0.5);
          float near = 1.0 - smoothstep(0.03, 0.13, fwidth(vT.x) + fwidth(vT.y));
          vec4 block = texture(uBlocks, vec3(vT.xy, layer));
          diffuseColor.rgb *= block.rgb;
          vec4 sides = vec4(vT.x, 1.0 - vT.x, vT.y, 1.0 - vT.y) * vec4(open(1.0), open(2.0), open(4.0), open(8.0));
          float rim = max(max(sides.x, sides.y), max(sides.z, sides.w));
          diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.22 + 0.05), step(0.9375, rim) * (0.35 + 0.65 * near));
          float outside = step(uEdge - 0.01, max(abs(vW.x - 28.0), abs(vW.z - 28.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.06, 0.02), outside * uBlink);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = mix(vK.z, min(1.0, vK.z + 0.35), 1.0 - block.a);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vK.w;')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // light and shade on every pixel that sticks out, and round edges on open sides
          vec2 texel = (floor(vT.xy * 16.0) + 0.5) / 16.0;
          float right = textureLod(uBlocks, vec3(texel + vec2(0.0625, 0.0), layer), 0.0).a;
          float up = textureLod(uBlocks, vec3(texel + vec2(0.0, 0.0625), layer), 0.0).a;
          vec2 slope = vec2(block.a - right, block.a - up) * 0.55 * near;
          slope += vec2(smoothstep(0.86, 1.0, sides.x) - smoothstep(0.86, 1.0, sides.y), smoothstep(0.86, 1.0, sides.z) - smoothstep(0.86, 1.0, sides.w)) * 0.8 * near;
          normal = normalize(normal + normalize(vU) * slope.x + normalize(vV) * slope.y);`,
        );
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }
  update(dt: number) {
    this.plants.update(dt);
  }
  /** Leaves burn marks around an explosion */
  scorch(p: Vec3, r: number) {
    const R = Math.ceil(r * 1.5);
    for (let x = -R; x <= R; x++)
      for (let y = -R; y <= R; y++)
        for (let z = -R; z <= R; z++) {
          const X = Math.floor(p.x) + x,
            Y = Math.floor(p.y) + y,
            Z = Math.floor(p.z) + z;
          if (X < 0 || Y < 0 || Z < 0 || X >= SIZE || Y >= HEIGHT || Z >= SIZE) continue;
          const d = Math.hypot(X + 0.5 - p.x, Y + 0.5 - p.y, Z + 0.5 - p.z) / (r * 1.5),
            i = Arena.index(X, Y, Z);
          if (d < 1) this.burn[i] = Math.min(0.62, this.burn[i] + (1 - d) * (0.3 + Math.random() * 0.45));
        }
  }
  /** Builds every visible block face again. Call it after blocks change. */
  rebuild(arena: Arena) {
    const { p, n, c, u, v, t, k: info, idx, burn, plants } = this,
      B = arena.blocks,
      L = SIZE * SIZE,
      full = (x: number, y: number, z: number) =>
        x >= 0 && y >= 0 && z >= 0 && x < SIZE && y < HEIGHT && z < SIZE && B[x + z * SIZE + y * L] > 0;
    let k = 0;
    plants.begin();
    for (let y = 0; y < HEIGHT; y++)
      for (let z = 0; z < SIZE; z++)
        for (let x = 0; x < SIZE; x++) {
          const i = x + z * SIZE + y * L,
            kind = B[i];
          if (!kind) continue;
          const seed = (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) % 97,
            tone = (0.93 + seed / 690) * (1 - burn[i]),
            { roughness, metalness } = MATERIALS[kind],
            leafy = kind === LEAVES;
          if (burn[i] < 0.2 && y < HEIGHT - 1 && !full(x, y + 1, z) && (leafy || (PAVING.includes(kind) && seed < 5)))
            plants.grow(x, y + 1, z, seed, leafy);
          for (let f = 0; f < 6; f++) {
            const [N, U, V] = FACES[f],
              nx = x + N[0],
              ny = y + N[1],
              nz = z + N[2];
            if (full(nx, ny, nz) || k >= MAX) continue;
            const isOpen = (d: number[], sign: number) => !full(x + d[0] * sign, y + d[1] * sign, z + d[2] * sign);
            const edges = +isOpen(U, 1) + 2 * +isOpen(U, -1) + 4 * +isOpen(V, 1) + 8 * +isOpen(V, -1);
            const layer = kind * VARIANTS + ((seed + f) % VARIANTS);
            const ao: number[] = [];
            for (let q = 0; q < 4; q++) {
              const su = q === 1 || q === 2 ? 1 : -1,
                sv = q > 1 ? 1 : -1,
                a = full(nx + U[0] * su, ny + U[1] * su, nz + U[2] * su),
                b = full(nx + V[0] * sv, ny + V[1] * sv, nz + V[2] * sv),
                d = full(nx + U[0] * su + V[0] * sv, ny + U[1] * su + V[1] * sv, nz + U[2] * su + V[2] * sv),
                s = SHADE[a && b ? 0 : 3 - Number(a) - Number(b) - Number(d)];
              ao.push(s);
              const j = (k * 4 + q) * 3;
              for (let w = 0; w < 3; w++) {
                p.array[j + w] = (w === 0 ? x : w === 1 ? y : z) + 0.5 + N[w] * 0.5 + U[w] * su * 0.5 + V[w] * sv * 0.5;
                n.array[j + w] = N[w];
                u.array[j + w] = U[w];
                v.array[j + w] = V[w];
              }
              // shade keeps a little more blue than red
              c.array[j] = tone * s;
              c.array[j + 1] = tone * (s * 0.97 + 0.03 * Math.sqrt(s));
              c.array[j + 2] = tone * (s * 0.8 + 0.2 * Math.sqrt(s));
              info.array.set([layer, edges, roughness, metalness], (k * 4 + q) * 4);
              t.array[j] = su * 0.5 + 0.5;
              t.array[j + 1] = sv * 0.5 + 0.5;
              t.array[j + 2] = seed;
            }
            const o = k * 4,
              w = k * 6;
            idx.array.set(
              ao[0] + ao[2] > ao[1] + ao[3]
                ? [o, o + 1, o + 2, o, o + 2, o + 3]
                : [o + 1, o + 2, o + 3, o + 1, o + 3, o],
              w,
            );
            k++;
          }
        }
    plants.end();
    for (const a of [p, n, c, u, v, t, info]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, k * 4 * a.itemSize);
      a.needsUpdate = true;
    }
    idx.clearUpdateRanges();
    idx.addUpdateRange(0, k * 6);
    idx.needsUpdate = true;
    this.geo.setDrawRange(0, k * 6);
  }
}
