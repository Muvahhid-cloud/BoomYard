// Small plants and pebbles on the arena. They belong to a block, and they are gone when it is.
import * as THREE from 'three';

const MOST = 700; // in one piece of the arena
const FLOWERS = ['#ff7eb6', '#fff1c9', '#ffd23f'].map((c) => new THREE.Color(c));
const PEBBLES = ['#c99a68', '#f6d9a8'].map((c) => new THREE.Color(c));

export class Plants {
  private meshes: THREE.InstancedMesh[];
  private mesh: THREE.InstancedMesh;
  private time = { value: 0 };
  private count = 0;
  private greens: THREE.Color[] = [];
  private spot = new THREE.Object3D();

  constructor(scene: THREE.Scene, pieces: number) {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          // the wind moves tall things more than short ones
          `#include <begin_vertex>
          float tall = length(instanceMatrix[1].xyz);
          float wind = sin(uTime * 1.9 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5);
          transformed.x += wind * position.y * step(0.15, tall) * 1.1;`,
        );
    };
    this.meshes = Array.from({ length: pieces }, () => {
      const mesh = new THREE.InstancedMesh(box, material, MOST);
      mesh.setColorAt(0, FLOWERS[0]);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
    this.mesh = this.meshes[0];
  }

  /** The colours of the leaves. Without any, nothing grows here. */
  dress(greens: string[] = []) {
    this.greens = greens.map((c) => new THREE.Color(c));
  }

  update(dt: number) {
    this.time.value += dt;
  }

  /** Call begin(), then grow() for every open block top, then end() */
  begin(piece: number) {
    this.mesh = this.meshes[piece];
    this.count = 0;
  }

  grow(x: number, top: number, z: number, seed: number, leafy: boolean) {
    if (this.greens.length === 0) return;
    const random = (n: number) => {
      const s = Math.sin(seed * 91.7 + n * 47.3 + x * 3.1 + z * 7.7) * 9871.13;
      return s - Math.floor(s);
    };
    const pick = <T>(list: T[], n: number) => list[Math.floor(random(n) * list.length)];
    if (!leafy && random(60) < 0.45) {
      for (let i = 0; i < 3; i++) {
        const size = 0.07 + random(i) * 0.12;
        this.put(x + random(i + 3), top, z + random(i + 6), size * 1.3, size * 0.7, random(i) * 3, pick(PEBBLES, i));
      }
      return;
    }
    const blades = leafy ? 6 : 8;
    const [cx, cz] = [0.3 + random(20) * 0.4, 0.3 + random(21) * 0.4];
    for (let i = 0; i < blades; i++) {
      const wide = leafy ? 0.46 : 0.17;
      const height = (leafy ? 0.16 : 0.2) + random(i + 30) * 0.26;
      const [px, pz] = [x + cx + (random(i) - 0.5) * 2 * wide, z + cz + (random(i + 9) - 0.5) * 2 * wide];
      this.put(px, top, pz, 0.055, height, random(i) * 3, pick(this.greens, i + 40));
      if (i === 0 && random(50) < 0.4) this.put(px, top + height, pz, 0.13, 0.1, 0, pick(FLOWERS, 51));
    }
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  private put(x: number, y: number, z: number, width: number, height: number, turn: number, color: THREE.Color) {
    if (this.count >= MOST) return;
    this.spot.position.set(x, y, z);
    this.spot.rotation.y = turn;
    this.spot.scale.set(width, height, width);
    this.spot.updateMatrix();
    this.mesh.setMatrixAt(this.count, this.spot.matrix);
    this.mesh.setColorAt(this.count++, color);
  }
}
