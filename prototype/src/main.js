// The game screen. The rules live in packages/core. This file reads the controls, runs the match and draws it.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GUNS, Match, MIDDLE, RULES, SKILLS, TICK, safeChoice, lookDirection, shoulder } from '../../packages/core/src/index.ts';
import { ArenaView } from './arena-view.js';
import { buildWorld } from './world.js';
import { Fx } from './fx.js';
import { sound } from './sound.js';
import { FighterView } from './fighter-view.js';
import { CAST } from './skins.js';
import { barrelModel, gunModel, heartModel, roundBox, rocketModel } from './models.js';
const $ = (id) => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const colorOf = Object.fromEntries(CAST.map((c) => [c.id, c.color])), names = Object.fromEntries(CAST.map((c) => [c.id, c.name])), nameOf = (id) => (human && id === myId ? 'YOU' : names[id]);
let myId = 'finn', mySkin = 0, skill = 'normal', human = false, intro = 0;

/* ---------- picture ---------- */
const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, 0.1, 500), world = buildWorld(scene), arenaView = new ArenaView(scene), fx = new Fx(scene);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.35); composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass());
const best = Math.min(devicePixelRatio, 1.5), LEVELS = [[best, true], [Math.min(1, best), true], [Math.min(1, best), false], [0.72, false]]; let level = touch ? 2 : 0;
const size = () => { const [r] = LEVELS[level]; renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(r); composer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; }; addEventListener('resize', size); size();

const views = {}, rockets = new Map(), drops = new Map(), barrels = new Map(), hearts = new Map(), isMenu = () => state === 'menu' || state === 'pick';
const podium = new THREE.Group(); [['#ffcf1a', 0, 1.7], ['#dfe6ea', -1.6, 1.1], ['#d98a4b', 1.6, 0.7]].forEach(([c, x, h]) => { const m = new THREE.Mesh(roundBox(1.5, h, 1.5), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 })); m.position.set(x, h / 2, 0); m.castShadow = m.receiveShadow = true; podium.add(m); }); podium.visible = false; scene.add(podium);
let edging = 0, counted = 4, stage = null;
let match, me, state = 'menu', look = { yaw: 0, pitch: 0 }, rest = 0, slow = 0, slowTo = 1, endAt = 0, streak = 0, streakAge = 9, killer = null; const keys = {};
function setState(s) { state = s; document.body.dataset.state = s; }
function newMatch(playing) {
  human = playing; podium.visible = false; arenaView.edge.value = 99; arenaView.blink.value = 0; edging = 0; world.rockEdge(99); for (const m of [rockets, drops, barrels, hearts]) { for (const v of m.values()) { scene.remove(v.g); if (v.beam) scene.remove(v.beam); v.tag?.remove(); } m.clear(); } fx.clear(); arenaView.burn.fill(0);
  match = new Match({ seed: (Math.random() * 2 ** 32) >>> 0, players: CAST.map(({ id }) => ({ id, name: nameOf(id), isBot: !(playing && id === myId), skill: playing ? skill : 'normal' })) }); me = match.fighter(myId); rest = slow = endAt = streak = 0; killer = null; if (playing) look = { yaw: me.yaw, pitch: 0 };
  for (const c of CAST) { views[c.id]?.dispose(); const mine = playing && c.id === myId; views[c.id] = new FighterView(scene, c.id, c.name, c.color, c.skins[mine ? mySkin : (Math.random() * c.skins.length) | 0]); }
  for (const f of match.fighters) { const v = views[f.id]; v.snap(f.pos); v.spawned(); v.cheer = false; v.tag.visible = !(playing && f.id === myId); } arenaView.rebuild(match.arena);
}
function begin() { hideShow(); sound.start(); scrollTo(0, 0); newMatch(true); setState('play'); board(); $('feed').replaceChildren(); lock(); $('say').className = ''; intro = 3.2; counted = 4; }
// the website can open a match directly: ?fighter=moss&skin=3&bots=hard
const asked = new URLSearchParams(location.search), fromSite = asked.has('fighter');
const leave = () => { if (fromSite) { location.href = '/play'; return; } intro = 0; newMatch(false); setState('menu'); };

