/* kit/place.js — место из Blender в мир кита: оболочки, вещи, двери, точки, зоны и пробы света. Без three.js, работает и в node.
   Формат — docs/PLACE-FORMAT.md. Картинку этого же места рисует kit/models.js. */
import { parseGlb, modelOf, mPoint, mSplit } from './glb.js';
import { MATS } from './world.js';
import { DEG, qRot, clamp } from './math.js';

const DENS = { plastic: 40, wood: 80, glass: 180, ceramic: 160, metal: 110, soft: 30, rubber: 18, paper: 40, food: 220, stone: 700 };      // кг на м³ габаритной коробки: вещи внутри пустые
const bare = (s) => s.replace(/\.\d{3}$/, ''), tagOf = (id) => id.replace(/[-_]?\d+$/, '');
/** Правило из таблицы: точное имя, потом метка, потом маска stool*, потом '*'. Всё складывается, частное главнее. */
export function ruleOf(table = {}, id) { const tag = tagOf(id), out = {}; for (const k of Object.keys(table).filter((k) => k.includes('*')).sort((a, b) => a.length - b.length)) if (new RegExp('^' + k.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(id)) Object.assign(out, table[k]); return Object.assign(out, table[tag], table[id]); }

/** Файлы места. url — папка места или путь к place.json; read(путь, 'json' | 'bin') — откуда брать (в node — с диска).
    first — какие комнаты нужны сразу, если место сжато по частям (tools/pack); остальные отдаёт data.feed(часть). Без частей и без first — всё сразу, как всегда. */
export async function loadPlace(url, read, { first = null } = {}) {
  const base = url.replace(/\/?(place\.json)?$/, '/'), json = await read(base + 'place.json', 'json'), file = json.glb ?? base.split('/').at(-2) + '.glb', glb = parseGlb(await read(base + file, 'bin'), file), jobs = new Map();
  const feed = (p) => { let j = jobs.get(p); if (!j) { jobs.set(p, j = Promise.all([read(base + p.file, 'bin').then((b) => glb.feed(p, b)), ...p.needs.map((id) => feed(glb.parts.find((q) => q.id === id)))])); j.catch(() => jobs.delete(p)); } return j; };      // сеть оборвалась — отказ не запоминаем: следующий запрос качает заново
  for (const id of glb.parts.length ? first ?? [] : []) if (!glb.parts.some((p) => p.id === id)) throw new Error(`Место ${url}: нет части ${id}; есть: ${glb.parts.map((p) => p.id).join(', ')}`);
  await Promise.all(glb.parts.filter((p) => !first || first.includes(p.id)).map(feed)); return { url: base, name: base.split('/').at(-2), json, glb, feed };
}
/** Проба: SH (9 или 4 на цвет, порядок 1, y, z, x, …) → средняя яркость и направление. */
export function probeOf(o) {
  const add = o.add && Object.fromEntries(Object.entries(o.add).map(([k, s]) => [k, [Math.max(0, s[0] * 0.282095), (s[3] ?? 0) * 0.162868, (s[1] ?? 0) * 0.162868, (s[2] ?? 0) * 0.162868]]));      // слой света: средняя яркость и направление одним числом на всё
  if (o.m0) return { at: o.at, m0: o.m0, m1: o.m1, add }; const sh = o.sh ?? o.coeffs; const c = Array.isArray(sh[0]) ? sh : Array.from({ length: sh.length / 3 }, (_, i) => sh.slice(i * 3, i * 3 + 3));
  return { at: o.at ?? o.pos ?? o.p, m0: [0, 1, 2].map((k) => Math.max(0, c[0][k] * 0.282095)), m1: [0, 1, 2].map((k) => [c[3][k] * 0.162868, c[1][k] * 0.162868, c[2][k] * 0.162868]), add };
}

/** Собрать место в мире. opt: props, doors, solids — таблицы правил по имени; skip — чего не ставить; joins — имя места, к которому это пристраивается (второй этаж к дому); at — сдвиг всего места не поддержан: место строится в своих метрах. */
export function buildPlace(W, data, opt = {}) {
  W.gentle = true; const { glb, json } = data, pre = (n) => /^(static|dyn|col|door|probe|zone|spot|far)_/.exec(n.name)?.[1] ?? null, own = (n) => ['dyn', 'door', 'spot', 'zone', 'probe', 'col'].includes(pre(n)), id = (n) => bare(n.name.slice(n.name.indexOf('_') + 1));
  const skip = new Set(opt.skip ?? []), P = { name: opt.name ?? data.name, data, with: opt.with ?? [], host: opt.joins ?? null, on: opt.on !== false, statics: [], props: {}, doors: {}, spots: {}, zones: {}, shells: [], probes: (json.probes ?? []).map(probeOf), reflect: json.reflect ?? json.reflections ?? [], layers: {}, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  const zoned = (id) => W.zones.some((z) => z.id === id);
  const table = (kind, name, n) => ({ ...ruleOf(json[kind], name), ...n.extras, ...ruleOf(opt[kind], name) }), up = (n) => n.up < 0 ? null : glb.nodes[n.up];
  const free = (id, has) => has(id) ? `${P.name}/${id}` : id;      // второе место: имя занято — «место/имя»; в P.props и P.zones — как в Blender
  const grow = (p) => { for (let k = 0; k < 3; k++) { P.min[k] = Math.min(P.min[k], p[k]); P.max[k] = Math.max(P.max[k], p[k]); } };
  for (const n of glb.nodes) {
    const kind = pre(n); if (!kind || skip.has(n.name) || skip.has(id(n))) continue; const name = id(n);
    if (kind === 'static' || kind === 'far') { P.statics.push(n); continue; }
    if (kind === 'col') {      // коробка остаётся коробкой, прочее — выпуклая оболочка; shape: 'mesh' — как есть, для сводов и рамп
      const o = table('solids', name, n), M = modelOf(glb, n); if (!M) continue; const p = M.body.pos, uniq = new Set(); for (let i = 0; i < p.length && uniq.size < 9; i += 3) uniq.add([p[i], p[i + 1], p[i + 2]].map((v) => Math.round(v * 500)).join());
      const { c, h } = M.box, corner = uniq.size === 8 && [...uniq].every((s) => s.split(',').every((v, k) => Math.abs(Math.abs(v / 500 - c[k]) - h[k]) < 0.006));
      const shape = o.shape === 'mesh' ? { t: 'mesh', pts: new Float32Array(p), idx: joinIdx(M) } : corner || o.shape === 'box' ? { t: 'box', c, h } : { t: 'hull', c, h, pts: new Float32Array(p) };
      P.shells.push(W.solid({ id: name, place: P.name, tag: tagOf(name), mat: guess(name) ?? 'wood', ...o, at: M.pose.pos, q: M.pose.q }, shape)); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) { const v = qRot(M.pose.q, [p[i], p[i + 1], p[i + 2]]); v.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }); grow([v[0] + M.pose.pos[0], v[1] + M.pose.pos[1], v[2] + M.pose.pos[2]]); } Object.assign(P.shells.at(-1), { span: hi.map((v, k) => v - lo[k]), top: hi[1] + M.pose.pos[1], box: lo.map((v, k) => [v + M.pose.pos[k], hi[k] + M.pose.pos[k]]) });
      continue;
    }
    if (kind === 'spot') { const { t, q } = mSplit(n.w), f = qRot(q, [0, 0, 1]); P.spots[name] = { id: name, at: t, pos: t, yaw: Math.round(Math.atan2(f[0], f[2]) / DEG), on: up(n) && own(up(n)) ? id(up(n)) : null, ...n.extras }; continue; }
    if (kind === 'zone') { const M = modelOf(glb, n), sp = mSplit(n.w), size = n.extras.size ?? (M ? M.box.h.map((v) => v * 2) : sp.s.map((v) => Math.abs(v) * 2)), c = M ? mPoint([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...sp.t, 1], qRot(sp.q, M.box.c)) : sp.t; P.zones[name] = W.zone({ id: free(name, zoned), tag: tagOf(name), ...n.extras, ...ruleOf(opt.zones, name), at: [c[0], c[1] - size[1] / 2, c[2]], size, q: sp.q }); continue; }
    if (kind === 'dyn' || kind === 'door') {
      const M = modelOf(glb, n, { skip: own }); if (!M) continue; const key = free(name, (k) => W.lib.has(k)), pid = free(name, W.prop); W.lib.set(key, M); const o = table(kind === 'dyn' ? 'props' : 'doors', name, n); if (o.skip) continue; const mat = o.mat ?? guess(name) ?? (kind === 'door' ? 'wood' : 'plastic'), h = M.box.h, big = Math.max(...h) * 2;
      const mass = o.mass ?? clamp(Math.round(8 * h[0] * h[1] * h[2] * DENS[mat] * 100) / 100, 0.08, 60), base = { id: pid, tag: tagOf(name), mat, mass, model: key, at: M.pose.pos, q: M.pose.q };
      if (kind === 'door') P.doors[name] = W.addProp({ ...base, tag: 'door', fixed: true, use: { toggle: true, turn: o.move ? undefined : [0, o.deg ?? 95, 0], move: o.move, sec: o.sec ?? 0.5, ...(typeof o.use === 'object' ? o.use : null) }, ...pick(o, ['tag', 'label', 'data']) });
      else P.props[name] = W.addProp({ ...base, grab: big < 0.5 && mass < 5 ? 'one' : mass < 45 ? 'two' : 'drag', ...((MATS[mat].brk ?? 99) < 5 && { breakable: true }), ...o, id: pid, at: M.pose.pos, model: key });
      Object.assign(P.doors[name] ?? P.props[name], { place: P.name, born: { place: P.name, name: n.name.replace(/\.\d{3}$/, '') } });
    }
  }
  // дверь, за которой пока заглушка чужого места (оболочка с unless), заперта, пока его нет; своё слово — needs у двери
  for (const p of Object.values(P.doors)) if (p.spec.needs === undefined) { const c = W.center(p); for (const s of P.shells) if (s.unless && s.box.every(([lo, hi], k) => c[k] > lo - 0.35 && c[k] < hi + 0.35)) p.spec.needs = s.unless; }
  // слои света: лампа, гирлянда, телевизор — каждый со своей силой и цветом; считает их kit/layers.js, здесь только «что включено»
  for (const k of new Set([...Object.keys(json.layers ?? {}), ...(json.lightmaps ?? []).flatMap((l) => (l.add ?? []).flatMap((a) => a.layers)), ...P.probes.flatMap((p) => Object.keys(p.add ?? {}))])) { const o = json.layers?.[k] ?? {}, v = o.level ?? 1; P.layers[k] = { id: k, color: o.color ?? [1, 1, 1], flicker: o.flicker ?? null, level: v, from: v, at: 0, sec: 0 }; }
  /** Сменить свет: place.light('lamp', 1, 0.3) — сила и за сколько секунд; четвёртым — { color, flicker }. '*' в имени — сразу несколько. */
  P.light = (name, level = 1, sec = 0.2, o = {}) => { const re = name.includes('*') ? new RegExp('^' + name.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$') : null, list = Object.values(P.layers).filter((l) => re ? re.test(l.id) : l.id === name); if (!list.length) throw new Error(`Место ${P.name}: нет слоя света ${name}`); for (const l of list) Object.assign(l, { from: P.levelOf(l), level, at: W.t, sec }, o); return P; };
  P.levelOf = (l) => { l = typeof l === 'string' ? P.layers[l] : l; const k = l.sec > 0 ? clamp((W.t - l.at) / l.sec) : 1; return l.from + (l.level - l.from) * k; };
  for (const z of json.zones ?? []) if (!P.zones[z.id]) P.zones[z.id] = W.zone({ tag: tagOf(z.id), ...ruleOf(opt.zones, z.id), ...zoneBox(z), id: free(z.id, zoned) });
  for (const [k, s] of Object.entries(json.spots ?? {})) P.spots[k] ??= { id: k, yaw: 0, ...(Array.isArray(s) ? { at: s } : s) }; for (const s of Object.values(P.spots)) { s.pos = s.at; s.place = P.name; if (!W.spots.has(s.id)) W.spots.set(s.id, s); W.spots.set(P.name + '/' + s.id, s); }
  if (!P.shells.length) for (const n of P.statics) { const M = modelOf(glb, n), pos = M.body.pos; P.shells.push(W.solid({ id: n.name, tag: 'static', mat: 'wood', at: M.pose.pos, q: M.pose.q }, { t: 'mesh', pts: new Float32Array(pos), idx: joinIdx(M) })); for (let i = 0; i < pos.length; i += 3) { const v = qRot(M.pose.q, pos.slice(i, i + 3)); grow(v.map((x, k) => x + M.pose.pos[k])); } }      // оболочек нет — ходим по самой сетке
  return P;
}
/** Стёкла в стенах: коробки [от, до] цельных кусков прозрачной сетки static_…glass…. Проёма в оболочке под ними может и не быть — ходить сквозь окно незачем, а смотреть можно. Комнаты, которые ещё не приехали, добавятся следующим вызовом. */
export function panesOf(P) {
  const { glb } = P.data, all = P.panes ??= new Map();
  for (const n of P.statics) {
    if (n.mesh === null || all.has(n) || glb.partOf(n.mesh)?.fed === false) continue; const list = [], defs = glb.json.meshes[n.mesh].primitives.map((p) => glb.materials[p.material]); all.set(n, list); if (!defs.some((m) => m?.alphaMode === 'BLEND' && /glass|window|pane/i.test(n.name + m.name))) continue;
    glb.mesh(n.mesh).prims.forEach(({ at, idx }, k) => {
      if (defs[k]?.alphaMode !== 'BLEND') return; const p = at.POSITION.a, N = at.POSITION.count, up = Array.from({ length: N }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Map(), box = new Map();
      for (let i = 0; i < N; i++) { const key = [0, 1, 2].map((j) => p[i * 3 + j].toFixed(4)).join(); if (seen.has(key)) up[top(i)] = top(seen.get(key)); else seen.set(key, i); } for (let i = 0; i < idx.length; i += 3) { up[top(idx[i])] = top(idx[i + 1]); up[top(idx[i + 1])] = top(idx[i + 2]); }
      for (let i = 0; i < N; i++) { const q = mPoint(n.w, [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]), r = top(i), b = box.get(r); if (!b) box.set(r, [[...q], [...q]]); else q.forEach((v, j) => { b[0][j] = Math.min(b[0][j], v); b[1][j] = Math.max(b[1][j], v); }); }
      for (const [a, b] of box.values()) if (Math.min(b[0] - a[0], b[2] - a[2]) < 0.12 && Math.max(b[0] - a[0], b[2] - a[2]) > 0.3 && b[1] - a[1] > 0.3) list.push([a, b]);
    });
  }
  return [...all.values()].flat();
}
/** Место пристроено к другому: лампа с одним именем — одна на оба, гаснет и загорается вместе; слои пристройки включаются и через хозяина: house.light('mia_lamp', 0). */
export function shareLight(host, P) { for (const k in P.layers) P.layers[k] = host.layers[k] ??= P.layers[k]; }
/** Заглушки: оболочки с unless: 'upper' стоят, только пока места upper нет на виду. Зовётся, когда место показали или спрятали. → сколько переставлено */
export function swapStubs(W, places) { let n = 0; const on = new Set(places.filter((P) => P.on).map((P) => P.name)); for (const P of places) for (const s of P.shells) if (s.unless && !!s.gone !== on.has(s.unless)) { s.gone = !s.gone; for (const c of s.cols) c.setEnabled(!s.gone); n++; } if (n) W.roads(); return n; }
/** Зона коробкой min–max — так пишет стенд. */
const zoneBox = (z) => z.min && z.max && !z.size ? { ...z, at: [(z.min[0] + z.max[0]) / 2, z.min[1], (z.min[2] + z.max[2]) / 2], size: [0, 1, 2].map((k) => z.max[k] - z.min[k]) } : z;
const joinIdx = (M) => { const out = []; let base = 0; for (const { prim } of M.prims) { for (const i of prim.idx) out.push(i + base); base += prim.at.POSITION.count; } return new Uint32Array(out); };
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const WORDS = [[/glass|window|bottle|jar|bulb/, 'glass'], [/mug|cup|plate|bowl|vase|gnome|pot$|jug|dish|tile/, 'ceramic'], [/pan|tin|can|metal|steel|chrome|register|kettle|toaster|fridge|cone_|bell/, 'metal'], [/sofa|cushion|pillow|cloth|towel|plush|rug|curtain/, 'soft'], [/duck|ball|cone|tire|boot/, 'rubber'], [/book|paper|^box|carton|card|magazine|news/, 'paper'], [/apple|lemon|banana|cake|pie|bread|burger|fries|donut|egg|food|fruit/, 'food'], [/floor|wall|ceil|stone|brick|concrete/, 'stone'], [/wood|stool|chair|table|shelf|cabinet|counter|crate|door/, 'wood']];
const guess = (name) => WORDS.find(([r]) => r.test(name.toLowerCase()))?.[1] ?? null;
