import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Arena, ARENAS, cleanArena, HEIGHT, MIDDLE, pickArena, planOf, DROP_GUNS, GUNS, POWERS, POWER_IDS, isPower, Match, NO_INPUT, RULES, SIZE, TICK, safeChoice, titleFor, type Fighter, type GameEvent, type GunId, type Input } from '../src/index.ts';

/** Two people on an empty floor, a and b, looking at each other. */
function duel(gap = 12) {
  const m = new Match({ seed: 7, players: [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }] });
  m.arena.blocks.fill(0, SIZE * SIZE); m.barrels = [];
  const [a, b] = m.fighters;
  place(a, 13, 44.5, -Math.PI / 2); place(b, 13 + gap, 44.5, Math.PI / 2);
  return { m, a, b };
}
function place(f: Fighter, x: number, z: number, yaw = 0, y = 1.001) { f.pos = { x, y, z }; f.vel = { x: 0, y: 0, z: 0 }; f.yaw = yaw; f.pitch = 0; f.safe = 0; f.grounded = true; }
/** Runs the match, holding the same buttons, and collects everything that happened. */
function run(m: Match, seconds: number, hold: Record<string, Partial<Input>> = {}) {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / TICK); i++) { const inputs: Record<string, Input> = {}; for (const id in hold) { const f = m.fighter(id)!; inputs[id] = { ...NO_INPUT, yaw: f.yaw, pitch: f.pitch, ...hold[id] }; } events.push(...m.step(inputs)); }
  return events;
}
const only = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

test('the same seed gives exactly the same match', () => {
  const play = () => { const m = new Match({ seed: 99, players: ['a', 'b', 'c'].map((id) => ({ id, name: id, isBot: true })) }); run(m, 20); return JSON.stringify([m.fighters, m.rockets, m.drops, [...m.arena.blocks]]); };
  assert.equal(play(), play());
});
test('both sides of the arena are the same', () => {
  const a = new Arena(); let different = 0;
  for (let y = 1; y < 18; y++) for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (a.solid(x, y, z) !== a.solid(SIZE - 1 - x, y, SIZE - 1 - z)) different++;
  assert.equal(different, 0);
});

for (const id of Object.keys(GUNS) as GunId[]) test(`${id}: hits a target straight ahead`, () => {
  const { m, a, b } = duel(id === 'sunburn' ? 14 : 9); m.giveGun(a, id); b.hp = 1000;
  const e = run(m, 0.05, { a: { fire: true } }); e.push(...run(m, 3.4));
  const damage = only(e, 'hit').filter((h) => h.target === 'b').reduce((s, h) => s + h.damage, 0);
  assert.ok(damage > GUNS[id].damage * 0.4, `did ${damage}`);
});
test('trident fires three rockets with one pull', () => { const { m, a } = duel(); m.giveGun(a, 'trident'); run(m, TICK, { a: { fire: true } }); assert.equal(m.rockets.length, 3); assert.equal(a.ammo, 5); });
test('hound turns towards a target the player did not aim at', () => {
  const shoot = (gun: GunId) => { const { m, a, b } = duel(14); m.giveGun(a, gun); b.pos.z = 40; b.hp = 1000; run(m, TICK, { a: { fire: true } }); run(m, 2.5); return b.hp; };
  assert.equal(shoot('boomer'), 1000); assert.ok(shoot('hound') < 1000);
});
test('pinball bounces before it explodes', () => { const { m, a } = duel(30); m.giveGun(a, 'pinball'); a.pitch = -1.1; const e = [...run(m, TICK, { a: { fire: true } }), ...run(m, 3.5)]; assert.ok(only(e, 'bounced').length >= 2); assert.equal(only(e, 'exploded').length, 1); });
test('an empty gun turns back into the Boomer', () => { const { m, a } = duel(30); m.giveGun(a, 'sunburn'); run(m, TICK, { a: { fire: true } }); assert.equal(a.gun, 'boomer'); assert.equal(a.ammo, Infinity); });
test('holding fire respects the time between shots', () => { const { m } = duel(30); const e = run(m, 3, { a: { fire: true, pitch: 1 } }); assert.equal(only(e, 'fired').length, Math.ceil(3 / GUNS.boomer.rate)); });

