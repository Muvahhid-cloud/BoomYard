// Reads the mouse, keyboard and touch buttons, and turns them into the Input that the core understands.
import type { Input } from '@boomyard/core';

const MOUSE = { x: 0.0023, y: 0.0021 };
const TOUCH = { x: 0.0062, y: 0.005 };
const STICK_REACH = 46; // pixels
const KEY_TURN = 2.4; // radians per second
const LOOK_DOWN = -1.25;
const LOOK_UP = 1.1;
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

export class Controls {
  look = { yaw: 0, pitch: 0 };
  mouseSpeed = 1;
  /** Buttons only work while a match is running */
  active = false;
  private held = new Set<string>();
  private dashTapped = false;
  private stick = { x: 0, y: 0, pointer: -1, startX: 0, startY: 0 };
  private finger = { pointer: -1, x: 0, y: 0 };
  /** Where the mouse is, from 0 to 1, when the browser does not let us hold it */
  private freeMouse: number | null = null;
  private listeners = new AbortController();

  constructor(
    private canvas: HTMLCanvasElement,
    pad: HTMLElement,
    private stickNub: HTMLElement,
    private touch: boolean,
    private on: { pause(): void; mute(): void; press(): void },
  ) {
    const { signal } = this.listeners;
    document.addEventListener('pointerlockchange', () => this.lockChanged(), { signal });
    addEventListener('mousemove', (e) => this.mouseMoved(e), { signal });
    canvas.addEventListener('mousedown', (e) => this.mousePressed(e), { signal });
    addEventListener('mouseup', () => this.held.delete('fire'), { signal });
    addEventListener('blur', () => this.held.clear(), { signal });
    addEventListener('keydown', (e) => this.keyPressed(e), { signal });
    addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    for (const area of [canvas, pad]) area.addEventListener('pointerdown', (e) => this.touched(e), { signal });
    addEventListener('pointermove', (e) => this.fingerMoved(e), { signal });
    for (const end of ['pointerup', 'pointercancel'] as const)
      addEventListener(end, (e) => this.fingerLifted(e), { signal });
  }

  /** What the player presses right now */
  read(): Input {
    const pressed = (...keys: string[]) => (keys.some((k) => this.held.has(k)) ? 1 : 0);
    const input: Input = {
      forward: clamp(pressed('KeyW', 'ArrowUp') - pressed('KeyS', 'ArrowDown') - this.stick.y, -1, 1),
      right: clamp(pressed('KeyD') - pressed('KeyA') + this.stick.x, -1, 1),
      yaw: this.look.yaw,
      pitch: this.look.pitch,
      jump: this.held.has('Space'),
      dash: this.dashTapped,
      fire: this.held.has('fire'),
    };
    this.dashTapped = false;
    return input;
  }

  /** Turning with keys, or by holding a free mouse near the side of the screen */
  update(dt: number) {
    let turn = 0;
    if (this.held.has('ArrowRight') || this.held.has('KeyE')) turn += 1;
    if (this.held.has('ArrowLeft') || this.held.has('KeyQ')) turn -= 1;
    if (this.freeMouse !== null && this.freeMouse > 0.88) turn += 1;
    if (this.freeMouse !== null && this.freeMouse < 0.12) turn -= 1;
    this.look.yaw -= turn * KEY_TURN * dt;
  }

  /** Hides the mouse and keeps it in the game. Aiming still works when the browser says no. */
  holdMouse() {
    if (this.touch) return;
    try {
      void (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch(() => {});
    } catch {
      // some browsers throw instead of refusing
    }
  }

  releaseMouse() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  release() {
    this.held.clear();
  }

  dispose() {
    this.active = false;
    this.releaseMouse();
    this.listeners.abort();
  }

  private turn(dx: number, dy: number) {
    this.look.yaw -= dx * this.mouseSpeed;
    this.look.pitch = clamp(this.look.pitch - dy * this.mouseSpeed, LOOK_DOWN, LOOK_UP);
  }

  private get locked() {
    return document.pointerLockElement === this.canvas;
  }

  private wasLocked = false;
  private lockChanged() {
    if (this.wasLocked && !this.locked && this.active) this.on.pause();
    this.wasLocked = this.locked;
  }

  private mouseMoved(e: MouseEvent) {
    if (!this.active || this.touch) return;
    this.turn(clamp(e.movementX, -200, 200) * MOUSE.x, clamp(e.movementY, -200, 200) * MOUSE.y);
    this.freeMouse = this.locked ? null : e.clientX / innerWidth;
  }

  private mousePressed(e: MouseEvent) {
    if (!this.active || this.touch) return;
    this.on.press();
    if (!this.locked) this.holdMouse();
    if (e.button === 0) this.held.add('fire');
  }

  private keyPressed(e: KeyboardEvent) {
    if (!this.active || e.ctrlKey || e.metaKey) return;
    if (!e.repeat) {
      if (e.code === 'KeyM') this.on.mute();
      if (e.code.startsWith('Shift')) this.dashTapped = true;
      if (e.code === 'Escape' && !this.locked) this.on.pause();
    }
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    this.held.add(e.code);
  }

  private touched(e: PointerEvent) {
    if (!this.active || e.pointerType === 'mouse') return;
    e.preventDefault();
    this.on.press();
    const key = (e.target as HTMLElement).dataset.key;
    if (key === 'pause') return this.on.pause();
    if (key === 'dash') this.dashTapped = true;
    else if (key) this.held.add(key);
    if (key) (e.target as HTMLElement).setPointerCapture(e.pointerId);

    const leftSide = e.clientX < innerWidth * 0.45;
    if (!key && leftSide && this.stick.pointer === -1)
      Object.assign(this.stick, { pointer: e.pointerId, startX: e.clientX, startY: e.clientY });
    // the fire button also turns the camera, so one thumb can shoot and aim
    else if (!key || key === 'fire') this.finger = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
  }

  private fingerMoved(e: PointerEvent) {
    if (e.pointerId === this.stick.pointer) {
      this.stick.x = clamp((e.clientX - this.stick.startX) / STICK_REACH, -1, 1);
      this.stick.y = clamp((e.clientY - this.stick.startY) / STICK_REACH, -1, 1);
      this.moveNub();
    }
    if (e.pointerId === this.finger.pointer) {
      this.turn((e.clientX - this.finger.x) * TOUCH.x, (e.clientY - this.finger.y) * TOUCH.y);
      this.finger.x = e.clientX;
      this.finger.y = e.clientY;
    }
  }

  private fingerLifted(e: PointerEvent) {
    const key = (e.target as HTMLElement | null)?.dataset?.key;
    if (key) this.held.delete(key);
    if (e.pointerId === this.finger.pointer) this.finger.pointer = -1;
    if (e.pointerId !== this.stick.pointer) return;
    Object.assign(this.stick, { x: 0, y: 0, pointer: -1 });
    this.moveNub();
  }

  private moveNub() {
    this.stickNub.style.transform = `translate(${this.stick.x * 32}px, ${this.stick.y * 32}px)`;
  }
}
