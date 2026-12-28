// The end of a match: the best three stand in the middle of what is left of the arena.
import { MIDDLE, type Arena, type Fighter } from '@boomyard/core';
import * as THREE from 'three';
import type { FighterView, StepFx } from './fighter-view';
import type { Fx } from './fx';
import { roundBox } from './models';

/** Where the podium stands, and from which side it has a clear view */
export type Stage = { y: number; angle: number; room: number };

const STEPS = [
  { color: '#ffcf1a', x: 0, height: 1.7 },
  { color: '#dfe6ea', x: -1.6, height: 1.1 },
  { color: '#d98a4b', x: 1.6, height: 0.7 },
];

export class Podium {
  stage: Stage | null = null;
  private group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    for (const { color, x, height } of STEPS) {
      const step = new THREE.Mesh(
        roundBox(1.5, height, 1.5),
        new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
      );
      step.position.set(x, height / 2, 0);
      step.castShadow = step.receiveShadow = true;
      this.group.add(step);
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  hide() {
    this.stage = null;
    this.group.visible = false;
  }

  show(arena: Arena) {
    let y = 1;
    for (let x = -2; x <= 2; x++) y = Math.max(y, arena.top(MIDDLE + x, MIDDLE));
    // look from twelve sides and take the one with the most room for the camera
    const stage: Stage = { y, angle: 0, room: 0 };
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const from = { x: MIDDLE, y: y + 2.2, z: MIDDLE };
      const room = arena.ray(from, { x: Math.sin(angle), y: 0.12, z: Math.cos(angle) }, 9, 0.2);
      if (room > stage.room + 0.5) Object.assign(stage, { angle, room });
    }
    stage.room = Math.min(8, stage.room - 0.4);
    this.stage = stage;
    this.group.position.set(MIDDLE, y, MIDDLE);
    this.group.rotation.y = stage.angle;
    this.group.visible = true;
  }

  update(standings: Fighter[], views: Map<string, FighterView>, dt: number, now: number, fx: Fx, calm: boolean) {
    if (!this.stage) return;
    const { angle, y } = this.stage;
    const still: StepFx = { dust() {}, jet() {} };
    standings.forEach((fighter, place) => {
      const view = views.get(fighter.id)!;
      const step = STEPS[place];
      view.root.visible = place < STEPS.length;
      if (!step) return;
      const hop = place === 0 && !calm ? Math.abs(Math.sin(now * 5)) * 0.4 : 0;
      view.cheer = place === 0;
      view.tag.visible = false;
      view.snap({
        x: MIDDLE + step.x * Math.cos(angle),
        y: y + step.height + hop,
        z: MIDDLE - step.x * Math.sin(angle),
      });
      view.place(1);
      const pose = { vel: { x: 0, y: 0, z: 0 }, grounded: true, dashTime: 0, hp: 100, pitch: 0, yaw: angle + Math.PI };
      view.update({ ...fighter, ...pose }, dt, still);
    });
    if (!calm && Math.random() < dt * 60) fx.confetti(MIDDLE, y + 8, MIDDLE);
  }
}