test('an explosion hurts less farther away', () => { const hit = (far: number) => { const { m, b } = duel(); m.explode({ x: b.pos.x + far, y: 1.8, z: b.pos.z }, 2.3, 46, 'a'); return 100 - b.hp; }; assert.ok(hit(0) > hit(1.5)); assert.ok(hit(1.5) > hit(3)); assert.equal(hit(8), 0); });
test('your own rocket hurts you less', () => { const hit = (by: string) => { const { m, b } = duel(); m.explode({ ...b.pos }, 2.3, 46, by); return 100 - b.hp; }; assert.ok(Math.abs(hit('b') - hit('a') * RULES.selfDamage) < 0.001); });
test('nobody is hurt just after coming back', () => { const { m, b } = duel(); b.safe = 1; m.explode({ ...b.pos }, 2.3, 46, 'a'); assert.equal(b.hp, 100); });
test('explosions break walls but never the floor', () => { const m = new Match({ seed: 1, players: [] }), at = { x: 24, y: 2, z: 24 }, floor = m.arena.blocks.slice(0, SIZE * SIZE); assert.ok(m.arena.solid(23, 2, 23)); m.explode(at, 3, 1, null); assert.ok(!m.arena.solid(23, 2, 23)); assert.deepEqual(m.arena.blocks.slice(0, SIZE * SIZE), floor); });
test('blocks fall when nothing holds them up', () => { const { m } = duel(); for (let y = 1; y < 6; y++) m.arena.blocks[Arena.index(30, y, 30)] = 3; m.arena.blocks[Arena.index(31, 5, 30)] = 3; m.explode({ x: 30.5, y: 1.5, z: 30.5 }, 1, 1, null); assert.ok(!m.arena.solid(30, 5, 30) && !m.arena.solid(31, 5, 30)); });
test('nothing in a new arena is floating', () => assert.equal(new Arena().dropLoose().length, 0));
test('one barrel sets off the next', () => { const m = new Match({ seed: 1, players: [] }); m.barrels = m.barrels.slice(0, 2); m.barrels[1].pos = { x: m.barrels[0].pos.x + 3, y: 1, z: m.barrels[0].pos.z }; m.barrels[0].pos.y = 1; m.explode({ ...m.barrels[0].pos, x: m.barrels[0].pos.x - 2.5 }, 2, 1, 'a'); const e = run(m, 0.6); assert.equal(only(e, 'exploded').length, 2); assert.ok(only(e, 'exploded').every((x) => x.by === 'a')); });

test('a knockout gives one point, and the loser comes back with full health', () => { const { m, a, b } = duel(); m.explode({ ...b.pos }, 2.3, 500, 'a'); assert.deepEqual([a.score, b.score, b.falls], [1, 0, 1]); assert.ok(b.respawn > 0); run(m, RULES.respawnTime + 0.1); assert.equal(b.respawn, 0); assert.equal(b.hp, 100); });
test('falling off costs a point, but never goes below zero', () => { const { m, a } = duel(); a.score = 2; for (const left of [1, 0, 0]) { a.respawn = 0; a.pos = { x: -5, y: -13.9, z: 20 }; a.vel.y = -20; run(m, 0.1); assert.equal(a.score, left); } });
test('pushing someone off counts as your knockout, for a few seconds', () => { const fall = (wait: number) => { const { m, a, b } = duel(); b.hp = 1000; m.explode({ ...b.pos }, 2.3, 1, 'a'); run(m, wait); b.pos = { x: -5, y: -13.9, z: 20 }; b.vel.y = -20; run(m, 0.1); return a.score; }; assert.equal(fall(1), 1); assert.equal(fall(RULES.creditTime + 1), 0); });
test('ten knockouts end the match, and later ones do not count', () => { const { m, a, b } = duel(); a.score = 9; m.explode({ ...b.pos }, 2.3, 500, 'a'); assert.ok(m.over); b.respawn = 0; b.hp = 1; b.safe = 0; m.explode({ ...b.pos }, 2.3, 500, 'a'); assert.equal(a.score, 10); });
test('the match ends when time runs out, and the best score wins', () => { const { m, b } = duel(30); b.score = 3; m.timeLeft = 0.1; const over = only(run(m, 0.5), 'over'); assert.equal(over.length, 1); assert.equal(over[0].winner, 'b'); });

