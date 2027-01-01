/* kit/shade.js — кто и чем отбрасывает тень. Карте глубины не нужны ни ворс, ни иголки, ни снаряжение: ей хватает грубой копии.
   Люди и крупное — та же сетка с коротким списком треугольников; неподвижное место — один вызов на всё, и рисуются только клетки, куда светит лампа. */
import { THREE } from './three.js';
import { coarse } from './shapes.js';
import { isLate } from './glb.js';
import { takeOnly } from './shots.js';
import { fresh, gate, lean as frugal, own, unit, windowOf } from './thrift.js';

export const SHADE = { FINE: 0.028, THICK: 0.055, DENSE: 260, ROOM: 1.1, SKIN: 0.02, PIECE: 1.8, HEAVY: 600, FAR: [0.006, 0.014, 0.04], WALL: [0.004, 0.01, 0.025], DOT: 1.2, TAIL: 1.5, BLUR: 0.008, CHUNK: 80 };      // м: сторона клетки, в которой вершины сливаются; то же для гущи (ёлка, гирлянда); сколько треугольников в кубике — уже гуща; кубик места; клетка для людей; кубик, на которые режется тяжёлая сетка, и с какого числа треугольников она тяжёлая; на сколько метров может ошибиться сетка человека вдалеке, на сколько — стена, и сколько это точек экрана, чтобы не заметить; запас в списке вершин под дальние ступени, долей; на сколько метров может ошибиться силуэт в тени; меньше стольких треугольников в среднем на кубик — кубики крупнее (снег, холмы)
/** Упроститель meshoptimizer: загрузить заранее, дальше он считает сразу. */
let simple = null; export const simplifier = async () => { const { MeshoptSimplifier: S } = await import('./simplify.js'); await S.ready; return simple = S; };
/** Тени нужен один силуэт: в списке треугольников list (номера вершин в pos) ровное сливается, что бы ни было на нём нарисовано. */
function slim(pos, list, err = SHADE.BLUR) { if (!simple || list.length < 90) return list; const at = new Map(), back = [], p = [], ix = Uint32Array.from(list, (i) => { let j = at.get(i); if (j === undefined) { at.set(i, j = back.length); back.push(i); p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); } return j; }), [low] = simple.simplify(ix, Float32Array.from(p), 3, 0, err, ['ErrorAbsolute', 'LockBorder']); return low.length ? Array.from(low, (j) => back[j]) : list; }
/** Дописать список треугольников в тот же буфер: рисуется, только когда на него переключат диапазон. → где начался. */
function append(g, list) { const was = g.index.array, n = was.length, a = new (g.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(n + list.length); a.set(was); a.set(list, n); g.setIndex(new THREE.BufferAttribute(a, 1)); if (g.drawRange.count === Infinity) g.setDrawRange(0, n); return n; }
/** Сетке — короткий список треугольников для тени: лежит в том же буфере после обычного. */
export function lean(g, cell = SHADE.SKIN) {
  if (g.userData.lean !== undefined || !g.index) return g; const N = g.index.count, p = g.attributes.position, pos = p.array instanceof Float32Array && !p.isInterleavedBufferAttribute ? p.array : Float32Array.from({ length: p.count * 3 }, (_, i) => p.getComponent(i / 3 | 0, i % 3)), low = slim(pos, coarse(pos, g.index.array, cell), Math.min(SHADE.BLUR, cell * 0.3));
  g.userData.full = N; g.userData.lean = low.length > N * 0.7 ? 0 : (append(g, low), low.length); return g;
}
/** Копия сетки для дальнего плана: вершины слиты в клетках cell, развёртка и стороны не путаются. null — выигрыша нет. */
export function distant(g, cell) {
  const P = g.attributes.position, n = P.count, pos = new Float32Array(n * 3), full = g.index.count; if (full < 600) return null; for (let i = 0; i < n; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  const low = coarse(pos, g.index.array, cell, 0, full, apart(g.attributes)); return low.length > full * 0.7 ? null : part(g, low);
}
/** Своя сетка из списка треугольников: только нужные вершины. */
function part(g, low) {
  const at = new Map(), list = [], ix = Array.from(low, (i) => { let j = at.get(i); if (j === undefined) { at.set(i, j = list.length); list.push(i); } return j; }), o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) { const d = new a.array.constructor(list.length * a.itemSize); list.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) d[j * a.itemSize + c] = a.array[i * a.itemSize + c]; }); o.setAttribute(k, new THREE.BufferAttribute(d, a.itemSize, a.normalized)); } o.setIndex(ix); return o;
}
/** Копии вещи для дальнего плана, одна грубее другой: errs — на сколько метров может ошибиться каждая. Открытые края на месте (о них — у ebb); если вещь вся из листков и лепестков и замок не даёт выигрыша, вершины сливаются, как в distant. null вместо копии — бери прежнюю. */
export function coarser(g, errs) {
  const full = g.index.count; if (!simple || full < 600) return errs.map((e) => simple ? null : distant(g, e * 2.2)); const at = g.attributes, n = at.position.count, use = ['normal', 'uv', 'color', 'glow'].filter((k) => at[k]), W = use.reduce((s, k) => s + at[k].itemSize, 0), pos = new Float32Array(n * 3), A = new Float32Array(n * W), w = [], size = errs.at(-1); let idx = Uint32Array.from(g.index.array);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = at.position.getComponent(i, c); for (const k of use) { const a = at[k], j = w.length; for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) A[i * W + j + c] = a.getComponent(i, c); const q = k === 'uv' ? metres(idx, pos, A, W, j) : size; for (let c = 0; c < a.itemSize; c++) w.push(q); }
  return errs.map((e, i) => { const [low] = simple.simplifyWithAttributes(idx, pos, 3, A, W, w, null, 0, e, ['ErrorAbsolute', 'LockBorder']); let o = null; if (i > 1 && low.length > full * 0.35) { o = distant(g, e * 1.6); if (o && o.index.count >= low.length) o = null; } if (o) return o; if (!low.length || low.length > idx.length * 0.85) return null; idx = low; return part(g, low); });
}
/** Меш бросает тень коротким списком. */
export const leanShadow = (m) => { if (!lean(m.geometry).userData.lean) return m; m.onBeforeShadow = (r, o, c, s, g) => g.setDrawRange(g.userData.full, g.userData.lean); m.onAfterShadow = (r, o, c, s, g) => g.setDrawRange(0, g.userData.full); return m; };
/** Списки треугольников для дальнего плана, один грубее другого: лежат в том же буфере после обычного, вершины те же — ни шов развёртки, ни губы не рвутся. rest — отдавать кадры. */
export async function thin(g, rest = null) {
  const d = g.userData; if (d.far || !g.index) return g; const { MeshoptSimplifier: S } = await import('./simplify.js'); await S.ready; await rest?.();
  const P = g.attributes.position, n = d.full ?? g.index.count, idx = Uint32Array.from(g.index.array.subarray(0, n)), use = [['normal', 0.3], ['uv', 1], ['color', 0.5], ['face1', 0.3], ['face2', 0.3]].filter(([k]) => g.attributes[k]), w = use.flatMap(([k, v]) => Array(g.attributes[k].itemSize).fill(v)), A = new Float32Array(P.count * w.length), pos = new Float32Array(P.count * 3); let at = 0;
  for (let i = 0; i < P.count; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); } for (const [k] of use) { const a = g.attributes[k]; for (let i = 0; i < P.count; i++) for (let j = 0; j < a.itemSize; j++) A[i * w.length + at + j] = a.getComponent(i, j); at += a.itemSize; }
  const far = []; let was = n; for (const err of SHADE.FAR) { await rest?.(); const [low] = S.simplifyWithAttributes(idx, pos, 3, A, w.length, w, null, 0, err, ['ErrorAbsolute']); if (low.length < was * 0.75 && low.length) { was = low.length; far.push({ err, low }); } }
  await rest?.(); d.full = n; d.far = far.map(({ err, low }) => ({ err, from: append(g, low), n: low.length })); return g;
}
/** Меш вдалеке рисуется списком погрубее (сперва thin(m.geometry)): ошибка на экране — меньше SHADE.DOT точек. Решает камера прохода: в снимке крупным планом и в зеркале — своя мера. */
export function farLook(m) {
  const g = m.geometry, d = g.userData; if (!d.far?.length) return m; if (!m.boundingSphere && !g.boundingSphere) g.computeBoundingSphere(); const S = new THREE.Sphere(), V = new THREE.Vector4(), C = new THREE.Vector3(), was = new WeakMap();
  m.onBeforeRender = (r, s, cam) => { S.copy(m.boundingSphere ?? g.boundingSphere).applyMatrix4(m.matrixWorld); const dot = r.getCurrentViewport(V).w * cam.projectionMatrix.elements[5] / 2 / Math.max(0.1, S.center.distanceTo(C.setFromMatrixPosition(cam.matrixWorld)) - S.radius * 0.5), old = was.get(cam) ?? -1; let k = -1; d.far.forEach((f, i) => { if (f.err * dot < SHADE.DOT * (i <= old ? 1.12 : 1)) k = i; }); was.set(cam, k); if (k >= 0) g.setDrawRange(d.far[k].from, d.far[k].n); };
  m.onAfterRender = () => g.setDrawRange(0, d.full); return m;
}
// Что ещё не сливать: другой кусок развёртки, другой цвет, другая сторона.
const apart = ({ normal: N, uv: T, color: C }, uv = 14) => (i) => (T ? Math.floor(T.getX(i) * uv) + ',' + Math.floor(T.getY(i) * uv) : '') + (C ? ',' + Math.round(C.getX(i) * 6) + Math.round(C.getY(i) * 6) + Math.round(C.getZ(i) * 6) : '') + (N ? (N.getX(i) > 0.35 ? 1 : N.getX(i) < -0.35 ? 2 : 0) + '' + (N.getY(i) > 0.35 ? 1 : N.getY(i) < -0.35 ? 2 : 0) : '');
/** Сетка, которую видеокарта сама не отсекает (шейдер её гнёт): не рисовать, когда ни одна её точка с запасом grow не попадает в кадр. */
export function skipUnseen(m, grow = 1.15) {
  const g = m.geometry, P = g.attributes.position, step = Math.max(1, P.count / 90 | 0), pts = [], M = new THREE.Matrix4(), v = new THREE.Vector4(); for (let i = 0; i < P.count; i += step) pts.push(P.getX(i) * grow, P.getY(i) * grow, P.getZ(i) * grow); let was = null;
  m.onBeforeRender = (r, s, cam) => { M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(m.matrixWorld); for (let i = 0; i < pts.length; i += 3) { v.set(pts[i], pts[i + 1], pts[i + 2], 1).applyMatrix4(M); if (v.w > 0 && Math.abs(v.x) < v.w * 1.12 && Math.abs(v.y) < v.w * 1.12) return; } was = g.drawRange.count; g.setDrawRange(0, 0); };
  m.onAfterRender = () => { if (was !== null) { g.setDrawRange(0, was); was = null; } }; return m;
}

