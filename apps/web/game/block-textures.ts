// Draws the 32 x 32 pixel pictures on the blocks: paving, bricks, planks, tiles, stone, metal, leaves and crates.
import * as THREE from 'three';
import { COLORS } from './block-colors';
import type { PatternName, Theme } from './themes';

const SIZE = 32;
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

type Random = (n: number) => number;
/** Soft spots of light and dark. `size` is how many pixels wide they are, and it must fit into 32. */
function clouds(x: number, y: number, size: number, random: Random, start = 0) {
  const count = SIZE / size;
  const at = (i: number, j: number) => random(start + (i % count) + (j % count) * 17);
  const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
  const smooth = (n: number) => n * n * (3 - 2 * n);
  const [fx, fy] = [smooth(x / size - i), smooth(y / size - j)];
  const low = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
  const high = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
  return low * (1 - fy) + high * fy;
}
/** Divides the picture into uneven cells, like leaves or broken stone */
function cells(x: number, y: number, size: number, random: Random, start = 0) {
  const count = SIZE / size;
  let [near, second, id] = [99, 99, 0];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const [cx, cy] = [Math.floor(x / size) + i, Math.floor(y / size) + j];
      const name = start + ((cx + count) % count) + ((cy + count) % count) * 19;
      const px = (cx + 0.15 + random(name) * 0.7) * size;
      const py = (cy + 0.15 + random(name + 500) * 0.7) * size;
      const far = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (far < near) [near, second, id] = [far, near, name];
      else if (far < second) second = far;
    }
  return { near, border: second - near, id };
}

/** Stones with a joint around each one. `shift` moves every second row, like bricks. */
const stones =
  (width: number, height: number, shift: number, joint: number, vary: number, grain: number): Pattern =>
  (x, y, random) => {
    const row = Math.floor(y / height);
    const moved = (x + (row % 2) * shift) % SIZE;
    const stone = row * 9 + Math.floor(moved / width);
    const [px, py] = [moved % width, y % height];
    // the joint lies deeper, and the stone above throws a small shadow into it
    if (px < 2 || py < 2)
      return { light: joint * (py === 1 ? 0.82 : 1) + (random(x + y * 40) - 0.5) * 0.08, height: 0 };
    const [left, right, low, high] = [px - 2, width - 1 - px, py - 2, height - 1 - py];
    const corner = Math.min(left, right) + Math.min(low, high);
    if (corner < 1 || (corner < 3 && random(stone * 5 + (px < width / 2 ? 80 : 81) + (py < height / 2 ? 0 : 2)) < 0.16))
      return { light: joint * 1.08, height: 0.15 };
    let light = 1 + (random(stone) - 0.5) * vary;
    light += (clouds(x, y, 8, random, 300) - 0.5) * 0.2 + (random(x * 17 + y * 31 + 50) - 0.5) * grain;
    if (high === 0 || left === 0) light += 0.13;
    if (low === 0 || right === 0) light -= 0.13;
    const pit = random(x * 7 + y * 43 + 900) < 0.013;
    return { light: pit ? light * 0.72 : light, height: pit ? 0.35 : 0.75 + random(stone + 5) * 0.25 };
  };

const planks: Pattern = (x, y, random) => {
  const board = Math.floor(y / 8);
  const py = y % 8;
  const seam = Math.floor(random(board + 20) * 24) + 4;
  if (py === 0) return { light: 0.45, height: 0 };
  if (x === seam) return { light: 0.55, height: 0 };
  const side = Math.min((x - seam + SIZE) % SIZE, (seam - x + SIZE) % SIZE);
  if (side >= 2 && side <= 3 && py >= 3 && py <= 4) return { light: py === 4 && side === 2 ? 1.35 : 0.5, height: 1 };
  // lines of wood that bend around a knot
  const [kx, ky] = [random(board + 40) * 32, 3 + random(board + 50) * 3];
  const knot = Math.hypot((x - kx) * 0.45, py - ky);
  const line = Math.sin(knot < 3.2 ? knot * 3.4 : py * 2.3 + clouds(x, board * 8, 8, random, 60) * 7);
  let light = 1 + (random(board) - 0.5) * 0.2 + line * 0.075 + (random(x * 3 + y * 51) - 0.5) * 0.06;
  if (knot < 1) light -= 0.25;
  if (py === 7) light += 0.14;
  if (py === 1) light -= 0.12;
  return { light, height: 0.75 + line * 0.12 };
};

