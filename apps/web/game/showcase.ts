// One fighter turning around on a stand, for the lobby.
import type { FighterId } from '@boomyard/core';
import * as THREE from 'three';
import { FighterView, type Pose } from './fighter-view';
import { roundBox } from './models';
import { colorOf, lookOf } from './skins';

const CHEER_TIME = 1.1;
const RUN_SPEED = 7;

export class Showcase {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
  private view: FighterView | null = null;
  private age = 0;
  private last = 0;
  private request = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private watcher: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.camera.position.set(0, 1.9, 6.8);
    this.camera.lookAt(0, 1.62, 0);

    const sun = new THREE.DirectionalLight('#ffedc4', 3.2);
    sun.position.set(3, 6, 5);
    sun.castShadow = true;
    this.scene.add(new THREE.HemisphereLight('#e6f7ff', '#f0a878', 2.4), sun);
    const stand = new THREE.Mesh(roundBox(2.4, 0.4, 2.4), new THREE.MeshStandardMaterial({ color: '#2a2036' }));
    stand.position.y = -0.2;
    stand.receiveShadow = true;
    this.scene.add(stand);

    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    this.request = requestAnimationFrame(this.frame);
  }

  show(fighter: FighterId, skin: number) {
    this.view?.dispose();
    this.view = new FighterView(this.scene, '', colorOf(fighter), lookOf(fighter, skin));
    this.view.tag.visible = false;
    this.view.spawned();
    this.age = 0;
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.watcher.disconnect();
    this.view?.dispose();
    this.renderer.dispose();
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private frame = (time: number) => {
    this.request = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (time - this.last) / 1000);
    this.last = time;
    if (!this.view) return;
    this.age += dt;
    this.view.cheer = this.age < CHEER_TIME;
    const yaw = Math.PI + 0.35 + (this.calm ? 0 : this.age / 1.5);
    // stands for three seconds, then runs for three seconds
    const speed = !this.calm && !this.view.cheer && Math.floor(this.age / 3) % 2 ? RUN_SPEED : 0;
    const pose: Pose = {
      gun: 'boomer',
      yaw,
      pitch: 0,
      grounded: true,
      dashTime: 0,
      hp: 100,
      vel: { x: -Math.sin(yaw) * speed, y: 0, z: -Math.cos(yaw) * speed },
    };
    this.view.place(1);
    this.view.update(pose, dt, { dust() {}, jet() {} });
    this.renderer.render(this.scene, this.camera);
  };
}