/* ---------- one tick of the match, and everything it causes on screen ---------- */
function tick() {
  for (const f of match.fighters) views[f.id].before(f); for (const r of match.rockets) rockets.get(r.id)?.prev.copy(r.pos); for (const d of match.drops) drops.get(d.id)?.prev.copy(d.pos);
  const events = match.step(state === 'play' ? { [myId]: controls() } : {}); keys.tapDash = false; for (const f of match.fighters) views[f.id].after(f); let rebuild = false; const playing = state === 'play';
  for (const e of events) {
    const mine = playing && e.by === myId, own = playing && (e.id === myId || e.target === myId);
    if (e.type === 'fired') { views[e.by].shot(); fx.muzzle(e.pos, e.dir, new THREE.Color(GUNS[e.gun].color).multiplyScalar(2.4)); if (mine) { sound.shoot(GUNS[e.gun].size); fx.shake = Math.max(fx.shake, 0.12 * GUNS[e.gun].size); punch = Math.max(punch, GUNS[e.gun].size); } }
    if (e.type === 'exploded') { arenaView.scorch(e.pos, e.radius); fx.boom(e, cam.position); rebuild = true; }
    if (e.type === 'bounced' && cam.position.distanceTo(e.pos) < 25) { sound.tone(300, 500, 0.06, 0.08); fx.land(e.pos, 0); }
    if (e.type === 'hit') { const v = views[e.target]; v.pos.copy(match.fighter(e.target).pos); v.blown(e.from, clamp(e.damage / 50, 0, 1.2)); if (own) { sound.hurt(); $('hurt').style.opacity = 0.8; if (e.by !== myId) pointAt(e.from); } else if (mine) { sound.hit(); restart($('cross'), 'hit'); number(match.fighter(e.target).pos, e.damage); } }
    if (e.type === 'knockout') knockout(e);
    if (e.type === 'jumped') { views[e.id].jump(); fx.land(match.fighter(e.id).pos, 0); if (own) sound.jump(); }
    if (e.type === 'landed') { const k = clamp((e.speed - 8) / 18, 0, 1); views[e.id].land(e.speed); fx.land(match.fighter(e.id).pos, k); if (own) { sound.land(k); fx.shake = Math.max(fx.shake, k * 0.45); dip = Math.max(dip, k); } }
    if (e.type === 'dashed' && own) sound.dash();
    if (e.type === 'spawned') { const f = match.fighter(e.id); views[e.id].snap(f.pos); views[e.id].spawned(); fx.land(f.pos, 0.8); if (own) { look = { yaw: f.yaw, pitch: 0 }; killer = null; } }
    if (e.type === 'gunDropped' && playing) say(`${GUNS[e.gun].name} incoming`, GUNS[e.gun].color, 1.5);
    if (e.type === 'gunTaken') { const c = new THREE.Color(GUNS[e.gun].color).multiplyScalar(2.4); for (let i = 0; i < 20; i++) fx.add(1, e.pos.x, e.pos.y, e.pos.z, rnd(-4, 4), rnd(2, 8), rnd(-4, 4), 0.17, c, 0.6, { grav: 12 }); if (mine) { say(GUNS[e.gun].name, GUNS[e.gun].color, 1.8, GUNS[e.gun].text); sound.pick(); } }
    if (e.type === 'healed') { for (let i = 0; i < 18; i++) fx.add(1, e.pos.x + rnd(-0.5, 0.5), e.pos.y + rnd(0, 1), e.pos.z + rnd(-0.5, 0.5), 0, rnd(2, 5), 0, 0.14, new THREE.Color(4, 0.5, 1.2), 0.7, { drag: 1 }); if (own) { sound.heal(); say('Patched up', '#ff5fa2', 1.1); } }
    if (e.type === 'edgeWarning') { edging = 1; arenaView.edge.value = e.radius; if (playing) { say('The edge is falling', '#ff5a2b', 2.4, 'Get to the middle'); sound.alarm(); } }
    if (e.type === 'edgeFell') { edging = 0; arenaView.blink.value = 0; fx.collapse(e.fallen, world.rockEdge(e.radius)); rebuild = true; }
    if (e.type === 'over') { if (playing) { slow = 1.5; slowTo = 0.2; endAt = 1.6; say(e.winner === myId ? 'You did it' : 'Match over', colorOf[e.winner], 3); } else setTimeout(() => isMenu() && match.over && newMatch(false), 1500); }
  }
  if (rebuild) arenaView.rebuild(match.arena);
}
function knockout(e) {
  const v = views[e.target], f = match.fighter(e.target); v.pos.copy(f.pos); v.root.position.copy(f.pos); if (!e.fell) { fx.scatter(v.parts(), f.vel, e.pos); for (let i = 0; i < 26; i++) fx.add(0, e.pos.x + rnd(-0.3, 0.3), e.pos.y + rnd(0.2, 1.7), e.pos.z + rnd(-0.3, 0.3), rnd(-7, 7), rnd(3, 12), rnd(-7, 7), rnd(0.08, 0.2), new THREE.Color(i % 3 ? v.skin.body : v.skin.dark), rnd(1, 2), { grav: 25, hard: 1 }); } else v.root.visible = false;
  if (state !== 'play') return; const line = document.createElement('div'), who = (id) => { const b = document.createElement('b'); b.textContent = nameOf(id); b.style.color = colorOf[id]; return b; }; if (e.by) line.append(who(e.by), e.fell ? ' knocked off ' : ' blew up ', who(e.target)); else line.append(who(e.target), e.fell ? ' fell off' : ' went boom'); $('feed').prepend(line); setTimeout(() => line.remove(), 4500); while ($('feed').children.length > 4) $('feed').lastChild.remove(); board();
  if (e.by === myId) { sound.kill(); streak = streakAge < 4 ? streak + 1 : 1; streakAge = 0; if (!match.over) { slow = 0.11; slowTo = 0.25; say(['', 'Boom', 'Double boom', 'Triple boom', 'Mega boom'][Math.min(4, streak)], colorOf[e.target], 1.3, `${nameOf(e.target)} is in pieces`); } }
  if (e.target === myId) { killer = e.by; streak = 0; if (!match.over) say(e.by ? `${nameOf(e.by)} got you` : 'Watch your step', '#ff5a2b', 2); }
}

