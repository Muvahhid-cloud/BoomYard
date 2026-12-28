// The shapes of guns and rockets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GUNS, isPower, type GunId, type ItemId, type PowerId } from '@boomyard/core';
import { joinBoxes, paintMaterial } from './merge';
const geos = new Map<string, THREE.BufferGeometry>();
/** A box with soft edges. Boxes of the same size share one shape. */
export const roundBox = (w: number, h: number, d: number) => {
  const k = `${w},${h},${d}`;
  if (!geos.has(k)) geos.set(k, new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.16));
  return geos.get(k)!;
};
const mats = new Map<string, THREE.Material>();
const mat = (c: string, glow: boolean) => {
  const k = c + (glow ? 1 : 0);
  if (!mats.has(k))
    mats.set(
      k,
      new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.4,
        metalness: 0.15,
        ...(glow ? { emissive: c, emissiveIntensity: 2.4 } : {}),
      }),
    );
  return mats.get(k)!;
};
/** Adds one coloured box to a group */
const b = (
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  c: string,
  x: number,
  y: number,
  z: number,
  glow = false,
) => {
  const m = new THREE.Mesh(roundBox(w, h, d), mat(c, glow));
  m.position.set(x, y, z);
  m.castShadow = true;
  g.add(m);
};
const paint = paintMaterial();
const made = new Map<string, THREE.Group>();
/** Builds a model once, joins its boxes, and gives out copies that share the same shapes */
function copyOf(name: string, build: () => THREE.Group) {
  let model = made.get(name);
  if (!model) {
    model = build();
    joinBoxes(model, paint, (material) => material.emissiveIntensity === 1);
    made.set(name, model);
  }
  return model.clone();
}
export const gunModel = (id: GunId) => copyOf(`gun ${id}`, () => buildGun(id));
export const rocketModel = (id: GunId) => copyOf(`rocket ${id}`, () => buildRocket(id));
export const powerModel = (id: PowerId) => copyOf(`power ${id}`, () => buildPower(id));
/** Anything that falls from the sky */
export const itemModel = (id: ItemId) => (isPower(id) ? powerModel(id) : gunModel(id));
export const heartModel = () => copyOf('heart', buildHeart);
export const barrelModel = () => copyOf('barrel', buildBarrel);

