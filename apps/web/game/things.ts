// Draws everything that is not a fighter or a block: rockets, falling guns, barrels and hearts.
import { GUNS, isPower, itemOf, POWER_IDS, type Drop, type GunId, type Match, type Rocket } from '@boomyard/core';
import * as THREE from 'three';
import { DropLight } from './drop-light';
import type { Fx } from './fx';
import { barrelModel, heartModel, itemModel, rocketModel } from './models';

type RocketView = { model: THREE.Group; before: THREE.Vector3; glow: THREE.Color; trail: number };
export type DropView = {
  model: THREE.Group;
  before: THREE.Vector3;
  item: THREE.Group;
  parachute: THREE.Group;
  light: DropLight;
  pull: number;
};
const TRAIL_EVERY = 0.02; // seconds
const PULL_EVERY = 0.05;
/** Rockets with double damage are bigger and leave a purple trail */
const STRONG = { size: 1.45, glow: new THREE.Color('#a04dff').multiplyScalar(3) };
const PULL = new THREE.Color('#ff5468').multiplyScalar(2);

export class Things {
  readonly drops = new Map<number, DropView>();
  private rockets = new Map<number, RocketView>();
  private still = new Map<number, THREE.Group>();

  constructor(
    private scene: THREE.Scene,
    private fx: Fx,
  ) {}

  /** Remembers where things are before a tick, so they can be drawn between two ticks */
  before(match: Match) {
    for (const r of match.rockets) this.rockets.get(r.id)?.before.copy(r.pos);
    for (const d of match.drops) this.drops.get(d.id)?.before.copy(d.pos);
  }

  /** `between` goes from 0, the last tick, to 1, the newest one */
  update(match: Match, between: number, dt: number, now: number) {
    for (const r of match.rockets) this.drawRocket(r, between, dt);
    for (const d of match.drops) this.drawDrop(d, match, between, dt, now);
    for (const h of match.hearts) {
      const model = this.stillModel(h.id, heartModel);
      model.visible = h.respawn === 0;
      model.position.set(h.pos.x, h.pos.y + 0.85 + Math.sin(now * 2.9 + h.id) * 0.1, h.pos.z);
      model.rotation.y += dt * 1.6;
    }
    for (const b of match.barrels) {
      const model = this.stillModel(b.id, barrelModel);
      model.visible = b.respawn === 0;
      model.position.copy(b.pos);
      model.scale.setScalar(b.fuse > 0 ? 1.2 : 1); // swells just before it blows up
    }
    this.removeMissing(this.rockets, match.rockets);
    this.removeMissing(this.drops, match.drops);
  }

  /**
   * One of everything, for the first frames of a match. The graphics card prepares each material
   * when it first sees it, and that would stop the game for a moment in the middle of a fight.
   */
  samples(): THREE.Group {
    const group = new THREE.Group();
    const pos = { x: 0, y: 0, z: 0 };
    const guns = Object.keys(GUNS) as GunId[];
    for (const item of [...guns, ...POWER_IDS]) {
      const drop = this.makeDrop({ id: -1, item, pos, landed: false, life: 1, pulled: false });
      group.add(drop.model, drop.light.group);
    }
    group.add(...guns.map(rocketModel));
    group.add(heartModel(), barrelModel());
    group.traverse((part) => (part.frustumCulled = false));
    return group;
  }

  clear() {
    this.removeMissing(this.rockets, []);
    this.removeMissing(this.drops, []);
    for (const model of this.still.values()) this.scene.remove(model);
    this.still.clear();
  }

  private removeMissing(views: Map<number, RocketView | DropView>, alive: { id: number }[]) {
    const ids = new Set(alive.map((thing) => thing.id));
    for (const [id, view] of views) {
      if (ids.has(id)) continue;
      this.scene.remove(view.model);
      if ('light' in view) {
        this.scene.remove(view.light.group);
        view.light.dispose();
      }
      views.delete(id);
    }
  }