/* ---------- things that fly and fall ---------- */
function syncThings(a, dt) {
  const seen = new Set();
  for (const r of match.rockets) { seen.add(r.id); let v = rockets.get(r.id); if (!v) { v = { g: rocketModel(r.gun), prev: V().copy(r.pos), t: 0, c: new THREE.Color(GUNS[r.gun].color).multiplyScalar(3) }; scene.add(v.g); rockets.set(r.id, v); } v.g.position.lerpVectors(v.prev, r.pos, a); v.g.lookAt(v.g.position.x - r.vel.x, v.g.position.y - r.vel.y, v.g.position.z - r.vel.z); if (r.gun === 'pinball') v.g.rotation.x += r.age * 9; else v.g.rotateZ(r.age * 12); v.t += dt; while (v.t > 0.02) { v.t -= 0.02; if (r.age > 0.05) fx.trail(v.g.position, v.c, GUNS[r.gun].size); } } for (const [id, v] of rockets) if (!seen.has(id)) { scene.remove(v.g); rockets.delete(id); }
  for (const d of match.drops) { seen.add(d.id); let v = drops.get(d.id); if (!v) drops.set(d.id, (v = dropView(d))); v.g.position.lerpVectors(v.prev, d.pos, a); if (d.landed && v.chute.visible) { v.chute.visible = false; fx.land(d.pos, 0.4); } v.gun.rotation.y += dt * 2; v.gun.position.y = d.landed ? Math.sin(performance.now() / 300) * 0.12 : 0; v.chute.rotation.z = Math.sin(performance.now() / 500) * 0.12; v.beam.position.set(d.pos.x, Math.min(d.pos.y, match.arena.top(d.pos.x, d.pos.z)) + 24, d.pos.z); v.beam.material.uniforms.k.value = d.landed ? 0.55 : 0.95; } for (const [id, v] of drops) if (!seen.has(id)) { scene.remove(v.g, v.beam); v.tag.remove(); drops.delete(id); }
  for (const h of match.hearts) { let v = hearts.get(h.id); if (!v) { v = { g: heartModel() }; scene.add(v.g); hearts.set(h.id, v); } v.g.visible = h.respawn === 0; v.g.position.set(h.pos.x, h.pos.y + 0.85 + Math.sin(performance.now() / 350 + h.id) * 0.1, h.pos.z); v.g.rotation.y += dt * 1.6; }
  for (const b of match.barrels) { let v = barrels.get(b.id); if (!v) { v = { g: barrelModel() }; scene.add(v.g); barrels.set(b.id, v); } v.g.visible = b.respawn === 0; v.g.position.copy(b.pos); v.g.scale.setScalar(b.fuse > 0 ? 1.2 : 1); }
}
function dropView(d) {
  const g = new THREE.Group(), c = GUNS[d.gun].color, gun = gunModel(d.gun), chute = new THREE.Group(); gun.scale.setScalar(1.4); g.add(gun, chute); const box = (w, h, dd, k, x, y, r = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), new THREE.MeshStandardMaterial({ color: k })); m.position.set(x, y, 0); m.rotation.z = r; m.castShadow = true; chute.add(m); };
  box(1.5, 0.4, 2.2, c, 0, 2.75); box(0.9, 0.38, 2, '#fff0d6', -1.1, 2.55, 0.35); box(0.9, 0.38, 2, '#fff0d6', 1.1, 2.55, -0.35); box(0.05, 2.1, 0.05, '#2a2230', -0.6, 1.4, 0.5); box(0.05, 2.1, 0.05, '#2a2230', 0.6, 1.4, -0.5);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 48, 4, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, k: { value: 1 } }, vertexShader: 'varying float h;void main(){h=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float h;uniform vec3 c;uniform float k;void main(){gl_FragColor=vec4(c*1.2,k*pow(1.-h,1.8)*.7);}' })); scene.add(g, beam);
  const tag = document.createElement('div'); tag.className = 'tag'; tag.style.setProperty('--c', c); tag.textContent = GUNS[d.gun].name; $('tags').append(tag); return { g, gun, chute, beam, tag, prev: V().copy(d.pos) };
}

