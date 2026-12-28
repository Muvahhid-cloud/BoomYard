// Everything around the arena: sky, sun, clouds, floating islands and a balloon.
import * as THREE from 'three';
import { BACKGROUND, blockTextures, VARIANTS } from './block-textures';
import { Arena, MIDDLE, SIZE } from '@boomyard/core';
/** x, y, z, size, colour, and the pixel picture on it if it has one */
export type Cube = [number, number, number, number, string, number?];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Puts the same pixel pictures on background cubes as on the arena */
export function pixelMaterial(roughness: number, brightness = 1 / 0.7) {
  const material = new THREE.MeshStandardMaterial({ roughness });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBlocks = { value: blockTextures() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLayer; varying vec3 vPicture;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPicture = vec3(uv, aLayer);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2DArray uBlocks; varying vec3 vPicture;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float layer = floor(vPicture.z + 0.5);
        if (layer > 0.5) diffuseColor.rgb *= texture(uBlocks, vec3(vPicture.xy, layer)).rgb * ${brightness.toFixed(3)};`,
      );
  };
  material.customProgramCacheKey = () => `pixels ${brightness}`;
  return material;
}
const box = new THREE.BoxGeometry(1, 1, 1);
function blocks(list: Cube[], rough = 0.9) {
  const hasPictures = list[0][5] !== undefined;
  const geometry = hasPictures ? box.clone() : box;
  const material = hasPictures ? pixelMaterial(rough) : new THREE.MeshStandardMaterial({ roughness: rough });
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  list.forEach(([x, y, z, size, c], i) => {
    mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
    mesh.setColorAt(i, color.set(c).multiplyScalar(rnd(0.92, 1.06)));
  });
  if (hasPictures) {
    const layers = Float32Array.from(
      list,
      ([, , , , , kind], i) => (kind ?? BACKGROUND.rock) * VARIANTS + (i % VARIANTS),
    );
    geometry.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layers, 1));
  }
  mesh.computeBoundingSphere();
  return mesh;
}

/** Water that falls from an island: bright pixels run down and fade away */
const falling = { value: 0 };
const water = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  uniforms: { time: falling },
  vertexShader:
    'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform float time;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    void main() {
      float column = floor(vUv.x * 14.0);
      float drop = hash(vec2(column, floor(vUv.y * 34.0 + time * (9.0 + 4.0 * hash(vec2(column, 1.0))))));
      vec3 c = mix(vec3(0.2, 0.62, 0.8), vec3(0.55, 0.88, 0.95), drop);
      if (drop > 0.86) c = vec3(1.0);
      float edge = step(hash(vec2(column, 7.0)) * 0.45, vUv.y);
      gl_FragColor = vec4(c, 0.88 * smoothstep(0.0, 0.55, vUv.y) * edge);
      #include <colorspace_fragment>
    }`,
});
export function buildWorld(scene: THREE.Scene) {
  scene.fog = new THREE.Fog('#ffb765', 70, 260);
  scene.add(new THREE.HemisphereLight('#c9d4ff', '#e58f78', 1.35));
  const sun = new THREE.DirectionalLight('#ffe2b0', 3.7);
  sun.position.set(MIDDLE + 34, 46, MIDDLE + 20);
  sun.target.position.set(MIDDLE, 0, MIDDLE);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -37, right: 37, top: 37, bottom: -37, near: 5, far: 120 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader:
        'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 p;
          float hash(vec2 q) { return fract(sin(dot(q, vec2(41.3, 289.1))) * 43758.5); }
          float noise(vec2 q) { vec2 i = floor(q), f = fract(q); f *= f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
          void main() {
            vec3 d = normalize(p);
            // big sky pixels, mixed like in old games instead of hard stripes
            vec2 cell = floor(vec2(atan(d.z, d.x) * 90.0, d.y * 110.0));
            float h = (cell.y + 0.5 + (hash(cell) - 0.5) * 1.6) / 110.0;
            vec3 c = mix(vec3(0.62, 0.2, 0.24), vec3(1.0, 0.5, 0.2), smoothstep(-0.75, -0.08, h));
            c = mix(c, vec3(1.0, 0.72, 0.36), smoothstep(-0.12, 0.03, h));
            c = mix(c, vec3(0.3, 0.66, 0.72), smoothstep(0.02, 0.26, h));
            c = mix(c, vec3(0.04, 0.24, 0.5), smoothstep(0.2, 0.85, h));
            // thin high clouds
            vec2 w = d.xz / (abs(d.y) + 0.16);
            w = floor(w * 60.0) / 60.0;
            float wisp = noise(w * vec2(1.3, 2.6)) * 0.5 + noise(w * vec2(4.0, 7.0)) * 0.3 + noise(w * vec2(11.0, 15.0)) * 0.2;
            c = mix(c, vec3(1.0, 0.86, 0.7), smoothstep(0.52, 0.8, wisp) * smoothstep(0.05, 0.3, d.y) * 0.45);
            vec3 s = normalize(vec3(34., 17., 20.)), r = normalize(cross(vec3(0, 1, 0), s)), u = cross(s, r);
            if (dot(d, s) > 0.0) {
              vec2 q = floor(vec2(dot(d, r), dot(d, u)) * 90.0) / 90.0;
              float m = max(abs(q.x), abs(q.y)), o = length(q);
              c = mix(c, vec3(1.0, 0.84, 0.46), 0.65 * (1.0 - smoothstep(0.08, 0.5, o)));
              if (m < 0.105 && abs(q.x) + abs(q.y) < 0.165) c = vec3(2.6, 2.1, 1.2);
            }
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
    }),
  );
  scene.add(sky);
  /** What shiny things mirror: only the sky, made once */
  const reflections = (renderer: THREE.WebGLRenderer) => {
    const maker = new THREE.PMREMGenerator(renderer);
    const place = new THREE.Scene();
    place.add(sky.clone());
    const { texture } = maker.fromScene(place, 0.02, 1, 400);
    maker.dispose();
    return texture;
  };
  const clouds = new THREE.Group(),
    puff: Cube[] = [];
  // heaps with a flat bottom: big cubes in the middle, small ones at the ends
  for (let i = 0; i < 34; i++) {
    const a = rnd(0, 6.28),
      low = i < 20,
      r = low ? rnd(60, 190) : rnd(100, 200),
      y = low ? rnd(-52, -26) : rnd(16, 62),
      long = rnd(12, 24),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    for (let k = 0; k < 20; k++) {
      const along = rnd(-1, 1),
        size = (1.15 - Math.abs(along)) * rnd(5, 9) + 1.5;
      puff.push([
        x - Math.sin(a) * along * long,
        y + size * rnd(0.35, 0.6),
        z + Math.cos(a) * along * long,
        size,
        '#fff6e8',
      ]);
    }
  }
  const pm = blocks(puff, 1);
  pm.material.emissive.set('#ff9b52');
  pm.material.emissiveIntensity = 0.12;
  pm.frustumCulled = false;
  clouds.add(pm);
  clouds.position.set(MIDDLE, 0, MIDDLE);
  scene.add(clouds);
  // the rock under the arena
  const rock: Cube[] = [];
  for (let y = 1; y < 15; y++)
    for (let x = 0; x < SIZE; x += 2)
      for (let z = 0; z < SIZE; z += 2) {
        const r = Math.hypot(x + 1 - MIDDLE, z + 1 - MIDDLE),
          lim = 28 * Math.pow(1 - y / 15, 0.7) + Math.sin(x * 1.7 + z * 0.9 + y) * 2;
        if (r < lim && Arena.isLand(x, z) && Arena.isLand(x + 1, z + 1))
          rock.push([
            x + 1,
            -y * 2 + 1,
            z + 1,
            2,
            y < 2
              ? '#79c43c'
              : y < 4
                ? '#b0623f'
                : ['#6a3f52', '#7d4c58', '#8a5a5e', '#5b3549'][(x * 3 + z * 5 + y * 7) % 4],
            y < 2 ? BACKGROUND.grass : BACKGROUND.rock,
          ]);
      }
  const rm = blocks(rock);
  rm.frustumCulled = false;
  scene.add(rm);
  let cut = 99;
  // hides the rock outside a square, and says which pieces went, so they can fall
  const rockEdge = (radius: number) => {
    const m = new THREE.Matrix4(),
      gone: Cube[] = [];
    rock.forEach(([x, y, z, s, k], i) => {
      const d = Arena.fromMiddle(x, z),
        on = d < radius;
      if (!on && d < cut) gone.push([x, y, z, s, k]);
      m.makeScale(on ? s : 0, on ? s : 0, on ? s : 0).setPosition(x, y, z);
      rm.setMatrixAt(i, m);
    });
    rm.instanceMatrix.needsUpdate = true;
    cut = radius;
    return gone;
  };
  // small islands with trees
  const isles: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const l: Cube[] = [],
      R = rnd(4, 8),
      a = (i / 9) * 6.28 + rnd(-0.2, 0.2),
      d = rnd(62, 105),
      s = 1.6;
    for (let y = 0; y < R * 1.2; y++)
      for (let x = -R; x <= R; x++)
        for (let z = -R; z <= R; z++) {
          const lim = R * (1 - y / (R * 1.2)) ** 0.7,
            r = Math.hypot(x, z);
          if (r < lim && (y === 0 || r > lim - 1.8))
            l.push([
              x * s,
              -y * s,
              z * s,
              s,
              y === 0 ? '#7ccc3c' : y === 1 ? '#b0623f' : '#7a4a56',
              y === 0 ? BACKGROUND.grass : BACKGROUND.rock,
            ]);
        }
    for (let t = 0; t < 3; t++) {
      const x = Math.round(rnd(-R / 2, R / 2)) * s,
        z = Math.round(rnd(-R / 2, R / 2)) * s,
        h = 3 + ((Math.random() * 3) | 0),
        k = ['#2c9a5b', '#ff7a3c', '#ff5f8f'][(i + t) % 3];
      const thin = s * 0.62;
      for (let y = 0; y * thin < h * s; y++)
        l.push([x, s * 0.5 + (y + 0.5) * thin, z, thin, '#8a5a40', BACKGROUND.bark]);
      // a round crown of smaller cubes, with a few missing at the outside
      const leaf = s * 0.72;
      for (let X = -3; X <= 3; X++)
        for (let Z = -3; Z <= 3; Z++)
          for (let Y = -2; Y <= 3; Y++) {
            const far = Math.hypot(X, Z, Y * 1.15);
            if (far < 2.4 || (far < 3.1 && Math.random() < 0.6))
              l.push([x + X * leaf, (h + 1.2) * s + Y * leaf, z + Z * leaf, leaf, k, BACKGROUND.leaves]);
          }
    }
    const m = blocks(l),
      g = new THREE.Group();
    g.add(m);
    if (i % 2 === 0) {
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 24), water);
      // on the side that faces the arena
      const edge = (Math.floor(R) + 0.35) * s;
      fall.position.set(-Math.cos(a) * edge, -11.6, -Math.sin(a) * edge);
      fall.rotation.y = -a - Math.PI / 2;
      g.add(fall);
    }
    g.position.set(MIDDLE + Math.cos(a) * d, rnd(-16, 12), MIDDLE + Math.sin(a) * d);
    g.userData.y = g.position.y;
    scene.add(g);
    isles.push(g);
  }
  const bl: Cube[] = [];
  for (let y = 0; y < 12; y++) {
    const r = Math.sqrt(Math.max(0, 1 - ((y - 6.5) / 6.3) ** 2)) * 6 * (y < 4 ? 0.75 + y * 0.06 : 1);
    for (let x = -6; x <= 6; x++)
      for (let z = -6; z <= 6; z++) {
        const q = Math.hypot(x, z);
        if (q < r && q > r - 1.6)
          bl.push([x, y, z, 1, Math.floor(((Math.atan2(z, x) + 3.15) / 6.3) * 10) % 2 ? '#ff4f28' : '#fff0d6']);
      }
  }
  for (let x = -1; x < 2; x++)
    for (let z = -1; z < 2; z++)
      bl.push(
        [x, -4, z, 1, '#7a4a2c'],
        ...(x && z
          ? ([
              [x, -2.5, z, 0.25, '#46384f'],
              [x, -1.5, z, 0.25, '#46384f'],
            ] as Cube[])
          : []),
      );
  const balloon = blocks(bl);
  balloon.frustumCulled = false;
  balloon.scale.setScalar(1.5);
  scene.add(balloon);
  const update = (t: number, dt: number) => {
    falling.value += dt;
    clouds.rotation.y += dt * 0.006;
    isles.forEach((g, i) => (g.position.y = g.userData.y + Math.sin(t * 0.4 + i) * 0.8));
    const a = t * 0.03 + 1;
    balloon.position.set(MIDDLE + Math.cos(a) * 58, 22 + Math.sin(t * 0.5) * 1.5, MIDDLE + Math.sin(a) * 58);
    balloon.rotation.y = t * 0.08;
  };
  return { update, rockEdge, reflections };
}
