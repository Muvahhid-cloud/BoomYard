/**
 * Random numbers that repeat: the same seed always gives the same list.
 * This makes tests reliable, and lets a server replay a match exactly.
 */
export class Rng {
  private state: number;
  constructor(seed: number) { this.state = seed >>> 0; }
  /** 0 up to, but not including, 1 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number { return min + this.next() * (max - min); }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]; }
}
