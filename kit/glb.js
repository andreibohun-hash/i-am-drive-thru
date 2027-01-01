/* kit/glb.js — разбор GLB без three.js: одни и те же узлы, сетки и кости видят и мир в node, и картинка в браузере.
   Умеет: иерархию, квантование, чередующиеся буферы, скины, клипы, морфы, встроенные картинки, meshopt и части — сетки и картинки комнат отдельными файлами (их делает tools/pack). Draco — нет: скажет об этом сразу. */
import { MeshoptDecoder } from './meshopt.js';
/** Распаковщик готов: createGame и createHeadless ждут его сами. Своему коду, который зовёт parseGlb раньше, — await glbReady. */
export const glbReady = MeshoptDecoder.ready;
const SQ = ['KHR_meshopt_compression', 'EXT_meshopt_compression'];
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const MAXV = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
export const M_ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mMul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; }
export const mPoint = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
export function mCompose(t, q, s) {
  const [x, y, z, w] = q, [a, b, c] = s;
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1];
}
/** Матрица → { t, q, s }: перенос, поворот, масштаб. */
export function mSplit(m) {
  const s = [Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])], det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]); if (det < 0) s[0] = -s[0];
  const [a, b, c] = s.map((v) => 1 / (v || 1)), r = [m[0] * a, m[1] * a, m[2] * a, m[4] * b, m[5] * b, m[6] * b, m[8] * c, m[9] * c, m[10] * c], tr = r[0] + r[4] + r[8]; let q;
  if (tr > 0) { const k = 0.5 / Math.sqrt(tr + 1); q = [(r[5] - r[7]) * k, (r[6] - r[2]) * k, (r[1] - r[3]) * k, 0.25 / k]; }
  else if (r[0] > r[4] && r[0] > r[8]) { const k = 2 * Math.sqrt(1 + r[0] - r[4] - r[8]); q = [k / 4, (r[3] + r[1]) / k, (r[6] + r[2]) / k, (r[5] - r[7]) / k]; }
  else if (r[4] > r[8]) { const k = 2 * Math.sqrt(1 + r[4] - r[0] - r[8]); q = [(r[3] + r[1]) / k, k / 4, (r[7] + r[5]) / k, (r[6] - r[2]) / k]; }
  else { const k = 2 * Math.sqrt(1 + r[8] - r[0] - r[4]); q = [(r[6] + r[2]) / k, (r[7] + r[5]) / k, k / 4, (r[1] - r[3]) / k]; }
  return { t: [m[12], m[13], m[14]], q, s };
}

