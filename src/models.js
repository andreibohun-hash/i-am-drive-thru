/* src/models.js — модели цеха: какие вещи уже приехали в assets/models. Новая модель — одна строка в MADE; чего нет, остаётся из деталей (props.js).
   loadModels(g) → { has(n), mesh(n) — рисунок без тела, model(n) — имя для g.props.add, raw(n) } */
import { modelOf, parseGlb } from '../kit/glb.js';
/** Вещь игры → файл цеха. */
export const MADE = { burger: 'burger', bucket: 'bucket_cup', basket: 'fries_basket', bessie: 'bessie', shaker: 'shake_machine', lever: 'lever', soda: 'soda_machine', till: 'cash_register', tentacle: 'tentacle',
  ketchup: 'ketchup', mustard: 'mustard', patty: 'patty', spatula: 'spatula', donut: 'donut', mop: 'mop', bone: 'bone', cup: 'cup', phone: 'phone', cactus: 'cactus', umbrella: 'umbrella', shades: 'sunglasses', cap: 'cap', plate: 'plate', jar: 'jar', syrup: 'syrup', fry: 'fry', rod: 'rod', card: 'card_gary' };
/** Крупное — по мере надобности: M.load(имена) ждёт файл; машину первого клиента до старта, остальные следом. */
export const LATE = ['car_cabrio', 'car_pickup', 'car_van', 'car_small', 'car_police', 'car_card', 'horse_front', 'horse_back', 'daisy', 'daisy_head'];
/** Вещь цеха держат иначе, чем лепную: оси у неё свои. */
export const HOLD = { rod: { at: [0, 0, 0.16], rot: [-132, 0, 6], scale: 0.74, grip: 'stick' }, card: { at: [0, 0.85, 0], rot: [-8, 10, 6], scale: 0.5, grip: 'wrap' }, spatula: { at: [0, 0.1, -0.11], rot: [-4, 196, 0], scale: 1.25, grip: 'stick' }, bone: { at: [0, 0.17, 0], rot: [0, 24, 20], scale: 0.42, grip: 'wrap' }, mop: { at: [0.14, 0.95, -0.28], rot: [41, 0, 32], scale: 0.72, grip: 'stick' } };
export async function loadModels(g) {
  const all = new Map(), jobs = new Map(), M = {}, get = (k, n) => { if (!jobs.has(k)) jobs.set(k, (async () => { const r = await fetch(`assets/models/${n}.glb`); if (!r.ok) throw new Error('Нет модели ' + n); const f = parseGlb(await r.arrayBuffer(), n); await g.view.models.load(f); const m = modelOf(f, f.nodes.find((x) => x.mesh !== null)); all.set(k, m); g.W.lib.set('cex-' + k, m); })()); return jobs.get(k); };
  await Promise.all(Object.entries(MADE).map(([k, n]) => get(k, n))); M.load = (names) => Promise.all(names.filter((n) => LATE.includes(n)).map((n) => get(n, n))); M.soon = (n) => LATE.includes(n);
  /** Рисунок с краской: материал paint у этой копии свой. */
  M.painted = (k, color) => { const m = all.get(k), o = g.view.models.mesh(m); m.prims.forEach(({ prim }, i) => { const e = o.children[i]; if (e?.material.name === 'paint') e.material = g.view.models.material(m.glb, prim.mat, 'dyn', { colors: !!prim.at.COLOR_0, tweak: (t) => t.color.set(color) }); }); return o; };
  M.has = (k) => all.has(k); M.raw = (k) => all.get(k); M.model = (k) => (all.has(k) ? 'cex-' + k : null); M.mesh = (k) => g.view.models.mesh(all.get(k)); return M;
}
