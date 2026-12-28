// Joins the many small boxes of a model into one or two shapes. The graphics card draws one big shape much faster.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const flat = (geometry: THREE.BufferGeometry) => (geometry.index ? geometry.toNonIndexed() : geometry.clone());

/** What a painted box is made of. Each one gets its own pixel pattern. */
export const SURFACE = { paint: 0, fabric: 1, metal: 2, glass: 3 };

const PATTERN = `
  // which small pixel of the model this is, measured just under the surface
  vec3 side = normalize(vBox);
  vec3 cell = floor((vSpot - vFace * 0.012) * 36.0);
  float pixel = fract(sin(dot(cell, vec3(41.3, 289.1, 97.7))) * 43758.5);
  float close = 1.0 - smoothstep(0.012, 0.045, length(fwidth(vSpot)));
  // 0 on a flat side, higher on the round edges
  float edge = 1.0 - max(abs(side.x), max(abs(side.y), abs(side.z)));
  float worn = smoothstep(0.02, 0.2, edge);
  float kind = floor(vSurface.z + 0.5);
  float shine = 0.0;
  if (kind < 0.5) {
    // paint: a little uneven, and lighter where the edges are rubbed
    diffuseColor.rgb *= 1.0 + (pixel - 0.5) * 0.13 * close;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + 0.05, worn * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, step(0.982, pixel) * close);
    shine = worn * 0.2;
  } else if (kind < 1.5) {
    // fabric: woven like a basket
    float weave = mod(cell.x + cell.y + cell.z, 2.0);
    diffuseColor.rgb *= 1.0 + ((weave - 0.5) * 0.24 + (pixel - 0.5) * 0.12) * close;
    diffuseColor.rgb += worn * 0.035;
    shine = -0.2;
  } else if (kind < 2.5) {
    // metal: brushed lines and bright edges
    float line = fract(sin(cell.y * 71.7 + cell.z * 13.1) * 9871.1);
    diffuseColor.rgb *= 1.0 + (line - 0.5) * 0.22 * close;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), worn * 0.35);
    shine = line * 0.14;
  } else {
    // glass: two light bands, like a window in a comic
    float band = fract((vSpot.x + vSpot.y * 0.8) * 1.7 + 0.12);
    diffuseColor.rgb += (step(0.62, band) * step(band, 0.76) + step(0.82, band) * step(band, 0.87)) * vec3(0.1, 0.13, 0.19);
  }`;

/** One material for many colours: the shapes carry their own colour, roughness, metalness and pattern */
export function paintMaterial(more?: (shader: { fragmentShader: string }) => void) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const shared = 'varying vec3 vSurface, vBox, vSpot, vFace;';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aSurface, aBox; ${shared}`)
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSurface = aSurface; vBox = aBox; vSpot = position; vFace = normal;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${shared}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PATTERN}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurface.x - shine, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
    more?.(shader);
  };
  material.customProgramCacheKey = () => `paint ${more ? 'rim' : ''}`;
  return material;
}

/**
 * Joins the boxes that sit directly in a group. Boxes that move by themselves go into `keep`.
 * Materials that cannot be painted, such as glowing ones, stay and get a shape of their own.
 */
export function joinBoxes(
  group: THREE.Object3D,
  paint: THREE.Material,
  canPaint: (material: THREE.MeshStandardMaterial) => boolean,
  keep: Set<THREE.Object3D> = new Set(),
): THREE.BufferGeometry[] {
  const shapes = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof THREE.Mesh) || child.children.length || keep.has(child)) continue;
    const material = child.material as THREE.MeshStandardMaterial;
    child.updateMatrix();
    const shape = flat(child.geometry);
    const painted = canPaint(material);
    if (painted) {
      const count = shape.attributes.position.count;
      const { r, g, b } = material.color;
      const fill = (size: number, values: number[]) =>
        new THREE.BufferAttribute(
          Float32Array.from({ length: count * size }, (_, i) => values[i % size]),
          size,
        );
      // the lower part of every box is a bit darker, because less light gets there
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox!;
      const colors = fill(3, [r, g, b]);
      for (let i = 0; i < count; i++) {
        const up = (shape.attributes.position.getY(i) - min.y) / (max.y - min.y || 1);
        const light = 0.76 + 0.3 * up;
        colors.setXYZ(i, r * light, g * light, b * (light * 0.9 + 0.1));
      }
      shape.setAttribute('color', colors);
      const pattern = material.userData.surface ?? (material.metalness > 0.3 ? SURFACE.metal : SURFACE.paint);
      shape.setAttribute('aSurface', fill(3, [material.roughness, material.metalness, pattern]));
      // only boxes have round edges. Cones and others count as flat.
      const isBox = child.geometry.type === 'RoundedBoxGeometry' || child.geometry instanceof RoundedBoxGeometry;
      shape.setAttribute('aBox', isBox ? shape.attributes.normal.clone() : fill(3, [0, 1, 0]));
    }
    shape.applyMatrix4(child.matrix);
    const key = painted ? paint : material;
    shapes.set(key, [...(shapes.get(key) ?? []), shape]);
    group.remove(child);
  }
  return [...shapes].map(([material, list]) => {
    const geometry = mergeGeometries(list)!;
    list.forEach((shape) => shape.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    group.add(mesh);
    return geometry;
  });
}