/** GLB (ArrayBuffer или Uint8Array) → { json, nodes, mesh(i), materials, image(i), skins, anims }. */
export function parseGlb(input, name = 'glb') {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(name + ': это не GLB');
  let at = 12, json = null, bin = null; while (at < u8.byteLength) { const n = dv.getUint32(at, true), t = dv.getUint32(at + 4, true), d = u8.subarray(at + 8, at + 8 + n); if (t === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(d)); else if (t === 0x4e4942) bin = d; at += 8 + n; }
  for (const x of json.extensionsRequired ?? []) if (/draco|basisu/i.test(x)) throw new Error(`${name}: сжатие ${x} кит не читает — выгрузи без него`);
  const bufs = [bin], partAt = new Map(), kit = json.extras?.kit ?? {}, parts = (kit.parts ?? []).map((p) => { const o = { ...p, file: json.buffers[p.buffer].uri, size: json.buffers[p.buffer].byteLength, fed: false, ready: false }; partAt.set(p.buffer, o); return o; }), meshPart = new Map();      // части: fed — байты приехали, ready — картинка собрана
  for (const p of parts) for (const i of p.nodes) { const m = json.nodes[i].mesh; if (!meshPart.has(m)) meshPart.set(m, p); }
  const kept = new Map(), freed = new Set(), spent = new Set();      // после сборки места от файла остаются только куски, которые ещё могут понадобиться: kept — номер куска → его байты; freed — буферы, которых целиком уже нет
  const bytesOf = (b, off, len, view) => { const k = kept.get(view); if (k) return k; const u = bufs[b]; if (!u) throw new Error(freed.has(b) ? `${name}: кусок ${view} уже отпущен — сетка собрана в место, glb.mesh() её больше не отдаёт` : `${name}: часть «${partAt.get(b)?.id ?? b}» ещё не загружена`); return u.subarray(off, off + len); };
  /** Массив, который собирается, когда спросят, и живёт, пока кому-то нужен: сетка вещи после сборки занимает только место в файле. */
  const lazy = (o, key, make) => { let ref = null; return Object.defineProperty(o, key, { enumerable: true, configurable: true, get() { let a = ref?.deref(); if (!a) ref = new WeakRef(a = make()); return a; } }); };
  /** Данные акcессора: { a: массив, n: чисел на вершину, norm }. */
  const accs = new Map(), acc = (i) => { let r = accs.get(i); if (r) return r; const o = json.accessors[i], n = NC[o.type]; if (o.sparse) throw new Error(name + ': разреженные данные не поддержаны'); accs.set(i, r = lazy({ n, norm: o.bufferView !== undefined && !!o.normalized, k: o.normalized ? 1 / MAXV[o.componentType] : 1, count: o.count }, 'a', () => read(i))); return r; };
  /** Чередующийся буфер раскладываем. */
  const read = (i) => {
    const o = json.accessors[i], T = CT[o.componentType], n = NC[o.type]; if (o.bufferView === undefined) return new T(o.count * n);
    const v = json.bufferViews[o.bufferView], z = v.extensions?.[SQ[0]] ?? v.extensions?.[SQ[1]], sz = T.BYTES_PER_ELEMENT, st = v.byteStride ?? n * sz, a = new T(o.count * n); let bin, off = o.byteOffset ?? 0;
    if (z) { bin = new Uint8Array(z.count * z.byteStride); MeshoptDecoder.decodeGltfBuffer(bin, z.count, z.byteStride, bytesOf(z.buffer ?? 0, z.byteOffset ?? 0, z.byteLength, o.bufferView), z.mode, z.filter); } else bin = bytesOf(v.buffer ?? 0, v.byteOffset ?? 0, v.byteLength, o.bufferView);
    if (st === n * sz) new Uint8Array(a.buffer).set(bin.subarray(off, off + a.byteLength)); else { const b = new Uint8Array(a.buffer); for (let k = 0; k < o.count; k++) b.set(bin.subarray(off + k * st, off + k * st + n * sz), k * n * sz); }
    return a;
  };
  /** То же обычными числами. */
  const floats = (x) => { if (x.a instanceof Float32Array) return x.a; const f = new Float32Array(x.a.length), k = x.norm ? x.k : 1; for (let i = 0; i < f.length; i++) f[i] = Math.max(-1e9, x.a[i] * k); return f; };
  const nodes = (json.nodes ?? []).map((o, i) => ({ i, name: o.name ?? 'node' + i, kids: o.children ?? [], up: -1, mesh: o.mesh ?? null, skin: o.skin ?? null, extras: o.extras ?? {}, t: o.translation ?? [0, 0, 0], q: o.rotation ?? [0, 0, 0, 1], s: o.scale ?? [1, 1, 1], m: o.matrix ?? mCompose(o.translation ?? [0, 0, 0], o.rotation ?? [0, 0, 0, 1], o.scale ?? [1, 1, 1]), w: null }));
  for (const n of nodes) { if (json.nodes[n.i].matrix) Object.assign(n, mSplit(n.m)); for (const k of n.kids) nodes[k].up = n.i; }
  const world = (n) => n.w ??= n.up < 0 ? n.m : mMul(world(nodes[n.up]), n.m); nodes.forEach(world);
  const cache = new Map();
  const mesh = (i) => {
    let M = cache.get(i); if (M) return M; const o = json.meshes[i], late = meshPart.get(i); if (late && !late.fed) throw new Error(`${name}: часть «${late.id}» ещё не загружена`); if (spent.has(i)) throw new Error(`${name}: сетка «${o.name}» собрана в место, её байты отпущены`);
    M = { name: o.name, morphs: o.extras?.targetNames ?? [], prims: o.primitives.filter((p) => (p.mode ?? 4) === 4).map((p) => {
      const at2 = {}; for (const [k, j] of Object.entries(p.attributes)) at2[k] = acc(j); const n = at2.POSITION.count;
      return lazy({ at: at2, mat: p.material ?? -1, morphs: (p.targets ?? []).map((t) => Object.fromEntries(Object.entries(t).map(([k, j]) => [k, acc(j)]))) }, 'idx', () => p.indices === undefined ? Uint32Array.from({ length: n }, (_, k) => k) : acc(p.indices).a);
    }) }; cache.set(i, M); return M;
  };
  const image = (i) => { const o = json.images[i]; if (o.bufferView === undefined) return { uri: o.uri, mime: o.mimeType }; const v = json.bufferViews[o.bufferView]; return { bytes: bytesOf(v.buffer ?? 0, v.byteOffset ?? 0, v.byteLength, o.bufferView), mime: o.mimeType, part: partAt.get(v.buffer ?? 0) ?? null }; };
  /** Отпустить сырые байты: meshes — номера сеток, которые уже собраны и по файлу больше не понадобятся (стены места); images(номер) — нужна ли ещё сжатая картинка; mine — файл больше никому не отдавали, память уходит сразу. Остаются куски сеток вещей: их раскодируют по ходу. → сколько байт отпущено */
  const free = (meshes = [], images = () => false, mine = false) => {
    for (const i of meshes) { spent.add(i); cache.delete(i); } const need = new Set(), now = (b) => !!bufs[b] && (!partAt.has(b) || partAt.get(b).ready); let n = 0; if (!meshes.length && !bufs.some((_, b) => now(b))) return 0;
    (json.meshes ?? []).forEach((m, i) => { if (!spent.has(i)) for (const p of m.primitives) for (const j of [p.indices, ...Object.values(p.attributes), ...(p.targets ?? []).flatMap((t) => Object.values(t))]) if (j !== undefined) need.add(json.accessors[j].bufferView); }); (json.images ?? []).forEach((o, i) => { if (o.bufferView !== undefined && images(i)) need.add(o.bufferView); });
    for (const i of need) { const v = json.bufferViews[i], z = v?.extensions?.[SQ[0]] ?? v?.extensions?.[SQ[1]] ?? v; if (!v || kept.has(i) || !now(z.buffer ?? 0)) continue; kept.set(i, bufs[z.buffer ?? 0].slice(z.byteOffset ?? 0, (z.byteOffset ?? 0) + z.byteLength)); }
    for (const [i, k] of kept) if (!need.has(i)) { kept.delete(i); n += k.byteLength; } bufs.forEach((u, b) => { if (now(b)) { n += u.byteLength; bufs[b] = null; freed.add(b); if (mine) try { u.buffer.transfer?.(0); } catch { /* уберёт сборщик */ } } }); return n;
  };
  return { name, json, nodes, mesh, image, acc, floats, parts, free, models: kit.models ?? null, partOf: (mesh) => meshPart.get(mesh) ?? null, feed: (p, b) => { bufs[p.buffer] = b instanceof Uint8Array ? b : new Uint8Array(b); p.fed = true; }, materials: json.materials ?? [], textures: json.textures ?? [], samplers: json.samplers ?? [],
    skins: (json.skins ?? []).map((s) => ({ joints: s.joints, inv: s.inverseBindMatrices === undefined ? null : floats(acc(s.inverseBindMatrices)), root: s.skeleton })),
    anims: (json.animations ?? []).map((a) => ({ name: a.name, tracks: a.channels.filter((c) => c.target.node !== undefined).map((c) => { const s = a.samplers[c.sampler]; return { node: c.target.node, path: c.target.path, t: floats(acc(s.input)), v: floats(acc(s.output)), step: s.interpolation === 'STEP' }; }) })) };
}

