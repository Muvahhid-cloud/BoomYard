import { Arena, MIDDLE } from './arena.ts';
import { distance, lookDirection, type Match } from './match.ts';
import { isPower, POWERS } from './powers.ts';
import type { Drop, Fighter, Input, Skill, Vec3 } from './types.ts';
import { gunOf } from './weapons.ts';

export type BotMind = { retarget: number; target: string | null; side: number; sideTime: number; hop: boolean; /** Jumping over a gap right now */ leap: boolean; stuck: number; wait: number; miss: Vec3 };

/** What makes a bot better: steadier aim, faster turning, less waiting, and noticing rockets. */
export const SKILLS: Record<Skill, { miss: number; turn: number; wait: number; dodge: number }> = {
  easy: { miss: 2, turn: 5, wait: 2, dodge: 0 },
  normal: { miss: 1, turn: 9, wait: 1, dodge: 0.35 },
  hard: { miss: 0.4, turn: 14, wait: 0.55, dodge: 0.85 },
};

/** A bot presses the same buttons a person can. It gets no special powers. */
export function thinkBot(match: Match, f: Fighter, mind: BotMind, dt: number): Input {
  const { rng, arena } = match, p = f.pos, skill = SKILLS[f.skill]; let target = match.fighter(mind.target);
  mind.retarget -= dt; mind.sideTime -= dt; mind.wait -= dt;
  if (mind.retarget <= 0 || !target || target.respawn > 0) {
    mind.retarget = rng.range(0.7, 1.6); mind.target = null; let best = Infinity;
    for (const o of match.fighters) if (o !== f && o.respawn === 0) { const d = distance(o.pos, p) * rng.range(0.7, 1.4); if (d < best) { best = d; mind.target = o.id; } }
    target = match.fighter(mind.target);
  }
  const input: Input = { forward: 0, right: 0, yaw: f.yaw, pitch: f.pitch, jump: false, dash: false, fire: false };
  if (!target) return input;
  if (mind.sideTime <= 0) { mind.side = rng.next() < 0.5 ? -1 : 1; mind.sideTime = rng.range(0.5, 1.6); mind.hop = rng.next() < 0.3; input.dash = rng.next() < 0.25; }

  // Where to walk: to a good gun or power-up, or around the target.
  const far = distance(target.pos, p), tx = target.pos.x - p.x, tz = target.pos.z - p.z, flat = Math.hypot(tx, tz) || 1; let wx: number, wz: number;
  const wanted = (d: Drop) => (isPower(d.item) ? f.powers[d.item] < POWERS[d.item].full / 2 : f.gun === 'boomer');
  const thing = match.drops.filter((d) => d.landed && wanted(d) && distance(d.pos, p) < 20).sort((a, b) => distance(a.pos, p) - distance(b.pos, p))[0];
  const heart = f.hp < 45 ? match.hearts.filter((h) => h.respawn === 0 && distance(h.pos, p) < 24).sort((a, b) => distance(a.pos, p) - distance(b.pos, p))[0] : undefined;
  if (heart) { wx = heart.pos.x - p.x; wz = heart.pos.z - p.z; }
  else if (thing) { wx = thing.pos.x - p.x; wz = thing.pos.z - p.z; }
  else { const push = far > 15 ? 1 : far < 8 ? -0.8 : 0.1; wx = (tx / flat) * push - (tz / flat) * mind.side * 0.9; wz = (tz / flat) * push + (tx / flat) * mind.side * 0.9; }
  let l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
  // Step out of the way of a rocket that is coming closer.
  if (f.dashCool === 0 && rng.next() < skill.dodge * dt * 12) for (const r of match.rockets) {
    const dx = p.x - r.pos.x, dz = p.z - r.pos.z, d = Math.hypot(dx, dz), v = Math.hypot(r.vel.x, r.vel.z) || 1;
    if (r.owner === f.id || d > 10 || (dx * r.vel.x + dz * r.vel.z) / (d * v || 1) < 0.9) continue;
    wx = (-r.vel.z / v) * mind.side; wz = (r.vel.x / v) * mind.side; input.dash = true; break;
  }
  // Stay on the ground. A small gap with ground behind it is worth a jump. Otherwise take the closest way that is safe.
  const safe = (x: number, z: number, far: number) => arena.top(p.x + x * far, p.z + z * far) > 0 && Arena.fromMiddle(p.x + x * far, p.z + z * far) < match.safeRadius - 0.6;
  const slide = arena.plan.grip ? 1.6 : 0, near = 1.8 + slide;
  if (f.grounded) mind.leap = false;
  const under = arena.top(p.x, p.z) > 0;
  if (f.grounded || (under && !mind.leap)) {
    if (!safe(wx, wz, near) || !safe(wx, wz, 0.9)) {
      if (f.grounded && !slide && safe(wx, wz, 4.8) && safe(wx, wz, 5.8) && safe(wx, wz, 6.8)) { mind.leap = !safe(wx, wz, 0.8); input.dash = false; }
      else {
        const [ox, oz] = [wx, wz]; let found = false; mind.side *= -1; input.dash = false;
        for (let i = 1; i < 12 && !found; i++) { const a = Math.ceil(i / 2) * 0.52 * (i % 2 ? mind.side : -mind.side), c = Math.cos(a), s = Math.sin(a); wx = ox * c + oz * s; wz = oz * c - ox * s; found = safe(wx, wz, near) && safe(wx, wz, 0.9); }
        if (!found) { wx = MIDDLE - p.x; wz = MIDDLE - p.z; l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; }
      }
    } else if (!safe(wx, wz, 3) || !safe(wx, wz, 5)) { input.dash = false; mind.hop = false; }
  } else if (!under && !safe(wx, wz, 2) && !(mind.leap && safe(wx, wz, 4))) {
    // over a hole: steer to the closest ground
    let best = 99, [ox, oz] = [MIDDLE - p.x, MIDDLE - p.z];
    for (let i = 0; i < 16; i++) for (let far = 1; far < Math.min(best, 8); far++) { const [x, z] = [Math.cos(i * 0.393), Math.sin(i * 0.393)]; if (safe(x, z, far)) { best = far; [ox, oz] = [x, z]; } }
    l = Math.hypot(ox, oz) || 1; wx = ox / l; wz = oz / l; input.dash = best < 8 && best > 2;
  }
  input.jump = f.blocked || mind.hop || (mind.leap && f.grounded); mind.hop = false;
  // With a jetpack: save yourself when falling, or shoot from above.
  if (f.powers.jetpack > 0) { const ground = arena.top(p.x, p.z); if (ground < 0 || (far > 6 && mind.side > 0 && p.y - ground < 4)) input.jump = true; }
  mind.stuck = f.blocked ? mind.stuck + dt : 0; if (mind.stuck > 0.9) { mind.stuck = 0; mind.side *= -1; }

  // Aim ahead of the target, and miss a little like a person would.
  const gun = gunOf(f.gun), lead = (far / gun.speed) * 0.75;
  if (rng.next() < dt * 2) { const m = (0.5 + far * 0.07) * skill.miss; mind.miss = { x: rng.range(-m, m), y: rng.range(-m, m) * 0.6, z: rng.range(-m, m) }; }
  const ax = target.pos.x + target.vel.x * lead + mind.miss.x - p.x, az = target.pos.z + target.vel.z * lead + mind.miss.z - p.z, ay = target.pos.y + 0.6 + mind.miss.y + (gun.gravity ? far * 0.12 : 0) - p.y - 1.2;
  const turn = ((((Math.atan2(-ax, -az) - f.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI, k = Math.min(1, dt * skill.turn);
  input.yaw = f.yaw + turn * k; input.pitch = f.pitch + (Math.atan2(ay, Math.hypot(ax, az)) - f.pitch) * k;
  const sees = arena.ray({ x: p.x, y: p.y + 1.3, z: p.z }, lookDirection(input.yaw, input.pitch), far, 0.4) > far - 1.6;
  input.fire = Math.abs(turn) < 0.25 && far < 38 && mind.wait < 0 && (sees || (far < 14 && rng.next() < 0.02));
  if (input.fire && f.cool === 0 && gun.rate > 0.3) mind.wait = rng.range(0.25, 1.1) * skill.wait;

  const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw); input.forward = -sin * wx - cos * wz; input.right = cos * wx - sin * wz;
  return input;
}