/** Треугольники по кубикам: номер кубика → список вершин. pos — координаты подряд. */
function cubes(pos, idx, S) {
  const bins = new Map(), q = (i) => Math.floor(i / 3 / S) + 2048; let was = -1, b = null;
  for (let t = 0; t < idx.length; t += 3) { const i = idx[t] * 3, j = idx[t + 1] * 3, l = idx[t + 2] * 3, k = (q(pos[i] + pos[j] + pos[l]) * 4096 + q(pos[i + 1] + pos[j + 1] + pos[l + 1])) * 4096 + q(pos[i + 2] + pos[j + 2] + pos[l + 2]); if (k !== was) { was = k; b = bins.get(k); if (!b) bins.set(k, b = []); } b.push(idx[t], idx[t + 1], idx[t + 2]); }
  return bins;
}
/** Отдать кадр, если с прошлого раза прошло больше ms. */
export const pauser = (rest, ms = 5) => { let tm = performance.now(); return async () => { if (rest && performance.now() - tm > ms) { await rest(); tm = performance.now(); } }; };
/** Стены комнаты кусками: list — [{ g, name }], материал общий. Один вызов на всё, а рисуются только кубики, что попали в кадр, — каждый со своей подробностью (ebb).
    Сеток-узлов в сцене при этом не видно, но они есть: у каждого имени — заместитель, который сам не рисуется, а его список вершин — окно в общий. Вынул из него треугольники — пропали и в кадре. */