/* ---------- words and numbers ---------- */
const restart = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }; let sayT = 0, punch = 0, dip = 0;
function say(t, c, s, sub = '') { $('say').firstElementChild.textContent = t; $('say').lastElementChild.textContent = sub; $('say').style.setProperty('--c', c); $('say').className = ''; restart($('say'), 'on'); sayT = s; }
function board() { const l = match.standings(); $('board').replaceChildren(...l.map((f) => { const r = document.createElement('div'), a = document.createElement('span'), b = document.createElement('b'); r.style.setProperty('--c', colorOf[f.id]); r.className = f === me ? 'me' : ''; a.textContent = f.name; b.textContent = f.score; r.append(a, b); return r; })); }
const spot = V(); function number(p, n) { if (n < 1) return; spot.set(p.x + rnd(-0.4, 0.4), p.y + 2.2, p.z).project(cam); if (spot.z > 1) return; const e = document.createElement('div'); e.className = 'num'; e.textContent = Math.round(n); e.style.left = (spot.x * 0.5 + 0.5) * 100 + '%'; e.style.top = (0.5 - spot.y * 0.5) * 100 + '%'; e.style.fontSize = 18 + Math.min(24, n * 0.35) + 'px'; $('tags').append(e); setTimeout(() => e.remove(), 750); }
let from = null, fromT = 0; const pointAt = (p) => { from = { ...p }; fromT = 1.1; };
function results() { endAt = 0; stagePodium(); setState('over'); document.exitPointerLock?.(); const l = match.standings(), won = l[0] === me; $('endTitle').textContent = won ? 'You win' : `${l[0].name} wins`; $('endList').replaceChildren(...l.map((f, n) => { const r = document.createElement('tr'); [n + 1, f.name, f.score, f.falls].forEach((v) => { const d = document.createElement('td'); d.textContent = v; r.append(d); }); r.className = f === me ? 'me' : ''; r.style.setProperty('--c', colorOf[f.id]); return r; })); $('again').focus(); }
/** The best three stand in the middle, facing whichever side has a clear view */
function stagePodium() {
  let y = 1; for (let x = -2; x <= 2; x++) y = Math.max(y, match.arena.top(MIDDLE + x, MIDDLE)); let way = 0, room = 0; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = match.arena.ray({ x: MIDDLE, y: y + 2.2, z: MIDDLE }, { x: Math.sin(a), y: 0.12, z: Math.cos(a) }, 9, 0.2); if (r > room + 0.5) { room = r; way = a; } }
  stage = { y, way, room: Math.min(8, room - 0.4) }; podium.position.set(MIDDLE, y, MIDDLE); podium.rotation.y = way; podium.visible = true; for (const r of rockets.values()) scene.remove(r.g); rockets.clear(); match.rockets.length = 0;
}
function celebrate(dt, t) {
  match.standings().forEach((f, i) => { const v = views[f.id]; v.root.visible = i < 3; if (i > 2) return; const x = [0, -1.6, 1.6][i], c = Math.cos(stage.way), s = Math.sin(stage.way), hop = i === 0 && !calm ? Math.abs(Math.sin(t * 5)) * 0.4 : 0; v.cheer = i === 0; v.tag.visible = false; v.snap({ x: MIDDLE + x * c, y: stage.y + [1.7, 1.1, 0.7][i] + hop, z: MIDDLE - x * s }); v.place(1); v.update({ ...f, vel: { x: 0, y: 0, z: 0 }, grounded: true, dashTime: 0, hp: 100, pitch: 0, yaw: stage.way + Math.PI }, dt, fx); });
  if (!calm && Math.random() < dt * 60) fx.confetti(MIDDLE, stage.y + 8, MIDDLE);
}
function countdown(dt) { intro -= dt; const n = Math.ceil(intro - 0.2); if (n < counted) { counted = n; if (n > 0) { say(String(n), '#fff0d6', 1); sound.beep(); } else { say('Go', '#ffd21f', 1.1, `First to ${RULES.goal} wins`); sound.go(); } } }
let beeped = 0, icon = '';
function hud(dt) {
  sayT -= dt; if (sayT <= 0) $('say').className = ''; streakAge += dt; const g = GUNS[me.gun], hp = Math.max(0, Math.ceil(me.hp)); $('hurt').style.opacity = Math.max(hp && hp < 30 ? 0.35 + Math.sin(performance.now() / 160) * 0.12 : 0, $('hurt').style.opacity - dt * 1.6);
  $('hp').style.width = hp + '%'; $('hpslow').style.width = hp + '%'; $('hpn').textContent = hp; $('gun').textContent = g.name; $('gun').style.color = g.color; $('ammo').textContent = me.ammo === Infinity ? 'No limit' : `${me.ammo} left`; $('dash').style.width = 100 - (me.dashCool / 1.4) * 100 + '%'; $('cool').style.transform = `scaleX(${clamp(me.cool / g.rate, 0, 1)})`; if (icon !== me.gun) { icon = me.gun; const x = $('icon').getContext('2d'); x.clearRect(0, 0, 84, 52); x.drawImage(pictures[icon], 0, 0); }
  const t = Math.ceil(match.timeLeft); $('clock').textContent = `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`; $('clock').className = t <= 10 ? 'px late' : 'px'; if (t <= 10 && t !== beeped && !match.over) { beeped = t; sound.beep(); }
  $('back').textContent = me.respawn > 0 && !match.over ? `Back in ${Math.ceil(me.respawn)}` : ''; $('cross').style.visibility = me.respawn > 0 ? 'hidden' : '';
  fromT -= dt; if (from && fromT > 0) { const a = Math.atan2(from.x - me.pos.x, -(from.z - me.pos.z)) + look.yaw; $('from').style.opacity = fromT; $('from').style.transform = `rotate(${a}rad)`; } else $('from').style.opacity = 0;
  for (const [id, v] of drops) { const d = match.drops.find((o) => o.id === id); if (!d) continue; spot.copy(v.g.position); spot.y += 1.5; const m = spot.distanceTo(me.pos); spot.project(cam); const on = spot.z < 1 && Math.abs(spot.x) < 0.95 && Math.abs(spot.y) < 0.9; v.tag.style.display = on ? '' : 'none'; if (on) v.tag.style.transform = `translate(-50%,-100%) translate(${(spot.x * 0.5 + 0.5) * innerWidth}px,${(0.5 - spot.y * 0.5) * innerHeight}px)`; v.tag.dataset.m = Math.round(m) + ' m'; }
}

