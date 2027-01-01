/* kit/tracks.js — следы на снегу: где прошёл игрок и люди, там остаются отпечатки; держатся минуту и заметаются. По ним можно идти, их можно замести.
   Снег — это метка surface: 'snow' у оболочки (place.json → solids, таблица solids места, W.box) или у зоны; зона главнее оболочки, меньшая — большей. Цвет не при чём.
   Памяти ровно на TRACKS.MAX отпечатков: новый ложится на место самого старого. Без three.js: в node следы те же. Картинка — kit/trackview.js. */
import { flat, angDiff, sub, DEG } from './math.js';

export const TRACKS = {
  MAX: 512, LIFE: 60, FADE: 15,      // отпечатков в памяти; секунд, сколько держится, и за сколько последних заметается
  SWEEP: 0.4,                        // с: за столько исчезает из-под ветки
  GAP: 3,                            // м: разрыв следа, через который идущий ещё видит продолжение
  AHEAD: 1.4,                        // м: идущий смотрит и целится на столько вперёд по следу
  SEE: 6,                            // м: дальше этого отпечаток на снегу не заметить
};
/* step — метров между отпечатками, side — в сторону от середины, size — длина отпечатка, м. */
export const PRINTS = { boot: { i: 0, step: 0.62, side: 0.1, size: 0.31 }, hoof: { i: 1, step: 0.6, side: 0.12, size: 0.23 }, paw: { i: 2, step: 0.24, side: 0.07, size: 0.09 }, bare: { i: 3, step: 0.58, side: 0.09, size: 0.26 } };

