// One match on the screen. The core decides what happens. This class feeds it the controls and shows the result.
import {
  FIGHTERS,
  GUNS,
  MIDDLE,
  Match,
  RULES,
  TICK,
  type Fighter,
  type FighterId,
  type GameEvent,
  type GunId,
  type Input,
  type Skill,
} from '@boomyard/core';
import * as THREE from 'three';
import { ArenaView } from './arena-view';
import { CameraRig } from './camera-rig';
import { Controls } from './controls';
import { FighterView } from './fighter-view';
import { Fx } from './fx';
import { Hud } from './hud';
import { Picture } from './picture';
import { Podium } from './podium';
import { colorOf, lookOf } from './skins';
import { sound } from './sound';
import { Things } from './things';
import { UPRIGHT_PHONE } from '@/lib/sideways';
import { buildWorld } from './world';

export type GameState = 'playing' | 'paused' | 'over';
export type Result = { id: string; name: string; color: string; score: number; falls: number; isMe: boolean };
export type GameOptions = { fighter: FighterId; skin: number; bots: Skill };
export type GameCallbacks = {
  state(state: GameState, results: Result[]): void;
  sound(on: boolean): void;
  ready(): void;
};

const COUNTDOWN = 3.2; // seconds
const MOST_TICKS = 7; // in one frame, so a slow device never falls behind forever
const STREAKS = ['', 'Boom', 'Double boom', 'Triple boom', 'Mega boom'];
const STREAK_TIME = 4;

const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
/** A gun's colour, bright enough to glow */
const glowOf = (gun: GunId) => new THREE.Color(GUNS[gun].color).multiplyScalar(2.4);

export class Game {
  match!: Match;
  me!: Fighter;
  state: GameState = 'playing';
  readonly views = new Map<string, FighterView>();
  readonly controls: Controls;
  readonly picture: Picture;

  private scene = new THREE.Scene();
  private world = buildWorld(this.scene);
  private arenaView = new ArenaView(this.scene);
  private fx = new Fx(this.scene);
  private things = new Things(this.scene, this.fx);
  private warm = this.things.samples();
  private podium = new Podium(this.scene);
  private rig: CameraRig;
  private hud: Hud;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** The match waits while a phone is held upright */
  private upright = matchMedia(UPRIGHT_PHONE);

  private countdown = 0;
  private lastCount = 0;
  private leftover = 0; // time that did not fill a whole tick yet
  private slow = { left: 0, speed: 1 };
  private untilResults = 0;
  private streak = { count: 0, age: STREAK_TIME };
  private killer: string | null = null;
  private edgeWarning = false;
  private mySteps = 0;
  private lastBeep = 0;
  private lastFrame = 0;
  private request = 0;

  constructor(
    root: HTMLElement,
    private options: GameOptions,
    private tell: GameCallbacks,
  ) {
    const canvas = root.querySelector('canvas')!;
    const touch = matchMedia('(pointer: coarse)').matches;
    this.rig = new CameraRig(this.calm);
    this.picture = new Picture(canvas, this.scene, this.rig.camera, touch);
    this.scene.environment = this.world.reflections(this.picture.renderer);
    this.scene.environmentIntensity = 0.6;
    this.hud = new Hud(root, options.fighter);
    this.controls = new Controls(
      canvas,
      root.querySelector<HTMLElement>('[data-hud="pad"]')!,
      root.querySelector<HTMLElement>('[data-hud="nub"]')!,
      touch,
      { pause: () => this.pause(), mute: () => this.toggleSound(), press: () => sound.start() },
    );
    addEventListener('resize', this.picture.resize);
    this.warm.position.set(MIDDLE, -45, MIDDLE);
    this.scene.add(this.warm);
    this.restart();
    this.fx.warmUp();
    this.prepare();
  }

  /** Gets the graphics card ready behind the loading words, so the countdown and the fight run smoothly */
  private prepare() {
    this.fx.update(0, this.rig.camera.position, this.match.arena);
    this.drawFighters(0);
    this.things.update(this.match, 0, 0, 0);
    this.moveCamera(0, 0);
    // look down at everything, also at the samples under the arena
    this.rig.camera.position.set(MIDDLE + 40, 30, MIDDLE + 40);
    this.rig.camera.lookAt(MIDDLE, -8, MIDDLE);
    this.rig.camera.updateProjectionMatrix();
    this.picture.prepare(() => {
      this.scene.remove(this.warm);
      this.lastFrame = performance.now();
      this.request = requestAnimationFrame(this.frame);
      this.tell.ready();
    });
  }