/* ---------- controls ---------- */
let locked = false, mouse = null, speed = 1; const lock = () => { if (touch) return; try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* aiming still works without it */ } }, turn = (dx, dy) => { look.yaw -= dx * speed; look.pitch = clamp(look.pitch - dy * speed, -1.25, 1.1); };
document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; if (was && !locked && state === 'play') setState('pause'); });
document.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => { scrollTo(0, 0); setState('pick'); stand.visible = true; showSkins(); $('fight').focus(); })); $('fight').onclick = $('again').onclick = begin; $('pickback').onclick = () => { hideShow(); setState('menu'); };
for (const r of document.querySelectorAll('[name=skill]')) r.onchange = () => (skill = r.value);
// choosing a fighter and a skin, with the real model turning on a stand high above the arena
let shown = null; const stand = new THREE.Group(), SHOW = { x: MIDDLE, y: 90, z: MIDDLE }; for (const [w, h, y, c] of [[3.2, 0.5, -0.25, '#46384f'], [2.6, 0.3, 0.1, '#ffcf1a']]) { const m = new THREE.Mesh(roundBox(w, h, w), new THREE.MeshStandardMaterial({ color: c })); m.position.y = y; stand.add(m); } stand.position.set(SHOW.x, SHOW.y - 0.25, SHOW.z); stand.visible = false; scene.add(stand);
const card = (group, picture, text, color, on, change) => { const l = document.createElement('label'), r = document.createElement('input'), p = document.createElement('canvas'), t = document.createElement('span'); l.style.setProperty('--c', color); r.type = 'radio'; r.name = group; r.checked = on; r.onchange = change; p.dataset.face = picture; t.textContent = text; l.append(r, p, t); return l; };
function showSkins() { const c = CAST.find((q) => q.id === myId); $('skins').replaceChildren(...c.skins.map((k, i) => card('skin', `${c.id}-${i}`, k.name, k.body, i === mySkin, () => { mySkin = i; showFighter(); }))); drawPictures($('skins')); showFighter(); }
function showFighter() { const c = CAST.find((q) => q.id === myId); shown?.dispose(); shown = new FighterView(scene, c.id, c.name, c.color, c.skins[mySkin]); shown.tag.visible = false; shown.snap({ x: SHOW.x, y: SHOW.y, z: SHOW.z }); shown.spawned(); shown.cheerFor = 1.1; shown.age = 0; }
function hideShow() { shown?.dispose(); shown = null; stand.visible = false; }
for (const c of CAST) $('cast').append(card('cast', `${c.id}-0`, c.name, c.color, c.id === myId, () => { myId = c.id; mySkin = 0; showSkins(); }));
 $('resume').onclick = () => { setState('play'); lock(); }; for (const id of ['quit', 'home']) $(id).onclick = leave; $('speed').oninput = (e) => (speed = +e.target.value);
