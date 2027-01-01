/* kit/stuck.js — кнопка «Я застрял»: g.unstick() ставит игрока на ближайшее свободное место на полу той же комнаты.
   Мешок, вещь в руке, люди и мир остаются как были. Без картинки: в node работает так же. */
import { mad } from './math.js';

export const STUCK = {
  CELL: 0.25,        // м: шаг, с которым ищем место
  MIN: 0.6, FAR: 8,  // м: не ближе (иначе кажется, что кнопка не сработала) и не дальше
  ROOMY: 100,        // клеток: столько пола должно быть вокруг — не карман за диваном и не крышка шкафа
  STEP: 0.3,         // м: ступенька, на которую заходят не прыгая
  LOW: 0.45,         // м над полом комнаты: выше — уже мебель или лестница
  OPEN: 500,         // м²: больше — улица, у неё пол неровный
  AGAIN: 1.5,        // с игры между нажатиями: меню стоит вне времени, и без этого кнопкой убегали бы от погони
  MEMO: 60,          // с: сколько помним места, из которых уже выбирались
};
/** События: unstick.ask { seat, hide } — до: игра снимает свой режим (труба, поездка); e.at = [x, y, z] — искать рядом с этой точкой, e.done = true — игра всё сделала сама;
    unstick { from, pos, room } — переставили. */
export function createStuck({ W, places = () => [], busy = () => false, emit = () => {} }) {
  const P = W.player, C = STUCK.CELL, ring = []; let last = -99, tried = [];
  { const n = Math.ceil(STUCK.FAR / C); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * C; if (d <= STUCK.FAR) ring.push([i, j, d]); } ring.sort((a, b) => a[2] - b[2]); }
  const off = (b, p) => Math.hypot(...p.map((v, k) => Math.max(b.min[k] - v, 0, v - b.max[k]))), size = (b) => b.max.reduce((s, v, k) => s * (v - b.min[k]), 1);
  /** Комната точки: меньшая из коробок, в которых она стоит; между комнатами — ближайшая. */
  const roomOf = (p, near) => { const q = [p[0], p[1] + 0.2, p[2]]; let b = null, best = Infinity; for (const Pl of places()) if (Pl.on) for (const r of Pl.reflect ?? []) { if (!r.min) continue; const d = off(r, q), cost = d ? 1e9 + d : size(r); if ((near || !d) && cost < best) { best = cost; b = r; } } return b; };
  /** Ближайшее место, где встанет игрок и откуда можно уйти: { at, room } или null. min — м от точки, skip — точки, рядом с которыми не ставить. */
  function spot(from, { min = 0, skip = [] } = {}) {
    const room = roomOf(from, true), open = room && (room.max[0] - room.min[0]) * (room.max[2] - room.min[2]) > STUCK.OPEN, ix = Math.round(from[0] / C), iz = Math.round(from[2] / C), cells = new Map(), pools = new Map(), low = room && !open ? room.min[1] : null;
    const top = low === null ? from[1] : Math.min(Math.max(from[1], low), room.max[1] - 0.6), key = (x, z, y) => `${x},${z},${Math.round(y / 0.6)}`;
    const floor = (x, z, y) => { const k = key(x, z, y); if (!cells.has(k)) cells.set(k, W.stand([x * C, y, z * C])); return cells.get(k); };
    /** Сколько пола вокруг, шагая как игрок; двери проходим. */
    const pool = (x, z, y) => { const id = key(x, z, y); if (pools.has(id)) return pools.get(id); const got = new Set([id]), line = [[x, z, y]], o = { n: 0 }; for (let i = 0; i < line.length && line.length < STUCK.ROOMY; i++) { const [a, b, h] = line[i]; for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const f = floor(a + da, b + db, h); if (f === null || Math.abs(f - h) > STUCK.STEP) continue; const k = key(a + da, b + db, f); if (!got.has(k)) { got.add(k); line.push([a + da, b + db, f]); } } } o.n = line.length; for (const k of got) pools.set(k, o); return o; };
    const seen = (at) => room || W.ray(mad(from, [0, 1, 0], 1.3), mad(at, [0, 1, 0], 1.3), { onlyStatic: true }).clear;      // коробок комнат нет — хотя бы не сквозь стену
    let spare = null, rank = -1;
    const fits = (at, x, z) => {      // место годится сразу → true; похуже — запомнили
      if (skip.some((s) => Math.hypot(s[0] - at[0], s[2] - at[2]) < STUCK.MIN - 0.01 && Math.abs(s[1] - at[1]) < 1) || room && roomOf(at) !== room) return false;
      const n = pool(x, z, at[1]).n, high = low !== null && at[1] > low + STUCK.LOW, clear = seen(at); if (n >= STUCK.ROOMY && !high && clear) return true;
      const r = (clear ? 1e6 : 0) + (high ? 0 : 1e4) + n; if (r > rank) { rank = r; spare = at; } return false;
    };
    for (const strict of [true, false]) {      // сперва не задевая ничего; тесно от мелочи — тогда хотя бы не в мебели
      if (!min) { const y = W.stand([from[0], top, from[2]], { strict }), at = [from[0], y, from[2]]; if (y !== null && fits(at, ix, iz)) return { at, room: room?.id ?? null }; }
      for (const [i, j] of ring) { const x = ix + i, z = iz + j, p = [x * C, top, z * C]; if (Math.hypot(p[0] - from[0], p[2] - from[2]) < min) continue; const y = W.stand(p, { strict }); if (y !== null && fits([p[0], y, p[2]], x, z)) return { at: [p[0], y, p[2]], room: room?.id ?? null }; }
      if (spare) break;
    }
    return spare && { at: spare, room: room?.id ?? null };
  }
  /** → { from, at, room } или null: сейчас нельзя (сцена, переезд, только что нажимали, режим держит игра) или встать негде. Погоню и поимку не трогает. */
  function unstick() {
    if (!P.enabled || busy() || W.t - last < STUCK.AGAIN) return null;
    const was = [...P.pos], ask = emit('unstick.ask', { seat: !!P.seat, hide: P.hide?.id ?? null, pos: was }); if (ask?.done) { last = W.t; return { from: was, at: [...P.pos], room: roomOf(P.pos, true)?.id ?? null }; }
    if (P.seat && P.seat.exit === null) return null;      // exit: null — посадка игры, и игра её не отпустила
    const out = ask?.at ?? (P.hide ? W.hides.back : P.seat?.exit) ?? null, sat = !!(P.hide || P.seat), base = out ? [...out] : [...P.pos]; tried = tried.filter((x) => W.t - x.t < STUCK.MEMO);
    const o = { min: out || sat ? 0 : STUCK.MIN, skip: out || sat ? [] : tried.map((x) => x.at) }, to = spot(base, o) ?? (o.skip.length ? spot(base, { min: o.min }) : null) ?? (o.min ? spot(base) : null) ?? (P.safe ? spot(P.safe) : null); if (!to) return null;      // чулан метр на метр — хотя бы на пол; провалился под пол — где стоял в последний раз
    if (P.seat) P.sit(null); tried.push({ t: W.t, at: was }); last = W.t; P.spin = null; P.teleport(to.at); P.safe = [...to.at]; P.safeAt = W.t; emit('unstick', { id: 'player', from: was, pos: [...to.at], room: to.room }); return { from: was, ...to };
  }
  return { unstick, spot, roomOf };
}
