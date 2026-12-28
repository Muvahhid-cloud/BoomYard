// Draws the 16 x 16 pixel pictures on the blocks: paving, bricks, planks, tiles, stone, metal, leaves and crates.
import * as THREE from 'three';
import { COLORS } from './block-colors';

const SIZE = 16;
/** Every kind has a few different pictures, so a wall never looks copied */
export const VARIANTS = 4;

/** How bright a pixel is (1 is the normal colour) and how far it sticks out (0 to 1) */
type Pixel = { light: number; height: number; tint?: THREE.Color };
type Pattern = (x: number, y: number, random: (n: number) => number) => Pixel;

/** The same number every time for the same input */
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const PINK = new THREE.Color('#ff9ad0');

/** Stones of the given size with a joint around each one. `shift` moves every second row, like bricks. */
const stones =
  (width: number, height: number, shift: number, joint: number, vary: number, grain: number): Pattern =>
  (x, y, random) => {
    const row = Math.floor(y / height);
    const moved = (x + (row % 2) * shift) % SIZE;
    const column = Math.floor(moved / width);
    const [px, py] = [moved % width, y % height];
    if (px === 0 || py === 0) return { light: joint, height: 0 };
    const top = py === height - 1 || px === 1;
    const bottom = py === 1 || px === width - 1;
    const light = 1 + (random(row * 9 + column) - 0.5) * vary + (random(x * 17 + y * 31 + 50) - 0.5) * grain;
    return {
      light: light + (top ? 0.07 : 0) - (bottom ? 0.06 : 0),
      height: 0.75 + random(row * 9 + column + 5) * 0.25,
    };
  };

const planks: Pattern = (x, y, random) => {
  const board = Math.floor(y / 4);
  if (y % 4 === 0) return { light: 0.66, height: 0 };
  const nail = (x === 1 || x === 14) && y % 4 === 2;
  if (nail) return { light: 0.55, height: 1 };
  const grain = random(Math.floor(x / 5) + board * 13 + (y % 4) * 40) < 0.3 ? -0.09 : 0;
  return { light: 1.02 + (random(board) - 0.5) * 0.14 + grain + (y % 4 === 3 ? 0.07 : 0), height: 0.8 };
};

const metal: Pattern = (x, y, random) => {
  const edge = Math.min(x, y, 15 - x, 15 - y);
  if (edge === 0) return { light: 0.6, height: 0 };
  const rivet = (x === 3 || x === 12) && (y === 3 || y === 12);
  if (rivet) return { light: 1.6, height: 1 };
  const scratch = (x + y * 2) % 13 === 0 && random(x) < 0.4;
  return { light: 1 + (scratch ? 0.35 : 0) + (random(y + 90) - 0.5) * 0.12, height: edge === 1 ? 0.9 : 0.6 };
};

const leaves: Pattern = (x, y, random) => {
  const clump = random(Math.floor(x / 3) + Math.floor(y / 3) * 7);
  const leaf = random(x * 13 + y * 29 + 7);
  if (leaf < 0.13) return { light: 0.52, height: 0 };
  const flower = leaf > 0.985;
  return { light: 0.74 + clump * 0.3 + leaf * 0.24, height: 0.3 + leaf * 0.7, tint: flower ? PINK : undefined };
};

const crate: Pattern = (x, y, random) => {
  const edge = Math.min(x, y, 15 - x, 15 - y);
  if (edge < 2) return { light: edge === 0 ? 0.92 : 1.12, height: 1 };
  if (edge === 2) return { light: 0.55, height: 0 };
  const beam = Math.abs(x - y);
  if (beam < 2) return { light: 1.1 - beam * 0.08, height: 0.85 };
  if (beam === 2) return { light: 0.58, height: 0.1 };
  return { light: (x % 4 === 0 ? 0.66 : 0.84) + (random(x) - 0.5) * 0.1, height: x % 4 === 0 ? 0 : 0.4 };
};

const glazed: Pattern = (x, y, random) => {
  const [px, py] = [x % 8, y % 8];
  if (px === 0 || py === 0) return { light: 0.62, height: 0 };
  const tile = random((x >> 3) + (y >> 3) * 2);
  if (px === 2 && py > 4 && py < 7) return { light: 1.55, height: 0.9 };
  const diamond = Math.abs(px - 4) + Math.abs(py - 4);
  return { light: 0.93 + tile * 0.16 + (diamond === 2 ? 0.17 : 0), height: 0.9 };
};

const paving: Pattern = (x, y, random) => {
  const base = stones(16, 16, 0, 0.8, 0, 0.09)(x, y, random);
  const speck = random(x * 5 + y * 23 + 300);
  // some slabs are split into smaller ones
  const split = random(900);
  const line = (split > 0.72 && x === 8) || (split < 0.3 && y === 8);
  if (line) return { light: 0.82, height: 0 };
  if (speck > 0.985) return { light: 1.1, height: 1 };
  return speck < 0.04 ? { light: 0.88, height: 0.3 } : base;
};

type Material = { pattern: Pattern; roughness: number; metalness: number };
const plain: Material = { pattern: () => ({ light: 1, height: 1 }), roughness: 0.8, metalness: 0 };
/** In the same order as COLORS */
export const MATERIALS: Material[] = [
  plain,
  { pattern: paving, roughness: 0.92, metalness: 0 },
  { pattern: paving, roughness: 0.92, metalness: 0 },
  { pattern: stones(8, 4, 4, 0.62, 0.24, 0.1), roughness: 0.85, metalness: 0 },
  { pattern: planks, roughness: 0.6, metalness: 0 },
  { pattern: glazed, roughness: 0.24, metalness: 0.05 },
  { pattern: glazed, roughness: 0.3, metalness: 0.05 },
  { pattern: stones(16, 8, 8, 0.78, 0.13, 0.1), roughness: 0.88, metalness: 0 },
  { pattern: metal, roughness: 0.38, metalness: 0.65 },
  { pattern: leaves, roughness: 0.95, metalness: 0 },
  { pattern: crate, roughness: 0.75, metalness: 0 },
];

/** All pictures in one stack. Colour is in red, green and blue, and the height is in alpha. */
export function blockTextures(sharpness: number): THREE.DataArrayTexture {
  const layers = MATERIALS.length * VARIANTS;
  const data = new Uint8Array(SIZE * SIZE * 4 * layers);
  const color = new THREE.Color();
  let i = 0;
  MATERIALS.forEach(({ pattern }, kind) => {
    for (let variant = 0; variant < VARIANTS; variant++)
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
          const { light, height, tint } = pattern(x, y, (n) => hash(n, kind, variant));
          color.copy(COLORS[kind]);
          if (tint) color.lerp(tint, 0.7);
          color.multiplyScalar(light).convertLinearToSRGB();
          for (const part of [color.r, color.g, color.b, height]) data[i++] = Math.round(Math.min(1, part) * 255);
        }
  });
  const texture = new THREE.DataArrayTexture(data, SIZE, SIZE, layers);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; // sharp pixels up close
  texture.minFilter = THREE.LinearMipmapLinearFilter; // no flicker far away
  texture.generateMipmaps = true;
  texture.anisotropy = sharpness;
  texture.needsUpdate = true;
  return texture;
}
