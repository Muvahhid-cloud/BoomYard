// The eight arenas. A plan says where the ground is and what stands on it. How it looks is in the website, in game/themes.ts.
//
// Plans use two kinds of coordinates: x and z count blocks from a corner, and a and b are distances from the middle.
// Every piece is placed twice, the second one turned half way round, so both sides are fair.

/** A kind of block: 1 and 2 ground, 3 bricks, 4 wood, 5 and 6 tiles, 7 stone, 8 metal, 9 leaves, 10 crates. 0 is empty. */
type Kind = number | ((i: number, j: number, k: number) => number);
export type Tools = {
  put(x: number, y: number, z: number, kind: number): void;
  box(x: number, y: number, z: number, w: number, h: number, d: number, kind: Kind): void;
};
type Spot = readonly [x: number, z: number];
export type Plan = {
  name: string;
  /** What is special here, in a few words */ text: string;
  /** Is there ground here? It must be the same for -a and -b. */ land(a: number, b: number): boolean;
  floor(x: number, z: number, r: number): number;
  build(tools: Tools): void;
  /** Where hearts wait, and where barrels stand. Each one also has a twin on the other side. */ hearts: readonly Spot[];
  barrels: readonly Spot[];
  /** 1 is normal. Less means higher and longer jumps. */ gravity?: number;
  /** 1 is normal. Less means it takes longer to stop and to turn. */ grip?: number;
};

const { abs, floor, hypot, min, max, sqrt } = Math;
/** The same number from 0 to 1 every time for the same place */
const dice = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - floor(s);
};
/** A square with cut corners */
const octagon = (a: number, b: number) => abs(a) < 27 && abs(b) < 27 && abs(a) + abs(b) < 41.44;

/** Steps that go down from the height h. dx and dz say in which direction. `y` is what they stand on. */
function stairs({ box }: Tools, x: number, z: number, dx: number, dz: number, h: number, wide: number, kind: number, y = 1) {
  for (let i = 0; i < h; i++) box(x + dx * i, y, z + dz * i, dx ? 1 : wide, h - i, dz ? 1 : wide, kind);
}
/** Four walls with a door in each, a flat roof, and teeth around it */
function tower({ box }: Tools, x: number, z: number, w: number, h: number, wall: number, roof: number, teeth = wall) {
  const end = w - 1, middle = end / 2;
  box(x, 1, z, w, h, w, (i, j, k) => {
    if (j === h - 1) return roof;
    if (i > 0 && k > 0 && i < end && k < end) return 0;
    return j < 3 && (abs(i - middle) < 1.1 || abs(k - middle) < 1.1) ? 0 : wall;
  });
  box(x, h + 1, z, w, 1, w, (i, _, k) => ((i === 0 || k === 0 || i === end || k === end) && (i + k) % 2 === 0 ? teeth : 0));
}
/** A fir: rings of leaves that get smaller */
function fir({ box }: Tools, x: number, z: number, h = 7) {
  box(x, 1, z, 1, h, 1, 4);
  for (let y = 0; y < h - 1; y++) {
    const r = max(0, (h - 2 - y) * 0.42 + (y % 2 ? 0 : 0.5));
    box(x - 3, y + 3, z - 3, 7, 1, 7, (i, _, k) => (hypot(i - 3, k - 3) <= r ? 9 : 0) || (i === 3 && k === 3 ? 9 : 0));
  }
}
/** A trunk with a wide crown that you can stand on */
function bigTree({ box }: Tools, x: number, z: number, h: number, r: number) {
  const across = r * 2 + 2;
  for (let j = 0; j < 3; j++) box(x - r, h - 1 + j, z - r, across, 1, across, (i, _, k) => {
    const far = hypot(i - r - 0.5, k - r - 0.5);
    return far < r + (j === 1 ? 0.6 : -0.6) - dice(x + i, z + k) * 0.8 ? 9 : 0;
  });
  box(x, 1, z, 2, h - 1, 2, 4);
}
function palm({ box, put }: Tools, x: number, z: number, h: number) {
  box(x, 1, z, 1, h, 1, 4); put(x, h + 1, z, 9);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 1; i < 4; i++) { put(x + dx * i, h + 1, z + dz * i, 9); if (i === 3) put(x + dx * i, h, z + dz * i, 9); }
}

