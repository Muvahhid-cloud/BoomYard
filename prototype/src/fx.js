// Explosions, falling blocks, debris that bounces, broken robots, dust and flashes.
import * as THREE from 'three';
import { Arena } from '../../packages/core/src/index.ts';
import { COLORS } from './arena-view.js';
import { sound } from './sound.js';
const MAX = 3800, R = Math.random, rnd = (a, b) => a + R() * (b - a), C = (...a) => new THREE.Color(...a);
const FIRE = [C(2.6, 0.62, 0.07), C(2.9, 1.3, 0.18), C(3, 2.1, 0.75), C(1.9, 0.3, 0.05)], SMOKE = ['#fff0da', '#e4c8ae', '#a98b84', '#6f5a63'].map((c) => C(c)), DUST = ['#f3d9ae', '#e6c08d'].map((c) => C(c));
export class Fx {
  constructor(scene) {
    this.scene = scene; const g = new THREE.BoxGeometry(1, 1, 1);
    this.sets = [new THREE.MeshStandardMaterial({ roughness: 0.8 }), new THREE.MeshBasicMaterial()].map((mat, i) => { const m = new THREE.InstancedMesh(g, mat, MAX); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = i === 0; m.setColorAt(0, C()); scene.add(m); return { m, p: [] }; });
    this.lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight('#ffae4a', 0, 28, 1.6); scene.add(l); return l; }); this.li = 0;
    this.rings = Array.from({ length: 8 }, () => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 40), new THREE.MeshBasicMaterial({ color: C(1.5, 1.2, 0.7), transparent: true, depthWrite: false })); r.rotation.x = Math.PI / 2; r.visible = false; scene.add(r); return { r, t: 1, s: 1 }; }); this.ri = 0;
    this.bodies = []; this.shake = 0; this.o = new THREE.Object3D();
  }
  add(glow, x, y, z, vx, vy, vz, size, c, life, o = {}) { const s = this.sets[glow ? 1 : 0].p; if (s.length >= MAX) s.shift(); s.push({ x, y, z, vx, vy, vz, size, c, life, t: life, grav: 0, drag: 0, grow: 0, hard: 0, a: R() * 6, b: R() * 6, w: rnd(-9, 9), ...o }); }
  trail(p, color, s = 1) { this.add(1, p.x, p.y, p.z, 0, 0, 0, 0.32 * s, color, 0.15); this.add(0, p.x, p.y, p.z, rnd(-0.4, 0.4), 0.6, rnd(-0.4, 0.4), 0.15 * s, SMOKE[R() < 0.6 ? 0 : 1], 0.6, { drag: 1, grow: 0.45 }); }
  dust(x, y, z, vx, vy, vz, size) { this.add(0, x, y, z, vx + rnd(-0.7, 0.7), vy * rnd(0.4, 1.3), vz + rnd(-0.7, 0.7), size * rnd(0.7, 1.3), DUST[R() < 0.5 ? 0 : 1], rnd(0.3, 0.55), { drag: 2.5, grow: 0.4 }); }
  jet(x, y, z, v) { this.add(1, x, y, z, v.x * 0.2 + rnd(-1, 1), -4, v.z * 0.2 + rnd(-1, 1), rnd(0.1, 0.2), FIRE[(R() * 3) | 0], 0.18); }
  land(p, k) { const n = 6 + k * 16; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; this.dust(p.x + Math.cos(a) * 0.35, p.y + 0.1, p.z + Math.sin(a) * 0.35, Math.cos(a) * (2 + k * 5), 0.8 + k, Math.sin(a) * (2 + k * 5), 0.17 + k * 0.1); } }
  muzzle(p, d, c) { for (let i = 0; i < 8; i++) this.add(1, p.x, p.y, p.z, d.x * rnd(3, 11) + rnd(-2, 2), d.y * 7 + rnd(-2, 2), d.z * rnd(3, 11) + rnd(-2, 2), rnd(0.12, 0.28), i % 2 ? c : FIRE[2], 0.13); for (let i = 0; i < 4; i++) this.add(0, p.x, p.y, p.z, d.x * 3 + rnd(-1, 1), 1, d.z * 3 + rnd(-1, 1), 0.16, SMOKE[0], 0.4, { drag: 3, grow: 0.5 }); }
  boom(e, cam) {
    const p = e.pos, r = e.radius, n = Math.min(70, 16 + r * 10);
    for (let i = 0; i < 5; i++) this.add(1, p.x + rnd(-0.3, 0.3) * r, p.y + rnd(-0.2, 0.3) * r, p.z + rnd(-0.3, 0.3) * r, 0, 0, 0, r * rnd(0.36, 0.62), FIRE[i % 3], 0.08 + i * 0.015);
    for (let i = 0; i < n; i++) { const a = R() * 6.28, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), v = r * rnd(1.6, 5.8); this.add(1, p.x, p.y, p.z, Math.cos(a) * q * v, u * v + 2, Math.sin(a) * q * v, rnd(0.25, 0.7) * (0.6 + r * 0.16), FIRE[(R() * 4) | 0], rnd(0.2, 0.5), { drag: 3.4 }); }
    for (let i = 0; i < 6 + r * 4; i++) { const a = R() * 6.28, u = rnd(0.1, 1), v = r * rnd(4, 8); this.add(1, p.x, p.y, p.z, Math.cos(a) * v, u * v, Math.sin(a) * v, 0.09, FIRE[1], rnd(0.5, 1.1), { grav: 22, hard: 1 }); }
    for (let i = 0; i < n * 0.7; i++) { const a = R() * 6.28, v = r * R() * 1.9; this.add(0, p.x, p.y + R() * r * 0.4, p.z, Math.cos(a) * v, rnd(1.5, 4.5), Math.sin(a) * v, rnd(0.25, 0.6) * (0.7 + r * 0.12), SMOKE[(R() * 4) | 0], rnd(0.6, 1.4), { drag: 2.2, grow: 0.55 }); }
    const share = Math.min(1, 90 / Math.max(1, e.blocks.length)); for (const b of e.blocks) { if (R() > share) continue; const c = Arena.cell(b.index), x = c.x + 0.5, y = c.y + 0.5, z = c.z + 0.5, dx = x - p.x, dy = y - p.y, dz = z - p.z, k = rnd(6, 14) / (Math.hypot(dx, dy, dz) + 0.6), col = COLORS[b.kind]; const go = (s, m) => this.add(0, x + rnd(-0.25, 0.25), y + rnd(-0.25, 0.25), z + rnd(-0.25, 0.25), dx * k * m + rnd(-2, 2), dy * k * m + rnd(4, 10), dz * k * m + rnd(-2, 2), s, col, rnd(1.6, 3.2), { grav: 25, hard: 1 }); go(rnd(0.4, 0.62), 1); go(rnd(0.14, 0.28), 1.5); go(rnd(0.12, 0.24), 1.3); }
    // unsupported blocks keep their size, fall, and smash when they land
    const low = Math.min(99, ...e.fallen.map((b) => Arena.cell(b.index).y)); for (const b of e.fallen.slice(0, 500)) { const c = Arena.cell(b.index); this.add(0, c.x + 0.5, c.y + 0.5, c.z + 0.5, rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5), 0.97, COLORS[b.kind], 6, { grav: 25, hard: 1, smash: 1, a: 0, b: 0, w: rnd(-1.4, 1.4), wait: (c.y - low) * 0.03 + R() * 0.07 }); }
    const l = this.lights[this.li++ % 4]; l.position.set(p.x, p.y + 1, p.z); l.intensity = 58 * r; const g = this.rings[this.ri++ % 8]; g.r.position.copy(p); g.t = 0; g.s = r * 2; g.r.visible = true;
    const d = cam.distanceTo(p); this.shake = Math.min(1.2, this.shake + r * 0.2 * Math.max(0, 1 - d / 34)); sound.boom(r, d);
  }
  /** A whole edge of the arena drops into the sky */
  collapse(fallen, rock, cam) { const share = Math.min(1, 1500 / Math.max(1, fallen.length)); for (const b of fallen) { if (R() > share) continue; const c = Arena.cell(b.index); this.add(0, c.x + 0.5, c.y + 0.5, c.z + 0.5, rnd(-0.6, 0.6), 0, rnd(-0.6, 0.6), 0.98, COLORS[b.kind], 3.4, { grav: 17, a: 0, b: 0, w: rnd(-3, 3), wait: R() * 0.7 }); if (R() < 0.12) this.dust(c.x, c.y + 1, c.z, 0, 2, 0, 0.5); } for (const [x, y, z, s, k] of rock) if (R() < Math.min(1, 260 / rock.length)) this.add(0, x, y, z, rnd(-1, 1), 0, rnd(-1, 1), s, C(k), 3, { grav: 17, a: 0, b: 0, w: rnd(-2, 2), wait: 0.2 + R() * 0.7 }); this.shake = Math.max(this.shake, 0.55); sound.crash(14, 6); }
  /** Throws the parts of a broken fighter */
  scatter(parts, v, from) { for (const o of parts) { this.scene.add(o); const dx = o.position.x - from.x, dz = o.position.z - from.z, l = Math.hypot(dx, dz) || 1; this.bodies.push({ o, t: rnd(2, 2.8), v: new THREE.Vector3(v.x * 0.45 + (dx / l) * rnd(1, 5) + rnd(-3, 3), rnd(6, 13), v.z * 0.45 + (dz / l) * rnd(1, 5) + rnd(-3, 3)), ax: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), w: rnd(7, 17), hit: 0 }); } }
  /** Moves something hard through the arena, bouncing on blocks */
  bounce(q, v, dt, arena, keep) { let hit = 0; for (const a of ['x', 'y', 'z']) { const old = q[a]; q[a] += v[a] * dt; if (arena.solid(q.x, q.y, q.z)) { q[a] = old; hit = Math.max(hit, Math.abs(v[a])); v[a] *= -keep; if (a === 'y') { v.x *= 0.72; v.z *= 0.72; } } } return hit; }
  update(dt, cam, arena) {
    let thud = 0, thudAt = 99; const q0 = { x: 0, y: 0, z: 0 }, v0 = { x: 0, y: 0, z: 0 };
    for (const { m, p } of this.sets) {
      for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i]; if (q.wait > 0) { q.wait -= dt; continue; } q.t -= dt; if (q.t <= 0 || q.y < -40) { p.splice(i, 1); continue; } const k = Math.exp(-q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.grav * dt;
        if (!q.hard) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.a += q.w * dt * 0.5; continue; }
        q0.x = q.x; q0.y = q.y - q.size * 0.45; q0.z = q.z; v0.x = q.vx; v0.y = q.vy; v0.z = q.vz; const hit = this.bounce(q0, v0, dt, arena, 0.38); q.x = q0.x; q.y = q0.y + q.size * 0.45; q.z = q0.z; q.vx = v0.x; q.vy = v0.y; q.vz = v0.z;
        if (hit > 4 && q.smash) { p.splice(i, 1); for (let n = 0; n < 4; n++) this.add(0, q.x + rnd(-0.3, 0.3), q.y, q.z + rnd(-0.3, 0.3), rnd(-5, 5), rnd(2, 7), rnd(-5, 5), rnd(0.2, 0.46), q.c, rnd(1, 2.2), { grav: 25, hard: 1 }); this.dust(q.x, q.y - 0.3, q.z, rnd(-2, 2), 1.5, rnd(-2, 2), 0.42); thud += 1; thudAt = Math.min(thudAt, cam.distanceTo(q)); continue; }
        if (hit && Math.abs(q.vy) < 1.2) { q.w *= 0.7; q.vy = Math.min(q.vy, 0.4); } q.a += q.w * dt; q.b += q.w * dt * 0.6;
      }
      let n = 0; for (const q of p) { const f = q.t / q.life, s = q.size * (q.grow ? (1 + (1 - f) * q.grow * 2) * Math.min(1, f * 2.2) : q.hard ? Math.min(1, q.t * 3) : Math.min(1, f * 2)) * (q.smash ? 1 : Math.min(1, Math.max(0, (Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z) - 1.2) / 4))); this.o.position.set(q.x, q.y, q.z); this.o.rotation.set(q.a, q.b, 0); this.o.scale.setScalar(s); this.o.updateMatrix(); m.setMatrixAt(n, this.o.matrix); m.setColorAt(n++, q.c); }
      m.count = n; for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
    if (thud > 1) { sound.crash(thud, thudAt); this.shake = Math.min(0.9, this.shake + Math.min(0.35, thud * 0.02) * Math.max(0, 1 - thudAt / 30)); }
    for (let i = this.bodies.length - 1; i >= 0; i--) { const b = this.bodies[i], o = b.o; b.t -= dt; b.v.y -= 25 * dt; const hit = this.bounce(o.position, b.v, dt, arena, 0.42); if (hit) { b.w *= 0.55; if (hit > 5) this.dust(o.position.x, o.position.y, o.position.z, 0, 1, 0, 0.2); } o.rotateOnWorldAxis(b.ax, b.w * dt); if (R() < dt * 14 && b.t > 1) this.add(1, o.position.x, o.position.y, o.position.z, 0, 1, 0, 0.1, FIRE[1], 0.25); if (b.t < 0.35) o.scale.setScalar(Math.max(0.01, b.t / 0.35)); if (b.t <= 0) { this.scene.remove(o); this.bodies.splice(i, 1); } }
    for (const l of this.lights) l.intensity *= Math.exp(-9 * dt);
    for (const g of this.rings) if (g.t < 1) { g.t += dt * 3.4; g.r.scale.setScalar(0.3 + g.s * (1 - (1 - g.t) ** 3)); g.r.material.opacity = Math.max(0, 0.5 - g.t * 0.5); g.r.visible = g.t < 1; }
    this.shake *= Math.exp(-6 * dt);
  }
  confetti(x, y, z) { const c = ['#ff5a2b', '#ffcf1a', '#25c9c6', '#ff5fa2', '#86dd3f'][(R() * 5) | 0]; this.add(0, x + rnd(-4, 4), y, z + rnd(-4, 4), rnd(-1, 1), rnd(-1, 0), rnd(-1, 1), rnd(0.09, 0.17), C(c), 3.5, { grav: 3, drag: 0.8, w: rnd(-20, 20) }); }
  clear() { this.sets.forEach((s) => (s.p.length = 0)); this.bodies.forEach((b) => this.scene.remove(b.o)); this.bodies.length = 0; }
}
