/* kit/blind.js — чего отсюда не видно: правила места, place.json → hide. План комнат (rooms.js) сам знает, что скрыто за стенами дома, а во дворе стен нет: там автор места перечисляет сетки и вещи сам.
   Правило: { in: { min, max }, props: ['roof'], roof: ['static_land_*'], front: ['mailbox'] } — пока место на виду, а глаза в коробке in (без in — всегда), не рисуются: названные сетки и вещи названных мест.
   Имена — как в Blender, * — что угодно. Без приставки static_ far_ dyn_ door_ — вещь, которую поставила по точке места игра: имя точки или самой вещи. props — все такие вещи этих мест.
   Без three.js. Вещь, которую унесли дальше метра, взяли или бросили, правило не прячет. */
const mask = (s) => new RegExp('^' + s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), FAR = 1, SPOT = 0.3;      // м: сдвинули дальше — рисуется всегда; вещь стоит на точке места, если ближе этого
export function createBlinds({ spots = () => [] } = {}) {
  const B = { on: true, key: '', near: false }, sets = new WeakMap(), memo = new Map(); let act = [], names = new Map();
  const rulesOf = (P) => { let L = sets.get(P); if (!L) sets.set(P, L = (P.data?.json?.hide ?? []).map((r, i) => ({ key: P.name + i, box: r.in ?? null, props: new Set(r.props ?? []), raw: r, by: new Map() }))); return L; };
  const listOf = (r, place) => { let q = r.by.get(place); if (q === undefined) { const l = [r.raw[place] ?? []].flat(); r.by.set(place, q = l.length ? { exact: new Set(l.filter((s) => !s.includes('*'))), masks: l.filter((s) => s.includes('*')).map(mask) } : null); } return q; };
  const inside = ({ min, max }, p) => p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && p[1] <= max[1] && p[2] >= min[2] && p[2] <= max[2];
  /** Какие правила действуют сейчас: list — места на виду, at — где глаза; null — смотрим откуда угодно (снимок, отражение), остаются правила без in. → сменился ли набор */
  B.look = (list, at) => { act = []; if (B.on) for (const P of list) for (const r of rulesOf(P)) if (!r.box || at && inside(r.box, at)) act.push(r); const key = act.map((r) => r.key).join(); B.near = act.some((r) => r.box); if (key === B.key) return false; B.key = key; names = memo.get(key); if (!names) { if (memo.size > 60) memo.clear(); memo.set(key, names = new Map()); } return true; };
  /** Спрятана ли сетка или вещь места по имени; made — её поставила игра. */
  B.hides = (place, name, made = false) => { if (!act.length || !place) return false; const k = place + '/' + name + (made ? '+' : ''); let v = names.get(k); if (v === undefined) names.set(k, v = act.some((r) => { if (made && r.props.has(place)) return true; const l = listOf(r, place); return !!l && (l.exact.has(name) || l.masks.some((m) => m.test(name))); })); return v; };
  /** Откуда вещь: из файла места — p.born ставит place.js; поставлена игрой — по ближайшей точке места. */
  const bornOf = (p) => { if (p.born !== undefined) return p.born; let best = null, d = SPOT; for (const s of spots()) { const at = s.at, e = at && s.place ? Math.hypot(at[0] - p.base.pos[0], at[1] - p.base.pos[1], at[2] - p.base.pos[2]) : 9; if (e < d) { d = e; best = s; } } return p.born = best ? { place: best.place, name: best.id, made: true } : null; };
  B.hidesProp = (p) => { if (!act.length) return false; const b = bornOf(p); if (!b || Math.hypot(p.pos[0] - p.base.pos[0], p.pos[1] - p.base.pos[1], p.pos[2] - p.base.pos[2]) > FAR) return false; return B.hides(b.place, b.name, b.made) || b.made && p.id !== b.name && B.hides(b.place, p.id, true); };
  return B;
}