  restart() {
    const { fighter: myId, skin, bots } = this.options;
    this.things.clear();
    this.fx.clear();
    this.podium.hide();
    this.hud.reset();
    this.world.rockEdge(99);
    this.arenaView.reset();
    this.arenaView.edge.value = 99;
    this.arenaView.blink.value = 0;
    this.edgeWarning = false;

    this.match = new Match({
      seed: Math.floor(Math.random() * 2 ** 32),
      players: FIGHTERS.map(({ id, name }) =>
        id === myId ? { id, name: 'YOU', isBot: false } : { id, name, isBot: true, skill: bots },
      ),
    });
    this.me = this.match.fighter(myId)!;
    for (const { id, name, color, skins } of FIGHTERS) {
      this.views.get(id)?.dispose();
      const wears = id === myId ? skin : Math.floor(Math.random() * skins.length);
      this.hud.skins.set(id, wears);
      const look = lookOf(id, wears);
      const view = new FighterView(this.scene, name, color, look);
      view.tag.visible = id !== myId;
      view.snap(this.match.fighter(id)!.pos);
      view.spawned();
      this.views.set(id, view);
    }
    this.arenaView.rebuild(this.match.arena);

    this.countdown = COUNTDOWN;
    this.lastCount = 4;
    this.leftover = this.slow.left = this.untilResults = this.lastBeep = 0;
    this.streak = { count: 0, age: STREAK_TIME };
    this.killer = null;
    this.controls.look = { yaw: this.me.yaw, pitch: 0 };
    this.controls.release();
    this.hud.scores(this.match.standings());
    sound.start();
    this.setState('playing');
    this.controls.holdMouse();
  }

  pause() {
    if (this.state === 'playing') this.setState('paused');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.setState('playing');
    this.controls.holdMouse();
  }

  toggleSound() {
    sound.set(!sound.on);
    this.tell.sound(sound.on);
  }

  /** For scripts/make-media.mjs */
  async pictures() {
    return (await import('./pictures')).takePictures();
  }

  dispose() {
    cancelAnimationFrame(this.request);
    removeEventListener('resize', this.picture.resize);
    this.controls.dispose();
    sound.music(false, false);
    for (const view of this.views.values()) view.dispose();
    this.picture.dispose();
  }

  private setState(state: GameState) {
    this.state = state;
    this.controls.active = state === 'playing';
    if (state !== 'playing') this.controls.releaseMouse();
    const results = this.match.standings().map(({ id, name, score, falls }) => ({
      id,
      name,
      score,
      falls,
      color: colorOf(id),
      isMe: id === this.me.id,
    }));
    this.tell.state(state, results);
  }

  /** Runs for every picture on the screen */
  private frame = (time: number) => {
    this.request = requestAnimationFrame(this.frame);
    const frameTime = Math.min(100, time - this.lastFrame);
    this.lastFrame = time;
    const waiting = document.hidden || this.upright.matches;
    sound.music(this.state === 'playing' && !waiting, this.match.timeLeft < 30);
    if (this.state === 'paused' || waiting) return;

    const now = time / 1000;
    const real = frameTime / 1000;
    this.slow.left = Math.max(0, this.slow.left - real);
    const dt = real * (this.slow.left > 0 ? this.slow.speed : 1);

    if (this.state === 'over') {
      this.podium.update(this.match.standings(), this.views, real, now, this.fx, this.calm);
    } else {
      this.controls.update(real);
      if (this.countdown > 0) this.count(real);
      else this.runTicks(dt);
      this.drawFighters(dt);
    }
    if (this.edgeWarning) this.arenaView.blink.value = 0.35 + 0.35 * Math.sin(now * 10.5);
    this.things.update(this.match, this.leftover / TICK, dt, now);
    this.fx.update(dt, this.rig.camera.position, this.match.arena);
    this.world.update(now, dt);
    this.arenaView.update(dt);
    this.moveCamera(real, now);
    if (this.state === 'playing') this.updateHud(real, now);
    if (this.untilResults > 0 && (this.untilResults -= real) <= 0) this.showResults();
    this.picture.render(frameTime);
  };

  private count(real: number) {
    this.countdown = Math.max(0, this.countdown - real);
    const number = Math.ceil(this.countdown - 0.2);
    if (number === this.lastCount) return;
    this.lastCount = number;
    if (number > 0) {
      this.hud.say(String(number), '#fff0d6', 1);
      sound.beep();
    } else {
      this.countdown = 0;
      this.picture.forgetSpeed();
      this.hud.say('Go', '#ffd21f', 1.1, `First to ${RULES.goal} wins`);
      sound.go();
    }
  }

