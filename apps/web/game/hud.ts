// The words and numbers on top of the game. They change every frame, so they skip React and touch the page directly.
import {
  GUNS,
  isPower,
  itemOf,
  MOVE,
  POWERS,
  POWER_IDS,
  type Fighter,
  type GameEvent,
  type Match,
  type PowerId,
  type Vec3,
} from '@boomyard/core';
import * as THREE from 'three';
import { drawKillScene } from './kill-scene';
import { colorOf } from './skins';
import type { DropView } from './things';

type Knockout = Extract<GameEvent, { type: 'knockout' }>;
const LOW_HEALTH = 30;
const LAST_SECONDS = 10;
const FAR = 26; // metres
const MESSAGE_TIME = 5000;

/** A small element with a class and some text */
function make(tag: string, text = '', className = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}
/** Starts a CSS animation again */
function replay(el: HTMLElement, className: string) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

export class Hud {
  private parts = new Map<string, HTMLElement>();
  private tags = new Map<number, HTMLElement>();
  /** Which skin everybody wears in this match */ readonly skins = new Map<string, number>();
  private powerBars = new Map<PowerId, HTMLElement>();
  private messageTime = 0;
  private hurtGlow = 0;
  private attacker: Vec3 | null = null;
  private attackerTime = 0;
  private lastGun = '';
  private spot = new THREE.Vector3();

  constructor(
    private root: HTMLElement,
    public myId: string,
  ) {
    drawKillScene(this.part('feed'));
  }

  /** Finds the element marked with data-hud="name" */
  private part(name: string): HTMLElement {
    let el = this.parts.get(name);
    if (!el) {
      el = this.root.querySelector<HTMLElement>(`[data-hud="${name}"]`)!;
      this.parts.set(name, el);
    }
    return el;
  }

  reset() {
    this.part('feed').replaceChildren();
    this.part('labels').replaceChildren();
    this.tags.clear();
    this.messageTime = this.hurtGlow = this.attackerTime = 0;
  }

  /** Big words in the upper middle */
  say(text: string, color: string, seconds: number, small = '') {
    const box = this.part('message');
    this.part('message-big').textContent = text;
    this.part('message-small').textContent = small;
    box.style.setProperty('--c', color);
    replay(box, 'on');
    this.messageTime = seconds;
  }

  scores(standings: Fighter[]) {
    this.part('scores').replaceChildren(
      ...standings.map((f) => {
        const row = make('div', '', `plate ${f.id === this.myId ? 'me' : ''}`);
        row.style.setProperty('--c', colorOf(f.id));
        row.append(this.face(f.id), make('span', f.name), make('b', String(f.score)));
        return row;
      }),
    );
  }

  /** The small picture of a fighter, in the skin of this match */
  private face(id: string) {
    return this.picture(`${id}-${this.skins.get(id) ?? 0}`);
  }

  private picture(name: string) {
    const picture = make('img') as HTMLImageElement;
    picture.src = `/media/${name}.png`;
    picture.alt = '';
    return picture;
  }

  /** "TANK blew up MOSS" */
  knockout({ by, target, fell }: Knockout, nameOf: (id: string) => string) {
    const nameTag = (id: string) => {
      const name = make('b', nameOf(id));
      name.style.color = colorOf(id);
      return name;
    };
    const mine = by === this.myId || target === this.myId;
    const line = make('div', '', `plate ${fell ? 'fell' : 'boom'} ${mine ? 'mine' : ''}`);
    line.style.setProperty('--c', colorOf(by ?? target));
    if (by) {
      const shooter = make('div', '', 'shooter');
      shooter.append(this.face(by));
      line.append(shooter, nameTag(by));
    }
    // the rocket flies through here, and afterwards a fire or an arrow stays
    const scene = make('div', '', 'scene');
    scene.setAttribute('role', 'img');
    scene.setAttribute('aria-label', fell ? (by ? 'knocked off' : 'fell off') : by ? 'blew up' : 'exploded');
    scene.append(make('i', '', fell ? 'arrow' : 'fire'));
    if (by && !fell) scene.append(make('i', '', 'rocket'));
    const victim = make('div', '', 'victim');
    victim.append(this.face(target));
    if (!fell) victim.append(make('i', '', 'fire'), make('i', '', 'blast'));
    line.append(scene, victim, nameTag(target));
    const feed = this.part('feed');
    feed.prepend(line);
    setTimeout(() => line.remove(), MESSAGE_TIME);
    while (feed.children.length > 4) feed.lastChild?.remove();
  }

  /** `blocked` when a shield took the damage */
  hitSomeone(at: Vec3, damage: number, camera: THREE.Camera, blocked = false) {
    replay(this.part('aim'), 'hit');
    if (damage < 1 || !this.project(at, 2.2, camera)) return;
    const number = make('div', String(Math.round(damage)), `number ${blocked ? 'blocked' : ''}`);
    number.style.left = `${(this.spot.x + 1) * 50}%`;
    number.style.top = `${(1 - this.spot.y) * 50}%`;
    number.style.fontSize = `${18 + Math.min(24, damage * 0.35)}px`;
    this.part('labels').append(number);
    setTimeout(() => number.remove(), 750);
  }