export async function pieces(list, mat, { S = SHADE.PIECE, rest = null } = {}) {
  const pause = pauser(rest), parts = [], owns = []; let nv = 0, ni = 0;
  for (const { g, name } of list) {
    const P = g.attributes.position, N = P.count, idx = g.index.array, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); } await pause();
    let bins = cubes(pos, idx, S); for (let s = S * 2; s < 40 && bins.size > 8 && bins.size > idx.length / 3 / SHADE.CHUNK; s *= 2) { await pause(); bins = cubes(pos, idx, s); } const at = new Int32Array(N), mark = new Int32Array(N), names = Object.keys(g.attributes), own = { name, from: ni, n: idx.length, a: parts.length, b: 0 }; let turn = 0; ni += idx.length;
    for (const b of bins.values()) { await pause(); const list = [], ix = new Uint32Array(b.length), own = ++turn; for (let t = 0; t < b.length; t++) { const i = b[t]; if (mark[i] !== own) { mark[i] = own; at[i] = list.length; list.push(i); } ix[t] = at[i]; } const o = new THREE.BufferGeometry(); for (const k of names) { const a = g.attributes[k], n = a.itemSize, from = a.array, d = new from.constructor(list.length * n); for (let j = 0, w = 0; j < list.length; j++) for (let c = 0, r = list[j] * n; c < n; c++) d[w++] = from[r + c]; o.setAttribute(k, new THREE.BufferAttribute(d, n, a.normalized)); } o.setIndex(new THREE.BufferAttribute(ix, 1)); nv += list.length; parts.push(o); }
    own.b = parts.length; owns.push(own);
  }
  const m = new THREE.BatchedMesh(parts.length, nv, Math.ceil(ni * (1 + SHADE.TAIL)), mat); for (const o of parts) { await pause(); m.addInstance(m.addGeometry(o)); } m.frustumCulled = false; m.sortObjects = false; const G = m.geometry; G.userData.full = G.userData.lean = ni; m.userData.owns = owns;      // full — где кончаются подробные треугольники: дальше запас под ступени
  if (list.length > 1) for (const o of owns) { const q = new THREE.Mesh(new THREE.BufferGeometry(), mat); for (const [k, a] of Object.entries(G.attributes)) q.geometry.setAttribute(k, a); q.geometry.setIndex(windowOf(G.index, o.from, o.n)); q.name = o.name; q.layers.disableAll(); q.matrixAutoUpdate = false; q.userData.of = m; o.index = q.geometry.index; o.v = 0; m.add(q); }
  gate(G.index); fresh(m); return own(() => cull(m));
}
/** Кубики отбирает сама сетка: по коробке, а не по шару вокруг неё, и вдалеке — список треугольников погрубее. Все кубики стоят на своих местах, поэтому таблицы расстановки three.js каждый кадр не переписываются. */
function cull(m) {
  const cam = new THREE.Vector3(), M = new THREE.Matrix4(), F = new THREE.Frustum(), V = new THREE.Vector4(), was = new WeakMap(), boxes = m.userData.boxes = m._geometryInfo.map((_, i) => m.getBoundingBoxAt(i, new THREE.Box3()).clone()); m._indirectTexture.needsUpdate = true; m.userData.v = m.geometry.index.version;
  m.onBeforeRender = (r, s, c, g) => {
    mend(m); if (takeOnly(m, g)) return; F.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(m.matrixWorld), c.coordinateSystem, c.reversedDepth); cam.setFromMatrixPosition(c.matrixWorld).applyMatrix4(M.copy(m.matrixWorld).invert());
    const dot = r.getCurrentViewport(V).w * c.projectionMatrix.elements[5] / 2, bytes = unit(g.index), all = !m.perObjectFrustumCulled; let old = was.get(c), n = 0; if (!old) was.set(c, old = new Int8Array(boxes.length).fill(-1));
    for (let i = 0; i < boxes.length; i++) {
      if (!m._instanceInfo[i].visible || !all && !F.intersectsBox(boxes[i])) continue; const o = m._geometryInfo[i]; let from = o.start, count = o.count, k = -1;
      if (o.far) { const px = dot / Math.max(0.1, boxes[i].distanceToPoint(cam)); for (let j = 0; j < o.far.length; j++) if (o.far[j].err * px < SHADE.DOT * (j <= old[i] ? 1.12 : 1)) k = j; old[i] = k; if (k >= 0) { from = o.far[k].from; count = o.far[k].n; } }
      if (count) { m._multiDrawStarts[n] = from * bytes; m._multiDrawCounts[n++] = count; }
    }
    m._multiDrawCount = n;
  }; return m;
}
/** Игра вынула из стены кусок (чулок с камина): правка заместителя — в общий список, а из дальних ступеней уходит то, чьих вершин в подробной больше нет. */
function mend(m) {
  const u = m.userData, ix = m.geometry.index; let hit = ix.version !== u.v; for (const o of u.owns) if (o.index && o.index.version !== o.v) { o.v = o.index.version; for (const r of o.index.updateRanges) ix.addUpdateRange(o.from + r.start, r.count); if (!o.index.updateRanges.length) ix.addUpdateRange(o.from, o.n); o.index.clearUpdateRanges(); hit = true; } if (!hit) return;
  const a = ix.array; for (const o of m._geometryInfo) { if (!o.far) continue; const use = new Uint8Array(o.vertexCount), v0 = o.vertexStart; for (let i = o.start; i < o.start + o.count; i += 3) if (a[i] !== a[i + 1] || a[i] !== a[i + 2]) use[a[i] - v0] = use[a[i + 1] - v0] = use[a[i + 2] - v0] = 1; let any = false; const { from } = o.far[0], end = o.far.at(-1).from + o.far.at(-1).n; for (let i = from; i < end; i += 3) if (!(use[a[i] - v0] && use[a[i + 1] - v0] && use[a[i + 2] - v0])) { a[i + 1] = a[i + 2] = a[i]; any = true; } if (any) ix.addUpdateRange(from, end - from); }
  ix.needsUpdate = true; u.v = ix.version;
}
/** Кубикам стен — списки треугольников для дальнего плана: вершины те же, ни развёртка, ни карта света, ни рёбра не съезжают дальше SHADE.WALL. Лампочкам — только первая ступень: дальше огонёк гирлянды сжался бы в точку и погас. rest — отдавать кадры. */
export async function ebb(m, rest = null) {
  const { MeshoptSimplifier: S } = await import('./simplify.js'), g = m.geometry, at = g.attributes, ix = own(() => g.index.array), pause = pauser(rest, 4), use = ['normal', 'uv', 'uv1', 'color'].filter((k) => at[k]), W = use.reduce((s, k) => s + at[k].itemSize, 0), first = g.userData.full; await S.ready; let len = first; if (m.userData.ebb) return m; m.userData.ebb = true;
  for (const o of m._geometryInfo) {      // LockBorder: у моделей из отдельных плоскостей лицо багета — полоса без соседей, без замка она схлопывается, и в стене дыра; заодно между кубиками разной подробности нет щелей
    if (o.count < 90) continue; await pause(); const v0 = o.vertexStart, n = o.vertexCount, idx = new Uint32Array(o.count), pos = new Float32Array(n * 3), A = new Float32Array(n * W), w = []; for (let i = 0; i < o.count; i++) idx[i] = ix[o.start + i] - v0; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = at.position.getComponent(v0 + i, c);
    for (const k of use) { const a = at[k], j = w.length; for (let i = 0; i < n; i++) for (let c = 0; c < a.itemSize; c++) A[i * W + j + c] = a.getComponent(v0 + i, c); const q = k[0] === 'u' ? metres(idx, pos, A, W, j) : k === 'normal' ? 0.08 : 0.05; for (let c = 0; c < a.itemSize; c++) w.push(q); }
    const far = []; let list = o.count; for (const err of m.userData.far ? SHADE.WALL.slice(0, 1) : SHADE.WALL) { const [low] = S.simplifyWithAttributes(idx, pos, 3, A, W, w, null, 0, err, ['ErrorAbsolute', 'LockBorder']); if (low.length > list * 0.85 || len + low.length > ix.length) continue; list = low.length; for (let i = 0; i < low.length; i++) ix[len + i] = low[i] + v0; far.push({ err, from: len, n: low.length }); len += low.length; } if (far.length) o.low = far;
  }
  if (len === first) return m; await pause(); own(() => mend(m)); g.index.addUpdateRange(first, len - first); g.index.needsUpdate = true; m.userData.v = g.index.version; for (const o of m._geometryInfo) if (o.low) { o.far = o.low; delete o.low; } return m;
}
/** Сколько метров стены в единице развёртки: сдвиг картинки меряется в тех же метрах, что и сдвиг ребра. */
function metres(idx, pos, A, W, j) { let a = 0, b = 0; const u = [0, 0, 0], v = [0, 0, 0]; for (let t = 0; t < idx.length; t += 3) { const [p, q, r] = [idx[t], idx[t + 1], idx[t + 2]]; for (let c = 0; c < 3; c++) { u[c] = pos[q * 3 + c] - pos[p * 3 + c]; v[c] = pos[r * 3 + c] - pos[p * 3 + c]; } a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); const x = p * W + j, y = q * W + j, z = r * W + j; b += Math.abs((A[y] - A[x]) * (A[z + 1] - A[x + 1]) - (A[y + 1] - A[x + 1]) * (A[z] - A[x])); } return b > 1e-9 ? Math.sqrt(a / b) : 0; }
/** Тень неподвижного места (root — группа или список сеток): все непрозрачные сетки огрублены, разложены по кубикам и рисуются одним вызовом. rest — отдавать кадры, пока считается. */
export async function casters(root, rest = null) {
  const cells = new Map(), v = new THREE.Vector3(), S = SHADE.ROOM; let was = 0, now = 0; const pause = pauser(rest), all = [];
  if (Array.isArray(root)) all.push(...root); else { root.updateMatrixWorld(true); root.traverse((e) => { if (e.isMesh && !e.userData.of) all.push(e); }); } for (const e of all) {
    const m = e.material; if (e.userData.far || !m?.userData?.lit || m.userData.lit === 'glass' || m.transparent || m.alphaToCoverage) continue; await pause();
    for (const geo of [e.userData.whole ?? e.geometry].flat()) { const a = geo.attributes.position, n = a.count, pos = new Float32Array(n * 3), idx = geo.index.array; for (let i = 0; i < n; i++) { v.fromBufferAttribute(a, i).applyMatrix4(e.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; } was += idx.length / 3;
    await pause(); const bins = cubes(pos, idx, S);
    for (const [k, b] of bins) { await pause(); let low = coarse(pos, b, SHADE.FINE); if (low.length / 3 > SHADE.DENSE) low = coarse(pos, b, SHADE.THICK); if (!low.length) continue; low = slim(pos, low); const key = k + '|' + (e.userData.room?.key ?? '') + '|' + (e.userData.unless ?? ''); let c = cells.get(key); if (!c) cells.set(key, c = { room: e.userData.room ?? null, unless: e.userData.unless ?? null, pos: [], idx: [] }); const at = new Map(); for (const i of low) { let j = at.get(i); if (j === undefined) { at.set(i, j = c.pos.length / 3); c.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); } c.idx.push(j); } now += low.length / 3; }
    }
  }
  for (const e of all) delete e.userData.whole; const list = [...cells.values()]; if (!list.length) return null; const nv = list.reduce((s, c) => s + c.pos.length / 3, 0), ni = list.reduce((s, c) => s + c.idx.length, 0), mesh = frugal(new THREE.BatchedMesh(list.length, nv, ni, new THREE.MeshBasicMaterial()));
  /** Рисовать только клетки этих комнат; null — все. here — имена мест на виду: их заглушки тени не дают. */
  let key = '|'; mesh.userData.only = (set, here = []) => { const k = (set ? [...set].map((r) => r.key).sort().join() : '') + '|' + here; if (k === key) return; key = k; for (const c of list) mesh.setVisibleAt(c.id, !(c.unless && here.includes(c.unless)) && (!set || !c.room?.box || set.has(c.room))); };
  for (const c of list) { await pause(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(c.pos), 3)); g.setIndex(c.idx); c.id = mesh.addInstance(mesh.addGeometry(g)); c.pos = c.idx = null; }
  fresh(mesh); mesh.castShadow = true; mesh.frustumCulled = false; mesh.sortObjects = false; mesh.visible = false; mesh.name = 'тень места'; mesh.matrixAutoUpdate = false; mesh.userData.cells = list; mesh.userData.stat = [Math.round(was), Math.round(now), list.length]; return mesh;
}

