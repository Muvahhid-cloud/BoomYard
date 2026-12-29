// Draws the arena in square pieces, so an explosion only changes the pieces it touches: soft shading in the corners, bevelled edges, a pixel grain and burn marks.
import * as THREE from 'three';
import { Arena, HEIGHT, MIDDLE, SIZE, type Vec3 } from '@boomyard/core';
import { COLORS, LEAVES, PAVING } from './block-colors';
import { blockTextures, CRACKS, MATERIALS, VARIANTS } from './block-textures';
import { Plants } from './plants';
import type { Theme } from './themes';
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
const SHADE = [0.42, 0.62, 0.82, 1];
/** Blocks along one side of a piece */
const PIECE = 14;
const PIECES = Math.ceil(SIZE / PIECE);
const MOST_FACES = 9000;
/** Name and size of everything a corner of a face needs */
const PARTS = { position: 3, normal: 3, color: 3, aU: 3, aV: 3, aT: 3, aK: 4 } as const;

/** A piece is built here first, and then copied to its mesh */
const work = Object.fromEntries(
  Object.entries(PARTS).map(([name, size]) => [name, new Float32Array(MOST_FACES * 4 * size)]),
) as Record<keyof typeof PARTS, Float32Array>;
const workIndex = new Uint16Array(MOST_FACES * 6);

export class ArenaView {
  /** Blocks farther from the middle than this blink red */ edge = { value: 99 };
  blink = { value: 0 };
  /** How burnt every block is, from 0 to 1 */ private burn = new Float32Array(SIZE * SIZE * HEIGHT);
  /** The blocks as they are drawn now */ private shown = new Uint8Array(SIZE * SIZE * HEIGHT);
  private pieces: THREE.Mesh[] = [];
  private changed = new Set<number>();
  private plants: Plants;
  /** How strongly every kind of block shines by itself */ private glow = { value: new Array<number>(16).fill(0) };

