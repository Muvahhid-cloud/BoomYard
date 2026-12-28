// Darkens corners and the ground under things, where less light arrives. Only used on strong graphics cards.
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const DEPTH = `
  uniform sampler2D tDepth; uniform mat4 unproject; varying vec2 vUv;
  vec3 place(vec2 uv) {
    vec4 p = unproject * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

export class CornerShade extends Pass {
  private half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedByteType });
  private quad = new FullScreenQuad();
  private find = new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: null },
      unproject: { value: new THREE.Matrix4() },
      zoom: { value: 1 },
      wide: { value: 1 },
    },
    vertexShader,
    fragmentShader: `${DEPTH}
      uniform float zoom, wide;
      void main() {
        if (texture2D(tDepth, vUv).x > 0.9999) { gl_FragColor = vec4(1.0); return; }
        vec3 p = place(vUv);
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283;
        float dark = 0.0;
        for (int i = 0; i < 9; i++) {
          float k = (float(i) + 0.5) / 9.0;
          float a = float(i) * 2.399963 + turn;
          vec2 step = vec2(cos(a) / wide, sin(a)) * sqrt(k) * 0.75 * zoom / -p.z;
          vec3 d = place(vUv + step * 0.5) - p;
          float far = dot(d, d);
          dark += max(0.0, dot(n, d) / sqrt(far + 0.0001) - 0.12) * smoothstep(1.4, 0.2, far);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - dark / 9.0 * 2.1, 0.0, 1.0)), 1.0);
      }`,
  });
  private mix = new THREE.ShaderMaterial({
    uniforms: { tPicture: { value: null }, tShade: { value: null }, pixel: { value: new THREE.Vector2() } },
    vertexShader,
    fragmentShader: `uniform sampler2D tPicture, tShade; uniform vec2 pixel; varying vec2 vUv;
      void main() {
        float shade = 0.0;
        // four reads between the pixels give the average of sixteen
        shade += texture2D(tShade, vUv + vec2(-1.0, -1.0) * pixel).r + texture2D(tShade, vUv + vec2(1.0, -1.0) * pixel).r;
        shade += texture2D(tShade, vUv + vec2(-1.0, 1.0) * pixel).r + texture2D(tShade, vUv + vec2(1.0, 1.0) * pixel).r;
        vec4 c = texture2D(tPicture, vUv);
        // shade turns a little purple instead of grey, like the shadows
        gl_FragColor = vec4(c.rgb * mix(vec3(0.24, 0.17, 0.3), vec3(1.0), shade / 4.0), c.a);
      }`,
  });

  constructor(private camera: THREE.PerspectiveCamera) {
    super();
  }

  override setSize(width: number, height: number) {
    this.half.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    this.mix.uniforms.pixel.value.set(2 / width, 2 / height);
  }

  override render(renderer: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, picture: THREE.WebGLRenderTarget) {
    this.find.uniforms.tDepth.value = picture.depthTexture;
    this.find.uniforms.unproject.value.copy(this.camera.projectionMatrixInverse);
    this.find.uniforms.zoom.value = this.camera.projectionMatrix.elements[5];
    this.find.uniforms.wide.value = this.camera.aspect;
    this.quad.material = this.find;
    renderer.setRenderTarget(this.half);
    this.quad.render(renderer);
    this.mix.uniforms.tPicture.value = picture.texture;
    this.mix.uniforms.tShade.value = this.half.texture;
    this.quad.material = this.mix;
    renderer.setRenderTarget(this.renderToScreen ? null : out);
    this.quad.render(renderer);
  }

  override dispose() {
    this.half.dispose();
    this.find.dispose();
    this.mix.dispose();
    this.quad.dispose();
  }
}