  /** The core always moves in equal steps. A frame can need none, one or several of them. */
  private runTicks(dt: number) {
    this.leftover += dt;
    for (let ticks = 0; this.leftover >= TICK; ticks++) {
      if (ticks === MOST_TICKS) {
        this.leftover = 0;
        break;
      }
      this.leftover -= TICK;
      this.tick();
    }
  }

  private tick() {
    for (const f of this.match.fighters) this.views.get(f.id)!.before(f);
    this.things.before(this.match);
    const inputs: Record<string, Input> = { [this.me.id]: this.controls.read() };
    const events = this.match.step(inputs);
    for (const f of this.match.fighters) this.views.get(f.id)!.after(f);

    for (const event of events) this.show(event);
    if (events.some((e) => e.type === 'exploded' || e.type === 'edgeFell')) this.arenaView.rebuild(this.match.arena);
  }

  /** Turns something that happened in the match into effects, sound and words */
  private show(e: GameEvent) {
    const { fx, hud, rig } = this;
    const isMe = (id: string | null) => id === this.me.id;
    const view = (id: string) => this.views.get(id)!;
    const placeOf = (id: string) => this.match.fighter(id)!.pos;

    switch (e.type) {
      case 'fired':
        view(e.by).shot();
        fx.muzzle(e.pos, e.dir, glowOf(e.gun));
        if (!isMe(e.by)) break;
        sound.shoot(GUNS[e.gun].size);
        fx.shake = Math.max(fx.shake, 0.12 * GUNS[e.gun].size);
        rig.punch = Math.max(rig.punch, GUNS[e.gun].size);
        break;

      case 'exploded':
        this.arenaView.scorch(e.pos, e.radius);
        fx.boom(e, rig.camera.position);
        break;

      case 'bounced':
        if (rig.camera.position.distanceTo(e.pos) > 25) break;
        sound.bounce();
        fx.land(e.pos, 0);
        break;

      case 'hit':
        view(e.target).pos.copy(placeOf(e.target));
        view(e.target).blown(e.from, clamp(e.damage / 50, 0, 1.2));
        if (isMe(e.target)) {
          sound.hurt();
          hud.gotHurt(isMe(e.by) ? null : e.from);
        } else if (isMe(e.by)) {
          sound.hit();
          hud.hitSomeone(placeOf(e.target), e.damage, rig.camera);
        }
        break;

      case 'knockout':
        this.showKnockout(e);
        break;

      case 'jumped':
        view(e.id).jump();
        fx.land(placeOf(e.id), 0);
        if (isMe(e.id)) sound.jump();
        break;

      case 'landed': {
        const force = clamp((e.speed - 8) / 18, 0, 1);
        view(e.id).land(e.speed);
        fx.land(placeOf(e.id), force);
        if (!isMe(e.id)) break;
        sound.land(force);
        fx.shake = Math.max(fx.shake, force * 0.45);
        rig.dip = Math.max(rig.dip, force);
        break;
      }

      case 'dashed':
        if (isMe(e.id)) sound.dash();
        break;

      case 'spawned':
        view(e.id).snap(placeOf(e.id));
        view(e.id).spawned();
        fx.land(placeOf(e.id), 0.8);
        if (!isMe(e.id)) break;
        this.controls.look = { yaw: this.me.yaw, pitch: 0 };
        this.killer = null;
        break;

      case 'gunDropped':
        hud.say(`${GUNS[e.gun].name} incoming`, GUNS[e.gun].color, 1.5);
        break;

      case 'gunTaken':
        this.sparkle(e.pos, glowOf(e.gun), 20);
        if (!isMe(e.by)) break;
        hud.say(GUNS[e.gun].name, GUNS[e.gun].color, 1.8, GUNS[e.gun].text);
        sound.pick();
        break;

      case 'healed':
        this.sparkle(e.pos, new THREE.Color(4, 0.5, 1.2), 18);
        if (!isMe(e.id)) break;
        hud.say('Patched up', '#ff5fa2', 1.1);
        sound.heal();
        break;

      case 'edgeWarning':
        this.edgeWarning = true;
        this.arenaView.edge.value = e.radius;
        hud.say('The edge is falling', '#ff5a2b', 2.4, 'Get to the middle');
        sound.alarm();
        break;

      case 'edgeFell':
        this.edgeWarning = false;
        this.arenaView.blink.value = 0;
        fx.collapse(e.fallen, this.world.rockEdge(e.radius));
        break;

      case 'over':
        this.slow = { left: 1.5, speed: 0.2 };
        this.untilResults = 1.6;
        hud.say(isMe(e.winner) ? 'You did it' : 'Match over', colorOf(e.winner), 3);
        break;
    }
  }