test('guns keep dropping in different places on the ground, six at most', () => { const m = new Match({ seed: 5, players: [] }); const e = run(m, 60); const drops = only(e, 'gunDropped'); assert.ok(drops.length >= 7); assert.ok(m.drops.filter((d) => !isPower(d.item)).length <= RULES.maxDrops); for (const d of drops) { assert.ok(DROP_GUNS.includes(d.gun)); assert.ok(m.arena.top(d.pos.x, d.pos.z) > 0); } assert.equal(new Set(drops.map((d) => d.pos.x.toFixed(2))).size, drops.length); });
test('walking into a gun picks it up', () => { const { m, a } = duel(); const d = m.dropGun('hound', { x: 14, z: 44.5 }); d.pos.y = 3; run(m, 0.5, { a: { forward: 1 } }); assert.equal(a.gun, 'hound'); assert.ok(!m.drops.includes(d)); });

test('power-ups fall too, two at most, and never the same one twice in a row', () => {
  const m = new Match({ seed: 5, players: [] }); let most = 0; const powers: string[] = [];
  for (let i = 0; i < 90 / TICK; i++) { for (const e of m.step()) if (e.type === 'powerDropped') powers.push(e.power); most = Math.max(most, m.drops.filter((d) => isPower(d.item)).length); }
  assert.ok(powers.length >= 4); assert.equal(most, RULES.maxPowers); powers.forEach((p, i) => assert.notEqual(p, powers[i - 1]));
});
for (const id of POWER_IDS) test(`walking into the ${id} gives all of it`, () => { const { m, a } = duel(); m.dropPower(id, { x: 14, z: 44.5 }).pos.y = 3; const e = only(run(m, 0.5, { a: { forward: 1 } }), 'powerTaken'); assert.deepEqual(e.map((x) => [x.power, x.by]), [[id, 'a']]); assert.ok(a.powers[id] > POWERS[id].full * 0.9); });
test('a shield takes 60 damage, and the rest comes through', () => {
  const { m, b } = duel(); m.givePower(b, 'shield'); const hit = (damage: number) => { b.pos = { x: 25, y: 1.001, z: 44.5 }; m.explode({ x: 25, y: 1.8, z: 44.5 }, 2.3, damage, 'a'); };
  hit(40); assert.deepEqual([b.hp, b.powers.shield], [100, 20]); hit(50); assert.deepEqual([b.hp, b.powers.shield], [70, 0]);
  const e = run(m, TICK); assert.equal(only(e, 'powerEnded').length, 0);
});
test('a shielded fighter is still pushed, and the push still counts', () => { const { m, a, b } = duel(); m.givePower(b, 'shield'); m.explode({ x: 24, y: 1.5, z: 44.5 }, 2.3, 20, 'a'); assert.ok(b.vel.x > 3); b.pos = { x: -5, y: -13.9, z: 20 }; b.vel.y = -20; run(m, 0.1); assert.equal(a.score, 1); });
test('the jetpack flies while jump is held, for three seconds, and not above the arena', () => {
  const { m, a } = duel(30); m.givePower(a, 'jetpack'); run(m, 2); assert.equal(a.powers.jetpack, 3); // waiting costs nothing
  let top = 0, burned = 0, ended = 0; for (let i = 0; i < 8 / TICK; i++) { ended += only(run(m, TICK, { a: { jump: true } }), 'powerEnded').length; top = Math.max(top, a.pos.y); if (a.flying) burned += TICK; }
  assert.ok(top > 12 && top < 21, `flew to ${top}`); assert.ok(Math.abs(burned - 3) < 0.05, `burned ${burned}`); assert.equal(ended, 1); assert.equal(a.flying, false);
});
test('double damage hurts twice as much, and stops after eight seconds', () => {
  const shoot = (power: boolean, wait = 0) => { const { m, a, b } = duel(9); if (power) m.givePower(a, 'double'); run(m, wait); b.hp = 1000; run(m, TICK, { a: { fire: true } }); run(m, 1); return 1000 - b.hp; };
  assert.ok(Math.abs(shoot(true) - shoot(false) * 2) < 0.001); assert.ok(shoot(true, 7) > shoot(false) * 1.9); assert.equal(shoot(true, 8.1), shoot(false));
});
test('a magnet pulls close things, but does not swap a good gun', () => {
  const pull = (gun: GunId, far: number, item: 'hornet' | 'shield') => { const { m, a } = duel(30); m.giveGun(a, gun); m.givePower(a, 'magnet'); const at = { x: 13 + far, z: 44.5 }, d = item === 'shield' ? m.dropPower(item, at) : m.dropGun(item, at); d.pos.y = 2; run(m, 2); return !m.drops.includes(d); };
  assert.equal(pull('boomer', 10, 'hornet'), true); assert.equal(pull('boomer', 20, 'hornet'), false); assert.equal(pull('trident', 10, 'hornet'), false); assert.equal(pull('trident', 10, 'shield'), true);
});
test('a knockout takes all power-ups away', () => { const { m, b } = duel(); for (const id of POWER_IDS) m.givePower(b, id); m.explode({ ...b.pos }, 2.3, 500, 'a'); assert.deepEqual(Object.values(b.powers), [0, 0, 0, 0]); });
test('bots use power-ups', () => {
  const taken = new Set<string>(); let flew = 0;
  for (let seed = 1; seed < 4; seed++) { const m = new Match({ seed, players: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, isBot: true })) }); for (let i = 0; i < 180 / TICK; i++) { for (const e of m.step()) if (e.type === 'powerTaken') taken.add(e.power); if (m.fighters.some((f) => f.flying)) flew++; } }
  assert.equal(taken.size, POWER_IDS.length); assert.ok(flew > 60);
});

