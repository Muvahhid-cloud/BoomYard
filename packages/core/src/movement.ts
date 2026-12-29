import type { Arena } from './arena.ts';
import type { Fighter, GameEvent, Input } from './types.ts';

export const BODY = { halfWidth: 0.36, height: 1.72 };
export const MOVE = { run: 8.6, dash: 20, dashTime: 0.17, dashWait: 1.4, dashKick: 11, jump: 11, gravity: 27, maxFall: 40, groundPull: 70, airPull: 24, jetPush: 50, jetSpeed: 7, jetTop: 19 };

/** Moves one fighter for one tick: running, dashing, jumping, falling and bumping into blocks. */
export function moveFighter(f: Fighter, input: Input, arena: Arena, dt: number, events: GameEvent[]): void {
  const { halfWidth: w, height: h } = BODY, p = f.pos, v = f.vel, sin = Math.sin(f.yaw), cos = Math.cos(f.yaw), { gravity: weight = 1, grip = 1 } = arena.plan, gravity = MOVE.gravity * weight;
  let wx = -sin * input.forward + cos * input.right, wz = -cos * input.forward - sin * input.right;
  const length = Math.hypot(wx, wz); if (length > 1) { wx /= length; wz /= length; }

  f.dashTime = Math.max(0, f.dashTime - dt); f.dashCool = Math.max(0, f.dashCool - dt);
  if (input.dash && f.dashCool === 0 && length > 0) { f.dashTime = MOVE.dashTime; f.dashCool = MOVE.dashWait; v.x += wx * MOVE.dashKick; v.z += wz * MOVE.dashKick; events.push({ type: 'dashed', id: f.id }); }

  if (f.grounded || length > 0) {
    const speed = f.dashTime > 0 ? MOVE.dash : MOVE.run, dx = wx * speed - v.x, dz = wz * speed - v.z, change = Math.hypot(dx, dz);
    const share = change > 0 ? Math.min(1, ((f.grounded ? MOVE.groundPull * grip : MOVE.airPull) * dt) / change) : 0;
    v.x += dx * share; v.z += dz * share;
  }
  if (input.jump && f.grounded) { v.y = MOVE.jump; f.grounded = false; events.push({ type: 'jumped', id: f.id }); }
  // holding jump in the air burns the jetpack, but it cannot leave the arena behind
  const jump = input.jump && !f.grounded && f.powers.jetpack > 0 && v.y < MOVE.jetSpeed;
  f.flying = jump && p.y < MOVE.jetTop;
  if (f.flying) {
    f.powers.jetpack = Math.max(0, f.powers.jetpack - dt); v.y = Math.min(MOVE.jetSpeed + gravity * dt, v.y + MOVE.jetPush * dt);
    if (f.powers.jetpack === 0) events.push({ type: 'powerEnded', power: 'jetpack', id: f.id });
  }
  v.y = Math.max(-MOVE.maxFall, v.y - gravity * dt);

  // Fast bodies move in small pieces, so they can never skip through a wall.
  const pieces = Math.max(1, Math.ceil((Math.hypot(v.x, v.y, v.z) * dt) / 0.4)), part = dt / pieces;
  f.blocked = false; const wasGrounded = f.grounded;
  for (let n = 0; n < pieces; n++) {
    for (const axis of ['x', 'z'] as const) {
      const old = p[axis]; p[axis] += v[axis] * part;
      if (!arena.touches(p, w, h)) continue;
      const y = p.y; p.y = Math.floor(p.y + 1.02) + 0.001; // try to walk up one block
      if (!(f.grounded && p.y - y < 1.05 && !arena.touches(p, w, h))) { p.y = y; p[axis] = old; v[axis] = 0; f.blocked = true; }
    }
    p.y += v.y * part; f.grounded = false;
    if (!arena.touches(p, w, h)) continue;
    if (v.y <= 0) {
      p.y = Math.floor(p.y) + 1.001; f.grounded = true;
      for (let i = 0; i < 4 && arena.touches(p, w, h); i++) p.y += 1;
      if (!wasGrounded && v.y < -3) events.push({ type: 'landed', id: f.id, speed: -v.y });
    } else p.y = Math.floor(p.y + h) - h - 0.002;
    v.y = 0;
  }
}
