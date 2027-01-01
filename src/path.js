/* src/path.js — дорога для игрока (из соседней игры, без лестниц и двора). Навигация кита видит только стены, а игрок упирается в стулья и стойку: здесь каждая клетка проверяется телом самого игрока.
   A* по сетке и спрямление. Клетки помнятся TTL секунд: мебель двигают. */
import RAPIER from '../vendor/rapier.js';

const C = 0.2, TTL = 6, LIFT = 0.3, M = 0.05, MAX = 9000;      // клетка, м; память клетки, с; выше ступеньки; запас вокруг тела, м; границы
/** Границы дороги, м: у каждой главы свои (main.js). */
export const AREA = { X: [-7.5, 7.5], Z: [0.7, 7.1] };
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Достаёт ли взгляд из from до at: вещь может быть утоплена в мебель. */
export function touches(ray, from, at) { const h = ray(from, at, { onlyStatic: true }); if (h.clear) return true; const D = Math.hypot(...at.map((v, i) => v - from[i])), d = h.pos ? Math.hypot(...h.pos.map((v, i) => v - from[i])) : 0; return D - d < 0.35; }
/** see(ix, iz) — видно ли цель из клетки: встаём только туда, откуда до неё не через стену.
   exit(ix, iz) — от старта до клетки нет стены: прижатому к мебели можно выйти через тесное, но не сквозь стену.
   step(x0, z0, x1, z1) — не слишком ли высоко подниматься из клетки в клетку; leg(a, q) — пройдёт ли тело первые метры от старта к q: между столом и сугробом клетки свободны, а плечи не пролезают.
   Чистая часть: free(ix, iz) → 0 нельзя, 1 тесно, 2 свободно. Ломаная от a до b или до ближайшего к b места, откуда до него рукой подать. */
