/* kit/patrol.js — обход: идёт по точкам, у каждой останавливается и осматривается. Голова поворачивается первой, за ней луч, тело — последним:
   по голове игрок видит, куда сейчас посветят. Заметил — встал и светит; потерял — проверяет, где видел в последний раз, и возвращается к обходу.
   Без картинки: в node ходит так же. */
import { clamp, lerp, ease, add, sub, len, flat, angDiff, DEG } from './math.js';

export const PATROL = {
  LEAD: 0.4,                 // с: на столько голова и луч опережают тело
  HOLD: 1.15,                // с: сколько смотрит в каждую сторону
  AHEAD: 2.8,                // м: на ходу смотрит и светит на столько вперёд по дороге — в поворот заглядывает заранее
  SWING: 15, PERIOD: 2.7,    // на ходу луч гуляет: градусов в сторону, секунд туда-обратно
  STOP: 0.5, STAY: 0.25,     // с какого g.sees прерывается и сколько секунд оно должно продержаться
  LOSE: 2.2,                 // с: столько не видит — «потерял»
  STUCK: 6,                  // с: столько не сдвинулся — идёт к следующей точке
  SAY: 8,                    // с: реже этого вслух не говорит
  TAKE: 1.1,                 // с: столько ахает на само место, потом разворачивается в комнату — лицом к зрителю, но мимо него
  GASP: 0.45, REACT: 3.2,    // с: посмотрел на место — и через столько ахнул; сколько длится реакция, если не задано
};
/** W — мир, torch — фонарик места, sees — g.sees. head: true — поворачивать голову самому: в node её некому рисовать. */
export function createPatrol({ W, torch, sees, emit = () => {}, head = false }) {
  const P = W.player, all = new Map(), S = { all }; W.patrol = S;
  const yawTo = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]), mine = (q) => torch.by === q.n.id;
  const spot = (x) => x.at && !Array.isArray(x) ? x : { at: x };      // у массивов есть свой at()
  const send = (q, kind, more) => emit(kind, { id: q.n.id, npc: q.n.id, tag: q.n.tag, by: q.n.id, pos: [...q.n.pos], ...more });

  /** Точка на дороге в far метрах впереди; дорога короче — дальше по прямой. */
  function ahead(n, path, far) {
    let a = n.pos, d = null; for (const b of path) { const l = flat(a, b); if (l > 0.05) { d = [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l]; if (l >= far) return [a[0] + d[0] * far, a[1], a[2] + d[2] * far]; } far -= l; a = b; }
    d ??= [Math.sin(n.yaw), 0, Math.cos(n.yaw)]; return [a[0] + d[0] * far, a[1], a[2] + d[2] * far];
  }
  /** Куда смотреть у точки: список из градусов (от того, как подошёл), имён, [x, y, z] и функций. Ничего не задано — сам выбирает до трёх сторон, где дальше видно. */
  function around(n, look) {
    const at = (a, d) => [n.pos[0] + Math.sin(a) * d, n.pos[1] + 0.7, n.pos[2] + Math.cos(a) * d]; if (look !== undefined && look !== null) return [look].flat().map((x) => typeof x === 'number' ? at(n.yaw + x * DEG, 3.5) : x);
    const eye = [n.pos[0], n.pos[1] + n.height * 0.75, n.pos[2]], ways = []; for (let i = 0; i < 12; i++) { const a = n.yaw + (i / 12) * Math.PI * 2, h = W.ray(eye, [eye[0] + Math.sin(a) * 6, eye[1] - 0.3, eye[2] + Math.cos(a) * 6], { ignore: [n.id] }); ways.push({ a, d: h.clear ? 6 : len(sub(h.pos, eye)) }); }
    const out = []; for (const w of ways.sort((a, b) => b.d - a.d)) if (out.length < 3 && (!out.length || w.d > 1.3) && out.every((o) => Math.abs(angDiff(o.a, w.a)) > 55 * DEG)) out.push(w);
    out.sort((a, b) => angDiff(n.yaw, a.a) - angDiff(n.yaw, b.a)); if (Math.abs(angDiff(n.yaw, out.at(-1).a)) < Math.abs(angDiff(n.yaw, out[0].a))) out.reverse(); return out.map((w) => at(w.a, Math.min(w.d, 3.8)));
  }
  const point = (q, x) => typeof x === 'function' ? x(q.c) : W.gazeAt(x, q.n);
  const say = (q, x) => { x = typeof x === 'function' ? x(q.c) : x; if (x) { q.said = W.t; q.c.say(x); } };
  const phase = (q, name) => { q.phase = name; q.at = W.t; if (mine(q) && torch.target !== q.beam) torch.aim(q.beam, { sec: 0.42 }); };

  /** В путь: сперва голова и луч, через LEAD — тело. */
  function go(q) {
    const n = q.n, p = q.check ?? q.points[q.i]; if (!p) return end(q); const to = p.see ? W.standAt(n, p.see, p.near) : W.spotOf(p.at, n); if (!to) throw new Error(`Обход ${n.id}: не знаю точки ${p.at}`);
    W.stop(n); n.asleep = false; W.goTo(n, p.see || Array.isArray(p.at) ? to : p.at, { near: p.see ? 0.15 : p.near ?? (q.check ? 0.9 : 0.15), speed: p.speed ?? q.opt.speed, run: p.run ?? q.opt.run }); n.goal.live = false; n.stay = W.t + PATROL.LEAD; n.path = W.wayTo(n, to); q.mark = [...n.pos]; q.markAt = W.t + PATROL.LEAD; phase(q, 'walk');
  }
  function arrive(q) {
    const n = q.n, p = q.check ?? q.points[q.i]; if (p.see) return react(q, p); q.looks = around(n, p.look ?? q.opt.look); q.hold = Math.max(0.5, (p.wait ?? q.opt.wait ?? q.looks.length * PATROL.HOLD) / Math.max(1, q.looks.length)); q.j = 0; phase(q, 'look'); n.stay = W.t + PATROL.LEAD;
    send(q, 'patrol.point', { point: typeof p.at === 'string' ? p.at : [...n.pos], i: q.check ? -1 : q.i, check: !!q.check }); if (q.off || all.get(n.id) !== q) return; const L = q.opt.say; if (p.say) say(q, p.say); else if (!q.check && L && W.t - q.said > PATROL.SAY) say(q, Array.isArray(L) ? L[q.line++ % L.length] : L);
  }
  /** Нашёл пакость: смотрит на неё, ахает, говорит, стоит столько, сколько длятся жесты. */
  function react(q, p) {
    const n = q.n, l = [p.pose ?? 'gasp'].flat().map((x) => typeof x === 'string' ? { name: x, sec: null } : x); q.acts = p.pose === null ? [] : l; q.j = -1; q.watch = 0; q.out = null; q.seen = false; q.next = PATROL.GASP; phase(q, 'react'); n.look = [...p.see]; n.stay = W.t + PATROL.LEAD * 0.5; send(q, 'inspect.come', { at: [...p.see], what: p.what });
  }
  /** Видит ли игрок лицо: человек в кадре и не заслонён. Из укрытия ветки и шторы у самых глаз не мешают. */
  function watched(n) {
    const e = W.eye(), h = W.headOf(n), v = sub(h, e), D = len(v), d = W.dir(), c = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / D; if (c < 0.82 || D > 12) return false; const s = P.hidden ? Math.min(1.4, D * 0.5) / D : 0; return W.ray(add(e, [v[0] * s, v[1] * s, v[2] * s]), h, { ignore: [n.id, ...(P.held ? [P.held.id] : [])] }).clear;
  }
  function stepReact(q, dt) {
    const n = q.n, p = q.check, t = W.t - q.at; if (!p) return go(q); q.to = add(p.see, [Math.sin(t * 3) * 0.12, Math.cos(t * 2.3) * 0.08, 0]);
    if (t >= q.next) {
      if (q.j < 0) { const S = q.acts.length ? q.acts : [{ sec: 0 }]; q.total = p.sec ?? Math.max(PATROL.REACT, S.reduce((a, x) => a + (x.sec ?? 1.5), 0)); if (p.mood !== null) q.c.mood(p.mood ?? 'surprised', q.total); if (p.say) say(q, p.say); send(q, 'inspect', { at: [...p.see], what: p.what, sec: q.total }); if (q.off || q.check !== p) return; }
      if (++q.j < q.acts.length) { const a = q.acts[q.j], sec = a.sec ?? Math.max(1.5, (q.total - (t - PATROL.GASP)) / (q.acts.length - q.j)); q.c.play(a.name, sec); q.next = t + sec; } else q.next = Infinity;
    }
    if (q.j >= 0 && !q.out && q.acts.length && p.face !== false && t > PATROL.GASP + PATROL.TAKE && flat(n.pos, P.pos) < 12 && Math.abs(P.pos[1] - n.pos[1]) < 2.4) { const y = yawTo(n.pos, P.pos), d = angDiff(y, n.yaw), a = y + Math.sign(d || 1) * Math.min(Math.abs(d), 38 * DEG); q.out = [n.pos[0] + Math.sin(a) * 4, n.pos[1] + n.height * 0.8, n.pos[2] + Math.cos(a) * 4]; n.look = q.out; }
    if (q.out) q.to = [q.out[0], n.pos[1] + 0.2, q.out[2]];
    if (q.j >= 0 && !q.seen) { q.watch = watched(n) ? q.watch + dt : 0; if (q.watch > 0.35) { q.seen = true; send(q, 'inspect.seen', { at: [...p.see], what: p.what, dist: Math.round(flat(n.pos, P.pos) * 100) / 100 }); if (q.off || q.check !== p) return; } }
    if (t > PATROL.GASP + (q.total ?? 9)) { send(q, 'inspect.done', { at: [...p.see], what: p.what, seen: q.seen }); if (q.off || q.check !== p) return; next(q); }
  }
  function next(q) { if (q.check) { q.check = q.later ?? null; q.later = null; } else if (++q.i >= q.points.length) { if (q.opt.loop === false) return end(q); q.i = 0; } go(q); }
  function end(q) { free(q); all.delete(q.n.id); send(q, 'patrol.done'); }
  const free = (q) => { q.n.look = null; q.n.stay = 0; if (torch.target === q.beam) torch.aim(null); };

  function step1(q, dt) {
    const n = q.n; if (W.npc(n.id) !== n) { all.delete(n.id); return; } if (q.off) return; if (n.state !== 'up' || n.asleep) { q.redo = true; return; } if (q.redo) { q.redo = false; if (q.phase !== 'spot') return go(q); }
    const k = q.k = sees(n), stop = q.opt.stop ?? PATROL.STOP;
    if (q.phase === 'react') return stepReact(q, dt);      // ахает — не до поисков
    if (q.phase !== 'spot') { q.held = stop !== false && k >= stop ? q.held + dt : 0; if (q.held >= PATROL.STAY) { W.stop(n); q.held = 0; q.last = [...P.pos]; q.lost = W.t; n.stay = W.t + PATROL.LEAD * 0.5; phase(q, 'spot'); send(q, 'patrol.spot', { k, dist: Math.round(flat(n.pos, P.pos) * 100) / 100, seen: [...P.pos] }); return; } }
    if (q.phase === 'walk') {
      if (!n.goal || n.goal.quiet) return arrive(q); if (flat(n.pos, q.mark) > 0.3) { q.mark = [...n.pos]; q.markAt = W.t; } else if (W.t - q.markAt > (q.check ? PATROL.STUCK / 3 : PATROL.STUCK)) { if (q.check?.see && flat(n.pos, q.check.see) < 3) { W.stop(n); return arrive(q); } return next(q); }
      const a = ahead(n, n.path?.length ? n.path : [n.pos], PATROL.AHEAD); n.look = [a[0], a[1] + n.height * 0.6, a[2]]; const t = (W.t - q.t0) * Math.PI * 2 / PATROL.PERIOD, s = Math.sin(t) * PATROL.SWING * DEG, y = yawTo(n.pos, a) + s, d = Math.max(2, flat(n.pos, a)); q.to = [n.pos[0] + Math.sin(y) * d, n.pos[1] + 0.5 + Math.sin(t * 0.63) * 0.45, n.pos[2] + Math.cos(y) * d];
    } else if (q.phase === 'look') {
      const j = Math.floor((W.t - q.at) / q.hold); if (j >= q.looks.length) return next(q); if (j !== q.j) { q.j = j; n.stay = W.t + PATROL.LEAD; }
      const x = q.looks[j], p = point(q, x); if (!p) return; n.look = x && typeof x === 'string' ? x : p; const u = (W.t - q.at) / q.hold - j, a = yawTo(n.pos, p) + Math.PI / 2, w = Math.sin(u * Math.PI * 2) * Math.min(0.7, flat(n.pos, p) * 0.2); q.to = [p[0] + Math.sin(a) * w, p[1] - 0.15 + Math.cos(u * Math.PI * 2) * 0.2, p[2] + Math.cos(a) * w];
    } else if (q.phase === 'spot') {
      if (k > 0.05) { q.last = [...P.pos]; q.lost = W.t; } const live = k > 0.05; n.look = live ? 'player' : add(q.last, [0, P.eyeH * 0.7, 0]); q.to = live ? W.gazeAt('belly', n) : add(q.last, [Math.sin(W.t * 2.4) * 0.5, 0.8, Math.cos(W.t * 1.9) * 0.5]);
      if (W.t - q.lost > PATROL.LOSE) { send(q, 'patrol.lost', { last: [...q.last] }); if (q.off || all.get(n.id) !== q || q.phase !== 'spot') return; if (q.check?.see) q.later = q.check; if (q.opt.seek !== false) q.check = { at: q.last }; go(q); }
    }
  }
  const make = (c, n, points, opt) => { const q = { c, n, points: points.map(spot), opt, i: opt.from ?? 0, j: 0, looks: [], phase: 'walk', at: 0, k: 0, held: 0, said: -99, line: 0, t0: W.t, to: null, check: null, off: false }; q.beam = () => q.to ?? add(n.pos, [Math.sin(n.yaw) * 3, 0.5, Math.cos(n.yaw) * 3]); all.set(n.id, q); return q; };
  /** Послать в обход: точки — имя, [x, y, z] или { at, look, say, wait, speed }. Без списка — продолжить с того же места; null — кончить. */
  S.set = (c, n, points, opt = {}) => {
    const old = all.get(n.id); if (points === undefined) { if (old) { old.off = false; go(old); } return; }
    if (old) { W.stop(n); free(old); all.delete(n.id); } if (!points) return; go(make(c, n, Array.isArray(points) && typeof points[0] !== 'number' ? points : [points], opt));
  };
  /** Отвлечься на место: сходит, осмотрится, скажет и вернётся к обходу. Обхода нет — сходит и останется там. */
  S.check = (c, n, at, opt = {}) => { const q = all.get(n.id) ?? make(c, n, [], {}); q.off = false; q.check = { ...opt, at }; go(q); };
  /** Найти пакость: подойти туда, откуда видно, посмотреть, ахнуть, сказать — и дальше по обходу. x — имя, вещь или [x, y, z] на её высоте; место запоминается сразу, вещи уже может не быть. */
  S.inspect = (c, n, x, { near = 1.1, ...o } = {}) => { const see = W.gazeAt(x, n); if (!see) throw new Error(`Обход ${n.id}: не знаю места ${x}`); const what = o.what ?? (typeof x === 'string' ? x : x?.id ?? null), q = all.get(n.id) ?? make(c, n, [], {}); q.off = false; q.total = null; q.check = { ...o, what, near, see: [...see], at: see }; go(q); };
  S.pause = (n) => { const q = all.get(n.id); if (q && !q.off) { q.off = true; free(q); } };
  /** Чем занят: 'walk', 'look', 'spot', 'check', 'react' или null. */
  S.of = (n) => { const q = all.get(n.id); return !q || q.off ? null : q.check && q.phase !== 'spot' && q.phase !== 'react' ? 'check' : q.phase; };
  S.clear = () => { for (const q of all.values()) free(q); all.clear(); };
  S.step = (dt) => {
    for (const q of [...all.values()]) step1(q, dt);
    if (head) for (const q of all.values()) { const n = q.n, p = n.look ? W.gazeAt(n.look, n) : null; n.headYaw = lerp(n.headYaw, p && n.state === 'up' ? clamp(angDiff(n.yaw, yawTo(n.pos, p)), -1.15, 1.15) * 0.8 : 0, ease(dt, 0.11)); }
  };
  return S;
}