test('running is the same speed in every direction', () => { for (const [forward, right] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) { const { m, a } = duel(30); place(a, 28, 28); run(m, 0.6, { a: { forward, right } }); assert.ok(Math.abs(Math.hypot(a.vel.x, a.vel.z) - 8.6) < 0.01); } });
test('standing still and running stay on the ground in every tick', () => { for (const forward of [0, 1]) { const { m, a } = duel(30); run(m, 0.1); for (let i = 0; i < 60; i++) { run(m, TICK, { a: { forward } }); assert.ok(a.grounded); } } });
test('a jump clears two blocks but not three', () => { const { m, a } = duel(); let top = 0; run(m, TICK, { a: { jump: true } }); for (let i = 0; i < 60; i++) { run(m, TICK); top = Math.max(top, a.pos.y - 1); } assert.ok(top > 2 && top < 3, `jumped ${top}`); });
test('nobody can be pushed through a wall', () => { const { m, a } = duel(); for (let y = 1; y < 8; y++) for (let z = 0; z < SIZE; z++) m.arena.blocks[Arena.index(18, y, z)] = 3; a.vel = { x: 90, y: 0, z: 0 }; run(m, 0.5); assert.ok(a.pos.x < 18); });
test('dashing has a waiting time', () => { const { m } = duel(30); assert.equal(only(run(m, 1.2, { a: { forward: 1, dash: true } }), 'dashed').length, 1); });