/** Узел со всеми детьми → модель предмета кита: сетка в осях узла (масштаб вошёл в вершины), коробка, точки для оболочки.
    skip(node) — ребёнок живёт сам по себе (дверца, точка). root — считать от этой матрицы вместо узла. */
export function modelOf(glb, node, { skip = () => false, scale = 1, root } = {}) {
  const w = root ?? node.w, sp = mSplit(w), inv = mInv(mCompose(sp.t, sp.q, [1 / scale, 1 / scale, 1 / scale])), prims = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], pts = [];
  const go = (n) => {
    if (n.mesh !== null) { const m = mMul(inv, n.w); for (const p of glb.mesh(n.mesh).prims) { const a = glb.floats(p.at.POSITION); prims.push({ prim: p, m, node: n, mat: p.mat }); for (let i = 0; i < a.length; i += 3) { const v = mPoint(m, [a[i], a[i + 1], a[i + 2]]); for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; } pts.push(v[0], v[1], v[2]); } } }
    for (const k of n.kids) if (!skip(glb.nodes[k])) go(glb.nodes[k]);
  };
  let ref = null; const points = () => { let p = ref?.deref(); if (!p) { p = []; for (const { prim, m } of prims) { const a = glb.floats(prim.at.POSITION); for (let i = 0; i < a.length; i += 3) p.push(...mPoint(m, [a[i], a[i + 1], a[i + 2]])); } ref = new WeakRef(p); } return p; };      // точки нужны оболочке и контуру, не всю игру
  const K = !root && scale === 1 ? glb.models?.[node.i] : null; if (K) {      // упакованный файл: коробка и оболочка посчитаны при сборке, сетка раскодируется, когда её рисуют
    const part = [], lazy = (n) => { if (n.mesh !== null) { const m = mMul(inv, n.w), q = glb.partOf(n.mesh); if (q && !part.includes(q)) part.push(q); glb.json.meshes[n.mesh].primitives.filter((p) => (p.mode ?? 4) === 4).forEach((q, k) => prims.push({ get prim() { return glb.mesh(n.mesh).prims[k]; }, m, node: n, mat: q.material ?? -1 })); } for (const k of n.kids) if (!skip(glb.nodes[k])) lazy(glb.nodes[k]); }; lazy(node);
    if (prims.length === K.n) { return { glb, name: node.name, prims, part, box: { c: K.box.slice(0, 3), h: K.box.slice(3) }, hull: K.hull ? new Float32Array(K.hull) : null, body: { get pos() { return points(); }, idx: [] }, glass: null, pose: { pos: sp.t, q: sp.q } }; } prims.length = 0;
  } go(node);
  if (!prims.length) return null; ref = new WeakRef(pts);
  return { glb, name: node.name, prims, box: { c: lo.map((v, k) => (v + hi[k]) / 2), h: lo.map((v, k) => Math.max(0.004, (hi[k] - v) / 2)) }, body: { get pos() { return points(); }, idx: [] }, glass: null, pose: { pos: sp.t, q: sp.q } };
}
export function mInv(m) {
  const b = [m[0] * m[5] - m[1] * m[4], m[0] * m[6] - m[2] * m[4], m[0] * m[7] - m[3] * m[4], m[1] * m[6] - m[2] * m[5], m[1] * m[7] - m[3] * m[5], m[2] * m[7] - m[3] * m[6], m[8] * m[13] - m[9] * m[12], m[8] * m[14] - m[10] * m[12], m[8] * m[15] - m[11] * m[12], m[9] * m[14] - m[10] * m[13], m[9] * m[15] - m[11] * m[13], m[10] * m[15] - m[11] * m[14]];
  const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6]);
  return [(m[5] * b[11] - m[6] * b[10] + m[7] * b[9]) * d, (m[2] * b[10] - m[1] * b[11] - m[3] * b[9]) * d, (m[13] * b[5] - m[14] * b[4] + m[15] * b[3]) * d, (m[10] * b[4] - m[9] * b[5] - m[11] * b[3]) * d,
    (m[6] * b[8] - m[4] * b[11] - m[7] * b[7]) * d, (m[0] * b[11] - m[2] * b[8] + m[3] * b[7]) * d, (m[14] * b[2] - m[12] * b[5] - m[15] * b[1]) * d, (m[8] * b[5] - m[10] * b[2] + m[11] * b[1]) * d,
    (m[4] * b[10] - m[5] * b[8] + m[7] * b[6]) * d, (m[1] * b[8] - m[0] * b[10] - m[3] * b[6]) * d, (m[12] * b[4] - m[13] * b[2] + m[15] * b[0]) * d, (m[9] * b[2] - m[8] * b[4] - m[11] * b[0]) * d,
    (m[5] * b[7] - m[4] * b[9] - m[6] * b[6]) * d, (m[0] * b[9] - m[1] * b[7] + m[2] * b[6]) * d, (m[13] * b[1] - m[12] * b[3] - m[14] * b[0]) * d, (m[8] * b[3] - m[9] * b[1] + m[10] * b[0]) * d];
}
/** Сетка модели ещё едет: место загружено частями, до этой комнаты очередь не дошла. */
/** Размер картинки по её первым байтам: webp, png, jpeg → [ширина, высота] или null. */
export function imageSize(u) {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength), tag = (i, n = 4) => String.fromCharCode(...u.subarray(i, i + n)), L3 = (i) => 1 + (u[i] | u[i + 1] << 8 | u[i + 2] << 16); if (u.byteLength < 30) return null; if (v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') { const k = tag(12); if (k === 'VP8X') return [L3(24), L3(27)]; if (k === 'VP8L') { const b = v.getUint32(21, true); return [1 + (b & 0x3fff), 1 + (b >> 14 & 0x3fff)]; } return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff]; }
  if (v.getUint16(0) !== 0xffd8) return null; for (let i = 2; i + 9 < u.byteLength;) { if (u[i] !== 0xff) return null; const m = u[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)]; i += 2 + v.getUint16(i + 2); } return null;
}
export const isLate = (model) => !!model?.part?.some((p) => !p.ready);