export function find(a, b, free, { cell = C, max = MAX, see = null, exit = null, step = null, leg = null } = {}) {
  // вблизи видно неоткуда (звезда на ёлке, а ты на балконе) — место с видом ищем дальше, а не ближайшую клетку за стеной
  if (see) { const [gx, gz] = [Math.round(b[0] / cell), Math.round(b[2] / cell)], ring = (r0, r1) => { const R = Math.ceil(r1 / cell), l = []; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const d = Math.hypot((gx + i) * cell - b[0], (gz + j) * cell - b[2]); if (d >= r0 && d < r1) l.push([d, gx + i, gz + j]); } return l.sort((p, q) => p[0] - q[0]).find(([, x, z]) => +free(x, z) && see(x, z)); }, c = ring(0, 1.8) ?? ring(1.8, 3.2); if (c && c[0] > cell * 0.75) b = [c[1] * cell, b[1], c[2] * cell]; }
  const at = (p) => [Math.round(p[0] / cell), Math.round(p[2] / cell)], [sx, sz] = at(a), y = a[1], gone = (x, z) => Math.hypot(x * cell - b[0], z * cell - b[2]), near0 = (x, z) => Math.hypot(x - sx, z - sz) * cell < 0.65 && (!exit || exit(x, z)), ok = (x, z) => +free(x, z);
  const clear = (p, q) => { const d = flat(p, q), n = Math.ceil(d / (cell * 0.5)); let u = null; for (let i = 0; i <= n; i++) { const k = n ? i / n : 0, x = p[0] + (q[0] - p[0]) * k, z = p[2] + (q[2] - p[2]) * k; const X1 = Math.round(x / cell), Z1 = Math.round(z / cell); if (ok(X1, Z1) < 2 && Math.hypot(x - a[0], z - a[2]) > 0.3) return false; if (step) { if (u && (u[0] !== X1 || u[1] !== Z1) && !step(u[0], u[1], X1, Z1)) return false; u = [X1, Z1]; } } return true; };
  let goal = Infinity; { const [gx, gz] = at(b), R = Math.ceil(1.8 / cell); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const d = gone(gx + i, gz + j); if (d < goal && ok(gx + i, gz + j)) goal = d; } } const enough = goal + cell * 0.8;
  const S = { x: sx, z: sz, g: 0, f: gone(sx, sz), up: null }, open = [S], best = new Map([[sx + ',' + sz, S]]); let near = S, n = 0;
  while (open.length && n++ < max) {
    let i = 0; for (let k = 1; k < open.length; k++) if (open[k].f < open[i].f) i = k; const c = open[i]; open[i] = open[open.length - 1]; open.pop(); if (c.done) continue; c.done = true;
    if (gone(c.x, c.z) < gone(near.x, near.z)) near = c; if (gone(c.x, c.z) <= enough) { near = c; break; }
    for (let dx = -1; dx < 2; dx++) for (let dz = -1; dz < 2; dz++) {
      if (!dx && !dz) continue; const x = c.x + dx, z = c.z + dz, o = ok(x, z); if (!o && !near0(x, z)) continue; if (dx && dz && (!ok(c.x + dx, c.z) || !ok(c.x, c.z + dz)) && !near0(x, z)) continue; if (step && c !== S && !step(c.x, c.z, x, z)) continue; if (leg && c === S && !near0(x, z)) continue;
      const g = c.g + Math.hypot(dx, dz) * cell * (o > 1 ? 1 : o ? 2 : 5), key = x + ',' + z, was = best.get(key); if (was && was.g <= g) continue; const e = { x, z, g, f: g + gone(x, z), up: c }; best.set(key, e); open.push(e);
    }
  }
  const line = []; for (let c = near; c; c = c.up) line.unshift([c.x * cell, y, c.z * cell]); line[0] = [...a]; if (gone(near.x, near.z) < cell) line[line.length - 1] = [b[0], y, b[2]]; else if (line.length === 1) line.push([...a]);
  const out = []; let i = 0; while (i < line.length - 1) { let j = line.length - 1; while (j > i + 1 && !(clear(line[i], line[j]) && (i || !leg || leg(line[0], line[j])))) j--; out.push(line[j]); i = j; } return out;
}
export function createPath({ g }) {
  const W = g.W, P = g.player, R = W.R, G = {}, cache = new Map(), q0 = { x: 0, y: 0, z: 0, w: 1 };
  let owner = new Map(), seen = -9; const list = () => { if (W.t - seen < 1) return; seen = W.t; owner = new Map(W.props.map((p) => [p.body?.handle, p])); }, npc = (b) => W.npcs.some((n) => n.body?.handle === b.handle);
  /** Дверь, которую можно открыть рукой, дороге не преграда: «иди сам» её толкнёт. */
  G.door = (p) => !!p && /^(office|cooler)$/.test(p.id) && !!p.use; const solid = (c) => { const b = c.parent(); if (c.handle === P.col.handle || c.isSensor()) return false; if (!b) return true; const p = owner.get(b.handle); return p ? !G.door(p) && p !== P.held && (p.fixed || p.size >= 0.32 && !(p.mass < 1.5 && p.size < 0.6) || p.mass >= 5) : !npc(b); };
  G.closed = (q) => { const l = Math.hypot(q[0] - P.pos[0], q[2] - P.pos[2]); if (l < 0.05) return null; const a = [P.pos[0], P.pos[1] + 0.8, P.pos[2]], k = Math.min(1.1, l + 0.3) / l, h = W.ray(a, [a[0] + (q[0] - a[0]) * k, a[1], a[2] + (q[2] - a[2]) * k], { ignore: ['player'] }), p = h.clear ? null : W.prop(h.by?.id); return G.door(p) && !p.on ? p : null; };
  let body = null; const shape = () => { const r = P.col.radius(), h = Math.max(0.05, P.col.halfHeight() - LIFT / 2); if (!body || body.radius !== r || body.halfHeight !== h) { body = Object.assign(Object.create(Object.getPrototypeOf(P.col.shape)), P.col.shape, { radius: r, halfHeight: h }); cache.clear(); } return body; };
  function free(ix, iz) {
    const key = ix + ',' + iz, v = cache.get(key); if (v && W.t - v.t < TTL) return v.ok; const x = ix * C, z = iz * C; let ok = x > AREA.X[0] && x < AREA.X[1] && z > AREA.Z[0] && z < AREA.Z[1], wide = true;
    if (ok) { const f = W.ray([x, 1, z], [x, -0.6, z], { onlyStatic: true }); ok = !f.clear && Math.abs(f.pos[1]) < 0.3; } if (ok) { const up = P.body.translation().y - P.pos[1]; for (const [dx, dz] of [[0, 0], [M, M], [-M, M], [M, -M], [-M, -M]]) if (ok && wide && R.intersectionWithShape({ x: x + dx, y: up + LIFT / 2, z: z + dz }, q0, shape(), undefined, P.col.collisionGroups(), undefined, undefined, solid)) { if (dx) wide = false; else ok = false; } }
    const k = ok ? wide ? 2 : 1 : 0; cache.set(key, { ok: k, t: W.t + g.rng() }); return k;
  }
  // упёрся на деле — помним, где и куда шёл, и второй раз туда не ведём
  let bumps = []; G.bump = (q) => { bumps = bumps.filter((b) => W.t - b.t < 20).slice(-7); bumps.push({ at: [...P.pos], yaw: Math.atan2(q[0] - P.pos[0], q[2] - P.pos[2]), t: W.t }); };
  const shy = (a, q) => bumps.some((b) => W.t - b.t < 20 && flat(a, b.at) < 0.4 && Math.cos(Math.atan2(q[0] - a[0], q[2] - a[2]) - b.yaw) > 0.8);
  G.forget = () => { bumps = []; cache.clear(); };
  return Object.assign(G, { free, to(to) { list(); const a = [P.pos[0], 0, P.pos[2]], out = (x, z) => W.ray([a[0], 0.9, a[2]], [x * C, 0.9, z * C], { onlyStatic: true }).clear; return find(a, [to[0], 0, to[2]], free, { see: (x, z) => touches(W.ray, [x * C, P.eyeH, z * C], [to[0], Math.max(0.3, to[1]), to[2]]), exit: (x, z) => !shy(a, [x * C, 0, z * C]) && out(x, z), leg: bumps.length ? (p, q) => !shy(p, q) : null }); } });
}