/** A round bolt with a bright and a dark side, or nothing when the pixel is outside it */
const bolt = (x: number, y: number, cx: number, cy: number): Pixel | null => {
  const [dx, dy] = [x - cx, y - cy];
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return null;
  return { light: 1.15 + (dy - dx) * 0.28, height: dx === 0 && dy === 0 ? 1 : 0.85 };
};

const metal: Pattern = (x, y, random) => {
  const edge = Math.min(x, y, 31 - x, 31 - y);
  if (edge === 0) return { light: 0.45, height: 0 };
  for (const cx of [5, 26])
    for (const cy of [5, 26]) {
      const pixel = bolt(x, y, cx, cy);
      if (pixel) return pixel;
      if (Math.hypot(x - cx, y - cy) < 2.6) return { light: 0.66, height: 0.5 };
    }
  if (edge === 9) return { light: 0.58, height: 0.15 };
  if (edge === 10 && (y > 16 || x < 16)) return { light: 1.2, height: 0.7 };
  const scratch = (x + y * 2 + Math.floor(random(3) * 20)) % 27 === 0 && random(Math.floor(x / 6)) < 0.6;
  const light = 1 + (clouds(x, y, 8, random, 70) - 0.5) * 0.24 + (random(y + 90) - 0.5) * 0.12 + (scratch ? 0.4 : 0);
  return { light: light + (edge === 1 ? 0.22 : 0), height: edge < 9 ? 0.75 : 0.55 };
};

const leaves: Pattern = (x, y, random) => {
  const { near, border, id } = cells(x, y, 4, random);
  if (border < 0.55) return { light: 0.5, height: 0 };
  const flower = random(id + 40) > 0.965;
  // each leaf has a light top and a vein
  const vein = near < 0.8 ? 0.1 : 0;
  const light = 0.68 + random(id + 80) * 0.42 + vein - near * 0.045 + (clouds(x, y, 16, random, 700) - 0.5) * 0.3;
  return { light: flower ? 1.25 : light, height: 1 - near * 0.16, tint: flower ? PINK : undefined };
};

const crate: Pattern = (x, y, random) => {
  const edge = Math.min(x, y, 31 - x, 31 - y);
  const grain = (n: number, m: number) => Math.sin(n * 2.2 + clouds(m, n, 8, random, 40) * 6) * 0.06;
  for (const cx of [2, 29])
    for (const cy of [2, 29]) {
      const pixel = bolt(x, y, cx, cy);
      if (pixel) return pixel;
    }
  if (edge < 5) {
    const lying = Math.min(y, 31 - y) < 5;
    const light = 1.1 + (lying ? grain(y, x) : grain(x, y));
    if (edge === 0) return { light: light + 0.14, height: 0.9 };
    return { light: edge === 4 ? light - 0.2 : light, height: 1 };
  }
  if (edge === 5) return { light: 0.42, height: 0 };
  const beam = x - y;
  if (Math.abs(beam) < 4)
    return { light: 1.08 + grain(beam, x + y) + (beam === -3 ? 0.16 : beam === 3 ? -0.18 : 0), height: 0.9 };
  if (beam >= 4 && beam <= 5) return { light: 0.46, height: 0.1 };
  const board = x % 7;
  if (board === 0) return { light: 0.44, height: 0 };
  return {
    light: 0.76 + grain(board, y) + (board === 1 ? 0.1 : 0) + (random(Math.floor(x / 7)) - 0.5) * 0.12,
    height: 0.45,
  };
};

const glazed: Pattern = (x, y, random) => {
  const [px, py] = [x % 16, y % 16];
  const tile = (x >> 4) + (y >> 4) * 2;
  if (px < 2 || py < 2) return { light: 0.5 + (random(x + y * 33) - 0.5) * 0.08, height: 0 };
  const edge = Math.min(px - 2, 15 - px, py - 2, 15 - py);
  if (edge === 0) return { light: px === 2 || py === 15 ? 1.24 : 0.74, height: 0.5 };
  // a pattern under the glaze, and a soft light over it
  const diamond = Math.abs(px - 8.5) + Math.abs(py - 8.5);
  let light = 0.9 + random(tile) * 0.16 + (px + py) * 0.007 + (clouds(x, y, 8, random, 20) - 0.5) * 0.12;
  if (diamond > 3.5 && diamond < 5.5) light += 0.2;
  if (diamond < 1.5) light += 0.26;
  if (py - px > 5 && py - px < 8 && px < 9) light += 0.2;
  return { light, height: 0.95 };
};