function buildGun(id: GunId) {
  const g = new THREE.Group(),
    c = GUNS[id].color,
    k = '#2a2230',
    s = '#d9d0c2';
  if (id === 'boomer') {
    b(g, 0.26, 0.26, 1.2, c, 0, 0, 0);
    b(g, 0.36, 0.36, 0.2, k, 0, 0, -0.62);
    b(g, 0.28, 0.28, 0.08, '#fff0d6', 0, 0, -0.42);
    b(g, 0.36, 0.36, 0.16, k, 0, 0, 0.6);
    b(g, 0.1, 0.18, 0.2, s, 0, 0.2, -0.1);
    b(g, 0.1, 0.24, 0.12, k, 0, -0.22, 0.05);
  }
  if (id === 'trident') {
    for (const [x, y] of [
      [-0.16, -0.06],
      [0.16, -0.06],
      [0, 0.18],
    ]) {
      b(g, 0.2, 0.2, 1.1, c, x, y, -0.05);
      b(g, 0.24, 0.24, 0.14, k, x, y, -0.6);
    }
    b(g, 0.5, 0.4, 0.34, k, 0, 0.03, 0.3);
  }
  if (id === 'hound') {
    b(g, 0.42, 0.4, 0.9, k, 0, 0, 0);
    b(g, 0.3, 0.3, 0.3, c, 0, 0, -0.56);
    b(g, 0.5, 0.1, 0.5, c, 0, 0.24, 0.1);
    b(g, 0.12, 0.3, 0.12, s, 0.2, 0.36, 0.2);
    b(g, 0.14, 0.14, 0.14, c, 0.2, 0.56, 0.2, true);
  }
  if (id === 'pinball') {
    b(g, 0.46, 0.46, 0.5, c, 0, 0, 0.12);
    b(g, 0.3, 0.3, 0.6, k, 0, 0, -0.35);
    b(g, 0.4, 0.4, 0.14, s, 0, 0, -0.62);
    b(g, 0.2, 0.2, 0.2, c, 0, 0.3, 0.12, true);
  }
  if (id === 'hornet') {
    b(g, 0.56, 0.56, 0.6, k, 0, 0, 0.1);
    for (const x of [-0.17, 0, 0.17]) for (const y of [-0.17, 0, 0.17]) b(g, 0.12, 0.12, 0.3, c, x, y, -0.3, true);
    b(g, 0.6, 0.12, 0.3, c, 0, 0.32, 0.1);
  }
  if (id === 'sunburn') {
    b(g, 0.6, 0.6, 1.1, k, 0, 0, 0.1);
    b(g, 0.5, 0.5, 0.4, c, 0, 0, -0.6, true);
    b(g, 0.3, 0.3, 0.3, '#ffe600', 0, 0, -0.9, true);
    b(g, 0.7, 0.14, 0.2, '#ffe600', 0, 0, -0.2);
    b(g, 0.7, 0.14, 0.2, '#ffe600', 0, 0, 0.3);
  }
  return g;
}
function buildRocket(id: GunId) {
  const w = GUNS[id],
    g = new THREE.Group();
  if (id === 'pinball') {
    b(g, 0.5, 0.5, 0.5, w.color, 0, 0, 0, true);
    b(g, 0.56, 0.16, 0.56, '#2a2230', 0, 0, 0);
  } else {
    b(g, 0.24, 0.24, 0.6, '#fff4d8', 0, 0, 0);
    b(g, 0.2, 0.2, 0.22, w.color, 0, 0, -0.38, true);
    b(g, 0.5, 0.06, 0.18, w.color, 0, 0, 0.26);
    b(g, 0.06, 0.5, 0.18, w.color, 0, 0, 0.26);
  }
  g.scale.setScalar(w.size);
  return g;
}
/** Power-ups are drawn with letters. Each letter is a small block with its own colour. */
const POWER_ART: Record<PowerId, string[]> = {
  shield: [
    ' sssssss ',
    'sbbbsbbbs',
    'sbbbsbbbs',
    'sbbbsbbbs',
    'sssssssss',
    'sbbbsbbbs',
    ' sbbsbbs ',
    '  sbsbs  ',
    '   sss   ',
  ],
  jetpack: [
    '  rr rr  ',
    ' rrr rrr ',
    ' www www ',
    ' wgwkwgw ',
    ' wgwkwgw ',
    ' wwwkwww ',
    ' www www ',
    '  kk kk  ',
    '  yy yy  ',
  ],
  double: ['ddddddddd', 'dppppwwwd', 'dppppppwd', 'dwpwpwwwd', 'dpwppwppd', 'dwpwpwwwd', 'ddddddddd'],
  magnet: ['  mmmmm  ', ' mmmmmmm ', 'mmmmmmmmm', 'mmm   mmm', 'mmm   mmm', 'mmm   mmm', 'www   www', 'www   www'],
};
const POWER_COLORS: Record<string, string> = {
  s: '#dfe9f5',
  b: '#3f8df5',
  r: '#ff5a2b',
  w: '#fff3dc',
  g: '#4a5570',
  k: '#2a2230',
  y: '#ffb52e',
  d: '#4b2a86',
  p: '#9a58f0',
  m: '#f0324a',
};
function buildPower(id: PowerId) {
  const g = new THREE.Group();
  const art = POWER_ART[id];
  // two halves back to back, so "2x" is never mirrored
  for (const turn of [0, Math.PI]) {
    const half = new THREE.Group();
    half.rotation.y = turn;
    art.forEach((line, y) =>
      [...line].forEach((c, x) => {
        if (c === ' ') return;
        const thick = 'ykgp'.includes(c) ? 0.13 : 0.18;
        b(
          half,
          0.132,
          0.132,
          thick,
          POWER_COLORS[c],
          (x - 4) * 0.13,
          ((art.length - 1) / 2 - y) * 0.13,
          thick / 2,
          c === 'y',
        );
      }),
    );
    g.add(half);
  }
  return g;
}
function buildHeart() {
  const g = new THREE.Group();
  [' ## ## ', '#######', '#######', ' ##### ', '  ###  ', '   #   '].forEach((r, y) =>
    [...r].forEach(
      (c, x) =>
        c === '#' &&
        b(g, 0.17, 0.17, 0.3, y === 1 && x === 1 ? '#ffe3ea' : '#ff2f5e', (x - 3) * 0.165, (2.5 - y) * 0.165, 0, true),
    ),
  );
  return g;
}
function buildBarrel() {
  const g = new THREE.Group();
  b(g, 0.86, 1.16, 0.86, '#d8321c', 0, 0.58, 0);
  b(g, 0.92, 0.12, 0.92, '#46384f', 0, 0.2, 0);
  b(g, 0.92, 0.12, 0.92, '#46384f', 0, 0.96, 0);
  b(g, 0.9, 0.3, 0.9, '#ffcf1a', 0, 0.58, 0);
  b(g, 0.94, 0.1, 0.3, '#2a2230', 0, 0.58, 0);
  b(g, 0.3, 0.1, 0.94, '#2a2230', 0, 0.58, 0);
  return g;
}