  private stillModel(id: number, make: () => THREE.Group) {
    let model = this.still.get(id);
    if (!model) {
      model = make();
      this.scene.add(model);
      this.still.set(id, model);
    }
    return model;
  }

  private drawRocket(r: Rocket, between: number, dt: number) {
    let view = this.rockets.get(r.id);
    if (!view) {
      const glow = r.strong ? STRONG.glow : new THREE.Color(GUNS[r.gun].color).multiplyScalar(3);
      view = { model: rocketModel(r.gun), before: new THREE.Vector3().copy(r.pos), glow, trail: 0 };
      if (r.strong) view.model.scale.multiplyScalar(STRONG.size);
      this.scene.add(view.model);
      this.rockets.set(r.id, view);
    }
    const { model } = view;
    model.position.lerpVectors(view.before, r.pos as THREE.Vector3, between);
    model.lookAt(model.position.x - r.vel.x, model.position.y - r.vel.y, model.position.z - r.vel.z);
    if (r.gun === 'pinball') model.rotation.x += r.age * 9;
    else model.rotateZ(r.age * 12);
    for (view.trail += dt; view.trail > TRAIL_EVERY; view.trail -= TRAIL_EVERY)
      if (r.age > 0.05) this.fx.trail(model.position, view.glow, GUNS[r.gun].size * (r.strong ? STRONG.size : 1));
  }

  private drawDrop(d: Drop, match: Match, between: number, dt: number, now: number) {
    let view = this.drops.get(d.id);
    if (!view) {
      view = this.makeDrop(d);
      this.drops.set(d.id, view);
    }
    view.model.position.lerpVectors(view.before, d.pos as THREE.Vector3, between);
    if (d.landed && view.parachute.visible) {
      view.parachute.visible = false;
      this.fx.land(d.pos, 0.4);
    }
    view.item.rotation.y += dt * (d.pulled ? 9 : 2);
    view.item.position.y = d.landed ? Math.sin(now * 3.3) * 0.12 : 0;
    view.parachute.rotation.z = Math.sin(now * 2) * 0.12;
    const ground = Math.min(d.pos.y, match.arena.top(d.pos.x, d.pos.z));
    view.light.group.visible = !d.pulled;
    if (d.pulled)
      for (view.pull += dt; view.pull > PULL_EVERY; view.pull -= PULL_EVERY)
        this.fx.add(1, d.pos.x, d.pos.y, d.pos.z, 0, 0.5, 0, 0.14, PULL, 0.35);
    view.light.update(d.pos, ground, d.landed, dt);
  }

  private makeDrop(d: Drop): DropView {
    const model = new THREE.Group();
    const parachute = new THREE.Group();
    const item = itemModel(d.item);
    const { color } = itemOf(d.item);
    item.scale.setScalar(isPower(d.item) ? 1.05 : 1.4);
    model.add(item, parachute);

    const part = (w: number, h: number, depth: number, c: string, x: number, y: number, tilt = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), new THREE.MeshStandardMaterial({ color: c }));
      mesh.position.set(x, y, 0);
      mesh.rotation.z = tilt;
      mesh.castShadow = true;
      parachute.add(mesh);
    };
    part(1.5, 0.4, 2.2, color, 0, 2.75);
    part(0.9, 0.38, 2, '#fff0d6', -1.1, 2.55, 0.35);
    part(0.9, 0.38, 2, '#fff0d6', 1.1, 2.55, -0.35);
    part(0.05, 2.1, 0.05, '#2a2230', -0.6, 1.4, 0.5);
    part(0.05, 2.1, 0.05, '#2a2230', 0.6, 1.4, -0.5);

    const light = new DropLight(color);
    this.scene.add(model, light.group);
    return { model, before: new THREE.Vector3().copy(d.pos), item, parachute, light, pull: 0 };
  }
}
