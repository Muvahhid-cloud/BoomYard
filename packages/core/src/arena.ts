import type { Rng } from './rng.ts';
import type { Vec3 } from './types.ts';

/** Blocks along each side */ export const SIZE = 56;
/** Blocks from bottom to top */ export const HEIGHT = 18;
export const MIDDLE = SIZE / 2;

/** A box of blocks. 0 is empty, and any other number is a kind of block. */
export class Arena {
  blocks = new Uint8Array(SIZE * SIZE * HEIGHT);
  constructor() { this.reset(); }

  static index(x: number, y: number, z: number): number { return x + z * SIZE + y * SIZE * SIZE; }
  static cell(index: number): Vec3 { return { x: index % SIZE, y: Math.floor(index / (SIZE * SIZE)), z: Math.floor(index / SIZE) % SIZE }; }
  /** Is there ground here? The arena is a square with cut corners. */
  static isLand(x: number, z: number): boolean {
    const a = Math.abs(x + 0.5 - MIDDLE), b = Math.abs(z + 0.5 - MIDDLE);
    return a < MIDDLE - 1 && b < MIDDLE - 1 && a + b < SIZE * 0.74;
  }

  solid(x: number, y: number, z: number): boolean {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    return x >= 0 && y >= 0 && z >= 0 && x < SIZE && y < HEIGHT && z < SIZE && this.blocks[Arena.index(x, y, z)] > 0;
  }

  /** Would a body with its feet at p touch a block? */
  touches(p: Vec3, halfWidth: number, height: number): boolean {
    for (let y = p.y + 0.0005; ; y = Math.min(y + 0.9, p.y + height)) {
      for (const dx of [-halfWidth, halfWidth]) for (const dz of [-halfWidth, halfWidth]) if (this.solid(p.x + dx, y, p.z + dz)) return true;
      if (y >= p.y + height) return false;
    }
  }

  /** Height of the highest surface, or -99 where there is no ground */
  top(x: number, z: number): number {
    for (let y = HEIGHT - 1; y >= 0; y--) if (this.solid(x, y, z)) return y + 1;
    return -99;
  }

  /** How far you can go from a point before hitting a block */
  ray(from: Vec3, dir: Vec3, max: number, step = 0.15): number {
    for (let t = 0; t < max; t += step) if (this.solid(from.x + dir.x * t, from.y + dir.y * t, from.z + dir.z * t)) return t;
    return max;
  }