const paving: Pattern = (x, y, random) => {
  const split = random(900);
  const joint = x === 0 || y === 0 || (split > 0.62 && x === 16) || (split < 0.36 && y === 16);
  if (joint) return { light: 0.7 + random(x + y * 5) * 0.08, height: 0 };
  const lit = y === 31 || x === 1 || (split > 0.62 && x === 17) || (split < 0.36 && y === 15);
  const crack = random(901) < 0.3 && cells(x, y, 16, random, 600).border < 0.55;
  if (crack) return { light: 0.8, height: 0.2 };
  const speck = random(x * 5 + y * 23 + 300);
  let light = 0.99 + (clouds(x, y, 16, random, 200) - 0.5) * 0.14 + (clouds(x, y, 4, random, 400) - 0.5) * 0.08;
  light += (random(x * 13 + y * 7) - 0.5) * 0.05 + (lit ? 0.07 : 0);
  if (speck > 0.99) return { light: light + 0.13, height: 1 };
  return speck < 0.018 ? { light: light - 0.15, height: 0.4 } : { light, height: 0.85 };
};

const grass: Pattern = (x, y, random) => {
  // short blades that start at different heights
  const blade = (y + Math.floor(random(x + 10) * 8)) % 8;
  const tone = random(x * 3 + Math.floor((y + Math.floor(random(x + 10) * 8)) / 8) * 41);
  const light = 0.72 + blade * 0.045 + tone * 0.18 + (clouds(x, y, 16, random, 200) - 0.5) * 0.2;
  return { light, height: blade / 8 };
};

/** Soft and even, with a few sparkling grains */
const snow: Pattern = (x, y, random) => {
  const soft = (clouds(x, y, 16, random, 200) - 0.5) * 0.12 + (clouds(x, y, 8, random, 400) - 0.5) * 0.08;
  const grain = random(x * 13 + y * 29);
  if (grain > 0.985) return { light: 1.12, height: 1 };
  return { light: 0.96 + soft + (grain - 0.5) * 0.03, height: 0.8 + soft };
};

const sand: Pattern = (x, y, random) => {
  // small waves, and stones here and there
  const wave = Math.sin((y + clouds(x, y, 16, random, 100) * 9) * 0.8) * 0.04;
  const grain = random(x * 11 + y * 37);
  if (grain > 0.985) return { light: 0.8, height: 1 };
  return {
    light: 0.97 + wave + (clouds(x, y, 8, random, 300) - 0.5) * 0.1 + (grain - 0.5) * 0.09,
    height: 0.7 + wave * 3,
  };
};

const rock: Pattern = (x, y, random) => {
  const { near, border, id } = cells(x, y * 1.0, 8, random);
  if (border < 0.7) return { light: 0.6, height: 0 };
  const light = 0.76 + random(id + 30) * 0.32 + (y % 8) * 0.012 - near * 0.012 + (random(x * 7 + y * 19) - 0.5) * 0.09;
  return { light: border < 1.7 ? light + 0.1 : light, height: 0.5 + random(id) * 0.5 };
};

const bark: Pattern = (x, y, random) => {
  const ridge = Math.sin((x + clouds(x, y, 8, random, 30) * 5) * 1.5);
  const light = 0.9 + ridge * 0.17 + (random(x + y * 23) - 0.5) * 0.1;
  return { light: ridge < -0.75 ? light * 0.7 : light, height: 0.5 + ridge * 0.5 };
};

/** Not a material: where the height is 0, a damaged block shows a crack */
const cracks: Pattern = (x, y, random) => {
  const main = cells(x, y, 16, random).border;
  const small = cells(x, y, 8, random, 800).border;
  const open = main < 1.05 || (small < 0.6 && clouds(x, y, 8, random, 50) > 0.5);
  return { light: 1, height: open ? 0 : 1 };
};