  gotHurt(from: Vec3 | null) {
    this.hurtGlow = 0.8;
    this.showAttacker(from);
  }

  /** A mark that points to where the hit came from */
  showAttacker(from: Vec3 | null) {
    if (!from) return;
    this.attacker = { ...from };
    this.attackerTime = 1.1;
  }

  update(match: Match, me: Fighter, yaw: number, dt: number, now: number) {
    this.messageTime -= dt;
    if (this.messageTime <= 0) this.part('message').classList.remove('on');

    const health = Math.max(0, Math.ceil(me.hp));
    this.part('health').style.width = this.part('health-slow').style.width = `${health}%`;
    this.part('health-number').textContent = String(health);
    this.part('dash').style.width = `${100 - (me.dashCool / MOVE.dashWait) * 100}%`;
    const warning = health > 0 && health < LOW_HEALTH ? 0.35 + Math.sin(now * 6) * 0.12 : 0;
    this.hurtGlow = Math.max(warning, this.hurtGlow - dt * 1.6);
    this.part('hurt').style.opacity = String(this.hurtGlow);

    const gun = GUNS[me.gun];
    this.part('ammo').textContent = me.ammo === Infinity ? 'No limit' : `${me.ammo} left`;
    this.part('reload').style.transform = `scaleX(${Math.min(1, me.cool / gun.rate)})`;
    if (this.lastGun !== me.gun) {
      this.lastGun = me.gun;
      this.part('gun').textContent = gun.name;
      this.part('gun').style.color = gun.color;
      (this.part('gun-picture') as HTMLImageElement).src = `/media/${me.gun}.png`;
    }

    this.powers(me);

    const seconds = Math.ceil(match.timeLeft);
    this.part('clock').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    this.part('clock').classList.toggle('late', seconds <= LAST_SECONDS);

    const out = me.respawn > 0;
    this.part('back').textContent = out && !match.over ? `Back in ${Math.ceil(me.respawn)}` : '';
    this.part('aim').style.visibility = out ? 'hidden' : '';

    this.attackerTime = Math.max(0, this.attackerTime - dt);
    this.part('attacker').style.opacity = String(this.attackerTime);
    if (this.attacker && this.attackerTime > 0) {
      const angle = Math.atan2(this.attacker.x - me.pos.x, -(this.attacker.z - me.pos.z)) + yaw;
      this.part('attacker').style.transform = `rotate(${angle}rad)`;
    }
  }

  /** Your power-ups, with a bar that shows how much is left */
  private powers(me: Fighter) {
    for (const id of POWER_IDS) {
      let plate = this.powerBars.get(id);
      const left = me.powers[id] / POWERS[id].full;
      if (left > 0 && !plate) {
        plate = make('div', '', 'plate');
        plate.style.setProperty('--c', POWERS[id].color);
        plate.setAttribute('aria-label', POWERS[id].name);
        const bar = make('u');
        bar.append(make('i'));
        plate.append(this.picture(id), bar);
        this.part('powers').append(plate);
        this.powerBars.set(id, plate);
      }
      if (!plate) continue;
      if (left <= 0) {
        plate.remove();
        this.powerBars.delete(id);
        continue;
      }
      plate.querySelector('i')!.style.width = `${left * 100}%`;
      plate.classList.toggle('low', left < 0.25);
    }
  }

  /** Names and distances above everything that has dropped */
  dropTags(match: Match, views: Map<number, DropView>, me: Fighter, camera: THREE.Camera) {
    for (const [id, tag] of this.tags)
      if (!views.has(id)) {
        tag.remove();
        this.tags.delete(id);
      }
    for (const d of match.drops) {
      const view = views.get(d.id);
      if (!view) continue;
      let tag = this.tags.get(d.id);
      if (!tag) {
        tag = make('div', '', 'tag');
        tag.style.setProperty('--c', itemOf(d.item).color);
        tag.classList.toggle('power', isPower(d.item));
        const plate = make('div', '', 'plate');
        plate.append(this.picture(d.item), make('b', itemOf(d.item).name), make('span'));
        tag.append(plate, make('i'));
        this.part('labels').append(tag);
        this.tags.set(d.id, tag);
      }
      const visible = this.project(view.model.position, 1.5, camera);
      tag.style.display = visible ? '' : 'none';
      if (!visible) continue;
      const meters = Math.round(view.model.position.distanceTo(me.pos));
      tag.querySelector('span')!.textContent = `${meters} m`;
      // far guns only show their picture, so the screen stays calm
      tag.classList.toggle('far', meters > FAR);
      const x = (this.spot.x * 0.5 + 0.5) * innerWidth;
      const y = (0.5 - this.spot.y * 0.5) * innerHeight;
      tag.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
    }
  }

  /** Finds a place on the screen. False when it is outside the picture. */
  private project(at: Vec3, above: number, camera: THREE.Camera) {
    this.spot.set(at.x, at.y + above, at.z).project(camera);
    return this.spot.z < 1 && Math.abs(this.spot.x) < 0.95 && Math.abs(this.spot.y) < 0.9;
  }
}
