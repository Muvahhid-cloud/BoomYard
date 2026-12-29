// Snow, sparks, petals and fireflies. The graphics card moves them all, so they cost almost nothing.
import { MIDDLE } from '@boomyard/core';
import * as THREE from 'three';
import type { Theme } from './themes';

type Weather = NonNullable<Theme['weather']>;
const COUNT = 420;
const AREA = 76; // blocks along each side
const TALL = 34;
/** How each kind moves: speed up, swing, size, how strongly it shines, and whether it blinks */
const MOVES: Record<Weather['kind'], { rise: number; swing: number; size: number; shine: number; blink: number }> = {
  snow: { rise: -3.2, swing: 0.9, size: 0.13, shine: 1, blink: 0 },
  embers: { rise: 2.6, swing: 1.3, size: 0.11, shine: 2.6, blink: 0.6 },
  petals: { rise: -1.5, swing: 2.2, size: 0.15, shine: 1, blink: 0 },
  fireflies: { rise: 0.35, swing: 2.4, size: 0.12, shine: 2.4, blink: 1 },
};

export function makeWeather({ kind, colors }: Weather, time: { value: number }) {
  const { rise, swing, size, shine, blink } = MOVES[kind];
  const material = new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: `uniform float time; attribute vec3 seed; attribute vec3 tint; varying vec3 vTint;
      void main() {
        float phase = seed.x * 40.0 + seed.z * 17.0;
        vec3 at = vec3((seed.x - 0.5) * ${AREA}.0, mod(seed.y * ${TALL}.0 + time * ${rise.toFixed(2)} * (0.7 + seed.z * 0.6), ${TALL}.0) - 3.0, (seed.z - 0.5) * ${AREA}.0);
        at.x += sin(time * 0.8 + phase) * ${swing.toFixed(2)};
        at.z += cos(time * 0.6 + phase * 1.3) * ${swing.toFixed(2)};
        float lit = 1.0 - ${blink.toFixed(2)} * (0.5 + 0.5 * sin(time * 2.4 + phase * 3.0));
        float a = time * 1.5 + phase;
        vec3 p = position; p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy;
        vTint = tint * ${shine.toFixed(2)};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at + p * ${size.toFixed(2)} * lit * (0.6 + seed.y * 0.8), 1.0);
      }`,
    fragmentShader: `varying vec3 vTint; void main() { gl_FragColor = vec4(vTint, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(1, 1, 1) as never);
  geometry.instanceCount = COUNT;
  const seeds = Float32Array.from({ length: COUNT * 3 }, Math.random);
  const palette = colors.map((c) => new THREE.Color(c));
  const tints = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) palette[i % palette.length].toArray(tints, i * 3);
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
  geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tints, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.position.set(MIDDLE, 0, MIDDLE);
  return mesh;
}
