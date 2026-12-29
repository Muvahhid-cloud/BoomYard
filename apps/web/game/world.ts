// Everything around the arena: sky, sun, clouds, floating islands and a balloon.
import * as THREE from 'three';
import { BACKGROUND, blockTextures, VARIANTS } from './block-textures';
import { Arena, MIDDLE, SIZE, type ArenaId } from '@boomyard/core';
import { THEMES, type Theme } from './themes';
import { makeWeather } from './weather';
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
/** A sea of big pixels: water, or lava that shines */
const sea = new THREE.Mesh(
  new THREE.CircleGeometry(310, 48).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({
    uniforms: {
      time: falling,
      low: { value: new THREE.Color() },
      high: { value: new THREE.Color() },
      far: { value: new THREE.Color() },
      glow: { value: 0 },
    },
    vertexShader:
      'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 at; uniform float time, glow; uniform vec3 low, high, far;
      float hash(vec2 q) { return fract(sin(dot(q, vec2(41.3, 289.1))) * 43758.5); }
      float noise(vec2 q) { vec2 i = floor(q), f = fract(q); f *= f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
      void main() {
        vec2 p = floor(at.xz * 1.6) / 1.6;
        float slow = time * mix(0.55, 0.22, step(0.01, glow));
        float n = noise(p * 0.16 + slow * 0.5) * 0.6 + noise(p * 0.42 - vec2(slow, slow * 0.6)) * 0.4;
        n = floor(n * 7.0) / 7.0;
        float line = smoothstep(0.52, 0.6, n) ;
        vec3 c = mix(low, high, line * 0.75 + n * 0.25);
        if (glow > 0.0) c = mix(c * 0.35, c * glow, smoothstep(0.35, 0.62, n));
        else if (n > 0.71) c = mix(c, vec3(1.0), 0.65);
        c = mix(c, far, smoothstep(60.0, 270.0, length(at.xz)));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }),
);

/** How far every place is from the end of the ground, in blocks. The rock below gets deeper with it. */
function inland(arena: Arena) {
  const far = new Uint8Array(SIZE * SIZE);
  let edge: number[] = [];
  for (let i = 0; i < far.length; i++) {
    const [x, z] = [i % SIZE, Math.floor(i / SIZE)];
    if (arena.isLand(x, z)) far[i] = 255;
    else edge.push(i);
  }
  for (let d = 1; edge.length > 0; d++) {
    const next: number[] = [];
    for (const i of edge)
      for (const n of [i % SIZE ? i - 1 : -1, (i + 1) % SIZE ? i + 1 : -1, i - SIZE, i + SIZE])
        if (n >= 0 && n < far.length && far[n] === 255) {
          far[n] = d;
          next.push(n);
        }
    edge = next;
  }
  return far;
}

const skyColors = () => Array.from({ length: 5 }, () => new THREE.Color());

/** The light and the sky stay. dress() builds everything else again for another arena. */
export function buildWorld(scene: THREE.Scene) {
  const fog = (scene.fog = new THREE.Fog('#ffffff', 70, 260));
  const light = new THREE.HemisphereLight();
  scene.add(light);
  const sun = new THREE.DirectionalLight();
  sun.position.set(MIDDLE + 34, 46, MIDDLE + 20);
  sun.target.position.set(MIDDLE, 0, MIDDLE);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -37, right: 37, top: 37, bottom: -37, near: 5, far: 120 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const paint = {
    sky: { value: skyColors() },
    disc: { value: new THREE.Color() },
    wisp: { value: new THREE.Color() },
    wisps: { value: 0 },
    stars: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: paint,
      vertexShader:
        'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 p; uniform vec3 sky[5], disc, wisp; uniform float wisps, stars;
          float hash(vec2 q) { return fract(sin(dot(q, vec2(41.3, 289.1))) * 43758.5); }
          float noise(vec2 q) { vec2 i = floor(q), f = fract(q); f *= f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
          void main() {
            vec3 d = normalize(p);
            // big sky pixels, mixed like in old games instead of hard stripes
            vec2 cell = floor(vec2(atan(d.z, d.x) * 90.0, d.y * 110.0));
            float h = (cell.y + 0.5 + (hash(cell) - 0.5) * 1.6) / 110.0;
            vec3 c = mix(sky[0], sky[1], smoothstep(-0.75, -0.08, h));
            c = mix(c, sky[2], smoothstep(-0.12, 0.03, h));
            c = mix(c, sky[3], smoothstep(0.02, 0.26, h));
            c = mix(c, sky[4], smoothstep(0.2, 0.85, h));
            if (hash(vec2(hash(cell), hash(cell.yx + 3.7))) > 0.995) c += stars * (0.5 + hash(cell) * 1.4) * smoothstep(-0.25, 0.25, h);
            // thin high clouds
            vec2 w = d.xz / (abs(d.y) + 0.16);
            w = floor(w * 60.0) / 60.0;
            float thin = noise(w * vec2(1.3, 2.6)) * 0.5 + noise(w * vec2(4.0, 7.0)) * 0.3 + noise(w * vec2(11.0, 15.0)) * 0.2;
            c = mix(c, wisp, smoothstep(0.52, 0.8, thin) * smoothstep(0.05, 0.3, d.y) * wisps);
            vec3 s = normalize(vec3(34., 17., 20.)), r = normalize(cross(vec3(0, 1, 0), s)), u = cross(s, r);
            if (dot(d, s) > 0.0) {
              vec2 q = floor(vec2(dot(d, r), dot(d, u)) * 90.0) / 90.0;
              float m = max(abs(q.x), abs(q.y)), o = length(q);
              c = mix(c, disc * vec3(1.0, 0.9, 0.7), 0.65 * (1.0 - smoothstep(0.08, 0.5, o)));
              if (m < 0.105 && abs(q.x) + abs(q.y) < 0.165) c = disc * 2.4;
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
  let scenery: ReturnType<typeof buildScenery> | null = null;
  /** Changes the whole place around the arena */
  const dress = (id: ArenaId) => {
    const theme = THEMES[id];
    scenery?.dispose();
    fog.color.set(theme.fog.color);
    [fog.near, fog.far] = [theme.fog.near, theme.fog.far];
    light.color.set(theme.light.above);
    light.groundColor.set(theme.light.below);
    light.intensity = theme.light.power;
    sun.color.set(theme.sun.color);
    sun.intensity = theme.sun.power;
    paint.sky.value.forEach((color, i) => color.set(theme.sky[i]));
    paint.disc.value.set(theme.sun.disc);
    paint.wisp.value.set(theme.wisp ?? '#ffeedb');
    paint.wisps.value = theme.wisps;
    paint.stars.value = theme.stars;
    scenery = buildScenery(id, theme);
    scene.add(scenery.group);
  };
  return {
    dress,
    reflections,
    update: (t: number, dt: number) => scenery?.update(t, dt),
    rockEdge: (radius: number) => scenery?.rockEdge(radius) ?? [],
  };
}

/** Clouds, rock, islands, sea, weather and the balloon of one arena */
function buildScenery(id: ArenaId, theme: Theme) {
  const group = new THREE.Group();
  const clouds = new THREE.Group(),
    puff: Cube[] = [];
  // heaps with a flat bottom: big cubes in the middle, small ones at the ends
  for (let i = 0; i < 34 && theme.clouds; i++) {
    const a = rnd(0, 6.28),
      low = i < 20 && !theme.sea,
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
        theme.clouds.color,
      ]);
    }
  }
  if (theme.clouds) {
    const pm = blocks(puff, 1);
    pm.material.emissive.set(theme.clouds.glow);
    pm.material.emissiveIntensity = 0.12;
    pm.frustumCulled = false;
    clouds.add(pm);
  }
  clouds.position.set(MIDDLE, 0, MIDDLE);
  group.add(clouds);
  // the rock under the arena
  const rock: Cube[] = [];
  const arena = new Arena(id);
  const depth = inland(arena);
  for (let y = 1; y < 15; y++)
    for (let x = 0; x < SIZE; x += 2)
      for (let z = 0; z < SIZE; z += 2) {
        const r = Math.hypot(x + 1 - MIDDLE, z + 1 - MIDDLE),
          wave = Math.sin(x * 1.7 + z * 0.9 + y) * 2,
          lim = 28 * Math.pow(1 - y / 15, 0.7) + wave;
        // the Yard is one big cone. Other arenas can be many islands, and each one gets its own.
        const inside = id === 'yard' ? r < lim : y < 2 + depth[x + z * SIZE] * 0.85 + wave * 0.5;
        if (inside && arena.isLand(x, z) && arena.isLand(x + 1, z + 1))
          rock.push(
            theme.hull && arena.blocks[Arena.index(x, 0, z)] === 4
              ? [x + 1, -y * 2 + 1, z + 1, 2, theme.hull, BACKGROUND.bark]
              : [
                  x + 1,
                  -y * 2 + 1,
                  z + 1,
                  2,
                  y < 2 ? theme.rock.top : y < 4 ? theme.rock.earth : theme.rock.deep[(x * 3 + z * 5 + y * 7) % 4],
                  y < 2 ? BACKGROUND.grass : BACKGROUND.rock,
                ],
          );
      }
  const rm = blocks(rock);
  rm.frustumCulled = false;
  group.add(rm);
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
  for (let i = 0; i < 9 && theme.isles; i++) {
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
              y === 0 ? theme.isles.top : y === 1 ? theme.rock.earth : theme.rock.deep[0],
              y === 0 ? BACKGROUND.grass : BACKGROUND.rock,
            ]);
        }
    const { trees } = theme.isles;
    for (let t = 0; t < 3 && trees.length > 0; t++) {
      const x = Math.round(rnd(-R / 2, R / 2)) * s,
        z = Math.round(rnd(-R / 2, R / 2)) * s,
        h = 3 + ((Math.random() * 3) | 0),
        k = trees[(i + t) % trees.length];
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
    if (i % 2 === 0 && theme.isles.water) {
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 24), water);
      // on the side that faces the arena
      const edge = (Math.floor(R) + 0.35) * s;
      fall.position.set(-Math.cos(a) * edge, -11.6, -Math.sin(a) * edge);
      fall.rotation.y = -a - Math.PI / 2;
      g.add(fall);
    }
    g.position.set(
      MIDDLE + Math.cos(a) * d,
      theme.sea ? theme.sea.y + rnd(0.5, 2) : rnd(-16, 12),
      MIDDLE + Math.sin(a) * d,
    );
    g.userData.y = g.position.y;
    group.add(g);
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
  balloon.visible = theme.balloon;
  group.add(balloon);
  if (theme.sea) {
    const { low, high, far, glow } = sea.material.uniforms;
    low.value.set(theme.sea.low);
    high.value.set(theme.sea.high);
    far.value.set(theme.fog.color);
    glow.value = theme.sea.glow;
    sea.position.set(MIDDLE, theme.sea.y, MIDDLE);
    group.add(sea);
  }
  if (theme.weather) group.add(makeWeather(theme.weather, falling));
  const update = (t: number, dt: number) => {
    falling.value += dt;
    clouds.rotation.y += dt * 0.006;
    isles.forEach((g, i) => (g.position.y = g.userData.y + Math.sin(t * 0.4 + i) * 0.8));
    const a = t * 0.03 + 1;
    balloon.position.set(MIDDLE + Math.cos(a) * 58, 22 + Math.sin(t * 0.5) * 1.5, MIDDLE + Math.sin(a) * 58);
    balloon.rotation.y = t * 0.08;
  };
  const dispose = () => {
    group.removeFromParent();
    group.remove(sea); // shared by all arenas
    group.traverse((thing) => {
      if (!(thing instanceof THREE.Mesh)) return;
      if (thing.geometry !== box) thing.geometry.dispose();
      if (thing.material !== water) (thing.material as THREE.Material).dispose();
      if (thing instanceof THREE.InstancedMesh) thing.dispose();
    });
  };
  return { group, update, rockEdge, dispose };
}
