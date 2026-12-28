// Shows which power-ups a fighter has: a shield bubble, and small models that circle around the body.
import { POWERS, POWER_IDS, type Fighter, type PowerId } from '@boomyard/core';
import * as THREE from 'three';
import { powerModel } from './models';

const bubbleShape = new THREE.SphereGeometry(1, 28, 20);
const vertexShader = `varying vec3 at; varying float side;
  void main() {
    at = position;
    vec4 seen = modelViewMatrix * vec4(position, 1.0);
    side = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(seen.xyz)));
    gl_Position = projectionMatrix * seen;
  }`;
const fragmentShader = `varying vec3 at; varying float side;
  uniform vec3 color; uniform float time, hit, left;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(41.3, 289.1, 97.7))) * 43758.5); }
  void main() {
    vec3 cell = floor(at * 9.0);
    float twinkle = step(0.94, hash(cell + floor(time * 3.0)));
    float wave = step(0.86, fract(cell.y / 18.0 - time * 0.5));
    // a weak shield has holes
    if (hash(cell) > 0.35 + left * 0.75 && hit < 0.3) discard;
    float light = side * side * side * 0.75 + (twinkle * 0.3 + wave * 0.14) * side + hit * (0.22 + 0.4 * step(0.5, hash(cell + 7.0)));
    gl_FragColor = vec4(mix(color, vec3(1.0), hit * 0.45 + side * 0.15) * 1.15, min(light, 0.85));
  }`;
const CIRCLING: PowerId[] = ['double', 'magnet'];

export class PowerView {
  readonly group = new THREE.Group();
  private bubble: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private circling = new Map<PowerId, THREE.Group>();
  private size = 0;

  constructor(private scene: THREE.Scene) {
    const uniforms = {
      color: { value: new THREE.Color(POWERS.shield.color) },
      time: { value: Math.random() * 10 },
      hit: { value: 0 },
      left: { value: 1 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    });
    this.bubble = new THREE.Mesh(bubbleShape, material);
    this.bubble.position.y = 0.98;
    this.group.add(this.bubble);
    for (const id of CIRCLING) {
      const model = powerModel(id);
      model.scale.setScalar(0.3);
      this.circling.set(id, model);
      this.group.add(model);
    }
    scene.add(this.group);
  }

  /** The shield took a hit */
  flash() {
    this.bubble.material.uniforms.hit.value = 1;
  }

  update(f: Fighter, at: THREE.Vector3, visible: boolean, dt: number, now: number) {
    this.group.visible = visible && f.respawn === 0 && POWER_IDS.some((id) => f.powers[id] > 0);
    if (!this.group.visible) {
      this.size = 0;
      return;
    }
    this.group.position.copy(at);
    const { time, hit, left } = this.bubble.material.uniforms;
    time.value += dt;
    hit.value = Math.max(0, hit.value - dt * 3.5);
    left.value = f.powers.shield / POWERS.shield.full;
    // pops open, and jumps a little with every hit
    this.size += ((f.powers.shield > 0 ? 1 : 0) - this.size) * Math.min(1, dt * 12);
    this.bubble.visible = f.powers.shield > 0;
    this.bubble.scale.set(1, 1.18, 1).multiplyScalar(1.12 * this.size + hit.value * 0.08);
    let place = 0;
    for (const [id, model] of this.circling) {
      model.visible = f.powers[id] > 0;
      const angle = now * 2.4 + place++ * Math.PI;
      model.position.set(Math.cos(angle) * 0.95, 1.25 + Math.sin(now * 3 + place) * 0.08, Math.sin(angle) * 0.95);
      model.rotation.y = now * 3;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.bubble.material.dispose();
  }
}