  constructor(scene: THREE.Scene) {
    this.plants = new Plants(scene, PIECES * PIECES);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uEdge = this.edge;
      s.uniforms.uBlink = this.blink;
      s.uniforms.uGlow = this.glow;
      s.uniforms.uBlocks = { value: blockTextures() };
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
          uniform sampler2DArray uBlocks; uniform float uEdge, uBlink, uGlow[16];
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
          diffuseColor.rgb = mix(diffuseColor.rgb, min(vec3(1.0), diffuseColor.rgb * 1.22 + 0.05), smoothstep(0.93, 0.975, rim) * (0.35 + 0.65 * near));
          // hit by a rocket: cracks that get wider with the damage
          vec2 dx = dFdx(vT.xy), dy = dFdy(vT.xy);
          if (vT.z > 0.06) {
            float crack = textureGrad(uBlocks, vec3(vT.xy, ${CRACKS * VARIANTS}.0 + mod(layer, ${VARIANTS}.0)), dx, dy).a;
            diffuseColor.rgb *= 1.0 - (1.0 - crack) * smoothstep(0.06, 0.3, vT.z) * 0.72;
          }
          float outside = step(uEdge - 0.01, max(abs(vW.x - 28.0), abs(vW.z - 28.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.06, 0.02), outside * uBlink);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = mix(vK.z, min(1.0, vK.z + 0.35), 1.0 - block.a);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * uGlow[int(layer / ${VARIANTS}.0)] * (0.6 + 0.4 * block.a);`,
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vK.w;')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // light and shade on every pixel that sticks out, and round edges on open sides
          vec2 slope = vec2(0.0);
          if (near > 0.02) {
            vec2 texel = (floor(vT.xy * 32.0) + 0.5) / 32.0;
            float right = textureLod(uBlocks, vec3(texel + vec2(0.03125, 0.0), layer), 0.0).a;
            float up = textureLod(uBlocks, vec3(texel + vec2(0.0, 0.03125), layer), 0.0).a;
            slope = vec2(block.a - right, block.a - up) * 0.62 * near;
          }
          slope += vec2(smoothstep(0.86, 1.0, sides.x) - smoothstep(0.86, 1.0, sides.y), smoothstep(0.86, 1.0, sides.z) - smoothstep(0.86, 1.0, sides.w)) * 0.8 * near;
          normal = normalize(normal + normalize(vU) * slope.x + normalize(vV) * slope.y);`,
        );
    };
    for (let i = 0; i < PIECES * PIECES; i++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
      const middle = (n: number) => (n + 0.5) * PIECE;
      const center = new THREE.Vector3(middle(i % PIECES), HEIGHT / 2, middle(Math.floor(i / PIECES)));
      mesh.geometry.boundingSphere = new THREE.Sphere(center, Math.hypot(PIECE / 2, HEIGHT / 2, PIECE / 2));
      mesh.castShadow = mesh.receiveShadow = true;
      this.pieces.push(mesh);
      scene.add(mesh);
    }
  }

  /** Call it before the first match in another arena */
  dress(theme: Theme) {
    this.glow.value = this.glow.value.map((_, kind) => theme.glow?.[kind] ?? 0);
    this.plants.dress(theme.greens);
  }

  update(dt: number) {
    this.plants.update(dt);
  }

  /** A clean arena for a new match */
  reset() {
    this.burn.fill(0);
    this.pieces.forEach((_, i) => this.changed.add(i));
  }

  /** Shade reaches one block far, so a block at a border also changes the piece next to it */
  private touch(x: number, z: number) {
    for (const X of [x - 1, x + 1])
      for (const Z of [z - 1, z + 1])
        if (X >= 0 && Z >= 0 && X < SIZE && Z < SIZE)
          this.changed.add(Math.floor(X / PIECE) + Math.floor(Z / PIECE) * PIECES);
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
          if (d >= 1 || !this.shown[i]) continue;
          this.burn[i] = Math.min(0.62, this.burn[i] + (1 - d) * (0.3 + Math.random() * 0.45));
          this.touch(X, Z);
        }
  }
  /** Draws what changed since the last time */
  rebuild(arena: Arena) {
    for (let i = 0; i < this.shown.length; i++) {
      if (this.shown[i] === arena.blocks[i]) continue;
      this.shown[i] = arena.blocks[i];
      this.touch(i % SIZE, Math.floor(i / SIZE) % SIZE);
    }
    for (const piece of this.changed) this.build(piece);
    this.changed.clear();
  }

  private build(piece: number) {
    const { burn, plants } = this;
    const { position: p, normal: n, color: c, aU: u, aV: v, aT: t, aK: info } = work;
    const B = this.shown;
    const L = SIZE * SIZE;
    const full = (x: number, y: number, z: number) =>
      x >= 0 && y >= 0 && z >= 0 && x < SIZE && y < HEIGHT && z < SIZE && B[x + z * SIZE + y * L] > 0;
    const startX = (piece % PIECES) * PIECE;
    const startZ = Math.floor(piece / PIECES) * PIECE;
    let k = 0;
    plants.begin(piece);
    for (let y = 0; y < HEIGHT; y++)
      for (let z = startZ; z < Math.min(SIZE, startZ + PIECE); z++)
        for (let x = startX; x < Math.min(SIZE, startX + PIECE); x++) {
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
            if (full(nx, ny, nz) || k >= MOST_FACES) continue;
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
                p[j + w] = (w === 0 ? x : w === 1 ? y : z) + 0.5 + N[w] * 0.5 + U[w] * su * 0.5 + V[w] * sv * 0.5;
                n[j + w] = N[w];
                u[j + w] = U[w];
                v[j + w] = V[w];
              }
              // shade keeps a little more blue than red
              c[j] = tone * s;
              c[j + 1] = tone * (s * 0.97 + 0.03 * Math.sqrt(s));
              c[j + 2] = tone * (s * 0.8 + 0.2 * Math.sqrt(s));
              info.set([layer, edges, roughness, metalness], (k * 4 + q) * 4);
              t[j] = su * 0.5 + 0.5;
              t[j + 1] = sv * 0.5 + 0.5;
              t[j + 2] = burn[i];
            }
            const o = k * 4,
              w = k * 6;
            workIndex.set(
              ao[0] + ao[2] > ao[1] + ao[3]
                ? [o, o + 1, o + 2, o, o + 2, o + 3]
                : [o + 1, o + 2, o + 3, o + 1, o + 3, o],
              w,
            );
            k++;
          }
        }
    plants.end();
    this.copy(this.pieces[piece], k);
  }

  private copy(mesh: THREE.Mesh, faces: number) {
    const { geometry } = mesh;
    mesh.visible = faces > 0;
    if ((geometry.index?.count ?? 0) < faces * 6) {
      // a little room to grow, because holes make new faces
      const room = Math.min(MOST_FACES, Math.ceil(faces * 1.3) + 60);
      geometry.dispose();
      for (const [name, size] of Object.entries(PARTS))
        geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(room * 4 * size), size));
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(room * 6), 1));
    }
    const send = (to: THREE.BufferAttribute, from: Float32Array | Uint16Array, count: number) => {
      (to.array as Float32Array).set(from.subarray(0, count));
      to.clearUpdateRanges();
      to.addUpdateRange(0, count);
      to.needsUpdate = true;
    };
    for (const [name, size] of Object.entries(PARTS))
      send(geometry.getAttribute(name) as THREE.BufferAttribute, work[name as keyof typeof PARTS], faces * 4 * size);
    send(geometry.index!, workIndex, faces * 6);
    geometry.setDrawRange(0, faces * 6);
  }
}