/** Тень вещей: одна сетка на все, по грубой копии на модель. Расставляется перед самым проходом теней — там, где вещи нарисованы. */
export function propShade({ scene }) {
  const geos = new Map(), mine = new Map(), M = new THREE.Matrix4(), S = { mesh: null, n: 0 }; let verts = 0, idx = 0;
  const opaque = (glb, prim) => (glb.materials[prim.mat]?.alphaMode ?? 'OPAQUE') !== 'BLEND';
  const shape = (model) => {
    const pos = [], ix = [], list = model.glb ? model.prims.filter((q) => opaque(model.glb, q.prim)).map(({ prim, m }) => [model.glb.floats(prim.at.POSITION), prim.idx, m]) : [[model.body.pos, model.body.idx, new THREE.Matrix4().elements]]; for (const [a, pi, m] of list) { const p = new Float32Array(a.length), v = new THREE.Vector3(), mat = new THREE.Matrix4().fromArray(m); for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(mat); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z; } const cell = Math.min(SHADE.FINE, Math.max(...model.box.h) * 2 / 12), low = slim(p, coarse(p, pi, cell), cell * 0.45), at = new Map(); for (const i of low) { let j = at.get(i); if (j === undefined) { at.set(i, j = pos.length / 3); pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } ix.push(j); } }
    if (!ix.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(ix); return g;
  };
  const room = (n, v, i) => { if (!S.mesh) { S.mesh = frugal(new THREE.BatchedMesh(n, v, i, new THREE.MeshBasicMaterial())); Object.assign(S.mesh, { castShadow: true, frustumCulled: false, sortObjects: false, visible: false, name: 'тень вещей' }); scene.add(S.mesh); } };
  const geoOf = (model) => { let g = geos.get(model); if (g !== undefined) return g; const o = shape(model); if (!o) { geos.set(model, null); return null; } const v = o.attributes.position.count, i = o.index.count; room(64, 4096, 8192); if (S.mesh.unusedVertexCount < v || S.mesh.unusedIndexCount < i) S.mesh.setGeometrySize((verts = (verts || 4096) * 2 + v), (idx = (idx || 8192) * 2 + i)); geos.set(model, g = S.mesh.addGeometry(o)); return g; };
  /** meshes — Map вещь → сетка; also — спрятанные от глаз, но не от лампы: из-за косяка вещь не видно, а тень её видно. */
  S.sync = (meshes, also) => {
    for (const [p, m] of meshes) {
      if (isLate(p.model)) continue; const on = (m.visible || !!also?.has(m)) && m.parent === scene; let r = mine.get(p); if (!r) { if (!on) continue; const g = geoOf(p.model); if (g === null) { mine.set(p, { id: -1 }); continue; } if (S.mesh.instanceCount >= S.mesh.maxInstanceCount) S.mesh.setInstanceCount(S.mesh.maxInstanceCount * 2); mine.set(p, r = { id: S.mesh.addInstance(g), on: true, p: new THREE.Vector3(NaN), q: new THREE.Quaternion(), s: 0 }); }
      if (r.id < 0) continue; if (r.on !== on) S.mesh.setVisibleAt(r.id, r.on = on); if (!on || r.p.equals(m.position) && r.q.equals(m.quaternion) && r.s === m.scale.x) continue; r.p.copy(m.position); r.q.copy(m.quaternion); r.s = m.scale.x; S.mesh.setMatrixAt(r.id, M.compose(m.position, m.quaternion, m.scale));
    }
    S.n = mine.size; return S.mesh;
  };
  S.drop = (p) => { const r = mine.get(p); if (!r) return; if (r.id >= 0) S.mesh.deleteInstance(r.id); mine.delete(p); };
  return S;
}
