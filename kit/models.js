/* kit/models.js — модели и места из GLB на экране: материалы, текстуры, карты освещения, контур. Мир их же узлы видит через kit/place.js. */
import { THREE } from './three.js';
import { mPoint, mSplit, mMul, isLate } from './glb.js';
import { qMul } from './math.js';
import { pieces, SHADE } from './shade.js';
import { planPile, createPile } from './pile.js';
import { lateAttr } from './thrift.js';
import { createPress, PRESS } from './press.js';

const WRAP = { 33071: 'ClampToEdgeWrapping', 33648: 'MirroredRepeatWrapping', 10497: 'RepeatWrapping' };

/** Список имён, где * — что угодно → проверка. */
const maskOf = (list) => { if (!list) return null; const set = new Set(list.filter((x) => !x.includes('*'))), re = list.filter((x) => x.includes('*')).map((x) => new RegExp('^' + x.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')); return (n) => set.has(n) || re.some((r) => r.test(n)); };
const srcOf = (o) => o.extensions?.EXT_texture_webp?.source ?? o.source;
/** small — телефон: если видеокарта не умеет сжатые картинки, крупные берём вдвое меньше. */
export function createModels({ view, light, renderer, theme, small = false }) {
  const many = !!renderer.extensions.get('WEBGL_multi_draw'), packs = new Map(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), press = createPress(renderer), M = { packs, piles: true, press };
  const RAW = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }, full = new WeakMap(), sizeOf = (im) => full.get(im) ?? [im.width, im.height], bitmap = async (blob) => { let im; try { im = await createImageBitmap(blob, RAW); } catch { im = await createImageBitmap(blob); } const { width: w, height: h } = im; if (small && !press.on && Math.max(w, h) >= 1024) try { const q = await createImageBitmap(im, { ...RAW, resizeWidth: w >> 1, resizeHeight: h >> 1, resizeQuality: 'medium' }); im.close(); im = q; } catch { /* не умеет уменьшать — оставим как есть */ } full.set(im, [w, h]); return im; };
  const fetched = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Нет файла ${url} (${r.status})`); return r.blob(); }, file = async (url) => bitmap(await fetched(url));
  const texOf = (img, color, channel = 0) => { const t = new THREE.Texture(img); t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.channel = channel; t.needsUpdate = true; t.userData.size = [img.width, img.height]; return t; };
  /* Раскодированная картинка нужна только до видеокарты, а весит вчетверо больше точек: дом с улицей — 800 МБ мимо кучи JS, из-за таких телефон и закрывает вкладку. Поэтому: ушла на видеокарту, все её материалы собраны — закрыта. */
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), shut = new WeakSet(), close = (im) => { if (typeof ImageBitmap === 'undefined' || !(im instanceof ImageBitmap) || shut.has(im)) return 0; const n = im.width * im.height * 4; shut.add(im); im.close(); return n; }, road = new Map(), sent = (t) => renderer.properties.get(t).__version === t.version && !road.has(t);      // road — ещё в пути: едет на видеокарту полосами
  const keyOf = (ref, color) => JSON.stringify([ref.index, color, ref.texCoord ?? 0, ref.extensions?.KHR_texture_transform]);
  /** Кому из материалов нужна картинка: номер картинки → [{ mat, key, color }]. Материалы, которыми ничего не покрыто, не в счёт. */
  const usersOf = (P) => { if (P.users) return P.users; const { materials: L, textures: T, json } = P.glb, by = P.users = new Map(), live = new Set((json.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.material))); L.forEach((o, i) => { if (!live.has(i)) return; const p = o.pbrMetallicRoughness ?? {}; for (const [ref, color] of [[p.baseColorTexture, true], [p.metallicRoughnessTexture, false], [o.normalTexture, false], [o.emissiveTexture, true], [o.occlusionTexture, false]]) if (ref) { const s = srcOf(T[ref.index]); by.set(s, [...by.get(s) ?? [], { mat: i, key: keyOf(ref, color), base: ref === p.baseColorTexture }]); } }); return by; };
  const mean = (P, src) => { let c = P.means.get(src); if (!c) { dot.drawImage(P.imgs[src], 0, 0, 1, 1); P.means.set(src, c = dot.getImageData(0, 0, 1, 1).data); } return c; };
  /** Закрыть картинки этого файла, которые своё отслужили. → сколько байт отпущено */
  M.spare = (P) => { let n = 0; for (const [src, list] of usersOf(P)) { const im = P.imgs[src]; if (!im || shut.has(im) || !list.every((u) => { if (P.pile?.of.has(u.mat)) return !P.pile.left.has(u.mat); const t = P.texs.get(u.key); return t && sent(t); })) continue; if (list.some((u) => u.base)) mean(P, src); n += close(im); } return n; };
  M.open = () => { let n = 0; const all = new Set([...packs.values()].flatMap((P) => [...P.imgs, ...[...P.texs.values()].map((t) => t.image)])); for (const im of all) if (im && !shut.has(im)) n += im.width * im.height * 4; return n; };      // сколько байт раскодированных картинок моделей ещё держим
  /** Раскодировать картинки заранее: потом материалы собираются сразу, без догрузки на глазах. */
  M.load = async (glb, base = '', place = null) => {
    if (packs.has(glb)) return packs.get(glb); const P = { glb, place, imgs: [], mats: new Map(), geos: new Map(), late: new Map(), texs: new Map(), means: new Map(), far: new Set(), base, glows: [], blobs: [] }; packs.set(glb, P); await press.ready;
    const wait = new Set(glb.parts.filter((p) => !p.fed).flatMap((p) => p.images)); await Promise.all((glb.json.images ?? []).map((_, i) => wait.has(i) ? null : decode(P, i))); for (const p of glb.parts) if (p.fed) p.ready = true;
    if (place && M.piles) { const thin = small && !press.on, plan = planPile(glb, (i) => P.imgs[i] ? sizeOf(P.imgs[i]) : glb.json.images[i].extras?.size ?? null); if (plan) { if (thin) for (const k of ['col', 'nor', 'orm']) plan[k] = Math.max(1, plan[k] >> 1); P.pile = createPile({ renderer, glb, plan, image: (i) => P.imgs[i], aniso, press }); await P.pile.fill(); M.spare(P); } } return P;
  };
  const decode = async (P, i) => { const o = P.glb.image(i), b = o.bytes ? new Blob([o.bytes], { type: o.mime }) : await fetched(P.base + o.uri); P.imgs[i] = await bitmap(b); if (P.place) P.blobs[i] = b; };      // blobs — сжатый файл картинки места: из него она вернётся, когда место снова покажут
  /** Раскодированная картинка по ссылке материала: { index }. */
  M.imageOf = (glb, ref) => packs.get(glb).imgs[srcOf(glb.textures[ref.index])];
  /** Приехала часть места: её картинки раскодированы — вещи и стены из неё уже можно рисовать. */
  M.feed = async (glb, part) => { const P = packs.get(glb); await Promise.all(part.images.filter((i) => !P.imgs[i]).map((i) => decode(P, i))); await P.pile?.fill(() => new Promise((ok) => setTimeout(ok, 6))); part.ready = true; };
  function texture(P, ref, color) {
    if (!ref) return null; const tr = ref.extensions?.KHR_texture_transform, key = keyOf(ref, color); let t = P.texs.get(key); if (t) return t;
    const o = P.glb.textures[ref.index], s = P.glb.samplers[o.sampler] ?? {}, src = srcOf(o), wraps = [s.wrapS ?? 10497, s.wrapT ?? 10497].map((w) => THREE[WRAP[w]]), same = twins.get(P.imgs[src])?.get([color, ...wraps].join()); if (!same && shut.has(P.imgs[src])) { console.warn(`${P.glb.name}: картинка ${src} уже отпущена — вместо неё средний цвет`); const c = mean(P, src), d = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), x = d.getContext('2d'); x.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; x.fillRect(0, 0, 1, 1); P.imgs[src] = d; } t = texOf(P.imgs[src], color, tr?.texCoord ?? ref.texCoord ?? 0); [t.wrapS, t.wrapT] = wraps; t.userData.blob = P.blobs[src] ?? null; t.userData.solid = !color || (usersOf(P).get(src) ?? []).every((u) => (P.glb.materials[u.mat].alphaMode ?? 'OPAQUE') === 'OPAQUE');
    if (tr) { if (tr.offset) t.offset.fromArray(tr.offset); if (tr.scale) t.repeat.fromArray(tr.scale); if (tr.rotation) t.rotation = tr.rotation; } if (same) adopt(t, same); P.texs.set(key, t); return t;
  }
  /** Материал glTF → three. kind: 'dyn' — свет из проб, 'static' — карта освещения lm, 'far' — задник, светит сам. */
  M.material = (glb, i, kind = 'dyn', { lm = null, colors = false, skin = false, room = null, layer = null, tweak } = {}) => {
    const P = packs.get(glb), pile = !tweak && !skin && (kind === 'static' || kind === 'dyn') && P.pile?.of.has(i); if (pile) { i = 'стопка'; colors = true; layer = null; }
    const key = [i, kind, lm?.file ?? '', colors, skin, room?.id ?? '', layer ?? ''].join(); let m = tweak ? null : P.mats.get(key); if (m) return m;
    if (pile) { m = P.pile.teach(new THREE.MeshStandardMaterial({ name: 'стопка' })); if (lm && kind === 'static') { m.lightMap = lm.tex; m.lightMapIntensity = lm.range; if (lm.adds) m.userData.adds = lm.adds; } m.userData.place = P.place; m.userData.pile = true; light.teach(m, lm ? 'static' : 'dyn', room); P.mats.set(key, m); return m; }
    const o = glb.materials[i] ?? {}, p = o.pbrMetallicRoughness ?? {}, x = o.extensions ?? {}, c = p.baseColorFactor ?? [1, 1, 1, 1], blend = o.alphaMode === 'BLEND', orm = texture(P, p.metallicRoughnessTexture, false), coat = x.KHR_materials_clearcoat;
    const col = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace), map = texture(P, p.baseColorTexture, true), common = { name: o.name, color: col, map, vertexColors: colors, transparent: blend, opacity: c[3], alphaTest: o.alphaMode === 'MASK' ? o.alphaCutoff ?? 0.5 : 0, side: o.doubleSided && kind === 'static' && !blend ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !blend };
    const power = x.KHR_materials_emissive_strength?.emissiveStrength ?? 1, e = o.emissiveFactor, lamp = e && e.some((v) => v > 0) && !o.emissiveTexture && !p.baseColorTexture;      // лампа, неон, экран: ровный свет, цвет — в вершинах или в emissiveFactor
    if (kind === 'far' || lamp) {
      const same = 'glow' + power + colors + (colors ? '' : e) + (layer ?? ''); if (lamp && (m = P.mats.get(same))) { P.mats.set(key, m); return m; }
      m = new THREE.MeshBasicMaterial({ ...common, fog: false }); if (o.emissiveTexture) m.map = texture(P, o.emissiveTexture, true); if (lamp) m.color.setRGB(...(colors ? [1, 1, 1] : e), THREE.LinearSRGBColorSpace); m.color.multiplyScalar(power); P.far.add(m); if (layer) P.glows.push({ m, layer, full: m.color.clone() }); m.userData.place = P.place; P.mats.set(key, m); if (lamp) P.mats.set(same, m); return m;
    }
    m = new (coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ ...common, metalness: p.metallicFactor ?? 1, roughness: p.roughnessFactor ?? 1, roughnessMap: orm, metalnessMap: (p.metallicFactor ?? 1) > 0 ? orm : null, normalMap: texture(P, o.normalTexture, false), emissive: new THREE.Color().setRGB(...(o.emissiveFactor ?? [0, 0, 0]), THREE.LinearSRGBColorSpace), emissiveMap: texture(P, o.emissiveTexture, true), emissiveIntensity: power, ...(coat && { clearcoat: coat.clearcoatFactor ?? 0, clearcoatRoughness: coat.clearcoatRoughnessFactor ?? 0 }) });
    if (m.normalMap) m.normalScale.set(1, -1).multiplyScalar(o.normalTexture.scale ?? 1); if (lm && kind === 'static') { m.lightMap = lm.tex; m.lightMapIntensity = lm.range; if (lm.adds) m.userData.adds = lm.adds; } if (blend) m.premultipliedAlpha = true;      // развёртка glTF идёт сверху вниз: зелёный канал рельефа наоборот
    m.userData.place = P.place; if (o.occlusionTexture && !lm) m.aoMap = texture(P, o.occlusionTexture, false); tweak?.(m); light.teach(m, blend ? 'glass' : lm ? 'static' : kind === 'actor' ? 'actor' : 'dyn', room); if (!tweak) P.mats.set(key, m); return m;
  };
  const attr = (a) => new THREE.BufferAttribute(a.a, a.n, a.norm);
  /** Цвет вершин для стопки: в прозрачности — номер слоя. */
  const tint = (c, n, layer) => { const o = new Uint8Array(n * 4).fill(255), k = !c ? 0 : c.a instanceof Uint8Array ? 1 : c.a instanceof Uint16Array ? 1 / 257 : 255; for (let i = 0; i < n; i++) { if (c) for (let j = 0; j < 3; j++) o[i * 4 + j] = Math.round(c.a[i * c.n + j] * k); o[i * 4 + 3] = layer; } return new THREE.BufferAttribute(o, 4, true); };
  /** Сетка одной детали: m — матрица узла в осях модели; единичную не трогаем, буфер идёт на видеокарту как есть. */
  M.geometry = (P, prim, m) => {
    const key = m ? m.map((v) => Math.round(v * 1e5)).join() : ''; let by = P.geos.get(prim); if (!by) P.geos.set(prim, by = new Map()); let g = by.get(key); if (g) return g;
    g = new THREE.BufferGeometry(); const a = prim.at, one = !m || key === '100000,0,0,0,0,100000,0,0,0,0,100000,0,0,0,0,100000';
    g.setAttribute('position', one ? attr(a.POSITION) : new THREE.BufferAttribute(Float32Array.from(P.glb.floats(a.POSITION)), 3)); if (a.NORMAL) g.setAttribute('normal', one ? attr(a.NORMAL) : new THREE.BufferAttribute(Float32Array.from(P.glb.floats(a.NORMAL)), 3));
    if (a.TEXCOORD_0) g.setAttribute('uv', attr(a.TEXCOORD_0)); if (a.TEXCOORD_1) g.setAttribute('uv1', attr(a.TEXCOORD_1)); const l = P.pile?.of.get(prim.mat); if (l !== undefined) g.setAttribute('color', tint(a.COLOR_0, a.POSITION.count, l)); else if (a.COLOR_0) g.setAttribute('color', attr(a.COLOR_0)); if (a.JOINTS_0) { g.setAttribute('skinIndex', attr(a.JOINTS_0)); g.setAttribute('skinWeight', attr(a.WEIGHTS_0)); }
    g.setIndex(new THREE.BufferAttribute(prim.idx instanceof Uint8Array ? Uint16Array.from(prim.idx) : prim.idx, 1)); if (!one) g.applyMatrix4(new THREE.Matrix4().fromArray(m)); if (!a.NORMAL) g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox(); by.set(key, g); return g;
  };
  /** То же для вещи: рисует её пачка, а сама сетка нужна, только когда вещь в руке. Поэтому буферы собираются заново, когда их спросят, — из сжатых байтов файла. */
  const late = (P, prim, m) => {
    let by = P.late.get(prim); if (!by) P.late.set(prim, by = new Map()); const key = m.map((v) => Math.round(v * 1e5)).join(); let g = by.get(key); if (g) return g; let ref = null;
    const make = () => { let s = ref?.deref(); if (!s) { const f = M.geometry(P, prim, m); P.geos.delete(prim); s = { index: f.index.array, sphere: f.boundingSphere, box: f.boundingBox, at: f.attributes }; ref = new WeakRef(s); } return s; }, s = make();
    g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(s.at)) g.setAttribute(k, lateAttr(() => make().at[k].array, a.itemSize, a.count, a.normalized)); g.setIndex(lateAttr(() => make().index, 1, s.index.length)); g.boundingSphere = s.sphere; g.boundingBox = s.box; by.set(key, g); return g;
  };
  /** Модель предмета → группа сеток. Тени отбрасывает и ловит. */
  M.mesh = (model, { kind = 'dyn', room = null } = {}) => { const P = packs.get(model.glb), o = new THREE.Group(); if (!P) throw new Error('Модель ' + model.name + ': картинки ещё не загружены'); if (isLate(model)) return o; for (const { prim, m } of model.prims) { const mat = M.material(model.glb, prim.mat, kind, { colors: !!prim.at.COLOR_0, room }), e = new THREE.Mesh(late(P, prim, m), mat); e.castShadow = e.receiveShadow = false; if (mat.transparent) e.renderOrder = 5; o.add(e); } return o; };
  /** Контур: та же форма, но вершины сварены и нормали сглажены — раздутая оболочка не рвётся на рёбрах. */
  M.outline = (model) => {
    const map = new Map(), pos = [], nor = [], idx = []; for (const { prim, m } of model.prims) { const a = model.glb.floats(prim.at.POSITION), my = []; for (let i = 0; i < a.length; i += 3) { const v = mPoint(m, [a[i], a[i + 1], a[i + 2]]), k = v.map((q) => Math.round(q * 1500)).join(); let j = map.get(k); if (j === undefined) { map.set(k, j = pos.length / 3); pos.push(...v); nor.push(0, 0, 0); } my.push(j); } for (const i of prim.idx) idx.push(my[i]); }
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) nor[q + k] += n[k]; }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  };
  /** Средний цвет модели: осколки и крошки того же цвета, что вещь. */
  const tints = new Map();
  M.colors = (model) => { let t = tints.get(model); if (t) return t; if (isLate(model)) return ['#9a8f86']; const P = packs.get(model.glb); t = [...new Set(model.prims.map((p) => p.prim.mat))].map((i) => { const p = model.glb.materials[i]?.pbrMetallicRoughness ?? {}, c = new THREE.Color().setRGB(...(p.baseColorFactor ?? [1, 1, 1]).slice(0, 3), THREE.LinearSRGBColorSpace), ref = p.baseColorTexture; if (ref) { const d = mean(P, srcOf(model.glb.textures[ref.index])); c.multiply(new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace)); } return '#' + c.getHexString(); }); tints.set(model, t); return t; };

  /** Откуда снимать небо и улицу, если точки нет: первый ракурс или середина проб, а не середина коробки — у крыши она под полом. */
  const openAt = (P) => { const s = Object.values(P.data.json.shots ?? {})[0]; if (s) return s.at; const a = P.probes.map((p) => p.at), m = [0, 1, 2].map((k) => a.map((p) => p[k]).sort((x, y) => x - y)[a.length >> 1]); return a.reduce((b, p) => Math.hypot(...p.map((v, k) => v - m[k])) < Math.hypot(...b.map((v, k) => v - m[k])) ? p : b, a[0]); };
  /** Картинку — на видеокарту. rest — посреди игры: большую полосами, по кадру на каждую; мелкие уровни — в конце, одним разом. */
  const STRIP = 1 << 20;
  M.send = async (t, rest = null) => { if (road.has(t)) await road.get(t); else { const job = push(t, rest); road.set(t, job); try { await job; } finally { road.delete(t); } } if (t.userData.once && sent(t)) close(t.image); };      // once — картинка ни для чего больше не нужна
  const push = async (t, rest) => { if (held.has(t)) return; const e = twins.get(t.image)?.get(kindOf(t)); if (e) return adopt(t, e); await upload(t, rest); if (press.on && t.userData.solid && Math.max(...t.userData.size ?? [0]) > PRESS.LEAST) await squeeze(t, rest); };
  const upload = async (t, rest) => {
    if (renderer.properties.get(t).__version === t.version) return; const im = t.image, w = im?.width, h = im?.height; if (!rest || typeof ImageBitmap === 'undefined' || !(im instanceof ImageBitmap) || w * h <= STRIP) { renderer.initTexture(t); return rest?.(); }
    const rows = Math.max(64, STRIP / w | 0), mips = t.generateMipmaps; t.source.dataReady = false; renderer.initTexture(t); t.source.dataReady = true;
    try { for (let y = 0; y < h; y += rows) { const b = await createImageBitmap(im, 0, y, w, Math.min(rows, h - y), RAW), s = new THREE.Texture(b); t.generateMipmaps = mips && y + rows >= h; renderer.copyTextureToTexture(s, t, null, new THREE.Vector2(0, y)); b.close(); await rest(); } }
    catch { t.generateMipmaps = mips; t.needsUpdate = true; renderer.initTexture(t); } t.generateMipmaps = mips;
  };
  /* Сжатое (press.js). Запись: o — картинка на видеокарте, half — она вдвое меньше целой (место спрятано), blob — файл, из которого целую можно вернуть, users — текстуры three, которые её показывают: одна картинка с разным сдвигом развёртки — одна запись. */
  const held = new WeakMap(), twins = new WeakMap(), kindOf = (t) => [t.colorSpace === THREE.SRGBColorSpace, t.wrapS, t.wrapT].join(), show = (e) => { for (const t of e.users) Object.assign(renderer.properties.get(t), { __webglTexture: e.o.x, __version: t.version }); }, swap = (e, o, half) => { const was = e.o; Object.assign(e, { o, half }); show(e); press.drop(was); };
  const adopt = (t, e) => { t.dispose(); e.users.add(t); held.set(t, e); show(e); };
  const squeeze = async (t, rest) => { const [w, h] = t.userData.size, o = await press.into(t, { o: press.empty(t, w, h, t.generateMipmaps ? press.levels(w, h) : 1) }, rest), e = { o, w, h, half: false, blob: t.userData.blob ?? null, users: new Set(), busy: null }; if (t.image) { let m = twins.get(t.image); if (!m) twins.set(t.image, m = new Map()); m.set(kindOf(t), e); } adopt(t, e); };
  const work = (e, fn) => e.busy ??= fn().catch((x) => console.error('Картинка места:', x)).finally(() => { e.busy = null; });
  /** Вдвое меньше: первый уровень становится нулевым, копию делает сама видеокарта. */
  const shrink = (e, rest) => work(e, async () => { const t = [...e.users][0], o = await press.into(t, { o: press.empty(t, e.o.w >> 1, e.o.h >> 1, e.o.levels - 1), from: 1 }, rest); swap(e, o, true); });
  /** Обратно целой — из файла. Раскодировать можно и две разом, а на видеокарте несжатая лежит одна. room — подождать, пока освободится место. */
  let solo = Promise.resolve(); const regrow = (e, rest, room) => work(e, async () => { const im = await bitmap(e.blob), was = solo; let free; solo = new Promise((ok) => { free = ok; }); await was; try { await room?.(); const u = [...e.users][0], raw = new THREE.Texture(im); for (const k of ['flipY', 'colorSpace', 'anisotropy', 'wrapS', 'wrapT', 'generateMipmaps', 'minFilter', 'magFilter']) raw[k] = u[k]; raw.needsUpdate = true; await upload(raw, rest); im.close(); const o = await press.into(raw, { o: press.empty(raw, e.w, e.h, press.levels(e.w, e.h)) }, rest); raw.dispose(); swap(e, o, false); } finally { free(); } });
  /** Картинки места, которые умеют уменьшаться: сжатые, крупные, файл при себе. */
  const shelf = (P) => [...new Set([...P.pack.texs.values(), ...P.maps.filter((m) => m.tex).flatMap((m) => [m.tex, ...(m.adds?.tex ?? [])])].map((t) => held.get(t)).filter((e) => e?.blob && e.o.levels > 1 && Math.max(e.w, e.h) >= PRESS.HALF))];
  /** Какие записи нужны этим материалам: вещь из спрятанного дома в руках у игрока остаётся чёткой. */
  M.needs = (mats) => { const out = new Set(); for (const m of mats) for (const v of Object.values(m)) if (v?.isTexture && held.has(v)) out.add(held.get(v)); return out; };
  /** Место спрятано, а видеопамяти мало: крупные картинки — вдвое меньше, кроме тех, что в keep. rest — по куску за кадр. → сколько байт отпущено */
  M.doze = async (P, keep = new Set(), rest = null) => { const was = press.bytes; for (const e of shelf(P)) if (!e.half && !e.busy && !keep.has(e)) await shrink(e, rest); return was - press.bytes; };
  /** Вернуть полный размер всему месту или только тем, что в only. → Promise */
  M.wake = async (P, { rest = null, only = null, room = null } = {}) => { const list = shelf(P).filter((e) => (e.half || e.busy) && (!only || only.has(e))).sort((a, b) => a.w * a.h - b.w * b.h); let i = 0; const hand = async () => { while (i < list.length) { const e = list[i++]; await e.busy; if (e.half) await regrow(e, rest, room); } }; await Promise.all([hand(), hand()]); return list.length; };
  /** Есть ли у места уменьшенные картинки. */
  M.asleep = (P) => shelf(P).some((e) => e.half);
  /** Картинки места — на видеокарту заранее, чтобы первый кадр в нём не споткнулся. */
  M.upload = async (P, rest) => { const all = new Set([...P.pack.texs.values(), ...P.maps.filter((m) => m.tex).flatMap((m) => [m.tex, ...(m.adds?.tex ?? [])])]); for (const t of all) await M.send(t, rest); M.spare(P.pack); return all.size; };
  /** До первого кадра: отправить и сжать всё собранное разом, без пауз — под экраном загрузки рывка не видно. */
  M.stow = async (places) => { let at = performance.now(); const all = new Set([...[...packs.values()].flatMap((P) => [...P.texs.values()]), ...places.flatMap((P) => P.maps.filter((m) => m.tex).flatMap((m) => [m.tex, ...(m.adds?.tex ?? [])]))]); for (const t of all) { await M.send(t); if (performance.now() - at > 60) { await new Promise((ok) => setTimeout(ok)); at = performance.now(); } } for (const P of packs.values()) M.spare(P); };
  /** Отпустить байты файла: glb и meshes — место, чьи стены собраны; без них — картинки всех остальных моделей. Сетки вещей остаются сжатыми. */
  M.free = (glb = null, meshes = []) => { for (const P of glb ? [packs.get(glb)] : packs.values()) P?.glb.free(meshes, (i) => !P.imgs[i], !!glb); };
  M.news = () => { let n = packs.size; for (const P of packs.values()) n += P.texs.size + P.late.size; return n; };
  /** То же для всего, что уже собрано: модели, люди, места на виду. */
  M.thrift = async (places, rest) => { for (const P of places) if (P.pack) await M.upload(P, rest); for (const P of [...packs.values()]) { for (const t of [...P.texs.values()]) await M.send(t, rest); M.spare(P); } };

  // ---------- место целиком ----------
  M.place = async (P, { see, rest = null } = {}) => {
    const { glb, json, url } = P.data, pl = P.lit = light.place(P.name, P.lord?.lit ?? null), pack = await M.load(glb, url, P.name), root = new THREE.Group(); root.name = 'place:' + P.name;
    const sheet = async (name) => { const b = await fetched(url + name), t = texOf(await bitmap(b), false, 1); t.userData.blob = b; t.userData.solid = true; return t; };
    const maps = (json.lightmaps ?? []).map((l) => ({ ...l, tex: null, adds: null, job: null, has: maskOf(l.nodes) })), loadMap = (l) => l.job ??= (async () => { const tex = await sheet(l.file); tex.userData.once = true; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4; const adds = l.add?.length ? { tex: await Promise.all(l.add.slice(0, 2).map(async (a) => { const t = await sheet(a.file); t.userData.once = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; return t; })), cols: l.add.slice(0, 2).flatMap((a) => [0, 1, 2].map(() => new THREE.Vector3())), who: l.add.slice(0, 2).flatMap((a) => [0, 1, 2].map((i) => a.layers[i] ? { layer: a.layers[i], range: [a.range].flat()[i] ?? 1 } : null)) } : null; Object.assign(l, { tex, adds }); })();
    const lmOf = (n) => n.extras.lm !== undefined ? maps[n.extras.lm] : maps.find((l) => l.has?.(n.name)) ?? maps[+(/_lm(\d+)/.exec(n.name)?.[1] ?? 0)] ?? null;
    // комната узла: static_<комната>_…, extras.room или та, где его середина; static_ext_… — улица
    const list = P.reflect.map((r, i) => ({ id: r.id ?? 'room' + i, ...r })), mid = [0, 1, 2].map((k) => (P.min[k] + P.max[k]) / 2); if (!list.length) list.push(P.probes.length && P.max[1] - P.min[1] > 5 ? { id: 'open', at: openAt(P) } : { id: 'room', at: [mid[0], P.min[1] + 1.5, mid[2]], min: P.min, max: P.max });
    if (P.statics.some((n) => n.name.split('_')[1] === 'ext') && !list.some((r) => r.id === 'ext')) list.push({ id: 'ext', at: [mid[0], P.min[1] + 1.6, P.max[2] + 4.5] }); light.setRooms(list, pl); await rest?.();
    const roomOf = (n) => { const id = n.extras.room ?? n.name.split('_')[1]; if (pl.rooms.has(id)) return pl.rooms.get(id); const a = glb.json.accessors[glb.json.meshes[n.mesh].primitives[0].attributes.POSITION], c = a.min?.map((v, k) => (v + a.max[k]) / 2) ?? [0, 0, 0]; return light.roomAt(mPoint(n.w, c), pl); };
    if (json.sun?.mask) light.setSun(json.sun, texOf(await file(url + json.sun.mask.file), false), pl); else light.setSun(null, null, pl);
    /** Неподвижное из этих узлов: карты света, материалы, сетки. hold — пока не показывать: прогреем и включим разом. */
    P.fill = async (nodes, { hold = false, rest = null } = {}) => { const made = [], lit = (n) => !n.name.startsWith('far_') && glb.json.meshes[n.mesh].primitives.some((p) => p.attributes.TEXCOORD_1 !== undefined) ? lmOf(n) : null; await Promise.all([...new Set(nodes.map(lit).filter(Boolean))].map(loadMap));
    const sets = new Map(); for (const n of nodes) { const room = roomOf(n); for (const prim of glb.mesh(n.mesh).prims) {      // что рисуется одним материалом с одного места — одна сетка
      await rest?.(); const far = n.name.startsWith('far_'), lm = !far && prim.at.TEXCOORD_1 ? lmOf(n) : null, mat = M.material(glb, prim.mat, far ? 'far' : 'static', { lm, colors: !!prim.at.COLOR_0, room: far ? null : room, layer: n.extras.layer ?? null }), one = many && mat.userData.pile, cut = many && !mat.transparent && !(far && /sky/.test(n.name + mat.name)) && (one || prim.idx.length / 3 > SHADE.HEAVY), g = M.geometry(pack, prim, cut ? n.w : null);      // кубики и ступени — в метрах: сетка могла быть сжата в единичный куб, а размер сидит в матрице узла
      if (cut) pack.geos.delete(prim); const key = one ? [mat.uuid, n.extras.unless, Object.entries(g.attributes).map(([k, a]) => k + a.itemSize + a.array.constructor.name)].join('|') : n.name + sets.size, q = sets.get(key); if (q) q.list.push({ g, name: n.name }); else sets.set(key, { n, room, far, mat, cut, list: [{ g, name: n.name }] });
    } }
    for (const { n, room, far, mat, cut: flat, list } of sets.values()) {
      await rest?.(); const cut = flat && (list.length > 1 || list[0].g.index.count / 3 > SHADE.HEAVY), e = cut ? await pieces(list, mat, { rest }) : new THREE.Mesh(list[0].g, mat); if (cut) e.userData.whole = list.map((q) => q.g); e.name = list.length > 1 ? 'стены ' + (room?.id ?? '') : n.name; e.userData.room = room; e.userData.far = far; e.userData.unless = n.extras.unless ?? null; e.matrixAutoUpdate = false; if (!flat) e.matrix.fromArray(n.w); e.matrixWorldNeedsUpdate = true; e.receiveShadow = !far;
      if (mat.transparent) e.renderOrder = 6; if (far && /sky/.test(n.name + mat.name)) { e.renderOrder = 5; e.frustumCulled = false; mat.depthWrite = false; mat.side = THREE.DoubleSide; } if (hold) { e.userData.wait = true; e.visible = false; } root.add(e); made.push(e);
    } root.updateMatrixWorld(true); return made; };
    const here = P.statics.filter((n) => n.mesh !== null && glb.partOf(n.mesh)?.ready !== false), later = new Set(P.statics.filter((n) => n.mesh !== null && !here.includes(n))); P.late = later; await P.fill(here, { rest });
    P.root = root; P.maps = maps; P.far = pack.far; P.glows = pack.glows; P.pack = pack; root.visible = false; view.scene.add(root); root.updateMatrixWorld(true);
    if (P.probes.length && pl.host?.vol) await light.joinProbes(pl, P.probes, { see, rest }); else if (P.probes.length) { const lo = [0, 1, 2].map((k) => Math.max(P.min[k], Math.min(...P.probes.map((p) => p.at[k])) - 0.8)), hi = [0, 1, 2].map((k) => Math.min(P.max[k], Math.max(...P.probes.map((p) => p.at[k])) + 0.8)); const o = { min: lo, max: hi, see, place: pl }; if (rest) await light.setProbesSlow(P.probes, o, rest); else light.setProbes(P.probes, o); }
    return P;
  };
  return M;
}