export function createTracks({ W, emit = () => {} }) {
  const P = W.player, N = TRACKS.MAX, at = new Float32Array(N * 4).fill(-1e6), dir = new Float32Array(N * 4), tilt = new Float32Array(N * 4), by = new Array(N).fill(null), where = new Array(N).fill(null), seq = new Int32Array(N), alive = new Uint8Array(N);
  const T = W.tracks = { on: true, life: TRACKS.LIFE, data: { at, dir, tilt, lo: 0, hi: 0 } }, feet = new Map(), trails = new Map(); let head = 0, last = 0, fresh = -1e6;      // at: x, y, z, когда; dir: вперёд x и z, рисунок, длина; tilt: нормаль снега и когда замели; lo–hi — что изменилось с прошлого кадра
  const touch = (i) => { const D = T.data; if (D.hi <= D.lo) { D.lo = i; D.hi = i + 1; } else { D.lo = Math.min(D.lo, i); D.hi = Math.max(D.hi, i + 1); } };
  const live = (i) => alive[i] === 1 && W.t - at[i * 4 + 3] < T.life, pos = (i) => [at[i * 4], at[i * 4 + 1], at[i * 4 + 2]];
  const show = (i) => ({ at: pos(i), yaw: Math.atan2(dir[i * 4], dir[i * 4 + 1]) / DEG, who: by[i], age: W.t - at[i * 4 + 3], n: seq[i] });
  const idOf = (x) => x === undefined || x === null || x === 'player' || x === P ? 'player' : typeof x === 'string' ? x : x.id, npcOf = (x) => { const n = W.npc(idOf(x)); if (!n) throw new Error('Следы: нет персонажа ' + idOf(x)); return n; };
  /** Кто как следит: who('player', { print: 'hoof' }), who('doug', 'boot'), who('doug', false). Игрок следит сам, людям — tracks: 'boot' в npc.add или этот вызов. */
  T.who = (x, o = true) => { const id = idOf(x); if (o === false) { feet.set(id, { off: true }); return T; } const q = typeof o === 'string' ? { print: o } : o === true ? {} : o, k = PRINTS[q.print ?? 'boot']; if (!k) throw new Error(`Следы: нет отпечатка ${q.print}; есть: ${Object.keys(PRINTS).join(', ')}`); const old = feet.get(id); feet.set(id, { ...k, ...q, print: q.print ?? 'boot', s: old?.s ?? null, foot: 1 }); return T; };
  /** Оставить отпечаток: at — точка, yaw — куда носком, градусы. Не снег — не останется: → false. */
  T.put = (x, p, yaw, o = {}) => {
    const s = W.surfaceAt(p); if (!T.on || s?.id !== 'snow' || Math.abs(s.y - p[1]) > 0.25) return false; const k = { ...PRINTS[o.print ?? 'boot'], ...o }, i = head; head = (head + 1) % N;
    at.set([p[0], s.y, p[2], W.t], i * 4); dir.set([Math.sin(yaw * DEG), Math.cos(yaw * DEG), k.i, k.size], i * 4); tilt.set([...s.n, 0], i * 4); by[i] = idOf(x); where[i] = s.place; seq[i] = ++last; alive[i] = 1; fresh = W.t; touch(i); return true;
  };
  // нога становится сбоку от середины; пятился — отпечатки смотрят носком назад, как и сам
  const step = (id, k, way, p, f, v) => { if (k.s === null || way < k.s) k.s = way; if (way - k.s < k.step) return; k.s = way; const L = Math.hypot(v[0], v[1]); let d = L > 0.05 ? [v[0] / L, v[1] / L] : f; if (d[0] * f[0] + d[1] * f[1] < -0.3) d = [-d[0], -d[1]]; k.foot = -k.foot; T.put(id, [p[0] - d[1] * k.side * k.foot, p[1], p[2] + d[0] * k.side * k.foot], Math.atan2(d[0], d[1]) / DEG, k); };
  T.step = (dt) => {
    if (!T.on) return; if (!feet.has('player')) T.who('player'); const me = feet.get('player'); if (!me.off && P.grounded && !P.seat) step('player', me, P.stepped, P.pos, [-Math.sin(P.yaw), -Math.cos(P.yaw)], [P.vel[0], P.vel[2]]);
    for (const n of W.npcs) { let k = feet.get(n.id); if (!k) { if (!n.spec.tracks) continue; T.who(n.id, n.spec.tracks); k = feet.get(n.id); } if (!k.off && n.state === 'up') { const f = [Math.sin(n.yaw), Math.cos(n.yaw)]; step(n.id, k, n.gait ?? 0, n.pos, f, f); } }
    for (const q of [...trails.values()]) walk(q);
  };
  const scan = (fn) => { for (let i = 0; i < N; i++) if (live(i)) fn(i); }, whose = (w) => { const id = w === '*' ? null : idOf(w); return (i) => !id || by[i] === id; };
  /** Ближайший след к точке, не дальше r: { at, yaw, who, age, n } или null. who: '*' — чей угодно. */
  T.near = (p, r = 1.5, { who = 'player' } = {}) => { const ok = whose(who); let best = -1, d = r; scan((i) => { if (!ok(i) || Math.abs(at[i * 4 + 1] - p[1]) > 1.5) return; const e = flat(pos(i), p); if (e <= d) { d = e; best = i; } }); return best < 0 ? null : show(best); };
  /** Какой след видит персонаж: ближайший в его поле зрения, ничем не заслонённый. */
  T.seen = (x, { who = 'player', r = TRACKS.SEE } = {}) => {
    const n = npcOf(x); if (n.state !== 'up' || n.asleep) return null; const ok = whose(who), eye = W.headOf(n), yaw = n.yaw + (n.headYaw ?? 0), far = Math.min(r, n.sight ?? r), list = []; scan((i) => { if (!ok(i) || by[i] === n.id) return; const p = pos(i), d = flat(p, n.pos); if (d <= far && (d < 0.8 || Math.abs(angDiff(yaw, Math.atan2(p[0] - n.pos[0], p[2] - n.pos[2]))) < (n.fov ?? 110) / 2 * DEG)) list.push([d, i, p]); });
    list.sort((a, b) => a[0] - b[0]); for (const [, i, p] of list.slice(0, 6)) if (W.ray(eye, [p[0], p[1] + 0.12, p[2]], { ignore: [n.id, 'player'] }).clear) return show(i); return null;
  };
  // следующий отпечаток того же хозяина: по порядку, пока разрыв не больше gap
  const after = (id, n, p, way, gap) => { let best = -1; scan((i) => { if (by[i] !== id || (way > 0 ? seq[i] <= n : seq[i] >= n)) return; if (best < 0 || (way > 0 ? seq[i] < seq[best] : seq[i] > seq[best])) best = i; }); if (best < 0) return { i: -1, why: 'end' }; return flat(pos(best), p) <= gap && Math.abs(at[best * 4 + 1] - p[1]) < 1.5 ? { i: best } : { i: -1, why: 'gap' }; };
  const start = (from, who) => { if (from?.n && by.some((b, i) => live(i) && seq[i] === from.n)) return from; const p = Array.isArray(from) ? from : from?.at ?? from?.pos; return p ? T.near(p, TRACKS.GAP, { who }) : null; };      // у массива свой at()
  /** Дорога по следу от точки или отпечатка: [[x, y, z], …]. to: 'fresh' — к хозяину, 'old' — туда, откуда пришёл. */
  T.path = (from, { who = 'player', to = 'fresh', gap = TRACKS.GAP } = {}) => { const s = start(from, who), out = []; if (!s) return out; let n = s.n, p = s.at; out.push(p); for (let k = 0; k < N; k++) { const q = after(s.who, n, p, to === 'old' ? -1 : 1, gap); if (q.i < 0) break; n = seq[q.i]; out.push(p = pos(q.i)); } return out; };
  /** Послать персонажа по следу: follow('doug', { from, who, to, speed, run, gap }). from — точка или отпечаток; не дан — тот, что он видит. Следа нет — false.
      Дальше события: track.follow, а в конце track.end { why: 'end' — дошёл до самого свежего (или старого), 'gap' — след оборван: замели, прыжок, крыльцо; at, yaw — где и куда смотрел последний отпечаток }. Любой goTo, stop или обход отменяет молча. */
  T.follow = (x, { from = null, who = 'player', to = 'fresh', gap = TRACKS.GAP, speed, run, near = 0.35 } = {}) => {
    const n = npcOf(x), s = from ? start(from, who) : T.seen(n, { who }); trails.delete(n.id); if (!s) return false; W.patrol?.pause(n); n.asleep = false;
    const q = { n, id: s.who, way: to === 'old' ? -1 : 1, gap, seq: s.n, spot: { id: 'track', pos: [...s.at] }, yaw: s.yaw, why: 'end', look: null }; W.goTo(n, q.spot, { speed, run, near }); q.goal = n.goal; trails.set(n.id, q); say('track.follow', q, { from: s.at, to }); return true;
  };
  const say = (kind, q, more) => emit(kind, { id: q.n.id, npc: q.n.id, tag: q.n.tag, by: q.n.id, who: q.id, pos: [...q.n.pos], ...more }), drop = (q) => { trails.delete(q.n.id); if (q.n.look === q.look) q.n.look = null; };
  function walk(q) {
    const { n } = q; if (W.npc(n.id) !== n) return trails.delete(n.id); if (n.goal && n.goal !== q.goal) return drop(q); if (n.state !== 'up') { if (!n.goal) q.redo = true; return; }
    if (q.redo && !n.goal) { q.redo = false; W.goTo(n, q.spot, { speed: q.goal.speed, near: q.goal.near }); q.goal = n.goal; }      // упал и встал — идёт дальше
    let more = true; for (let k = 0; k < 4 && more && flat(n.pos, q.spot.pos) < TRACKS.AHEAD; k++) { const m = after(q.id, q.seq, q.spot.pos, q.way, q.gap); if (m.i < 0) { q.why = m.why; more = false; break; } q.seq = seq[m.i]; q.spot.pos = pos(m.i); q.yaw = show(m.i).yaw; }
    n.look = q.look = [q.spot.pos[0], q.spot.pos[1] + 0.3, q.spot.pos[2]]; if (n.goal) return; const near = flat(n.pos, q.spot.pos) < q.goal.near + 0.4 || flat(n.pos, P.pos) < 1.8; drop(q); if (near) say('track.end', q, { at: [...q.spot.pos], yaw: q.yaw, why: q.why });
  }
  /** Идёт ли персонаж по следу. */
  T.following = (x) => trails.has(idOf(x));
  /** Замести: всё в радиусе r от точки. → сколько отпечатков исчезло */
  T.sweep = (p, r = 0.8, { who = '*' } = {}) => { const ok = whose(who); let n = 0; scan((i) => { if (!ok(i) || flat(pos(i), p) > r || Math.abs(at[i * 4 + 1] - p[1]) > 1.2) return; alive[i] = 0; tilt[i * 4 + 3] = W.t; touch(i); n++; }); if (n) emit('track.sweep', { by: 'player', pos: [...p], n }); return n; };
  /** Сколько отпечатков сейчас на снегу. */
  T.count = (who = '*') => { const ok = whose(who); let n = 0; scan((i) => { if (ok(i)) n++; }); return n; };
  T.list = (who = '*') => { const ok = whose(who), out = []; scan((i) => { if (ok(i)) out.push(show(i)); }); return out.sort((a, b) => a.n - b.n); };
  const wipe = (i) => { alive[i] = 0; at[i * 4 + 3] = -1e6; touch(i); };
  T.clear = () => { for (let i = 0; i < N; i++) if (alive[i] || at[i * 4 + 3] > -1e5) wipe(i); for (const k of feet.values()) k.s = null; trails.clear(); fresh = -1e6; };
  /** Для картинки: какие отпечатки легли после n-го. */
  T.since = (n) => { const out = []; if (last > n) for (let k = Math.min(N, last - n), j = 1; j <= k; j++) out.push((head - j + N) % N); return out.filter((i) => alive[i]); }; T.seqOf = (i) => seq[i];
  /** Есть ли что рисовать. */
  T.any = () => W.t - fresh < T.life;
  /** Место ушло с глаз — его следы вместе с ним. */
  T.prune = () => { for (let i = 0; i < N; i++) if (alive[i] && where[i] && !W.placeOn(where[i])) wipe(i); };
  return T;
}