const mute = () => { sound.set(!sound.on); document.querySelectorAll('[data-mute]').forEach((b) => (b.textContent = sound.on ? 'Sound: on' : 'Sound: off')); }; document.querySelectorAll('[data-mute]').forEach((b) => (b.onclick = mute));
addEventListener('mousemove', (e) => { if (state !== 'play' || touch) return; turn(clamp(e.movementX, -200, 200) * 0.0023, clamp(e.movementY, -200, 200) * 0.0021); mouse = locked ? null : e.clientX / innerWidth; });
canvas.addEventListener('mousedown', (e) => { if (state === 'play' && sound.c?.state === 'suspended') sound.c.resume(); if (state !== 'play' || touch) return; if (!locked) lock(); if (e.button === 0) keys.fire = true; }); addEventListener('mouseup', () => (keys.fire = false)); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
addEventListener('keydown', (e) => { if (state !== 'play' || e.ctrlKey || e.metaKey) return; if (e.code === 'KeyM' && !e.repeat) mute(); if (/^Shift/.test(e.code) && !e.repeat) keys.tapDash = true; keys[e.code] = true; if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); if (e.code === 'Escape' && !locked) setState('pause'); }); addEventListener('keyup', (e) => (keys[e.code] = false));
const stick = { x: 0, y: 0, id: null, sx: 0, sy: 0 }, eye = { id: null, x: 0, y: 0 };
const pd = (e) => { if (state !== 'play' || e.pointerType === 'mouse') return; e.preventDefault(); if (e.target.dataset.key) { keys[e.target.dataset.key] = true; if (e.target.dataset.key === 'ShiftLeft') keys.tapDash = true; e.target.setPointerCapture(e.pointerId); if (e.target.dataset.key === 'fire') Object.assign(eye, { id: e.pointerId, x: e.clientX, y: e.clientY }); return; } if (e.clientX < innerWidth * 0.45 && stick.id === null) Object.assign(stick, { id: e.pointerId, sx: e.clientX, sy: e.clientY }); else Object.assign(eye, { id: e.pointerId, x: e.clientX, y: e.clientY }); };
const pm = (e) => { if (e.pointerId === stick.id) { stick.x = clamp((e.clientX - stick.sx) / 46, -1, 1); stick.y = clamp((e.clientY - stick.sy) / 46, -1, 1); $('nub').style.transform = `translate(${stick.x * 32}px,${stick.y * 32}px)`; } if (e.pointerId === eye.id) { turn((e.clientX - eye.x) * 0.0062, (e.clientY - eye.y) * 0.005); eye.x = e.clientX; eye.y = e.clientY; } };
const pu = (e) => { if (e.target.dataset?.key) keys[e.target.dataset.key] = false; if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('nub').style.transform = ''; } if (e.pointerId === eye.id) eye.id = null; };
for (const el of [canvas, $('pad')]) el.addEventListener('pointerdown', pd); addEventListener('pointermove', pm); addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
const controls = () => ({ forward: clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, -1, 1), right: clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stick.x, -1, 1), yaw: look.yaw, pitch: look.pitch, jump: !!keys.Space, dash: !!keys.tapDash, fire: !!keys.fire });
function keyTurn(dt) { const t = (keys.ArrowRight || keys.KeyE ? 1 : 0) - (keys.ArrowLeft || keys.KeyQ ? 1 : 0) + (mouse === null ? 0 : mouse > 0.88 ? 1 : mouse < 0.12 ? -1 : 0); if (t) look.yaw -= t * dt * 2.4; }

