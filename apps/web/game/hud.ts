// The words and numbers on top of the game. They change every frame, so they skip React and touch the page directly.
import { GUNS, MOVE, type Fighter, type GameEvent, type Match, type Vec3 } from '@boomyard/core';
import * as THREE from 'three';
import { colorOf } from './skins';
import type { DropView } from './things';

type Knockout = Extract<GameEvent, { type: 'knockout' }>;
const LOW_HEALTH = 30;
const LAST_SECONDS = 10;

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
  private messageTime = 0;
  private hurtGlow = 0;
  private attacker: Vec3 | null = null;
  private attackerTime = 0;
  private lastGun = '';
  private spot = new THREE.Vector3();

  constructor(
    private root: HTMLElement,
    private myId: string,
  ) {}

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
        const row = make('div', '', f.id === this.myId ? 'me' : '');
        row.style.setProperty('--c', colorOf(f.id));
        row.append(make('span', f.name), make('b', String(f.score)));
        return row;
      }),
    );
  }

  /** "TANK blew up MOSS" */
  knockout({ by, target, fell }: Knockout, nameOf: (id: string) => string) {
    const who = (id: string) => {
      const name = make('b', nameOf(id));
      name.style.color = colorOf(id);
      return name;
    };
    const line = make('div');
    if (by) line.append(who(by), fell ? ' knocked off ' : ' blew up ', who(target));
    else line.append(who(target), fell ? ' fell off' : ' went boom');
    const feed = this.part('feed');
    feed.prepend(line);
    setTimeout(() => line.remove(), 4500);
    while (feed.children.length > 4) feed.lastChild?.remove();
  }

  hitSomeone(at: Vec3, damage: number, camera: THREE.Camera) {
    replay(this.part('aim'), 'hit');
    if (damage < 1 || !this.project(at, 2.2, camera)) return;
    const number = make('div', String(Math.round(damage)), 'number');
    number.style.left = `${(this.spot.x + 1) * 50}%`;
    number.style.top = `${(1 - this.spot.y) * 50}%`;
    number.style.fontSize = `${18 + Math.min(24, damage * 0.35)}px`;
    this.part('labels').append(number);
    setTimeout(() => number.remove(), 750);
  }

  gotHurt(from: Vec3 | null) {
    this.hurtGlow = 0.8;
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

  /** Names and distances above the guns that have dropped */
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
        tag.style.setProperty('--c', GUNS[d.gun].color);
        this.part('labels').append(tag);
        this.tags.set(d.id, tag);
      }
      const visible = this.project(view.model.position, 1.5, camera);
      tag.style.display = visible ? '' : 'none';
      if (!visible) continue;
      tag.textContent = `${GUNS[d.gun].name} ${Math.round(view.model.position.distanceTo(me.pos))} m`;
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
