/* kit/hides.js — укрытия: шкаф, штора, ёлка, часы. Рядом главная кнопка становится «Спрятаться», взгляд уходит внутрь и смотрит в щель,
   стик вбок — выглянуть, кнопка — выйти. Без картинки: в node работает так же. Передний план и свечение рисует kit/hideview.js. */
import { clamp, smooth, lerp, mix, add, sub, dot, norm, angDiff, ease, DEG } from './math.js';

export const HIDES = {
  SEC: 0.3,          // с: внутрь и наружу
  REACH: 1.5,        // м: с какого расстояния до входа или до самого места предлагаем
  CONE: 65,          // градусов: и только если примерно туда смотришь; ближе 0,7 м — не важно
  PEEK: 30, SIDE: 0.2, TAU: 0.09,      // стик до упора: повернуть голову на столько градусов и высунуться на столько метров; как быстро
  FREE: 20, UP: 18,  // градусов: сколько ещё можно довернуть взгляд пальцем вбок и вверх-вниз
};
/** События: hide.near { id } — предложили, hide.in { id, seen, front } — внутри (seen 0–1: насколько ясно кто-то видел, как лез), hide.out { id, sec }. */
export function createHides({ W, emit = () => {}, sees = null }) {
  const P = W.player, list = [], S = { list, now: null, phase: null, peek: 0, near: null, lit: null }; W.hides = S; let act = null;
  const point = (x) => Array.isArray(x) ? [...x] : x ? W.spotOf(x) && [...W.spotOf(x)] : null, about = (h) => ({ id: h.id, tag: h.tag ?? 'hide', by: 'player', pos: [...h.at] }), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  /** at — где ноги внутри: точка или имя метки; look — куда щель: градусы, точка или имя; exit — куда выйти (не задан — откуда зашёл); front — передний план (hideview.js): 'fir' | 'curtain' | 'coats' | { k, … } | { url } | null;
      width — ширина щели, доля кадра; eye — высота глаз внутри; peek — градусов выглядывания; reach — м; label — своя надпись. → запись; h.on = false — закрыть место. */
  S.add = (o) => {
    const h = { on: true, width: 0.5, front: null, peek: HIDES.PEEK, reach: HIDES.REACH, tag: 'hide', ...o, at: point(o.at), exit: point(o.exit) }; if (!h.id) throw new Error('Укрытию нужен id'); if (!h.at) throw new Error(`Укрытие ${h.id}: нет места ${o.at}`); if (o.exit && !h.exit) throw new Error(`Укрытие ${h.id}: нет выхода ${o.exit}`);
    const to = typeof o.look === 'number' ? null : point(o.look), out = h.exit ?? add(h.at, [0, 0, 1]), v = to ? sub(to, h.at) : sub(out, h.at); h.yaw = typeof o.look === 'number' ? o.look * DEG : Math.atan2(-v[0], -v[2]); S.remove(h.id); list.push(h); return h;
  };
  S.get = (id) => list.find((h) => h.id === id) ?? null; S.remove = (id) => { const i = list.findIndex((h) => h.id === id); if (i >= 0) { if (S.now === list[i]) S.exit({ quiet: true }); list.splice(i, 1); } };
  /** Подсветить: true — все, список имён или одно; false — погасить. Пока подсвечено, «Спрятаться» главнее вещи под прицелом. */
  S.glow = (x = true) => { S.lit = x === false || x === null ? null : x === true ? true : new Set([x].flat()); return S; };
  S.lights = (h) => h.on && S.lit !== null && (S.lit === true || S.lit.has(h.id));
  /** Ближайшее открытое укрытие: { h, dist } — для метки и бота. */
  S.closest = (from = P.pos) => { let b = null, d = Infinity; for (const h of list) { if (!h.on || S.lit && S.lit !== true && !S.lit.has(h.id)) continue; const q = h.exit ?? h.at, D = flat(q, from) + Math.abs(q[1] - from[1]) * 3; if (D < d) { d = D; b = h; } } return b && { h: b, dist: d }; };
  const offered = () => {
    if (S.now || !P.enabled || P.seat || P.held?.grab === 'drag') return null; const f = [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)]; let b = null, best = Infinity;
    for (const h of list) { if (!h.on || Math.abs(h.at[1] - P.pos[1]) > 1.2) continue; const D = Math.min(flat(h.at, P.pos), h.exit ? flat(h.exit, P.pos) : Infinity); if (D > h.reach) continue; const v = [h.at[0] - P.pos[0], 0, h.at[2] - P.pos[2]], l = Math.hypot(v[0], v[2]), c = l < 0.7 ? 1 : dot(f, v) / l; if (c < Math.cos(HIDES.CONE * DEG)) continue; const cost = D + (1 - c); if (cost < best) { best = cost; b = h; } }
    return b;
  };
  /** Что сделает главная кнопка: 'hide', 'unhide' или null — не наше дело. */
  S.will = () => S.now ? (S.phase === 'out' ? null : 'unhide') : S.near && (S.lights(S.near) || !P.aim && !P.held) ? 'hide' : null;
  S.main = () => { const w = S.will(); if (w === 'hide') return S.enter(S.near) && w; if (w === 'unhide') return S.exit() && w; return null; };
  S.enter = (x, { quiet = false } = {}) => {
    const h = typeof x === 'string' ? S.get(x) : x; if (!h || S.now) return null; P.spin = null; S.now = h; S.phase = 'in'; S.near = null; S.peek = 0; P.vel = [0, 0, 0]; P.hide = h;
    act = { t: W.t, from: [...P.pos], eye: P.eye, yaw: P.yaw, pitch: P.pitch, back: h.exit ?? [...P.pos], seen: 0, quiet, free: 0, up: 0, set: P.yaw, setP: P.pitch, inAt: W.t }; if (quiet) { act.t = -9; S.step(0); } return h;
  };
  S.exit = ({ quiet = false } = {}) => { if (!S.now || S.phase === 'out') return null; const h = S.now; P.hidden = false; S.phase = 'out'; Object.assign(act, { t: W.t, from: [...P.pos], eye: P.eye, quiet }); if (quiet) { act.t = -9; S.step(0); } return h; };
  /** Куда выйдет: точка пола снаружи или null. */
  Object.defineProperty(S, 'back', { get: () => (act ? [...act.back] : null) });
  /** Забыть, где сидели: игрока перенесли. */
  S.drop = () => { if (!S.now) return; const h = S.now; S.now = S.phase = act = null; S.peek = 0; P.hide = null; P.hidden = false; P.eye = P.eyeH; emit('hide.out', { ...about(h), sec: 0, moved: true }); };
  const seenNow = () => { if (!sees) return 0; let k = 0; for (const n of W.npcs) if (n.state === 'up' && !n.asleep) k = Math.max(k, sees(n)); return k; };
  /** Каждый такт вместо ходьбы (world.js). */
  S.step = (dt) => {
    const h = S.now, a = act, u = clamp((W.t - a.t) / HIDES.SEC), e = smooth(u); if (S.phase === 'in') {
      a.seen = Math.max(a.seen, seenNow()); P.pos = mix(a.from, h.at, e); P.eye = lerp(a.eye, h.eye ?? P.eyeH, e); P.yaw = a.yaw + angDiff(a.yaw, h.yaw) * e; P.pitch = lerp(a.pitch, 0, e); a.set = P.yaw; a.setP = P.pitch;
      if (u >= 1) { S.phase = 'inside'; P.hidden = true; a.inAt = W.t; a.yaw0 = h.yaw; if (!a.quiet) emit('hide.in', { ...about(h), seen: Math.round(a.seen * 100) / 100, front: typeof h.front === 'string' ? h.front : h.front?.k ?? null }); }
    } else if (S.phase === 'inside') {
      const m = P.enabled ? P.move[0] : 0; S.peek = lerp(S.peek, Math.abs(m) < 0.12 ? 0 : clamp(m, -1, 1), ease(dt, HIDES.TAU));
      a.free = clamp(a.free + angDiff(a.set, P.yaw), -HIDES.FREE * DEG, HIDES.FREE * DEG); a.up = clamp(a.up + P.pitch - a.setP, -HIDES.UP * DEG, HIDES.UP * DEG);
      P.yaw = a.set = h.yaw + a.free - S.peek * h.peek * DEG; P.pitch = a.setP = a.up; P.pos = add(h.at, [Math.cos(h.yaw) * S.peek * HIDES.SIDE, 0, -Math.sin(h.yaw) * S.peek * HIDES.SIDE]);
    } else {
      S.peek *= 1 - e; P.pos = mix(a.from, a.back, e); P.eye = lerp(a.eye, P.eyeH, e);
      if (u >= 1) { const sec = Math.round((W.t - a.inAt) * 10) / 10; S.now = S.phase = act = null; S.peek = 0; P.hide = null; P.hidden = false; P.eye = P.eyeH; P.prev = [...P.pos]; if (!a.quiet) emit('hide.out', { ...about(h), sec }); }
    }
  };
  /** Каждый такт после прицела: что предложить. */
  S.look = () => { const n = offered(); if (n !== S.near) { S.near = n; if (n) emit('hide.near', about(n)); } };
  return S;
}