type Material = { pattern: Pattern; roughness: number; metalness: number };
const plain: Material = { pattern: () => ({ light: 1, height: 1 }), roughness: 0.8, metalness: 0 };
/** In the same order as COLORS */
export const MATERIALS: Material[] = [
  plain,
  { pattern: paving, roughness: 0.92, metalness: 0 },
  { pattern: paving, roughness: 0.92, metalness: 0 },
  { pattern: stones(16, 8, 8, 0.6, 0.26, 0.09), roughness: 0.85, metalness: 0 },
  { pattern: planks, roughness: 0.6, metalness: 0 },
  { pattern: glazed, roughness: 0.24, metalness: 0.05 },
  { pattern: glazed, roughness: 0.3, metalness: 0.05 },
  { pattern: stones(32, 16, 16, 0.74, 0.14, 0.07), roughness: 0.88, metalness: 0 },
  { pattern: metal, roughness: 0.38, metalness: 0.65 },
  { pattern: leaves, roughness: 0.95, metalness: 0 },
  { pattern: crate, roughness: 0.75, metalness: 0 },
  // for the islands: these are grey, and each cube brings its own colour
  { pattern: grass, roughness: 0.95, metalness: 0 },
  { pattern: rock, roughness: 0.95, metalness: 0 },
  { pattern: bark, roughness: 0.9, metalness: 0 },
  { pattern: leaves, roughness: 0.95, metalness: 0 },
  { pattern: cracks, roughness: 1, metalness: 0 },
];
const BASE = MATERIALS.slice();
const PICTURES: Record<PatternName, Material> = {
  paving: BASE[1],
  bricks: BASE[3],
  planks: BASE[4],
  glazed: BASE[5],
  metal: BASE[8],
  grass: BASE[11],
  rock: BASE[12],
  snow: { pattern: snow, roughness: 0.8, metalness: 0 },
  sand: { pattern: sand, roughness: 0.95, metalness: 0 },
};
export const CRACKS = 15;
export const BACKGROUND = { grass: 11, rock: 12, bark: 13, leaves: 14 };
/** Grey pictures are stored darker, so that light pixels still fit */
const GREY = new THREE.Color(0.7, 0.7, 0.7);

/** All pictures in one stack. Colour is in red, green and blue, and the height is in alpha. */
let made: THREE.DataArrayTexture | undefined;
export const blockTextures = () => (made ??= drawTextures());

/** Paints the blocks for another arena. Everything that already uses the pictures changes too. */
let painted: Theme | null = null;
export function paintBlocks(theme: Theme) {
  if (painted === theme) return;
  painted = theme;
  theme.blocks.forEach((color, i) => {
    const kind = i + 1;
    COLORS[kind].set(color);
    const name = theme.patterns?.[kind];
    MATERIALS[kind] = name ? PICTURES[name] : BASE[kind];
  });
  if (!made) return;
  drawKinds(made.image.data as Uint8Array, 1, theme.blocks.length);
  made.needsUpdate = true;
}

function drawTextures(): THREE.DataArrayTexture {
  const layers = MATERIALS.length * VARIANTS;
  const data = new Uint8Array(SIZE * SIZE * 4 * layers);
  drawKinds(data, 0, MATERIALS.length - 1);
  const texture = new THREE.DataArrayTexture(data, SIZE, SIZE, layers);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; // sharp pixels up close
  texture.minFilter = THREE.LinearMipmapLinearFilter; // no flicker far away
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function drawKinds(data: Uint8Array, first: number, last: number) {
  const color = new THREE.Color();
  let i = first * VARIANTS * SIZE * SIZE * 4;
  for (let kind = first; kind <= last; kind++)
    for (let variant = 0; variant < VARIANTS; variant++)
      for (let y = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++) {
          const { light, height, tint } = MATERIALS[kind].pattern(x, y, (n) => hash(n, kind, variant));
          color.copy(COLORS[kind] ?? GREY);
          if (tint) color.lerp(tint, 0.7);
          color.multiplyScalar(light).convertLinearToSRGB();
          for (const part of [color.r, color.g, color.b, height]) data[i++] = Math.round(Math.min(1, part) * 255);
        }
}