test('a heart heals, never above full health, and comes back later', () => {
  const { m, a } = duel(); const h = m.hearts[0]; h.pos = { x: 15, y: 1, z: 44.5 }; place(a, 15, 44.5); a.hp = 30; const e = run(m, 0.1); assert.equal(a.hp, 80); assert.equal(only(e, 'healed').length, 1);
  assert.ok(h.respawn > 0); run(m, RULES.heartWait + 0.1); assert.equal(a.hp, 100); h.respawn = 0; run(m, 0.2); assert.equal(h.respawn, 0, 'a healthy fighter does not waste it');
});
test('the edge warns first, then falls, and the middle always stays', () => {
  const m = new Match({ seed: 3, players: [] }); m.timeLeft = RULES.edgeTime + 0.05; const e = run(m, RULES.edgeWarning - 0.5); assert.deepEqual(only(e, 'edgeWarning').map((w) => w.radius), [23]); assert.ok(m.arena.top(3.5, 28) > 0);
  run(m, 1); assert.equal(m.arena.top(3.5, 28), -99); assert.ok(m.arena.top(8, 28) > 0); run(m, 40); assert.ok(m.arena.top(18, 28) > 0); assert.equal(m.arena.top(15, 28), -99); assert.equal(m.arena.dropLoose().length, 0);
});
test('the edge also starts to fall when somebody is close to winning', () => { const { m, a } = duel(); a.score = RULES.goal - RULES.edgeGoal; assert.equal(only(run(m, 0.1), 'edgeWarning').length, 1); });
test('nobody comes back on ground that is gone', () => { const m = new Match({ seed: 8, players: ['a', 'b', 'c'].map((id) => ({ id, name: id, isBot: false })) }); m.timeLeft = 5; m.barrels = []; run(m, 0.1); m.safeRadius = 11; m.arena.cutEdge(11); for (const f of m.fighters) f.respawn = 0.05; run(m, 0.2); for (const f of m.fighters) assert.ok(Math.abs(f.pos.x - 28) < 11 && Math.abs(f.pos.z - 28) < 11 && f.respawn === 0); });
test('hard bots beat easy bots', () => {
  let hard = 0, easy = 0; for (let seed = 1; seed <= 12; seed++) { const m = new Match({ seed, players: [['h1', 'hard'], ['h2', 'hard'], ['e1', 'easy'], ['e2', 'easy']].map(([id, skill]) => ({ id, name: id, isBot: true, skill: skill as 'hard' | 'easy' })) }); while (!m.over) m.step(); for (const f of m.fighters) if (f.skill === 'hard') hard += f.score; else easy += f.score; }
  assert.ok(hard > easy * 1.5, `hard ${hard}, easy ${easy}`);
});

test('a wrong fighter or skin becomes one that exists', () => {
  assert.deepEqual(safeChoice('moss', '3'), { fighter: 'moss', skin: 3 });
  for (const bad of [4, -1, 1.5, 'x', undefined, NaN]) assert.equal(safeChoice('moss', bad).skin, 0);
  assert.equal(safeChoice('nobody', 1).fighter, 'finn');
});

test('titles follow the points', () => assert.deepEqual([900, 1199, 1200, 1450, 1700].map(titleFor), ['Rookie', 'Rookie', 'Bomber', 'Wrecker', 'Legend']));

test('five bots play whole matches without breaking anything', () => {
  for (const seed of [1, 2, 3]) {
    const m = new Match({ seed, players: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, isBot: true })) }); let fired = 0;
    for (let i = 0; i < 181 / TICK && !m.over; i++) { fired += only(m.step(), 'fired').length; for (const f of m.fighters) { assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.yaw)); if (f.respawn === 0) assert.ok(f.hp > 0 && f.hp <= 100); } }
    assert.ok(m.over); assert.ok(fired > 50); assert.ok(m.fighters.reduce((s, f) => s + f.score, 0) > 5);
  }
});

test('with the same score, fewer falls is better', () => {
  const { m, a, b } = duel(); a.score = b.score = 4; a.falls = 5; b.falls = 2;
  assert.deepEqual(m.standings().map((f) => f.id), ['b', 'a']);
});