  private showKnockout(e: Extract<GameEvent, { type: 'knockout' }>) {
    const view = this.views.get(e.target)!;
    const target = this.match.fighter(e.target)!;
    const nameOf = (id: string) => this.match.fighter(id)!.name;
    view.root.position.copy(target.pos);
    if (e.fell) view.root.visible = false;
    else {
      this.fx.scatter(view.parts(), target.vel, e.pos);
      const colors = [view.look.body, view.look.body, view.look.dark].map((c) => new THREE.Color(c));
      for (let i = 0; i < 26; i++) {
        const [x, y, z] = [random(-0.3, 0.3), random(0.2, 1.7), random(-0.3, 0.3)];
        const speed = [random(-7, 7), random(3, 12), random(-7, 7)] as const;
        const look = { grav: 25, hard: true };
        this.fx.add(
          0,
          e.pos.x + x,
          e.pos.y + y,
          e.pos.z + z,
          ...speed,
          random(0.08, 0.2),
          colors[i % 3],
          random(1, 2),
          look,
        );
      }
    }
    this.hud.knockout(e, nameOf);
    this.hud.scores(this.match.standings());

    if (e.by === this.me.id) {
      sound.kill();
      this.streak = { count: this.streak.age < STREAK_TIME ? this.streak.count + 1 : 1, age: 0 };
      if (this.match.over) return;
      this.slow = { left: 0.11, speed: 0.25 };
      const words = STREAKS[Math.min(this.streak.count, STREAKS.length - 1)];
      this.hud.say(words, colorOf(e.target), 1.3, `${nameOf(e.target)} is in pieces`);
    }
    if (e.target === this.me.id) {
      this.killer = e.by;
      this.streak.count = 0;
      if (!this.match.over) this.hud.say(e.by ? `${nameOf(e.by)} got you` : 'Watch your step', '#ff5a2b', 2);
    }
  }

  private sparkle(at: { x: number; y: number; z: number }, color: THREE.Color, count: number) {
    for (let i = 0; i < count; i++)
      this.fx.add(1, at.x, at.y, at.z, random(-4, 4), random(2, 8), random(-4, 4), 0.17, color, 0.6, { grav: 12 });
  }

  private drawFighters(dt: number) {
    for (const f of this.match.fighters) {
      const view = this.views.get(f.id)!;
      view.pos.copy(f.pos);
      if (f.respawn > 0) continue;
      view.place(this.leftover / TICK);
      // your own fighter turns with the mouse at once, without waiting for the next tick
      view.update(f === this.me ? { ...f, ...this.controls.look } : f, dt, this.fx);
    }
    const { step } = this.views.get(this.me.id)!;
    if (step !== this.mySteps) sound.step();
    this.mySteps = step;
  }

  private moveCamera(real: number, now: number) {
    const { rig, me } = this;
    if (this.podium.stage) rig.showPodium(this.podium.stage, real);
    else {
      const view = this.views.get(me.id)!;
      const { look } = this.controls;
      const killer = this.killer ? this.match.fighter(this.killer) : undefined;
      if (me.respawn > 0 && killer?.respawn === 0) rig.watch(killer.pos, look, real);
      rig.follow(me, view.root.position, look, this.match.arena, real);
      view.root.visible = me.respawn === 0 && rig.distance > 1.3; // never look at the inside of your own head
      if (this.countdown > 0) rig.flyIn(1 - this.countdown / 3);
    }
    rig.finish(this.fx.shake, now);
  }

  private updateHud(real: number, now: number) {
    this.streak.age += real;
    this.hud.update(this.match, this.me, this.controls.look.yaw, real, now);
    this.hud.dropTags(this.match, this.things.drops, this.me, this.rig.camera);
    const seconds = Math.ceil(this.match.timeLeft);
    if (seconds > 10 || seconds === this.lastBeep || this.match.over) return;
    this.lastBeep = seconds;
    sound.beep();
  }

  private showResults() {
    this.untilResults = 0;
    this.match.rockets.length = 0;
    this.podium.show(this.match.arena);
    this.setState('over');
  }
}
