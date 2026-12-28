// The camera: behind the shoulder in a match, flying in at the start, and in front of the winners at the end.
import { lookDirection, MIDDLE, shoulder, type Arena, type Fighter, type Vec3 } from '@boomyard/core';
import * as THREE from 'three';
import type { Stage } from './podium';

const DISTANCE = 4.7;
const NORMAL_VIEW = 68; // degrees
const TURN = Math.PI * 2;
const HOME = new THREE.Vector3(MIDDLE, 3, MIDDLE);
const vector = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(NORMAL_VIEW, 1, 0.1, 500);
  /** Pushed back by a shot */ punch = 0;
  /** Pressed down by a hard landing */ dip = 0;
  /** How far the camera really is. Walls push it closer. */ distance = DISTANCE;
  private at = new THREE.Vector3();
  private roll = 0;
  private time = 0;

  constructor(private calm: boolean) {}

  /** Follows a fighter. `feet` is where the fighter is drawn, which is smoother than where the core has it. */
  follow(me: Fighter, feet: Vec3, look: { yaw: number; pitch: number }, arena: Arena, dt: number) {
    if (me.respawn === 0) this.at.copy(vector(shoulder({ ...me, pos: feet, yaw: look.yaw }, arena)));
    this.dip *= Math.exp(-7 * dt);
    this.punch *= Math.exp(-13 * dt);

    const forward = vector(lookDirection(look.yaw, look.pitch));
    const back = forward.clone().negate();
    const from = this.at.clone();
    from.y -= this.dip * 0.35;
    const room = Math.min(DISTANCE, Math.max(0.7, arena.ray(from, back, 5.1, 0.1) - 0.35));
    // jump closer at once when a wall is behind, but move away again slowly
    this.distance = room < this.distance ? room : this.distance + (room - this.distance) * Math.min(1, dt * 6);
    this.camera.position.copy(from).addScaledVector(back, this.distance + this.punch * 0.18);
    this.camera.lookAt(from.addScaledVector(forward, 30));

    const speed = Math.hypot(me.vel.x, me.vel.z);
    const sideways = me.vel.x * Math.cos(look.yaw) - me.vel.z * Math.sin(look.yaw);
    const wantedView = NORMAL_VIEW + (me.dashTime > 0 ? 12 : Math.min(5, speed * 0.4));
    this.camera.fov += (wantedView - this.camera.fov) * Math.min(1, dt * 9);
    this.roll += (-sideways * 0.0016 - this.roll) * Math.min(1, dt * 6);
    if (!this.calm) this.camera.rotateZ(this.roll);
  }

  /** Turns slowly towards whoever knocked you out */
  watch(target: Vec3, look: { yaw: number }, dt: number) {
    const wanted = Math.atan2(-(target.x - this.at.x), -(target.z - this.at.z));
    const turn = ((wanted - look.yaw + Math.PI * 3) % TURN) - Math.PI;
    look.yaw += turn * Math.min(1, dt * 3);
  }

  /** Call after follow(). Progress goes from 0, high above the arena, to 1, behind the shoulder. */
  flyIn(progress: number) {
    if (this.calm) return;
    const k = Math.min(1, Math.max(0, progress));
    const smooth = k * k * (3 - 2 * k);
    const place = this.camera.position.clone();
    const turn = this.camera.quaternion.clone();
    const angle = Math.atan2(place.x - MIDDLE, place.z - MIDDLE) + 1.1;
    this.camera.position.set(MIDDLE + Math.sin(angle) * 40, 30, MIDDLE + Math.cos(angle) * 40);
    this.camera.lookAt(HOME);
    this.camera.position.lerp(place, smooth);
    this.camera.quaternion.slerp(turn, smooth);
  }

  showPodium(stage: Stage, dt: number) {
    this.time += dt;
    const wide = innerWidth > innerHeight;
    const angle = stage.angle + (this.calm ? 0 : Math.sin(this.time / 2.6) * 0.22);
    this.camera.fov = wide ? 46 : 66;
    this.camera.position.set(MIDDLE + Math.sin(angle) * stage.room, stage.y + 3, MIDDLE + Math.cos(angle) * stage.room);
    this.camera.lookAt(MIDDLE, stage.y + (wide ? 1.9 : 0.4), MIDDLE);
    if (wide) this.camera.translateX(-1.9); // leaves room for the results
  }

  /** Always the last step of a frame */
  finish(shake: number, now: number) {
    if (!this.calm && shake > 0.004) {
      this.camera.position.x += Math.sin(now * 61) * shake * 0.22;
      this.camera.position.y += Math.sin(now * 73 + 1) * shake * 0.22;
      this.camera.rotateZ(Math.sin(now * 53 + 2) * shake * 0.025);
    }
    this.camera.updateProjectionMatrix();
  }
}
