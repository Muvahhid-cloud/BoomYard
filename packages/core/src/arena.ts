import { planOf, type ArenaId, type Plan, type Tools } from './arenas.ts';
import type { Rng } from './rng.ts';
import type { Vec3 } from './types.ts';

/** Blocks along each side */ export const SIZE = 56;
/** Blocks from bottom to top */ export const HEIGHT = 18;
export const MIDDLE = SIZE / 2;

/** A box of blocks. 0 is empty, and any other number is a kind of block. */
export class Arena {
  blocks = new Uint8Array(SIZE * SIZE * HEIGHT);
  readonly id: ArenaId;
  readonly plan: Plan;
  constructor(id: ArenaId = 'yard') { this.id = id; this.plan = planOf(id); this.reset(); }

  static index(x: number, y: number, z: number): number { return x + z * SIZE + y * SIZE * SIZE; }
  static cell(index: number): Vec3 { return { x: index % SIZE, y: Math.floor(index / (SIZE * SIZE)), z: Math.floor(index / SIZE) % SIZE }; }
  /** Is there ground here in a new arena? */
  isLand(x: number, z: number): boolean { return this.plan.land(x + 0.5 - MIDDLE, z + 0.5 - MIDDLE); }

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
    const put = (x: number, y: number, z: number, kind: number) => {
      for (const [X, Z] of [[x, z], [SIZE - 1 - x, SIZE - 1 - z]]) if (X >= 0 && Z >= 0 && X < SIZE && Z < SIZE && y < HEIGHT && this.isLand(X, Z)) this.blocks[Arena.index(X, y, Z)] = kind;
    };
    const box: Tools['box'] = (x, y, z, w, h, d, kind) => {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) {
        const what = typeof kind === 'function' ? kind(i, j, k) : kind;
        if (what || this.id === 'yard') put(x + i, y + j, z + k, what); // only the first plan was drawn with holes in mind
      }
    };
    for (let x = 0; x < SIZE; x++) for (let z = 0; z < SIZE; z++) if (this.isLand(x, z)) this.blocks[Arena.index(x, 0, z)] = this.plan.floor(x, z, Math.hypot(x + 0.5 - MIDDLE, z + 0.5 - MIDDLE));
    this.plan.build({ put, box });
    this.dropLoose();
  }
}
