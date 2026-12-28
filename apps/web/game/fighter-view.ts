// How a fighter looks and moves: running, dashing, jumping, tumbling through the air, crashing and falling apart.
import type { Fighter, GunId, Vec3 } from '@boomyard/core';
import * as THREE from 'three';
import { gunModel, roundBox } from './models';
import { joinBoxes, paintMaterial, SURFACE } from './merge';
import type { Look } from './skins';

/** What the view needs to know about a fighter */
export type Pose = Pick<Fighter, 'gun' | 'vel' | 'yaw' | 'pitch' | 'grounded' | 'dashTime' | 'hp' | 'flying'>;
/** Small effects a moving fighter makes */
export type StepFx = {
  dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void;
  jet(x: number, y: number, z: number, v: Vec3): void;
};
type Limb = { up: THREE.Group; low: THREE.Group };
type Leg = { thigh: THREE.Group; shin: THREE.Group; foot: THREE.Group };
const cones = new Map<string, THREE.BufferGeometry>(),
  coneOf = (r: number, h: number) => {
    const k = r + ',' + h;
    if (!cones.has(k)) cones.set(k, new THREE.ConeGeometry(r, h, 4).rotateY(Math.PI / 4));
    return cones.get(k)!;
  };
const G = () => new THREE.Group(),
  clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)),
  mix = (a: number, b: number, k: number) => a + (b - a) * k,
  ease = (dt: number, s: number) => 1 - Math.exp(-s * dt),
  TAU = Math.PI * 2;
