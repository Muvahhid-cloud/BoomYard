// Turns the 3D scene into a picture. It picks a quality for the device, and lowers it when the game runs slowly.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CornerShade } from './corner-shade';

const SLOW_FRAME = 24; // milliseconds
const FRAMES_BEFORE_JUDGING = 150;
const STRONG_CARD = /nvidia|geforce|radeon rx|radeon pro|apple m\d/i;

/** What the player chose in the pause menu */
export const PICTURE_MODES = ['auto', 'best', 'fast'] as const;
export type PictureMode = (typeof PICTURE_MODES)[number];
const SAVED = 'boomyard.picture';
export function savedMode(): PictureMode {
  try {
    return PICTURE_MODES.find((mode) => mode === localStorage.getItem(SAVED)) ?? 'auto';
  } catch {
    return 'auto'; // storage can be blocked
  }
}

type Level = { sharpness: number; effects: boolean; corners: boolean; shadows: number };
const screenSharpness = (most: number) => Math.min(devicePixelRatio, most);
const LEVELS: Level[] = [
  { sharpness: Math.max(1.25, screenSharpness(2)), effects: true, corners: true, shadows: 4096 },
  { sharpness: screenSharpness(1.5), effects: true, corners: false, shadows: 2048 },
  { sharpness: screenSharpness(1.25), effects: false, corners: false, shadows: 2048 },
  { sharpness: screenSharpness(1), effects: false, corners: false, shadows: 2048 },
  { sharpness: 0.75, effects: false, corners: false, shadows: 1024 },
];
const BEST = 0;
/** For built-in graphics and phones: sharp, without the expensive effects */
const NORMAL = 2;
const LOWEST = LEVELS.length - 1;

/** The last touch, like a filter on a photo: richer colours, a bit more contrast, darker corners */
const FINISH = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      float grey = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(grey), c, 1.07);
      c += vec3(0.012, 0.0, 0.03) * (1.0 - grey);
      vec2 d = vUv - 0.5;
      gl_FragColor = vec4(c * (1.0 - dot(d, d) * 0.42), 1.0);
    }`,
};

/** The glow is soft anyway, so half the size looks the same and costs much less */
class Glow extends UnrealBloomPass {
  override setSize(width: number, height: number) {
    super.setSize(Math.round(width / 2), Math.round(height / 2));
  }
}

export class Picture {
  readonly renderer: THREE.WebGLRenderer;
  /** 0 is the best quality */
  level: number;
  mode: PictureMode = savedMode();
  private composer: EffectComposer;
  private corners: CornerShade;
  private average = 16;
  private frames = 0;
  private strong: boolean;

  constructor(
    canvas: HTMLCanvasElement,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private phone: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.95;

    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.strong = STRONG_CARD.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    this.level = this.startLevel();

    const target = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(4, 4),
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.corners = new CornerShade(camera);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.corners);
    this.composer.addPass(new Glow(new THREE.Vector2(4, 4), 0.2, 0.5, 1.35));
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(FINISH));
    this.resize();
  }

  setMode(mode: PictureMode) {
    this.mode = mode;
    try {
      localStorage.setItem(SAVED, mode);
    } catch {
      // the choice still works for this match
    }
    this.level = this.startLevel();
    this.resize();
  }

  resize = () => {
    const { sharpness, effects, corners, shadows } = LEVELS[this.level];
    this.renderer.setPixelRatio(sharpness);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(sharpness);
    this.composer.setSize(innerWidth, innerHeight);
    this.corners.enabled = corners;
    // without effects the browser adds the richer colours, which costs almost nothing
    this.renderer.domElement.style.filter = effects ? '' : 'contrast(1.06) saturate(1.05)';
    this.camera.aspect = innerWidth / innerHeight;
    this.scene.traverse((thing) => {
      if (!(thing instanceof THREE.DirectionalLight) || thing.shadow.mapSize.x === shadows) return;
      thing.shadow.mapSize.set(shadows, shadows);
      thing.shadow.map?.dispose();
      thing.shadow.map = null;
    });
    this.forgetSpeed();
  };

  /** The first moments of a match are always slow, so they say nothing about the device */
  forgetSpeed() {
    this.average = 16;
    this.frames = 0;
  }

  render(frameTime: number) {
    this.frames++;
    if (this.frames > FRAMES_BEFORE_JUDGING / 2) this.average += (frameTime - this.average) * 0.03;
    const slow = this.frames > FRAMES_BEFORE_JUDGING && this.average > SLOW_FRAME;
    if (slow && this.mode === 'auto' && this.level < LOWEST) {
      this.level++;
      this.resize();
    }
    this.draw();
  }

  private draw() {
    if (LEVELS[this.level].effects) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Draws the scene until the graphics card has prepared every material. Calls back when it can run smoothly. */
  prepare(done: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    let rounds = 0;
    const draw = () => {
      if (this.stopped) return;
      this.draw();
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl.flush();
      const look = () => {
        if (this.stopped) return;
        const waiting = !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED;
        if (waiting) return void setTimeout(look, 10);
        gl.deleteSync(fence);
        // the second time shows that nothing is left to prepare
        if (++rounds < 3) draw();
        else done();
      };
      setTimeout(look, 10);
    };
    draw();
  }

  private stopped = false;
  dispose() {
    this.stopped = true;
    this.composer.passes.forEach((pass) => pass.dispose());
    this.composer.dispose();
    this.renderer.dispose();
  }

  private startLevel() {
    if (this.mode === 'best') return BEST;
    if (this.mode === 'fast') return LOWEST;
    return this.strong && !this.phone ? BEST : NORMAL;
  }
}