const yard: Plan = {
  name: 'The Yard', text: 'Where it all began',
  land: octagon,
  floor: (x, z, r) => (abs(r - 13) < 0.8 ? 4 : ((x >> 2) + (z >> 2)) % 2 ? 1 : 2),
  build({ put, box }) {
    // The tower in the middle: four doors and a roof to stand on.
    for (let x = 23; x < 33; x++) for (let z = 23; z < 33; z++) {
      const edge = x === 23 || x === 32 || z === 23 || z === 32, door = abs(x + 0.5 - 28) < 2 || abs(z + 0.5 - 28) < 2;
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
  },
  hearts: [[10.5, 16.5], [24.5, 40.5]],
  barrels: [[20.5, 21.5], [31.5, 16.5], [43.5, 14.5], [9.5, 23.5], [36.5, 30.5], [27.5, 10.5]],
};

const frost: Plan = {
  name: 'Frost Keep', text: 'Slippery ice', grip: 0.3,
  land: octagon,
  floor: (x, z, r) => (r < 12.5 + dice(x >> 1, z >> 1) * 1.6 ? 5 : dice(x >> 2, z >> 2) > 0.6 ? 2 : 1),
  build(t) {
    const { box } = t;
    // a frozen throne in the middle
    box(22, 1, 22, 12, 1, 12, (i, _, k) => ((i === 0 || i === 11) && (k === 0 || k === 11) ? 0 : 7)); box(24, 2, 24, 8, 1, 8, 6);
    for (const x of [22, 32]) box(x, 2, 22, 2, 5, 2, (_, j) => (j === 4 ? 4 : 5));
    // two castle walls with a tower at each end
    tower(t, 9, 8, 7, 7, 7, 6, 7); tower(t, 40, 8, 7, 7, 7, 6, 7);
    box(16, 1, 10, 24, 3, 3, (i, j) => (abs(i - 11.5) < 3 && j < 2 ? 0 : j === 2 ? 4 : 7));
    box(16, 4, 10, 24, 1, 1, (i) => (i % 2 ? 0 : 7));
    for (let i = 0; i < 4; i++) { box(16 + i, 4, 11, 1, 4 - i, 2, 7); box(39 - i, 4, 11, 1, 4 - i, 2, 7); }
    stairs(t, 19, 13, 0, 1, 3, 3, 7); stairs(t, 34, 13, 0, 1, 3, 3, 7);
    // blocks of ice and firs
    for (const [x, z, w, h] of [[14, 22, 3, 3], [9, 29, 2, 2], [40, 20, 3, 2], [46, 25, 2, 3], [27, 17, 2, 2], [19, 26, 1, 3]]) box(x, 1, z, w, h, w, 5);
    for (const [x, z, h] of [[5, 21, 7], [11, 26, 8], [50, 20, 8], [44, 28, 6], [25, 6, 6], [30, 5, 8], [18, 19, 5]]) fir(t, x, z, h);
    box(36, 1, 16, 2, 2, 2, 10); box(16, 1, 30, 2, 1, 2, 10);
  },
  hearts: [[12.5, 11.5], [27.5, 15.5]],
  barrels: [[20.5, 20.5], [37.5, 14.5], [8.5, 25.5], [47.5, 22.5], [28.5, 8.5]],
};

const volcano: Plan = {
  name: 'Fire Mountain', text: 'Do not fall into the lava',
  // an island with the volcano, a ring around it, and bridges over the lava
  land(a, b) { const r = hypot(a, b); return octagon(a, b) && (r < 14.5 || r > 18 || abs(a) < 2.6 || abs(b) < 2.6); },
  floor: (x, z, r) => (r > 14.4 && r < 18.1 ? 4 : abs(r - 13.8) < 0.9 || abs(r - 18.7) < 0.9 ? 3 : dice(x >> 1, z >> 1) > 0.5 ? 1 : 2),
  build(t) {
    const { put, box } = t;
    for (let x = 15; x < 41; x++) for (let z = 15; z < 41; z++) {
      const r = hypot(x - 27.5, z - 27.5), crater = r < 3.4, h = crater ? 5 : min(7, floor((12 - r) * 0.82));
      // streams of lava run down four sides
      const stream = abs(abs(x - 27.5) - abs(z - 27.5)) < 1.2;
      for (let y = 1; y <= h; y++) put(x, y, z, crater || (stream && y === h) ? 9 : dice(x + y, z) > 0.7 ? 6 : 7);
    }
    // columns of basalt, like broken teeth
    for (const [x, z, s] of [[6, 14, 5], [14, 6, 5], [37, 5, 4], [45, 12, 5], [4, 27, 4], [28, 3, 3], [48, 21, 3]])
      for (let i = 0; i < s; i++) for (let k = 0; k < s; k++) box(x + i, 1, z + k, 1, floor(dice(x + i, z + k * 3) * 5.4), 1, 6);
    // gates in front of the bridges
    for (const x of [23, 31]) box(x, 1, 7, 2, 6, 2, (_, j) => (j === 5 ? 4 : 3)); box(25, 6, 7, 6, 1, 2, 3);
    for (const z of [23, 31]) box(7, 1, z, 2, 6, 2, (_, j) => (j === 5 ? 4 : 3)); box(7, 6, 25, 2, 1, 6, 3);
    stairs(t, 33, 7, 1, 0, 6, 2, 7); stairs(t, 7, 22, 0, -1, 6, 2, 7);
    tower(t, 11, 12, 5, 5, 3, 8); box(40, 1, 14, 5, 3, 1, 3); box(40, 1, 15, 1, 3, 4, 3);
    for (const [x, z] of [[20, 8], [36, 12], [9, 34], [18, 5]]) box(x, 1, z, 2, 2, 2, 10);
  },
  hearts: [[13.5, 14.5], [27.5, 5.5]],
  barrels: [[20.5, 6.5], [44.5, 18.5], [10.5, 29.5], [23.5, 10.5], [46.5, 24.5]],
};

const islands: Plan = {
  name: 'Sky Islands', text: 'Jump from island to island',
  land(a, b) {
    const [p, q] = [abs(a), abs(b)];
    const wave = (r: number, x: number, z: number) => r + Math.sin(Math.atan2(z, x) * 6) * 0.45;
    if (hypot(p, q) < 12.4 || hypot(p - 19.5, q) < 6.8 || hypot(p, q - 19.5) < 6.8) return true;
    if (hypot(p - 15.5, q - 15.5) < wave(5.6, p - 15.5, q - 15.5)) return true;
    return (q < 1.6 && p < 19) || (p < 1.6 && q < 19);
  },
  floor(x, z) {
    const [p, q] = [abs(x - 27.5), abs(z - 27.5)];
    if ((q < 1.6 || p < 1.6) && hypot(p, q) > 12 && hypot(p, q) < 13.5) return 4;
    return dice(x >> 1, z >> 1) > 0.45 ? 1 : 2;
  },
  build(t) {
    const { box } = t;
    // an open temple with a roof to fight on
    for (const x of [22, 32]) for (const z of [22, 32]) box(x, 1, z, 2, 5, 2, 7);
    box(22, 5, 22, 12, 1, 12, (i, _, k) => (i < 1 || k < 1 || i > 10 || k > 10 ? 4 : 3)); box(25, 6, 25, 6, 1, 6, 5);
    box(26, 1, 26, 4, 1, 4, 6);
    stairs(t, 34, 23, 1, 0, 5, 2, 7);
    // a lookout on each side island, and planks high in the air
    box(5, 1, 25, 5, 5, 5, (i, j, k) => (j === 4 ? 4 : (i === 0 || i === 4) && (k === 0 || k === 4) ? 7 : 0)); box(10, 5, 27, 12, 1, 2, 4);
    box(25, 1, 5, 5, 5, 5, (i, j, k) => (j === 4 ? 4 : (i === 0 || i === 4) && (k === 0 || k === 4) ? 7 : 0)); box(27, 5, 10, 2, 1, 12, 4);
    stairs(t, 7, 24, 0, -1, 4, 2, 7); stairs(t, 24, 7, -1, 0, 4, 2, 7);
    bigTree(t, 11, 11, 6, 3); bigTree(t, 43, 11, 6, 3);
    for (const [x, z, s, kind] of [[14, 14, 2, 7], [39, 13, 2, 10], [9, 32, 1, 9], [32, 8, 2, 9], [20, 26, 1, 9], [28, 18, 2, 10], [17, 24, 1, 7], [46, 15, 2, 7], [8, 13, 1, 10]]) box(x, 1, z, s, s, s, kind);
  },
  hearts: [[23.5, 23.5], [12.5, 15.5]],
  barrels: [[24.5, 19.5], [41.5, 15.5], [12.5, 30.5], [31.5, 10.5], [36.5, 30.5]],
};

const moon: Plan = {
  name: 'Moon Base', text: 'Low gravity: jump high', gravity: 0.5,
  land: (a, b) => hypot(a, b) < 26.6 + Math.sin(Math.atan2(b, a) * 8) * 0.5,
  floor: (x, z) => (dice(x >> 1, z >> 1) > 0.55 ? 1 : 2),
  build(t) {
    const { put, box } = t;
    // the dome: glass between metal ribs, four doors, and a flat top
    for (let x = 19; x < 37; x++) for (let z = 19; z < 37; z++) for (let y = 1; y < 8; y++) {
      const [a, b] = [abs(x - 27.5), abs(z - 27.5)], r = hypot(a, b, (y - 0.5) * 1.12), door = min(a, b) < 2 && y < 4;
      if (r < 8.6 && (r > 7.3 || y === 7) && !door) put(x, y, z, y === 7 || min(a, b) < 1 || abs(a - b) < 1 ? 8 : 5);
    }
    box(26, 1, 26, 4, 1, 4, 8);
    // craters are rings
    for (const [cx, cz, r, h] of [[13, 24, 4.5, 2], [30, 10, 5, 3], [44, 20, 3.6, 2], [8, 36, 3, 1]])
      for (let x = floor(cx - r - 2); x < cx + r + 2; x++) for (let z = floor(cz - r - 2); z < cz + r + 2; z++) {
        const far = abs(hypot(x - cx, z - cz) - r); if (far < 1.7) box(x, 1, z, 1, far < 0.8 ? h : max(1, h - 1), 1, 7);
      }
    // a rocket that waits for its crew
    for (let y = 1; y < 15; y++) {
      const r = y < 10 ? 2.3 : max(0.6, 2.3 - (y - 9) * 0.4);
      for (let x = 11; x < 18; x++) for (let z = 11; z < 18; z++) {
        const [a, b] = [abs(x - 14), abs(z - 14)];
        if (hypot(a, b) < r) put(x, y, z, y > 9 || y === 4 ? 3 : y === 7 && min(a, b) === 0 ? 5 : 7);
        else if (min(a, b) === 0 && max(a, b) <= 3 && y < 6 - max(a, b)) put(x, y, z, 3);
      }
    }
    // solar panels, and boxes to hide behind
    for (const [x, z] of [[38, 9], [43, 13]]) { box(x + 1, 1, z + 1, 1, 4, 1, 8); box(x - 1, 4, z - 1, 5, 1, 5, (i, _, k) => (i % 4 === 0 || k % 4 === 0 ? 8 : 6)); }
    for (const [x, z, w, h, kind] of [[20, 14, 3, 3, 8], [36, 16, 3, 2, 4], [6, 28, 3, 4, 8], [18, 6, 2, 2, 10], [49, 25, 2, 3, 4], [22, 5, 2, 4, 7]]) box(x, 1, z, w, h, w, kind);
  },
  hearts: [[30.5, 10.5], [13.5, 24.5]],
  barrels: [[23.5, 15.5], [37.5, 20.5], [9.5, 21.5], [40.5, 11.5], [21.5, 8.5]],
};

const jungle: Plan = {
  name: 'Lost Temple', text: 'Climb it or run through it',
  // two rivers, with one wide bridge and two narrow ones over each
  land(a, b) { const [p, q] = [abs(a), abs(b)], bend = q + Math.sin(a * Math.sign(b || 1) * 0.35) * 0.9; return octagon(a, b) && (bend < 16.2 || bend > 19 || p < 2.6 || abs(p - 15.5) < 1.6); },
  floor: (x, z) => { const q = abs(z - 27.5), p = abs(x - 27.5); return q > 15 && q < 20.2 && (p < 2.6 || abs(p - 15.5) < 1.6) ? 4 : p < 2 || q < 2 ? 7 : dice(x >> 1, z >> 1) > 0.5 ? 1 : 2; },
  build(t) {
    const { put, box } = t;
    for (let i = 0; i < 3; i++) box(19 + i * 2, 1 + i * 2, 19 + i * 2, 18 - i * 4, 2, 18 - i * 4, (x, j, z) => (j === 1 && dice(x, z + i) > 0.86 ? 9 : j === 1 ? 7 : 3));
    // stairs on two sides, and a dark way through on the other two
    for (let i = 0; i < 6; i++) box(26, 1, 22 - i, 4, 6 - i, 1, 4);
    for (let x = 19; x < 37; x++) for (let z = 26; z < 30; z++) for (let y = 1; y < 4; y++) put(x, y, z, 0);
    for (const x of [24, 31]) for (const z of [24, 31]) box(x, 7, z, 1, 3, 1, 5);
    box(24, 10, 24, 8, 1, 8, (i, _, k) => (i === 0 || k === 0 || i === 7 || k === 7 ? 3 : 5));
    for (const [x, z, h, r] of [[7, 15, 7, 4], [44, 14, 7, 4], [13, 25, 6, 3], [30, 4, 6, 3], [18, 4, 5, 2]]) bigTree(t, x, z, h, r);
    // broken walls and stone heads
    for (const [x, z, w, d] of [[15, 19, 1, 5], [38, 19, 5, 1], [22, 6, 5, 1], [36, 5, 1, 4], [4, 25, 1, 6]]) box(x, 1, z, w, 4, d, (i, j, k) => (j < 1 + dice(x + i, z + k) * 3.6 ? 7 : 0));
    for (const [x, z] of [[10, 20], [41, 24]]) { box(x, 1, z, 3, 4, 3, (_, j) => (j === 3 ? 5 : 7)); put(x, 3, z + 2, 5); put(x + 2, 3, z + 2, 5); }
    for (const [x, z, s, kind] of [[17, 14, 2, 10], [35, 14, 2, 9], [48, 22, 2, 9], [26, 13, 1, 9], [12, 12, 1, 9], [25, 4, 1, 10]]) box(x, 1, z, s, s, s, kind);
  },
  hearts: [[23.5, 27.5], [16.5, 7.5]],
  barrels: [[22.5, 14.5], [33.5, 16.5], [16.5, 30.5], [40.5, 17.5], [28.5, 7.5], [8.5, 22.5]],
};

const city: Plan = {
  name: 'Neon City', text: 'Fight on the roofs',
  land: (a, b) => abs(a) < 25 && abs(b) < 25 && abs(a) + abs(b) < 45,
  floor(x, z) {
    const [p, q] = [abs(x - 27.5), abs(z - 27.5)], road = (n: number) => abs(n - 9.5) < 2.6, line = (n: number) => n === 9.5;
    if (road(p) || road(q)) return (line(p) && !road(q) && z % 4 < 2) || (line(q) && !road(p) && x % 4 < 2) ? 4 : 2;
    return p < 7 && q < 7 && abs(hypot(p, q) - 5.5) < 0.7 ? 5 : 1;
  },
  build(t) {
    const { box } = t;
    /** A house with lit windows, doors on all sides and a rim around the roof */
    const house = (x: number, z: number, w: number, d: number, h: number, wall: number) => {
      box(x, 1, z, w, h, d, (i, j, k) => {
        const side = i === 0 || i === w - 1, front = k === 0 || k === d - 1;
        if (j === h - 1) return side || front ? 4 : 8;
        if (!side && !front) return 0;
        const along = side ? k : i, long = side ? d : w;
        if (j < 3 && abs(along - (long - 1) / 2) < 1.1) return 0;
        return side && front ? 8 : j % 3 !== 0 && along % 3 !== 0 ? 5 : wall;
      });
    };
    house(5, 7, 10, 8, 8, 3); house(24, 4, 8, 11, 5, 7); house(41, 7, 9, 8, 6, 3); house(4, 23, 11, 10, 5, 7);
    // up to the low roofs, and over planks to the high ones
    stairs(t, 32, 10, 1, 0, 5, 2, 8); stairs(t, 6, 22, 0, -1, 5, 3, 8);
    for (let i = 0; i < 9; i++) box(23 - i, 4 + floor((i + 1) / 3), 8, 1, 2, 2, 10);
    box(32, 5, 6, 9, 1, 2, 10); box(40, 5, 6, 1, 2, 2, 10);
    // the square in the middle: a low stage with four lights
    box(24, 1, 24, 8, 1, 8, (i, _, k) => (i % 7 === 0 || k % 7 === 0 ? 4 : 6));
    for (const x of [20, 35]) box(x, 1, 20, 1, 6, 1, (_, j) => (j > 3 ? 5 : 8));
    // cars, kiosks and boxes
    for (const [x, z, long] of [[17, 25, 0], [37, 12, 0], [21, 18, 1], [10, 17, 1]]) { box(x, 1, z, long ? 5 : 2, 1, long ? 2 : 5, 9); box(x + (long ? 1 : 0), 2, z + (long ? 0 : 1), long ? 3 : 2, 1, long ? 2 : 3, 6); }
    for (const [x, z, s, kind] of [[27, 17, 2, 10], [33, 21, 1, 10], [21, 27, 2, 3], [46, 17, 2, 10], [16, 12, 1, 8]]) box(x, 1, z, s, s, s, kind);
  },
  hearts: [[21.5, 24.5], [9.5, 10.5]],
  barrels: [[23.5, 21.5], [36.5, 17.5], [16.5, 19.5], [27.5, 9.5], [45.5, 10.5]],
};

const pirates: Plan = {
  name: 'Pirate Bay', text: 'Two ships and one treasure',
  // an island between two ships, with planks to both and a pier at each end
  land(a, b) {
    const [p, q] = [abs(a), abs(b)];
    if (hypot(p, q) < 12.2 + Math.sin(Math.atan2(b, a) * 4) * 0.8) return true;
    if (q < 22 && abs(p - 20) < 5.2 * sqrt(max(0, 1 - (q / 22.4) ** 4))) return true;
    return (p < 2 && q < 25) || (q > 20 && q < 25 && p < 6) || (abs(q - 6) < 1.1 && p < 16);
  },
  floor(x, z) { const [p, q] = [abs(x - 27.5), abs(z - 27.5)]; return hypot(p, q) < 12.6 + Math.sin(Math.atan2(z - 27.5, x - 27.5) * 4) * 0.8 && p < 13.4 ? (dice(x >> 1, z >> 1) > 0.5 ? 1 : 2) : 4; },
  build(t) {
    const { box, put } = t;
    // the ship on the left. The other one is its twin and looks the other way.
    const inside = (x: number, z: number) => abs(x - 7.5) < 5.2 * sqrt(max(0, 1 - (abs(z - 27.5) / 22.4) ** 4));
    for (let x = 1; x < 15; x++) for (let z = 5; z < 51; z++) {
      if (!inside(x, z)) continue;
      const rail = !inside(x - 1, z) || !inside(x + 1, z) || !inside(x, z - 1) || !inside(x, z + 1), plank = x > 7 && abs(abs(z - 27.5) - 6) < 2;
      if (z < 16) for (let y = 1; y < 4; y++) put(x, y, z, y === 3 ? 4 : z === 15 && abs(x - 7.5) < 1.6 ? 0 : rail || z === 15 ? 3 : 0); // the cabin
      if (z > 42) box(x, 1, z, 1, 2, 1, 4);
      if (rail && !plank) box(x, z < 16 ? 4 : z > 42 ? 3 : 1, z, 1, z % 4 === 0 || z < 16 ? 2 : 1, 1, z % 4 === 0 ? 8 : 3);
    }
    stairs(t, 4, 16, 0, 1, 3, 2, 4); stairs(t, 7, 42, 0, -1, 2, 2, 4);
    for (const [z, h] of [[23, 15], [35, 13]]) {
      box(7, 1, z, 1, h, 1, 10); box(6, h - 3, z - 1, 3, 1, 3, 4); // mast and lookout
      box(3, 5, z, 9, h - 9, 1, (i, j) => (i === 4 ? 10 : (i + (j >> 1)) % 4 === 0 ? 5 : 7)); // the sail
    }
    for (const z of [19, 31, 38]) { box(11, 1, z, 2, 1, 1, 8); }
    // the fort on the island, with stairs to its roof
    tower(t, 23, 23, 10, 4, 7, 6, 7); stairs(t, 33, 26, 1, 0, 4, 3, 7); box(27, 1, 27, 2, 1, 2, 5);
    for (const [x, z, h] of [[20, 19, 6], [30, 18, 7], [18, 30, 5], [35, 20, 5]]) palm(t, x, z, h);
    for (const [x, z, s, kind] of [[24, 18, 2, 10], [19, 24, 1, 10], [33, 17, 1, 9], [23, 4, 2, 10], [31, 5, 2, 10], [5, 26, 2, 10], [9, 39, 2, 10], [26, 10, 1, 10]]) box(x, 1, z, s, s, s, kind);
  },
  hearts: [[27.5, 5.5], [7.5, 29.5]],
  barrels: [[21.5, 21.5], [29.5, 20.5], [9.5, 20.5], [28.5, 13.5], [6.5, 39.5]],
};

const PLANS = { yard, frost, volcano, islands, moon, jungle, city, pirates };
export type ArenaId = keyof typeof PLANS;
export const planOf = (id: ArenaId): Plan => PLANS[id];
export const ARENAS = Object.entries(PLANS).map(([id, { name, text }]) => ({ id: id as ArenaId, name, text }));
/** What a player can ask for */
export type ArenaChoice = ArenaId | 'random';

/** Turns anything into a choice that exists */
export const cleanArena = (id: unknown): ArenaChoice => (typeof id === 'string' && Object.hasOwn(PLANS, id) ? (id as ArenaId) : 'random');
/** The arena for the next match. A random one is never the same twice in a row. */
export function pickArena(choice: ArenaChoice, last: ArenaId | null = null): ArenaId {
  if (choice !== 'random') return choice;
  const others = ARENAS.filter((a) => a.id !== last);
  return others[floor(Math.random() * others.length)].id;
}
