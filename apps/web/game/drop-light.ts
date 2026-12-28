// The light that shows where a gun lands: a soft beam with rising pixels, and a target on the ground.
import * as THREE from 'three';

const TALL = 48;
const HASH = 'float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }';
const beamShape = new THREE.CylinderGeometry(1, 1, TALL, 28, 1, true).translate(0, TALL / 2, 0);
const targetShape = new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2);
const glass = { transparent: true, depthWrite: false };

const beamVertex = `varying vec2 vUv; varying float facing; varying float far;
  void main() {
    vUv = uv;
    vec4 seen = modelViewMatrix * vec4(position, 1.0);
    // 1 in the middle of the beam and 0 at its sides, so it looks round and soft
    facing = abs(dot(normalize((modelViewMatrix * vec4(normal, 0.0)).xz), normalize(seen.xz)));
    far = -seen.z;
    gl_Position = projectionMatrix * seen;
  }`;
const beamFragment = `varying vec2 vUv; varying float facing; varying float far;
  uniform vec3 color; uniform float time, landed, core;
  ${HASH}
  void main() {
    float h = vUv.y * ${TALL}.0;
    float fade = exp(-h * mix(0.075, 0.45, landed)) * smoothstep(1.0, 5.0, far);
    if (core > 0.5) {
      gl_FragColor = vec4(mix(color, vec3(1.0), 0.6) * 1.25, facing * facing * fade * mix(0.6, 0.45, landed));
      return;
    }
    float column = floor(vUv.x * 26.0);
    float rise = h * 2.2 - time * (4.0 + 9.0 * hash(vec2(column, 3.0)));
    float spark = step(0.965, hash(vec2(column, floor(rise)))) * step(0.12, facing);
    float ring = step(0.8, fract(h * 0.2 - time * 0.6)) * 0.12;
    gl_FragColor = vec4(color * (1.1 + spark * 0.5), clamp(pow(max(facing, 0.0), 1.6) * (0.2 + ring) + spark * 0.6, 0.0, 1.0) * fade);
  }`;
const targetFragment = `varying vec2 vUv; uniform vec3 color; uniform float time, landed;
  void main() {
    // big square pixels, like everything else in the game
    vec2 p = (floor(vUv * 40.0) + 0.5) / 40.0 * 5.0 - 2.5;
    float r = length(p), a = atan(p.y, p.x);
    float dashes = step(0.34, fract((a + time * 0.8) / 6.28318 * 8.0));
    float ring = step(abs(r - 1.55), 0.11) * dashes;
    float inner = step(r, 0.24);
    // four arrows that move to the middle while the gun is falling
    vec2 q = abs(p);
    float along = max(q.x, q.y), side = min(q.x, q.y);
    float arrow = step(abs(along - (2.35 - fract(time * 1.2) * 0.6) - side * 0.8), 0.1) * step(side, 0.34) * (1.0 - landed);
    float wave = step(abs(r - fract(time * 0.7) * 2.3), 0.07) * (1.0 - fract(time * 0.7)) * 0.35;
    float light = clamp(max(max(ring, inner * 0.8), max(arrow, wave)), 0.0, 1.0);
    // a dark plate under the target, so it is easy to see on every floor
    float plate = step(r, 1.85) * 0.22;
    gl_FragColor = vec4(mix(vec3(0.05, 0.03, 0.09), color * 1.25, light), max(light * 0.8, plate));
  }`;

export class DropLight {
  readonly group = new THREE.Group();
  private shared;
  private materials: THREE.ShaderMaterial[] = [];

  constructor(color: string) {
    this.shared = { color: { value: new THREE.Color(color) }, time: { value: 0 }, landed: { value: 0 } };
    const beam = (radius: number, core: number) => {
      const mesh = new THREE.Mesh(beamShape, this.material(beamVertex, beamFragment, { core: { value: core } }));
      mesh.scale.set(radius, 1, radius);
      this.group.add(mesh);
    };
    beam(0.6, 0);
    beam(0.09, 1);
    const vertex =
      'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const target = new THREE.Mesh(targetShape, this.material(vertex, targetFragment));
    target.position.y = 0.03;
    this.group.add(target);
  }

  /** After landing, the beam gets short, so it does not hide the fight */
  update(at: { x: number; z: number }, ground: number, landed: boolean, dt: number) {
    this.group.position.set(at.x, ground, at.z);
    this.shared.time.value += dt;
    const { landed: now } = this.shared;
    now.value += ((landed ? 1 : 0) - now.value) * Math.min(1, dt * 5);
  }

  dispose() {
    this.materials.forEach((material) => material.dispose());
  }

  private material(vertexShader: string, fragmentShader: string, more: Record<string, THREE.IUniform> = {}) {
    const uniforms = { ...this.shared, ...more };
    const material = new THREE.ShaderMaterial({ ...glass, uniforms, vertexShader, fragmentShader });
    this.materials.push(material);
    return material;
  }
}