/* ---------- camera ---------- */
let camDist = 4.6, spin = 0.6, fov = 68, roll = 0; const HOME = V(MIDDLE, 3, MIDDLE), at = V();
function camera(dt) {
  if (state === 'over') { const s = Math.sin(performance.now() / 2600) * (calm ? 0 : 0.22), a = stage.way + s, wide = innerWidth / innerHeight > 1, d = stage.room; cam.fov = wide ? 46 : 66; cam.position.set(MIDDLE + Math.sin(a) * d, stage.y + 3, MIDDLE + Math.cos(a) * d); cam.lookAt(MIDDLE, stage.y + (wide ? 1.9 : 0.4), MIDDLE); if (wide) cam.translateX(-1.9); }
  else if (state === 'pick') { const wide = innerWidth / innerHeight > 1; cam.fov = wide ? 34 : 44; cam.position.set(SHOW.x, SHOW.y + (wide ? 1.9 : 1.5), SHOW.z + (wide ? 6.2 : 8.5)); cam.lookAt(SHOW.x, SHOW.y + (wide ? 1.15 : -1.1), SHOW.z); if (wide) cam.translateX(-1.55); }
  else if (isMenu()) { spin += dt * (calm ? 0 : 0.07); const wide = innerWidth / innerHeight > 1, d = wide ? 37 : 50; cam.fov = 50; cam.position.set(MIDDLE + Math.cos(spin) * d, 17 + Math.sin(spin * 2) * 2, MIDDLE + Math.sin(spin) * d); cam.lookAt(HOME); if (wide) cam.translateX(-8); }
  else {
    const v = views[myId]; if (me.respawn > 0) { const k = killer && match.fighter(killer); if (k && k.respawn === 0) { const want = Math.atan2(-(k.pos.x - at.x), -(k.pos.z - at.z)), d = ((want - look.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; look.yaw += d * Math.min(1, dt * 3); } } else { const s = shoulder({ ...me, pos: v.root.position, yaw: look.yaw }, match.arena); at.set(s.x, s.y - dip * 0.35, s.z); }
    dip *= Math.exp(-7 * dt); punch *= Math.exp(-13 * dt); const f = lookDirection(look.yaw, look.pitch), back = { x: -f.x, y: -f.y, z: -f.z }, want = Math.min(4.7, Math.max(0.7, match.arena.ray(at, back, 5.1, 0.1) - 0.35)); camDist = want < camDist ? want : camDist + (want - camDist) * Math.min(1, dt * 6); cam.position.copy(at).addScaledVector(V(back.x, back.y, back.z), camDist + punch * 0.18); cam.lookAt(at.x + f.x * 30, at.y + f.y * 30, at.z + f.z * 30);
    const run = Math.hypot(me.vel.x, me.vel.z), side = me.vel.x * Math.cos(look.yaw) - me.vel.z * Math.sin(look.yaw); fov += (68 + (me.dashTime > 0 ? 12 : Math.min(5, run * 0.4)) - fov) * Math.min(1, dt * 9); cam.fov = fov; roll += (-side * 0.0016 - roll) * Math.min(1, dt * 6); if (!calm) cam.rotateZ(roll); v.root.visible = me.respawn === 0 && camDist > 1.3;
    if (intro > 0 && !calm) { const k = clamp(1 - intro / 3, 0, 1), e = k * k * (3 - 2 * k), p = cam.position.clone(), q = cam.quaternion.clone(), a = Math.atan2(p.x - MIDDLE, p.z - MIDDLE) + 1.1; cam.position.set(MIDDLE + Math.sin(a) * 40, 30, MIDDLE + Math.cos(a) * 40); cam.lookAt(HOME); cam.position.lerp(p, e); cam.quaternion.slerp(q, e); }
  }
  if (!calm && fx.shake > 0.004) { const s = fx.shake, t = performance.now() / 1000; cam.position.x += Math.sin(t * 61) * s * 0.22; cam.position.y += Math.sin(t * 73 + 1) * s * 0.22; cam.rotateZ(Math.sin(t * 53 + 2) * s * 0.025); } cam.updateProjectionMatrix();
}

/* ---------- pixel pictures of the guns, made from the real models ---------- */
const pictures = {};
function portraits() {
  const s = new THREE.Scene(), l = new THREE.DirectionalLight('#fff', 3); l.position.set(-2, 4, 3); s.add(new THREE.HemisphereLight('#fff', '#c98a6a', 2.6), l);
  const shoot = (object, w, h, from, to, fov) => {
    const t = new THREE.WebGLRenderTarget(w, h), c = new THREE.PerspectiveCamera(fov, w / h, 0.1, 20), buf = new Uint8Array(w * h * 4), el = document.createElement('canvas'), x = el.getContext('2d'); c.position.set(...from); c.lookAt(...to); s.add(object); renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, c); renderer.readRenderTargetPixels(t, 0, 0, w, h, buf); renderer.setRenderTarget(null); s.remove(object); t.dispose(); el.width = w; el.height = h;
    const im = x.createImageData(w, h), on = (X, Y) => X >= 0 && Y >= 0 && X < w && Y < h && buf[(Y * w + X) * 4 + 3] > 90;
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const Y = h - 1 - y, p = (Y * w + i) * 4, q = (y * w + i) * 4, o = on(i, Y), edge = !o && (on(i + 1, Y) || on(i - 1, Y) || on(i, Y + 1) || on(i, Y - 1)); for (let k = 0; k < 3; k++) im.data[q + k] = o ? Math.min(255, Math.round((255 * (buf[p + k] / 255) ** (1 / 2)) / 32) * 32) : [22, 18, 15][k]; im.data[q + 3] = o || edge ? 255 : 0; } x.putImageData(im, 0, 0); return el;
  };
  for (const id in GUNS) { const g = gunModel(id); g.rotation.set(0.12, 1.1, 0); pictures[id] = shoot(g, 84, 52, [0, 0.7, 4.1], [0, 0.04, 0], 24); }
  for (const c of CAST) c.skins.forEach((k, n) => { const v = new FighterView(new THREE.Scene(), c.id, c.name, c.color, k); v.tag.visible = false; for (let i = 0; i < 6; i++) v.update({ gun: 'boomer', vel: { x: 0, y: 0, z: 0 }, yaw: Math.PI + 0.4, pitch: 0, grounded: true, dashTime: 0, hp: 100 }, 0.05, fx); pictures[`${c.id}-${n}`] = shoot(v.root, 64, 64, [0, 1.85, 5.2], [0, 1.72, 0], 21); v.dispose(); });
  drawPictures(document);
}
function drawPictures(where) { for (const el of where.querySelectorAll('canvas[data-gun],canvas[data-face]')) { const p = pictures[el.dataset.gun ?? el.dataset.face]; el.width = p.width; el.height = p.height; el.getContext('2d').drawImage(p, 0, 0); } }