/** A thin line of light around the body, so fighters stand out from the arena */
function addRimLight(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
    float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
    totalEmissiveRadiance += rim * (0.35 + 0.65 * saturate(normal.y + 0.4)) * vec3(1.0, 0.82, 0.62) * 0.55;`,
  );
}

export class FighterView {
  /** The font for name tags. The page sets it. */ static font = 'monospace';
  pos = new THREE.Vector3();
  prev = new THREE.Vector3();
  /** Arms up, for winners */ cheer = false;
  /** Counts footsteps, so the game can play a sound */ step = 0;
  root: THREE.Group;
  tag: THREE.Sprite;
  private run = 0;
  private yaw = 0;
  private lastYaw = 0;
  private lean = 0;
  private hipYaw = 0;
  private amount = 0;
  private stretch = 1;
  private stretchV = 0;
  private crouch = 0;
  private spin = 0;
  private spinV = 0;
  private axis = new THREE.Vector3(1, 0, 0);
  private ready = 0;
  private kick = 0;
  private flash = 0;
  private wasFlash = false;
  private rise = 0;
  private air = 0;
  private wasGround = false;
  private gun: GunId | null = null;
  private tagHp = -1;
  private m: Record<string, THREE.MeshStandardMaterial>;
  private mats: { m: THREE.MeshStandardMaterial; e: THREE.Color; i: number }[];
  private turn;
  private tumble;
  private hips: THREE.Group;
  private chest: THREE.Group;
  private head: THREE.Group;
  private hold: THREE.Group;
  private legs: Leg[];
  private arms: Limb[];
  private jets: THREE.Mesh[];
  private cape: THREE.Group[] = [];
  private wings: { g: THREE.Group; q: number }[] = [];
  private wingSpeed = 5;
  private siren?: THREE.Mesh;
  private eyes!: THREE.Group;
  private blinkOffset = Math.random() * 10;
  private prop?: THREE.Mesh;
  private tagC: CanvasRenderingContext2D;

  constructor(
    private scene: THREE.Scene,
    private name: string,
    private color: string,
    readonly look: Look,
  ) {
    const skin = look;
    const M = (c: string, e = 0, metal = false) => {
      const material = new THREE.MeshStandardMaterial({
        color: c,
        roughness: metal ? 0.28 : 0.5,
        metalness: metal ? 0.35 : 0,
        ...(e ? { emissive: c, emissiveIntensity: e } : {}),
      });
      material.onBeforeCompile = addRimLight;
      return material;
    };
    this.m = {
      body: M(skin.body, 0, skin.metal),
      dark: M(skin.dark),
      trim: M(skin.trim, 0, skin.metal),
      metal: M('#b9b0a6', 0, true),
      glow: M(skin.glow, 1.5),
      jet: M('#ff8a1f', 2),
      /** The bright spot in an eye */ spark: M('#ffffff', 1.2),
      gold: M('#ffc928', 0, true),
      cloth: M(skin.cloth ?? skin.trim),
      pink: M('#ff6fae'),
      white: M('#fff6e6'),
      red: M('#e23b2e'),
      ice: M('#c9f4ff', 0.35),
    };
    this.m.glass = M('#120f1c');
    this.m.glass.roughness = 0.1;
    this.m.dark.userData.surface = this.m.cloth.userData.surface = SURFACE.fabric;
    this.m.glass.userData.surface = SURFACE.glass;
    this.m.dark.roughness = this.m.cloth.roughness = 0.75;
    const painted = new Set(
      ['body', 'dark', 'trim', 'metal', 'gold', 'pink', 'white', 'red', 'cloth', 'glass'].map((name) => this.m[name]),
    );
    this.m.paint = paintMaterial(addRimLight);
    this.mats = Object.values(this.m).map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity }));
    type At = [x: number, y: number, z: number, rx?: number, ry?: number, rz?: number];
    const put = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: string, ...[x, y, z, rx = 0, ry = 0, rz = 0]: At) => {
        const o = new THREE.Mesh(geo, this.m[m]);
        o.position.set(x, y, z);
        o.rotation.set(rx, ry, rz);
        o.castShadow = true;
        p.add(o);
        return o;
      },
      box = (p: THREE.Object3D, w: number, h: number, d: number, m: string, ...a: At) =>
        put(p, roundBox(w, h, d), m, ...a),
      cone = (p: THREE.Object3D, r: number, h: number, m: string, ...a: At) => put(p, coneOf(r, h), m, ...a),
      both = (fn: (side: number) => void) => [-1, 1].forEach((side) => fn(side));
    this.root = G();
    scene.add(this.root);
    this.turn = G();
    this.root.add(this.turn);
    this.tumble = G();
    this.tumble.position.y = 0.95;
    this.turn.add(this.tumble);
    const base = G();
    base.position.y = -0.95;
    this.tumble.add(base);
    // hips and legs
    this.hips = G();
    this.hips.position.y = 0.72;
    base.add(this.hips);
    box(this.hips, 0.54, 0.2, 0.38, 'dark', 0, 0.02, 0);
    box(this.hips, 0.6, 0.1, 0.44, 'trim', 0, 0.1, 0);
    box(this.hips, 0.2, 0.16, 0.05, 'metal', 0, 0.1, -0.215);
    box(this.hips, 0.12, 0.09, 0.06, 'glow', 0, 0.1, -0.23);
    both((q) => {
      // pouches on the belt
      box(this.hips, 0.14, 0.15, 0.1, 'dark', q * 0.21, 0.05, -0.24);
      box(this.hips, 0.15, 0.05, 0.11, 'trim', q * 0.21, 0.12, -0.24);
      box(this.hips, 0.08, 0.18, 0.2, 'dark', q * 0.32, 0.03, 0.04);
    });
    this.legs = [-0.18, 0.18].map((x) => {
      const thigh = G(),
        shin = G(),
        foot = G();
      thigh.position.set(x, 0, 0);
      box(thigh, 0.25, 0.4, 0.27, 'dark', 0, -0.17, 0);
      box(thigh, 0.09, 0.24, 0.24, 'body', Math.sign(x) * 0.12, -0.13, 0);
      shin.position.y = -0.34;
      thigh.add(shin);
      box(shin, 0.24, 0.32, 0.26, 'body', 0, -0.13, 0);
      box(thigh, 0.27, 0.05, 0.29, 'metal', 0, -0.23, 0);
      box(shin, 0.21, 0.17, 0.1, 'trim', 0, 0, -0.14);
      box(shin, 0.07, 0.07, 0.04, 'metal', 0, 0, -0.195);
      box(shin, 0.12, 0.14, 0.05, 'dark', 0, -0.17, -0.13);
      box(shin, 0.12, 0.2, 0.06, 'trim', 0, -0.12, 0.13);
      foot.position.y = -0.28;
      shin.add(foot);
      box(foot, 0.3, 0.17, 0.46, 'trim', 0, -0.01, -0.08);
      box(foot, 0.33, 0.07, 0.52, 'dark', 0, -0.075, -0.08);
      box(foot, 0.25, 0.13, 0.15, 'body', 0, 0.02, -0.26);
      box(foot, 0.2, 0.1, 0.07, 'metal', 0, 0, 0.17);
      box(foot, 0.24, 0.05, 0.05, 'dark', 0, 0.075, -0.13);
      this.hips.add(thigh);
      return { thigh, shin, foot };
    });
    // chest and the pack on the back
    const c = (this.chest = G());
    c.position.y = 0.78;
    base.add(c);
    box(c, 0.6, 0.26, 0.38, 'dark', 0, 0.12, 0);
    box(c, 0.76, 0.42, 0.46, 'body', 0, 0.4, 0);
    // chest plates, straps, collar and the light in the middle
    both((q) => {
      box(c, 0.25, 0.19, 0.08, 'trim', q * 0.14, 0.48, -0.23);
      box(c, 0.08, 0.45, 0.49, 'dark', q * 0.3, 0.4, 0);
      box(c, 0.1, 0.07, 0.04, 'metal', q * 0.3, 0.44, -0.25);
      for (const y of [0.3, 0.38]) box(c, 0.03, 0.05, 0.22, 'metal', q * 0.385, y, 0);
    });
    box(c, 0.36, 0.07, 0.07, 'trim', 0, 0.34, -0.225);
    box(c, 0.3, 0.07, 0.06, 'trim', 0, 0.26, -0.22);
    box(c, 0.21, 0.21, 0.06, 'metal', 0, 0.45, -0.265);
    box(c, 0.13, 0.13, 0.06, 'glow', 0, 0.45, -0.285);
    box(c, 0.36, 0.1, 0.34, 'dark', 0, 0.62, 0);
    box(c, 0.48, 0.07, 0.42, 'trim', 0, 0.61, 0);
    if (skin.stripes) {
      box(c, 0.79, 0.09, 0.49, 'dark', 0, 0.28, 0);
      box(c, 0.79, 0.09, 0.49, 'dark', 0, 0.48, 0);
    }
    box(c, 0.46, 0.42, 0.22, 'dark', 0, 0.38, 0.31);
    box(c, 0.2, 0.09, 0.05, 'glow', 0, 0.5, 0.42);
    this.jets = [-0.15, 0.15].map((x) => {
      box(c, 0.18, 0.4, 0.18, skin.back === 'tanks' ? 'trim' : 'metal', x, 0.34, 0.45);
      box(c, 0.21, 0.06, 0.21, 'dark', x, 0.44, 0.45);
      box(c, 0.21, 0.06, 0.21, 'dark', x, 0.18, 0.45);
      box(c, 0.1, 0.08, 0.1, 'dark', x, 0.57, 0.42);
      return box(c, 0.12, 0.1, 0.12, 'jet', x, 0.09, 0.45);
    });
    if (skin.back === 'cape') {
      let p: THREE.Group = c,
        y = 0.6,
        z = 0.24;
      box(c, 0.7, 0.1, 0.14, 'trim', 0, 0.62, 0.26);
      for (let n = 0; n < 4; n++) {
        const g = G();
        g.position.set(0, y, z);
        p.add(g);
        const w = 0.68 + n * 0.07;
        put(g, roundBox(w, 0.27, 0.045), 'cloth', 0, -0.13, 0);
        if (n === 3) for (const x of [-0.3, 0, 0.3]) cone(g, 0.12, 0.16, 'cloth', x, -0.32, 0, Math.PI);
        this.cape.push(g);
        p = g;
        y = -0.255;
        z = 0;
      }
    }
    if (skin.back === 'wings' || skin.back === 'bugwings')
      ((this.wings = [-1, 1].map((q) => {
        const g = G();
        g.position.set(q * 0.12, 0.55, 0.5);
        c.add(g);
        if (skin.back === 'wings') {
          box(g, 0.75, 0.07, 0.07, 'body', q * 0.38, 0.14, 0, 0, 0, q * 0.35);
          box(g, 0.34, 0.5, 0.04, 'cloth', q * 0.24, -0.1, 0);
          box(g, 0.28, 0.36, 0.04, 'cloth', q * 0.54, 0.04, 0);
          cone(g, 0.06, 0.2, 'trim', q * 0.76, 0.36, 0);
        } else {
          box(g, 0.62, 0.3, 0.03, 'cloth', q * 0.36, 0.14, 0, 0, 0, q * 0.4);
          box(g, 0.4, 0.2, 0.03, 'cloth', q * 0.26, -0.14, 0, 0, 0, q * -0.3);
        }
        return { g, q };
      })),
        (this.wingSpeed = skin.back === 'bugwings' ? 34 : 5));
    if (skin.back === 'fin') {
      cone(c, 0.24, 0.5, 'body', 0, 0.62, 0.52, 0.7);
      cone(c, 0.12, 0.34, 'body', 0, 0.1, 0.62, 2);
    }
    if (skin.back === 'swords')
      both((q) => {
        box(c, 0.07, 0.95, 0.09, 'dark', q * 0.1, 0.48, 0.6, 0, 0, q * 0.62);
        box(c, 0.16, 0.05, 0.16, 'gold', q * -0.17, 0.85, 0.6, 0, 0, q * 0.62);
        box(c, 0.07, 0.24, 0.08, 'red', q * -0.26, 0.98, 0.6, 0, 0, q * 0.62);
      });
    if (skin.back === 'tanks') {
      box(c, 0.6, 0.08, 0.3, 'metal', 0, 0.5, 0.42);
      box(c, 0.1, 0.1, 0.1, 'glow', 0, 0.62, 0.45);
    }
    // head: helmet, face and hat
    const H = (this.head = G());
    H.position.y = 0.66;
    c.add(H);
    box(H, 0.64, 0.52, 0.58, 'body', 0, 0.28, 0);
    box(H, 0.5, 0.14, 0.5, 'dark', 0, 0.05, -0.02);
    box(H, 0.6, 0.32, 0.06, 'dark', 0, 0.3, -0.265);
    box(H, 0.54, 0.26, 0.1, 'glass', 0, 0.3, -0.27);
    box(H, 0.62, 0.07, 0.12, 'body', 0, 0.475, -0.28);
    // skins with a mouth, teeth or a beard keep their own chin
    if (!['shark', 'kabuto', 'horns', 'bat', 'chef', 'robot'].includes(skin.hat)) {
      box(H, 0.36, 0.11, 0.1, 'body', 0, 0.1, -0.27);
      for (const y of [0.08, 0.12]) box(H, 0.2, 0.02, 0.03, 'dark', 0, y, -0.315);
    }
    // the eyes are a group of their own, so they can blink
    const E = (this.eyes = G());
    E.position.set(0, 0.3, -0.32);
    H.add(E);
    both((q) => {
      box(H, 0.09, 0.24, 0.26, 'trim', q * 0.34, 0.28, 0);
      box(H, 0.06, 0.13, 0.14, 'metal', q * 0.375, 0.28, 0);
    });
    if (skin.stripes) box(H, 0.67, 0.08, 0.61, 'dark', 0, 0.5, 0);
    if (skin.face === 'eyes')
      both((q) => {
        box(E, 0.14, 0.18, 0.05, 'glow', q * 0.13, 0, 0);
        box(E, 0.05, 0.06, 0.03, 'spark', q * 0.13 - 0.03, 0.045, -0.02);
      });
    if (skin.face === 'angry')
      both((q) => {
        box(E, 0.2, 0.09, 0.05, 'glow', q * 0.14, 0.01, 0, 0, 0, q * 0.38);
        box(E, 0.06, 0.04, 0.03, 'spark', q * 0.1, -0.005, -0.02, 0, 0, q * 0.38);
      });
    if (skin.face === 'slit') {
      box(E, 0.46, 0.07, 0.05, 'glow', 0, 0.02, 0);
      box(E, 0.16, 0.035, 0.03, 'spark', 0, 0.02, -0.02);
    }
    if (skin.face === 'mono') {
      box(H, 0.24, 0.24, 0.06, 'trim', 0, 0.3, -0.32);
      box(H, 0.19, 0.19, 0.06, 'dark', 0, 0.3, -0.335);
      box(E, 0.14, 0.14, 0.05, 'glow', 0, 0, -0.035);
      box(E, 0.05, 0.05, 0.03, 'spark', -0.03, 0.03, -0.055);
    }
    if (skin.face === 'glass') {
      this.m.glow.emissiveIntensity = 0.45;
      this.m.glow.roughness = 0.12;
      this.mats.find((q) => q.m === this.m.glow)!.i = 0.45;
      box(H, 0.54, 0.3, 0.1, 'glow', 0, 0.3, -0.29);
      box(H, 0.1, 0.05, 0.03, 'white', -0.16, 0.39, -0.345);
    }
    const hats: Record<Look['hat'], () => void> = {
      fin: () => {
        box(H, 0.12, 0.28, 0.46, 'trim', 0, 0.64, 0);
        box(H, 0.12, 0.16, 0.2, 'trim', 0, 0.56, 0.3);
        both((q) => box(H, 0.06, 0.12, 0.34, 'trim', q * 0.2, 0.55, 0.04));
      },
      shark: () => {
        cone(H, 0.25, 0.5, 'body', 0, 0.74, 0.08, 0.35);
        for (let n = -2; n < 3; n++) cone(H, 0.05, 0.11, 'white', n * 0.1, 0.12, -0.32, Math.PI);
      },
      kabuto: () => {
        box(H, 0.86, 0.1, 0.8, 'dark', 0, 0.52, 0.02);
        box(H, 0.62, 0.2, 0.58, 'body', 0, 0.62, 0);
        both((q) => {
          box(H, 0.09, 0.42, 0.07, 'gold', q * 0.24, 0.8, -0.3, 0, 0, q * -0.5);
          box(H, 0.12, 0.3, 0.4, 'dark', q * 0.42, 0.34, 0.14, 0, 0, q * 0.3);
        });
        box(H, 0.16, 0.16, 0.08, 'gold', 0, 0.6, -0.34);
        box(H, 0.42, 0.14, 0.08, 'red', 0, 0.1, -0.29);
      },
      astro: () => {
        box(H, 0.8, 0.14, 0.72, 'body', 0, 0.58, 0.04);
        box(H, 0.8, 0.12, 0.72, 'trim', 0, 0.02, 0.04);
        both((q) => {
          box(H, 0.14, 0.52, 0.66, 'body', q * 0.36, 0.3, 0.06);
          box(H, 0.08, 0.24, 0.24, 'trim', q * 0.44, 0.3, 0.04);
        });
        box(H, 0.04, 0.3, 0.04, 'metal', 0.38, 0.62, 0.1);
        box(H, 0.1, 0.1, 0.1, 'jet', 0.38, 0.8, 0.1);
      },
      tank: () => {
        box(H, 0.78, 0.16, 0.72, 'dark', 0, 0.57, 0);
        box(H, 0.5, 0.1, 0.46, 'body', 0, 0.68, 0);
        box(H, 0.05, 0.5, 0.05, 'metal', 0.28, 0.86, 0.18);
        box(H, 0.13, 0.13, 0.13, 'jet', 0.28, 1.12, 0.18);
      },
      knight: () => {
        box(H, 0.72, 0.12, 0.66, 'trim', 0, 0.54, 0);
        box(H, 0.1, 0.42, 0.1, 'trim', 0, 0.3, -0.31);
        for (let n = 0; n < 5; n++)
          box(H, 0.15, 0.3 - Math.abs(n - 1) * 0.04, 0.17, 'red', 0, 0.74 - n * n * 0.022, -0.16 + n * 0.15, n * 0.22);
      },
      hardhat: () => {
        box(H, 0.86, 0.08, 0.86, 'trim', 0, 0.52, -0.04);
        box(H, 0.66, 0.24, 0.62, 'body', 0, 0.64, 0);
        box(H, 0.14, 0.28, 0.66, 'dark', 0, 0.65, 0);
        this.siren = box(H, 0.16, 0.16, 0.16, 'glow', 0, 0.86, 0);
      },
      hood: () => {
        box(H, 0.76, 0.16, 0.7, 'cloth', 0, 0.56, 0.04);
        both((q) => box(H, 0.12, 0.56, 0.64, 'cloth', q * 0.36, 0.3, 0.06));
        box(H, 0.7, 0.56, 0.12, 'cloth', 0, 0.3, 0.32);
        cone(H, 0.26, 0.5, 'cloth', 0, 0.72, 0.24, 0.9);
        both((q) => cone(H, 0.07, 0.3, 'trim', q * 0.26, 0.74, -0.1, 0, 0, q * -0.3));
      },
      leaf: () => {
        box(H, 0.07, 0.24, 0.07, 'dark', 0, 0.62, 0);
        both((q) => {
          box(H, 0.42, 0.08, 0.24, 'body', q * 0.22, 0.78, 0, 0, 0, q * 0.4);
          box(H, 0.26, 0.03, 0.05, 'trim', q * 0.22, 0.83, 0, 0, 0, q * 0.4);
        });
      },
      cactus: () => {
        box(H, 0.3, 0.24, 0.3, 'body', 0, 0.62, 0);
        both((q) => {
          box(H, 0.22, 0.14, 0.18, 'body', q * 0.44, 0.44, 0);
          box(H, 0.16, 0.34, 0.18, 'body', q * 0.52, 0.58, 0);
        });
        for (const [x, y, z] of [
          [-0.2, 0.56, -0.2],
          [0.2, 0.56, 0.2],
          [0.22, 0.56, -0.16],
          [-0.2, 0.56, 0.2],
          [0.52, 0.8, 0],
          [-0.52, 0.8, 0],
        ])
          cone(H, 0.03, 0.14, 'trim', x, y + 0.03, z);
        for (let n = 0; n < 4; n++)
          box(H, 0.15, 0.08, 0.15, 'pink', Math.cos(n * 1.57) * 0.1, 0.79, Math.sin(n * 1.57) * 0.1);
        box(H, 0.1, 0.1, 0.1, 'gold', 0, 0.83, 0);
      },
      shroom: () => {
        box(H, 1.08, 0.2, 1.04, 'trim', 0, 0.56, 0);
        box(H, 0.86, 0.2, 0.82, 'trim', 0, 0.72, 0);
        box(H, 0.5, 0.14, 0.48, 'trim', 0, 0.86, 0);
        for (const [x, y, z] of [
          [0.3, 0.8, -0.2],
          [-0.26, 0.8, -0.26],
          [0.05, 0.9, 0.08],
          [-0.3, 0.8, 0.24],
          [0.28, 0.8, 0.28],
        ])
          box(H, 0.2, 0.1, 0.2, 'white', x, y, z);
        for (const x of [-0.36, 0, 0.36]) box(H, 0.2, 0.16, 0.05, 'white', x, 0.57, -0.51);
      },
      horns: () => {
        both((q) => {
          cone(H, 0.1, 0.36, 'trim', q * 0.26, 0.7, 0.04, 0.5, 0, q * -0.4);
          cone(H, 0.06, 0.24, 'trim', q * 0.36, 0.94, 0.22, 1, 0, q * -0.2);
        });
        for (let n = 0; n < 4; n++) cone(H, 0.08, 0.2, 'cloth', 0, 0.62 - n * 0.09, 0.02 + n * 0.12, n * 0.4);
        box(H, 0.36, 0.16, 0.2, 'body', 0, 0.12, -0.34);
        both((q) => box(H, 0.05, 0.05, 0.04, 'dark', q * 0.09, 0.15, -0.44));
      },
      crown: () => {
        box(H, 0.64, 0.12, 0.58, 'gold', 0, 0.58, 0);
        for (const x of [-0.25, 0, 0.25])
          for (const z of [-0.22, 0.22]) {
            box(H, 0.12, 0.2, 0.12, 'gold', x, 0.7, z);
            box(H, 0.09, 0.09, 0.09, 'pink', x, 0.83, z);
          }
        box(H, 0.12, 0.1, 0.04, 'pink', 0, 0.58, -0.3);
      },
      ice: () => {
        box(H, 0.66, 0.1, 0.6, 'trim', 0, 0.56, 0);
        for (const [x, h] of [
          [-0.28, 0.26],
          [-0.15, 0.42],
          [0, 0.6],
          [0.15, 0.42],
          [0.28, 0.26],
        ])
          cone(H, 0.09, h, 'ice', x, 0.58 + h / 2, -0.18, 0, 0, -x * 0.7);
        box(H, 0.6, 0.5, 0.12, 'white', 0, 0.2, 0.32);
      },
      bat: () => {
        both((q) => {
          cone(H, 0.13, 0.4, 'body', q * 0.24, 0.72, 0, 0, 0, q * -0.2);
          cone(H, 0.07, 0.26, 'trim', q * 0.24, 0.68, -0.06, 0, 0, q * -0.2);
          cone(H, 0.04, 0.13, 'white', q * 0.1, 0.1, -0.32, Math.PI);
          box(H, 0.16, 0.46, 0.08, 'cloth', q * 0.4, 0.06, 0.2, 0, q * 0.5, q * -0.3);
        });
        box(H, 0.2, 0.1, 0.1, 'trim', 0, 0.55, -0.26);
      },
      pop: () => {
        box(H, 0.8, 0.1, 0.16, 'trim', 0, 0.6, 0);
        both((q) => {
          box(H, 0.16, 0.36, 0.34, 'trim', q * 0.4, 0.3, 0);
          box(H, 0.06, 0.2, 0.2, 'pink', q * 0.49, 0.3, 0);
          box(H, 0.28, 0.28, 0.28, 'pink', q * 0.26, 0.68, 0.16);
        });
        box(H, 0.05, 0.05, 0.24, 'metal', -0.38, 0.12, -0.2);
        box(H, 0.1, 0.1, 0.1, 'dark', -0.3, 0.1, -0.34);
      },
      prop: () => {
        box(H, 0.5, 0.14, 0.46, 'dark', 0, 0.6, 0);
        box(H, 0.3, 0.06, 0.24, 'red', 0, 0.56, -0.32);
        box(H, 0.06, 0.14, 0.06, 'metal', 0, 0.71, 0);
        this.prop = box(H, 0.84, 0.04, 0.13, 'red', 0, 0.8, 0);
      },
      bee: () => {
        both((q) => {
          box(H, 0.05, 0.3, 0.05, 'dark', q * 0.16, 0.66, -0.12, 0.3, 0, q * -0.3);
          box(H, 0.13, 0.13, 0.13, 'gold', q * 0.21, 0.83, -0.17);
        });
        cone(this.hips, 0.14, 0.34, 'dark', 0, 0.02, 0.32, 1.7);
      },
      chef: () => {
        box(H, 0.6, 0.26, 0.56, 'white', 0, 0.64, 0);
        for (const [x, z] of [
          [-0.2, -0.16],
          [0.2, -0.16],
          [0, 0.18],
          [-0.22, 0.14],
          [0.22, 0.14],
          [0, -0.05],
        ])
          box(H, 0.36, 0.28, 0.36, 'white', x, 0.88, z);
        both((q) => box(H, 0.2, 0.07, 0.06, 'dark', q * 0.11, 0.11, -0.32, 0, 0, q * 0.25));
        box(c, 0.5, 0.12, 0.5, 'red', 0, 0.64, 0);
        box(c, 0.16, 0.24, 0.06, 'red', 0.1, 0.52, -0.28, 0, 0, 0.2);
      },
      robot: () => {
        box(H, 0.5, 0.1, 0.46, 'trim', 0, 0.56, 0);
        box(H, 0.05, 0.28, 0.05, 'metal', 0, 0.72, 0);
        this.siren = box(H, 0.16, 0.16, 0.16, 'glow', 0, 0.9, 0);
        both((q) => box(H, 0.12, 0.14, 0.14, 'metal', q * 0.4, 0.28, 0));
        for (const x of [-0.12, 0, 0.12]) box(H, 0.06, 0.1, 0.05, 'metal', x, 0.08, -0.29);
      },
    };
    hats[skin.hat]();
    // arms
    this.arms = [-1, 1].map((s) => {
      const up = G(),
        low = G();
      up.position.set(s * 0.47, 0.5, 0);
      box(up, 0.2, 0.36, 0.22, 'dark', 0, -0.16, 0);
      const k = skin.shoulder;
      if (k === 'plate') {
        box(up, 0.3, 0.2, 0.36, 'body', s * 0.02, 0.04, 0);
        box(up, 0.32, 0.07, 0.38, 'trim', s * 0.02, -0.05, 0);
      }
      if (k === 'round') {
        box(up, 0.34, 0.3, 0.38, 'body', s * 0.02, 0.02, 0);
        box(up, 0.06, 0.14, 0.18, 'trim', s * 0.19, 0.02, 0);
      }
      if (k === 'spikes') {
        box(up, 0.3, 0.18, 0.36, 'trim', s * 0.02, 0.03, 0);
        for (const z of [-0.1, 0.1]) cone(up, 0.07, 0.24, 'trim', s * 0.1, 0.2, z, 0, 0, s * -0.4);
      }
      if (k === 'layers')
        for (let n = 0; n < 3; n++)
          box(
            up,
            0.3 + n * 0.03,
            0.09,
            0.36 + n * 0.02,
            n % 2 ? 'trim' : 'body',
            s * (0.03 + n * 0.02),
            0.1 - n * 0.09,
            0,
            0,
            0,
            s * 0.12,
          );
      low.position.y = -0.32;
      up.add(low);
      box(low, 0.21, 0.26, 0.23, 'body', 0, -0.09, 0);
      box(low, 0.23, 0.06, 0.25, 'trim', 0, -0.19, 0);
      box(low, 0.16, 0.1, 0.18, 'metal', 0, 0.05, 0);
      if (s < 0) {
        // a small screen on the left arm
        box(low, 0.05, 0.14, 0.15, 'metal', s * 0.1, -0.08, 0);
        box(low, 0.05, 0.09, 0.1, 'glow', s * 0.115, -0.08, 0);
      }
      // a hand with three fingers and a thumb
      box(low, 0.19, 0.11, 0.21, 'dark', 0, -0.26, 0);
      for (const z of [-0.07, 0, 0.07]) box(low, 0.1, 0.12, 0.062, 'dark', s * 0.04, -0.35, z);
      box(low, 0.07, 0.1, 0.07, 'dark', s * -0.07, -0.32, -0.08);
      box(low, 0.13, 0.04, 0.17, 'trim', s * 0.04, -0.275, 0);
      this.chest.add(up);
      return { up, low };
    });
    this.hold = G();
    this.chest.add(this.hold);
    {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 34;
      const map = new THREE.CanvasTexture(c);
      map.magFilter = THREE.NearestFilter;
      map.colorSpace = THREE.SRGBColorSpace;
      this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false, fog: false }));
      this.tag.scale.set(1.9, 0.5, 1);
      this.tag.position.y = 2.65;
      this.root.add(this.tag);
      this.tagC = c.getContext('2d')!;
    }
    // far fewer things to draw: every arm, leg and hat becomes one or two shapes
    const moving = new Set<THREE.Object3D>([...this.jets, this.siren, this.prop].filter((part) => part !== undefined));
    const groups: THREE.Object3D[] = [];
    this.root.traverse((part) => part instanceof THREE.Group && groups.push(part));
    for (const group of groups)
      this.shapes.push(...joinBoxes(group, this.m.paint, (material) => painted.has(material), moving));
  }
  private shapes: THREE.BufferGeometry[] = [];
  dispose() {
    this.shapes.forEach((shape) => shape.dispose());
    this.scene.remove(this.root);
    this.mats.forEach((q) => q.m.dispose());
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
  }
  snap(p: Vec3) {
    this.pos.copy(p);
    this.prev.copy(p);
    this.rise = 0;
  }
  /** Before every tick, so we can draw smoothly between two ticks */
  before(f: Fighter) {
    this.prev.copy(f.pos);
    this.wasGround = f.grounded;
  }
  after(f: Fighter) {
    const d = f.pos.y - this.prev.y;
    if (this.wasGround && f.grounded && d > 0.5 && d < 1.3) this.rise += d;
  }
  place(a: number) {
    this.root.position.lerpVectors(this.prev, this.pos, a);
    this.root.position.y -= this.rise;
  }
  jump() {
    this.stretchV += 5;
  }
  land(speed: number) {
    const k = clamp(speed / 20, 0, 1.4);
    this.stretchV -= 3 + k * 6;
    this.crouch = Math.max(this.crouch, k);
  }
  shot() {
    this.kick = 1;
    this.ready = 1.1;
  }
  /** Thrown by an explosion: spin away from it */
  blown(from: Vec3, power: number) {
    this.flash = 1;
    if (power < 0.35) {
      this.kick = Math.max(this.kick, 0.6);
      return;
    }
    const dx = this.pos.x - from.x,
      dz = this.pos.z - from.z,
      a = Math.atan2(dx, dz) - this.yaw;
    this.axis.set(Math.cos(a), (Math.random() - 0.5) * 0.7, -Math.sin(a)).normalize();
    this.spinV = 6 + power * 6;
    this.stretchV += 4;
  }
  spawned() {
    this.root.visible = true;
    this.spin = this.spinV = this.crouch = 0;
    this.stretch = 0.2;
    this.stretchV = 6;
  }
  /** The parts that fly off when a fighter is knocked out */
  parts() {
    this.root.updateMatrixWorld(true);
    const o = [this.head, this.arms[0].up, this.arms[1].up, this.legs[0].thigh, this.legs[1].thigh, this.hold];
    const list = o.map((g) => {
      const c = g.clone(true);
      g.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      return c;
    });
    const chest = this.chest.clone(false);
    this.chest.matrixWorld.decompose(chest.position, chest.quaternion, chest.scale);
    this.chest.children.filter((c) => c instanceof THREE.Mesh).forEach((c) => chest.add(c.clone()));
    list.push(chest);
    this.root.visible = false;
    return list;
  }
  update(f: Pose, dt: number, fx: StepFx) {
    if (this.gun !== f.gun) {
      this.gun = f.gun;
      this.hold.clear();
      this.hold.add(gunModel(f.gun));
    }
    const { legs, arms } = this,
      v = f.vel,
      speed = Math.hypot(v.x, v.z),
      sin = Math.sin(f.yaw),
      cos = Math.cos(f.yaw),
      fwd = -v.x * sin - v.z * cos,
      side = v.x * cos - v.z * sin,
      dash = f.dashTime > 0;
    this.rise *= Math.exp(-14 * dt);
    this.air = f.grounded ? 0 : this.air + dt;
    const air = this.air > 0.07,
      go = f.grounded || !air ? clamp(speed / 8.6, 0, 1.25) : 0;
    this.amount = mix(this.amount, go, ease(dt, 14));
    const A = this.amount;
    // the hips turn towards where the fighter walks, while the chest keeps facing the aim
    let hip = speed > 0.6 ? Math.atan2(-side, fwd) : 0,
      back = 1;
    if (Math.abs(hip) > Math.PI / 2 + 0.05) {
      hip -= Math.sign(hip) * Math.PI;
      back = -1;
    }
    this.hipYaw = mix(this.hipYaw, clamp(hip, -1.1, 1.1), ease(dt, 12));
    const before = this.run;
    this.run += speed * dt * 1.38 * back;
    const r = this.run,
      turnRate = clamp((((f.yaw - this.lastYaw + Math.PI * 3) % TAU) - Math.PI) / Math.max(dt, 0.001), -6, 6);
    this.lastYaw = this.yaw = f.yaw;
    this.lean = mix(this.lean, clamp(turnRate * 0.05 * A - side * 0.018, -0.35, 0.35), ease(dt, 8));
    if (A > 0.5 && f.grounded && Math.floor(before / Math.PI) !== Math.floor(r / Math.PI)) {
      this.step++;
      const s = this.step % 2 ? 0.2 : -0.2;
      for (let i = 0; i < 4; i++)
        fx.dust(this.pos.x + cos * s, this.pos.y + 0.08, this.pos.z - sin * s, -v.x * 0.16, 0.9, -v.z * 0.16, 0.15);
    }
    this.turn.rotation.y = f.yaw;
    const rising = clamp(v.y / 10, -1, 1);
    legs.forEach((l, i) => {
      const p = r + i * Math.PI,
        swing = Math.sin(p),
        lift = Math.max(0, Math.cos(p) * back);
      let th = 0.12 * A + swing * 0.95 * A,
        kn = -(0.12 + 0.18 * A + lift * 1.45 * A),
        ft = 0.1 * A + Math.max(0, -swing) * -0.5 * A + lift * -0.2 * A;
      if (air) {
        const lead = i === 0,
          pedal = v.y < -4 ? Math.sin(this.air * 11 + i * Math.PI) * 0.5 : 0;
        th = (lead ? 1.05 : -0.25) * mix(0.45, 1, rising * 0.5 + 0.5) + pedal;
        kn = (lead ? -1.35 : -0.75) + pedal * 0.5;
        ft = -0.35;
      }
      if (dash) {
        th = i ? -0.95 : 0.75;
        kn = i ? -0.35 : -1.1;
        ft = -0.4;
      }
      const c = this.crouch;
      th += c * 1.0;
      kn -= c * 1.9;
      ft += c * 0.9;
      const k = ease(dt, air || dash ? 16 : 30);
      l.thigh.rotation.x = mix(l.thigh.rotation.x, th, k);
      l.shin.rotation.x = mix(l.shin.rotation.x, kn, k);
      l.foot.rotation.x = mix(l.foot.rotation.x, ft, k);
    });
    const bob = air ? 0 : Math.abs(Math.cos(r)) * 0.1 * A - 0.07 * A,
      breathe = Math.sin(performance.now() / 420) * 0.012 * (1 - Math.min(1, A));
    this.hips.rotation.set(0, this.hipYaw, Math.sin(r) * 0.07 * A);
    this.hips.position.y = 0.72 + bob - this.crouch * 0.3;
    this.chest.position.y = 0.78 + bob + breathe - this.crouch * 0.34;
    const pitchLean =
      -clamp(fwd / 8.6, -1, 1.2) * 0.27 * Math.min(1, A + (air ? 0.5 : 0)) -
      (dash ? 0.45 : 0) -
      this.crouch * 0.6 +
      (air ? -rising * 0.12 : 0);
    this.chest.rotation.x = mix(this.chest.rotation.x, pitchLean, ease(dt, 13));
    this.chest.rotation.y = Math.sin(r) * 0.13 * A * (1 - Math.min(1, this.ready));
    this.chest.rotation.z = this.lean + Math.sin(r) * -0.035 * A;
    this.head.rotation.x = -this.chest.rotation.x * 0.8 + f.pitch * 0.5;
    this.head.rotation.y = -this.chest.rotation.y;
    this.head.rotation.z = -this.lean * 0.6;
    const blinking = (performance.now() / 1000 + this.blinkOffset) % 3.6 < 0.13;
    this.eyes.scale.y = blinking ? 0.12 : this.cheer ? 0.5 : 1;
    if (this.prop) this.prop.rotation.y += dt * (6 + speed * 2 + (air ? 14 : 0));
    // arms: carry the launcher low while running, raise it to shoot
    this.ready = Math.max(0, this.ready - dt);
    this.kick *= Math.exp(-11 * dt);
    const up = Math.min(1, this.ready * 3) * 1 + (1 - Math.min(1, this.ready * 3)) * (1 - 0.75 * Math.min(1, A)),
      tilt = f.pitch - this.chest.rotation.x,
      k = ease(dt, 18),
      set = (o: THREE.Object3D, x: number, y: number, z: number) => {
        o.rotation.x = mix(o.rotation.x, x, k);
        o.rotation.y = mix(o.rotation.y, y, k);
        o.rotation.z = mix(o.rotation.z, z, k);
      },
      sw = Math.sin(r) * A;
    this.hold.rotation.set(tilt * up - (1 - up) * 0.55 + this.kick * 0.5, (1 - up) * 0.28, 0);
    this.hold.position.set(
      0.44,
      0.34 + tilt * 0.12 * up - (1 - up) * 0.2 + Math.abs(sw) * 0.04,
      -0.4 + this.kick * 0.28 + (1 - up) * 0.12 + sw * 0.07 * (1 - up),
    );
    set(arms[1].up, mix(0.35 + sw * 0.25, 0.62 + tilt * 0.8, up) - this.kick * 0.5, 0, 0.05);
    set(arms[1].low, mix(0.95, 0.85, up), 0, 0);
    if (air && v.y < -5 && this.ready <= 0) {
      set(arms[0].up, 2.4 + Math.sin(this.air * 16) * 0.5, 0, -0.5);
      set(arms[0].low, 0.4, 0, 0);
    } else {
      set(
        arms[0].up,
        mix(-sw * 1.15 + 0.1, 1.05 + tilt * 0.8, Math.min(1, this.ready * 3)),
        mix(0, -0.75, Math.min(1, this.ready * 3)),
        mix(-0.12, 0, Math.min(1, this.ready * 3)),
      );
      set(arms[0].low, mix(0.55 + 0.75 * A + Math.max(0, -sw) * 0.4, 0.5, Math.min(1, this.ready * 3)), 0, 0);
    }
    if (this.cheer) {
      const t = performance.now() / 1000;
      arms[0].up.rotation.set(2.75 + Math.sin(t * 9) * 0.25, 0, -0.35);
      arms[0].low.rotation.x = 0.3;
      arms[1].up.rotation.set(2.7, 0, 0.15);
      arms[1].low.rotation.x = 0.3;
      this.hold.position.set(0.5, 1.12, -0.12);
      this.hold.rotation.set(0.9 + Math.sin(t * 9) * 0.12, 0, 0);
      this.head.rotation.x = 0.15;
    }
    const now = performance.now() / 1000;
    this.cape.forEach((g, n) => {
      const want = n
        ? Math.sin(now * (3 + speed * 0.9) - n * 0.9) * (0.05 + speed * 0.018) - Math.min(0.12, speed * 0.012) * n * 0.3
        : clamp(0.16 + Math.max(0, fwd) * 0.115 - v.y * 0.05, 0.05, 1.7) - this.chest.rotation.x * 0.8;
      g.rotation.x = mix(g.rotation.x, -want, ease(dt, 10 - n));
      g.rotation.z = n ? 0 : -this.lean * 0.5;
    });
    for (const { g, q } of this.wings) {
      g.rotation.y = q * (-0.35 + Math.sin(now * (this.wingSpeed + (air ? 9 : 0))) * (air ? 0.65 : 0.28));
    }
    if (this.siren) this.siren.scale.setScalar(0.85 + 0.3 * Math.max(0, Math.sin(now * 7)));
    // tumbling: spin freely in the air, then finish the turn after touching the ground
    if (this.spinV) {
      if (air || this.air > 0.03) {
        this.spin += this.spinV * dt;
        this.spinV *= Math.exp(-0.5 * dt);
      } else {
        const goal = Math.ceil((this.spin - 0.6) / TAU) * TAU;
        this.spin = mix(this.spin, goal, ease(dt, 11));
        if (Math.abs(goal - this.spin) < 0.03) this.spin = this.spinV = 0;
      }
    }
    this.tumble.quaternion.setFromAxisAngle(this.axis, this.spin);
    this.stretchV += ((1 - this.stretch) * 210 - this.stretchV * 15) * dt;
    this.stretch = clamp(this.stretch + this.stretchV * dt, 0.45, 1.4);
    const s = this.stretch,
      w = 1 / Math.sqrt(s);
    this.root.scale.set(w, s, w);
    this.crouch *= Math.exp(-(this.crouch > 0.7 ? 4 : 8) * dt);
    const jet = dash || f.flying || (air && v.y > 5);
    this.jets.forEach((j) => {
      j.scale.set(f.flying ? 1.5 : 1, jet ? 2.5 + Math.random() * (f.flying ? 5 : 3) : 1, f.flying ? 1.5 : 1);
    });
    if (jet && Math.random() < dt * 90) fx.jet(this.pos.x + sin * 0.5, this.pos.y + 0.8, this.pos.z + cos * 0.5, v);
    if (f.flying && Math.random() < dt * 40)
      fx.dust(this.pos.x + sin * 0.5, this.pos.y + 0.3, this.pos.z + cos * 0.5, 0, -3, 0, 0.16);
    this.flash = Math.max(0, this.flash - dt * 6);
    for (const q of this.mats) {
      if (this.flash > 0) {
        q.m.emissive.set('#ffffff');
        q.m.emissiveIntensity = this.flash * 1.6;
      } else if (this.wasFlash) {
        q.m.emissive.copy(q.e);
        q.m.emissiveIntensity = q.i;
      }
    }
    this.wasFlash = this.flash > 0;
    if (this.tag && this.tagHp !== f.hp) {
      this.tagHp = f.hp;
      const c = this.tagC;
      c.clearRect(0, 0, 128, 34);
      c.font = `12px ${FighterView.font}`;
      c.textAlign = 'center';
      c.fillStyle = '#16120f';
      c.fillRect(24, 22, 80, 10);
      c.fillText(this.name, 66, 16);
      c.fillStyle = '#fff';
      c.fillText(this.name, 64, 14);
      c.fillStyle = this.color;
      c.fillRect(26, 24, Math.max(0, f.hp) * 0.76, 6);
      this.tag.material.map!.needsUpdate = true;
    }
  }
}