  /** Destroys blocks in a rough ball. The floor always survives. */
  blast(p: Vec3, radius: number, rng: Rng): { index: number; kind: number }[] {
    const gone: { index: number; kind: number }[] = [], R = Math.ceil(radius);
    for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) for (let z = -R; z <= R; z++) {
      const X = Math.floor(p.x) + x, Y = Math.floor(p.y) + y, Z = Math.floor(p.z) + z;
      if (Y < 1 || !this.solid(X, Y, Z)) continue;
      const distance = Math.hypot(X + 0.5 - p.x, Y + 0.5 - p.y, Z + 0.5 - p.z);
      if (distance >= radius * rng.range(0.82, 1.12)) continue;
      const index = Arena.index(X, Y, Z);
      gone.push({ index, kind: this.blocks[index] });
      this.blocks[index] = 0;
    }
    return gone;
  }

  /** Removes blocks that nothing holds up any more. Blocks hold each other by their sides, down to the floor. */
  dropLoose(): { index: number; kind: number }[] {
    const LAYER = SIZE * SIZE, held = new Uint8Array(this.blocks.length), queue: number[] = [];
    for (let i = LAYER; i < LAYER * 2; i++) if (this.blocks[i] && this.blocks[i - LAYER]) { held[i] = 1; queue.push(i); }
    while (queue.length) {
      const i = queue.pop()!, x = i % SIZE, z = Math.floor(i / SIZE) % SIZE;
      const visit = (n: number) => { if (n >= LAYER && n < this.blocks.length && this.blocks[n] && !held[n]) { held[n] = 1; queue.push(n); } };
      if (x > 0) visit(i - 1); if (x < SIZE - 1) visit(i + 1); if (z > 0) visit(i - SIZE); if (z < SIZE - 1) visit(i + SIZE); visit(i - LAYER); visit(i + LAYER);
    }
    const loose: { index: number; kind: number }[] = [];
    for (let i = LAYER; i < this.blocks.length; i++) if (this.blocks[i] && !held[i]) { loose.push({ index: i, kind: this.blocks[i] }); this.blocks[i] = 0; }
    return loose;
  }

  /** Distance from the middle, measured in squares, not circles */
  static fromMiddle(x: number, z: number): number { return Math.max(Math.abs(x - MIDDLE), Math.abs(z - MIDDLE)); }

  /** Removes everything outside a square around the middle, floor included, and whatever that was holding up. */
  cutEdge(radius: number): { index: number; kind: number }[] {
    const gone: { index: number; kind: number }[] = [];
    for (let i = 0; i < this.blocks.length; i++) {
      if (!this.blocks[i] || Arena.fromMiddle((i % SIZE) + 0.5, (Math.floor(i / SIZE) % SIZE) + 0.5) < radius) continue;
      gone.push({ index: i, kind: this.blocks[i] }); this.blocks[i] = 0;
    }
    return gone.concat(this.dropLoose());
  }

  reset(): void {
    this.blocks.fill(0);
    type Kind = number | ((i: number, j: number, k: number) => number);
    // Every piece is placed twice, the second one turned half way round, so both sides are fair.
    const put = (x: number, y: number, z: number, kind: number) => {
      for (const [X, Z] of [[x, z], [SIZE - 1 - x, SIZE - 1 - z]]) if (X >= 0 && Z >= 0 && X < SIZE && Z < SIZE && y < HEIGHT && Arena.isLand(X, Z)) this.blocks[Arena.index(X, y, Z)] = kind;
    };
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, kind: Kind) => {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) put(x + i, y + j, z + k, typeof kind === 'function' ? kind(i, j, k) : kind);
    };
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) if (Arena.isLand(x, z)) {
      const r = Math.hypot(x + 0.5 - MIDDLE, z + 0.5 - MIDDLE);
      this.blocks[Arena.index(x, 0, z)] = Math.abs(r - 13) < 0.8 ? 4 : ((x >> 2) + (z >> 2)) % 2 ? 1 : 2;
    }
    // The tower in the middle: four doors and a roof to stand on.
    for (let x = 23; x < 33; x++) for (let z = 23; z < 33; z++) {
      const edge = x === 23 || x === 32 || z === 23 || z === 32, door = Math.abs(x + 0.5 - MIDDLE) < 2 || Math.abs(z + 0.5 - MIDDLE) < 2;
      for (let y = 1; y < 6; y++) if (edge && !(door && y < 4)) put(x, y, z, y === 5 ? 4 : 3);
      put(x, 6, z, (x + z) % 2 ? 7 : 6);
      if (edge && (x + z) % 3 === 0) put(x, 7, z, 3);
    }
    for (let i = 0; i < 6; i++) box(33 + i, 1, 24, 1, 6 - i, 3, 7);
    // Forts, stairs and bridges.
    box(7, 1, 12, 8, 4, 8, (i, j, k) => (i === 0 || k === 0 || i === 7 || k === 7 ? ((i + k) % 7 === 3 && j < 3 ? 0 : j === 3 ? 7 : 5) : j === 3 ? 6 : 0));
    for (let i = 0; i < 4; i++) box(15 + i, 1, 14, 1, 4 - i, 3, 7);
    box(11, 4, 20, 2, 1, 14, 4); box(11, 1, 26, 2, 3, 2, 8);
    box(40, 1, 9, 9, 3, 2, (i, j) => (j === 2 && i % 2 ? 0 : 3)); box(40, 1, 11, 2, 3, 7, (_, j, k) => (j === 2 && k % 2 ? 0 : 3));
    box(30, 1, 6, 3, 5, 3, (_, j) => (j === 4 ? 4 : 5)); box(24, 5, 7, 6, 1, 2, 7); box(21, 1, 6, 3, 5, 3, (_, j) => (j === 4 ? 4 : 5));
    for (let i = 0; i < 5; i++) box(33 + i, 1, 6, 1, 5 - i, 3, 7);
    for (const [x, z, s, kind] of [[20, 17, 2, 9], [22, 17, 2, 4], [21, 19, 1, 9], [35, 17, 3, 5], [18, 25, 2, 3], [44, 22, 2, 9], [46, 24, 2, 4], [37, 13, 1, 9], [27, 14, 2, 10], [4, 27, 2, 9], [16, 8, 2, 10], [50, 17, 2, 3]]) box(x, 1, z, s, s, s, kind);
    box(20, 1, 11, 1, 3, 4, 10); box(38, 1, 20, 4, 2, 1, 10);
  }
}

/** Where hearts wait. Each one also has a twin on the other side. */
export const HEART_SPOTS: readonly [number, number][] = [[10.5, 16.5], [24.5, 40.5]];

/** Where explosive barrels stand. Each one also has a twin on the other side. */
export const BARREL_SPOTS: readonly [number, number][] = [[20.5, 21.5], [31.5, 16.5], [43.5, 14.5], [9.5, 23.5], [36.5, 30.5], [27.5, 10.5]];