/* ---------- every frame ---------- */
let last = 0, avg = 16, seen = 0, steps = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = Math.min(100, t - last); last = t; sound.music(state === 'play' && !document.hidden, match.timeLeft < 30); if (state === 'pause' || document.hidden || (isMenu() && scrollY > innerHeight)) return;
  avg += (raw - avg) * 0.04; if (++seen > 100 && avg > 23 && level < 3) { level++; size(); seen = 0; } const real = raw / 1000; slow = Math.max(0, slow - real); const dt = real * (slow > 0 ? slowTo : 1);
  if (edging) arenaView.blink.value = 0.35 + 0.35 * Math.sin(t / 95); if (state === 'play' && intro > 0) { countdown(real); if (intro <= 0.2) intro = 0; } if (state === 'play') keyTurn(real); if (!(intro > 0) && state !== 'over') rest += dt; let n = 0; while (rest >= TICK && n++ < 7) { rest -= TICK; tick(); } if (n >= 7) rest = 0; const a = rest / TICK;
  if (shown) { const run = Math.floor(shown.age / 3) % 2; shown.cheerFor -= real; shown.cheer = shown.cheerFor > 0; const yaw = Math.PI + 0.35 + (calm ? 0 : (shown.age += real) / 1.5); shown.place(1); shown.update({ gun: 'boomer', vel: { x: run && !shown.cheer ? -Math.sin(yaw) * 7 : 0, y: 0, z: run && !shown.cheer ? -Math.cos(yaw) * 7 : 0 }, yaw, pitch: 0, grounded: true, dashTime: 0, hp: 100 }, real, { dust() {}, jet() {} }); }
  if (state === 'over') celebrate(real, t / 1000); else for (const f of match.fighters) { const v = views[f.id]; v.pos.copy(f.pos); if (f.respawn > 0) continue; v.place(a); v.update(f === me && state === 'play' ? { ...f, yaw: look.yaw, pitch: look.pitch } : f, dt, fx); } if (state === 'play' && views[myId].step !== steps) { steps = views[myId].step; sound.step(); }
  syncThings(a, dt); fx.update(dt, cam.position, match.arena); world.update(t / 1000, dt); camera(real); if (state === 'play') { hud(real); if (endAt && (endAt -= real) <= 0) results(); }
  if (LEVELS[level][1]) composer.render(); else renderer.render(scene, cam);
}
portraits(); newMatch(false); setState('menu'); document.fonts?.ready.then(() => Object.values(views).forEach((v) => (v.tagHp = -1))); requestAnimationFrame(frame);
if (fromSite) { const c = safeChoice(asked.get('fighter'), asked.get('skin')); myId = c.fighter; mySkin = c.skin; if (asked.get('bots') in SKILLS) skill = asked.get('bots'); begin(); }
window.__game = { pictures, get match() { return match; }, get me() { return me; }, get state() { return state; }, get look() { return look; }, views, keys, cam, fx, stats: () => ({ avg: +avg.toFixed(1), level, faces: arenaView.faces }) };