test('there are eight arenas, and no two are alike', () => {
  assert.equal(ARENAS.length, 8); assert.equal(new Set(ARENAS.map((a) => a.name)).size, 8);
  assert.equal(new Set(ARENAS.map((a) => new Arena(a.id).blocks.join(''))).size, 8);
});
for (const { id } of ARENAS) test(`${id}: fair, with ground under everything, and playable to the end`, () => {
  const a = new Arena(id); let different = 0;
  for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) if (a.solid(x, y, z) !== a.solid(SIZE - 1 - x, y, SIZE - 1 - z)) different++;
  assert.equal(different, 0, 'both sides are the same'); assert.ok(a.blocks.every((kind) => kind <= 10));
  for (const [x, z] of [...planOf(id).hearts, ...planOf(id).barrels]) for (const [X, Z] of [[x, z], [SIZE - x, SIZE - z]]) assert.ok(a.top(X, Z) > 0, `nothing under ${X}, ${Z}`);
  // the last piece of ground is big enough for a fight and for the winners
  a.cutEdge(11); let ground = 0; for (let x = 17; x < 39; x++) for (let z = 17; z < 39; z++) if (a.top(x, z) > 0) ground++;
  assert.ok(ground > 300, `only ${ground} blocks stay`); for (let x = -3; x < 3; x++) for (let z = -3; z < 3; z++) assert.ok(a.top(MIDDLE + x, MIDDLE + z) > 0);
  let alone = 0, fights = 0;
  for (const seed of [1, 2]) {
    const m = new Match({ seed, arena: id, players: ['a', 'b', 'c', 'd', 'e'].map((who) => ({ id: who, name: who, isBot: true })) });
    while (!m.over) for (const e of m.step()) {
      if (e.type === 'knockout') { if (e.by) fights++; else alone++; }
      if (e.type === 'spawned') { const f = m.fighter(e.id)!; assert.ok(!m.arena.touches(f.pos, 0.36, 1.72) && m.arena.top(f.pos.x, f.pos.z) > 0, 'a good place to start'); }
    }
  }
  assert.ok(fights > 25 && alone < fights * 0.45, `${fights} knockouts, ${alone} fell alone`);
});
test('people jump higher on the moon, and slide on ice', () => {
  const at = (arena: 'yard' | 'moon' | 'frost') => { const m = new Match({ seed: 1, arena, players: [{ id: 'a', name: 'A', isBot: false }] }); m.arena.blocks.fill(1, 0, SIZE * SIZE); m.arena.blocks.fill(0, SIZE * SIZE); m.barrels = []; place(m.fighters[0], 28, 40); return { m, a: m.fighters[0] }; };
  const jump = (arena: 'yard' | 'moon') => { const { m, a } = at(arena); let top = 0; run(m, TICK, { a: { jump: true } }); for (let i = 0; i < 120; i++) { run(m, TICK); top = Math.max(top, a.pos.y - 1); } return top; };
  assert.ok(jump('moon') > jump('yard') * 1.8);
  const slide = (arena: 'yard' | 'frost') => { const { m, a } = at(arena); run(m, 1, { a: { forward: 1 } }); const { z } = a.pos; run(m, 1.5); return z - a.pos.z; };
  assert.ok(slide('frost') > slide('yard') * 2.5 && slide('frost') < 3, `slides ${slide('frost')}`);
});
test('a random arena is never the same twice in a row, and wrong names become random', () => {
  let last = pickArena('random'); for (let i = 0; i < 60; i++) { const next = pickArena('random', last); assert.notEqual(next, last); last = next; }
  assert.equal(pickArena('moon', 'moon'), 'moon'); assert.equal(cleanArena('city'), 'city'); for (const bad of ['__proto__', 'constructor', 5, null, undefined, ['moon']]) assert.equal(cleanArena(bad), 'random');
});
test('somebody who is away is not in the fight', () => {
  const m = new Match({ seed: 1, players: [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false, away: true }] }), b = m.fighter('b')!;
  run(m, 5); assert.ok(b.respawn > 0); assert.deepEqual(m.standings().map((f) => f.id), ['a']);
  m.comeBack(b); assert.equal(b.respawn, 0); assert.equal(m.standings().length, 2); m.leave(b); m.explode({ ...b.pos }, 3, 500, 'a'); run(m, 3); assert.equal(m.fighter('a')!.score, 0); assert.ok(b.away && b.respawn > 0);
});
