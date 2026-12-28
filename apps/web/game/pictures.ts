// Makes the website's small pixel pictures from the real 3D models. Only scripts/make-media.mjs uses this.
import { FIGHTERS, GUNS, POWER_IDS, type GunId } from '@boomyard/core';
import * as THREE from 'three';
import { FighterView } from './fighter-view';
import { gunModel, powerModel } from './models';
import { lookOf } from './skins';

type Shot = { width: number; height: number; from: THREE.Vector3; to: THREE.Vector3; zoom: number };
const GUN: Shot = {
  width: 84,
  height: 52,
  from: new THREE.Vector3(0, 0.7, 4.1),
  to: new THREE.Vector3(0, 0.04, 0),
  zoom: 24,
};
const POWER: Shot = { ...GUN, width: 52, zoom: 20 };
const FIGHTER: Shot = {
  width: 64,
  height: 64,
  from: new THREE.Vector3(0, 1.85, 5.2),
  to: new THREE.Vector3(0, 1.72, 0),
  zoom: 21,
};
const OUTLINE = [22, 18, 15];
const COLOR_STEP = 32; // fewer colours look more like pixel art

/** Every picture as a PNG data URL, by file name */
export function takePictures(): Record<string, string> {
  const renderer = new THREE.WebGLRenderer({ alpha: true });
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight('#fff', 3);
  light.position.set(-2, 4, 3);
  scene.add(new THREE.HemisphereLight('#fff', '#c98a6a', 2.6), light);
  const pictures: Record<string, string> = {};

  for (const id of Object.keys(GUNS) as GunId[]) {
    const gun = gunModel(id);
    gun.rotation.set(0.12, 1.1, 0);
    pictures[id] = take(renderer, scene, gun, GUN);
  }
  for (const id of POWER_IDS) {
    const power = powerModel(id);
    power.rotation.set(0.1, 0.45, 0);
    pictures[id] = take(renderer, scene, power, POWER);
  }
  const still = { dust() {}, jet() {} };
  const pose = {
    vel: { x: 0, y: 0, z: 0 },
    yaw: Math.PI + 0.4,
    pitch: 0,
    grounded: true,
    dashTime: 0,
    flying: false,
    hp: 100,
  };
  for (const { id, name, color, skins } of FIGHTERS)
    skins.forEach((_, skin) => {
      const view = new FighterView(new THREE.Scene(), name, color, lookOf(id, skin));
      view.tag.visible = false;
      for (let i = 0; i < 6; i++) view.update({ ...pose, gun: 'boomer' }, 0.05, still);
      pictures[`${id}-${skin}`] = take(renderer, scene, view.root, FIGHTER);
      view.dispose();
    });
  renderer.dispose();
  return pictures;
}

function take(renderer: THREE.WebGLRenderer, scene: THREE.Scene, model: THREE.Object3D, shot: Shot): string {
  const { width, height } = shot;
  const camera = new THREE.PerspectiveCamera(shot.zoom, width / height, 0.1, 20);
  camera.position.copy(shot.from);
  camera.lookAt(shot.to);

  const target = new THREE.WebGLRenderTarget(width, height);
  const seen = new Uint8Array(width * height * 4);
  scene.add(model);
  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, seen);
  renderer.setRenderTarget(null);
  scene.remove(model);
  target.dispose();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(width, height);
  const filled = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && seen[(y * width + x) * 4 + 3] > 90;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const row = height - 1 - y; // the graphics card starts at the bottom
      const from = (row * width + x) * 4;
      const to = (y * width + x) * 4;
      const inside = filled(x, row);
      const edge = !inside && (filled(x + 1, row) || filled(x - 1, row) || filled(x, row + 1) || filled(x, row - 1));
      for (let c = 0; c < 3; c++) {
        const bright = 255 * Math.sqrt(seen[from + c] / 255);
        image.data[to + c] = inside ? Math.min(255, Math.round(bright / COLOR_STEP) * COLOR_STEP) : OUTLINE[c];
      }
      image.data[to + 3] = inside || edge ? 255 : 0;
    }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
