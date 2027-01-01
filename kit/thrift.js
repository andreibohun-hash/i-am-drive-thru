/* kit/thrift.js — сетка ушла на видеокарту: вторая копия в памяти ей не нужна. shed() отпускает массивы вершин; кто позже спросит attribute.array, получит его обратно — прочитанным с видеокарты.
   Спросил не кит, а игра (вынуть кусок стены) — этот массив остаётся в памяти насовсем: ссылка на него могла где-то сохраниться.
   Контекст видеокарты потерян — перечитать неоткуда, поэтому view.js перезагружает страницу. */
import { THREE } from './three.js';

let GL = null, kit = 0;
/** Всё, что кит читает из массивов сам, — внутри own(): такое чтение не мешает отпустить их снова. */
export const own = (fn) => { kit++; try { return fn(); } finally { kit--; } };
/** Запоминать, в каком буфере видеокарты что лежит. Зовётся один раз, до первой сетки. */
export function watchUploads(renderer) {
  const gl = renderer.getContext(); if (!gl.getBufferSubData) return; GL = gl; const A = THREE.BufferAttribute.prototype, G = THREE.BufferGeometry.prototype, put = G.setIndex, draw = renderer.render;
  A.onUploadCallback = function () { this.gpu = GL.getParameter(this.ix ? GL.ELEMENT_ARRAY_BUFFER_BINDING : GL.ARRAY_BUFFER_BINDING); this.gpuAt = this.version; };
  G.setIndex = function (i) { put.call(this, i); if (this.index) this.index.ix = true; return this; }; renderer.render = function (...a) { kit++; try { return draw.apply(this, a); } finally { kit--; } };
}
/** Байт на одно число и тип массива — не трогая сам массив. */
export const unit = (a) => a.gate?.bytes ?? a.array.BYTES_PER_ELEMENT, kindOf = (a) => a.gate?.type ?? a.array?.constructor.name;
const back = (a, C, n) => { const arr = new C(n), was = GL.getParameter(GL.COPY_READ_BUFFER_BINDING); GL.bindBuffer(GL.COPY_READ_BUFFER, a.gpu); GL.getBufferSubData(GL.COPY_READ_BUFFER, 0, arr); GL.bindBuffer(GL.COPY_READ_BUFFER, was); return arr; };
/** Поставить на массив сторожа: видно, кто его спросил. full() — массив целиком; blank() — пустой вместо отпущенного, чтобы дописать кусок: на видеокарту поедут только updateRanges, читать с неё ничего не надо. */
export function gate(a) {
  if (a.gate) return a; let arr = a.array, part = false; const C = arr.constructor, n = arr.length;
  const full = () => { if (!arr || part) { const w = back(a, C, n); if (part) for (const r of a.updateRanges) w.set(arr.subarray(r.start, r.start + r.count), r.start); arr = w; part = false; } return arr; };
  a.gate = { bytes: C.BYTES_PER_ELEMENT, type: C.name, size: arr.byteLength, held: () => !!arr, full, blank() { if (!arr) { arr = new C(n); part = true; } }, drop: (mine) => { if (mine) dump(arr); arr = null; part = false; } };
  return Object.defineProperty(a, 'array', { configurable: true, enumerable: true, set(v) { arr = v; part = false; },
    get() { if (kit) return arr ?? full(); a.kept = true; full(); a.gate = null; Object.defineProperty(a, 'array', { configurable: true, enumerable: true, writable: true, value: arr }); return arr; } });      // спросила игра — дальше это обычный массив: она ходит по вершинам тысячами, сторож стоил бы вдвое
}
/** Отдать память сразу, не дожидаясь сборки мусора: она берётся за большие буферы нескоро. Только для тех, на которые больше никто не смотрит. */
export const dump = (arr) => { try { arr?.buffer.transfer?.(0); } catch { /* старый браузер — уберёт сборщик */ } };
/** Отпустить массивы сетки, которые целиком на видеокарте. mine — сетка целиком своя, игра её массивов не видела: память уходит сразу. → сколько байт */
export function shed(g, mine = false) {
  if (!GL || !g) return 0; let n = 0; for (const a of [g.index, ...Object.values(g.attributes)]) { if (!a?.isBufferAttribute || a.isInstancedBufferAttribute || !a.gpu || a.gpuAt !== a.version || a.kept || a.gate && !a.gate.held()) continue; a.clearUpdateRanges(); gate(a); a.gate.drop(mine); n += a.gate.size; } return n;
}
/** Эту сетку игра будет резать: массивы держать при себе. Отпущенное возвращается сейчас же. */
export const stay = (g) => { for (const a of [g.index, ...Object.values(g.attributes)]) if (a?.isBufferAttribute && !a.kept) { a.array; a.kept = true; } };
/** Сколько байт вершин сетка ещё держит в памяти. */
export const heldBy = (g) => own(() => [g.index, ...Object.values(g.attributes)].reduce((s, a) => s + (!a ? 0 : a.gate ? a.gate.held() ? a.gate.size : 0 : a.array.byteLength), 0));
/** Пачке (BatchedMesh) — жить без своих массивов: размеры кусков посчитаны заранее, новый кусок дописывается без чтения старых, массивы целиком нужны только чтобы вырасти. */
export function lean(m) {
  const proto = THREE.BatchedMesh.prototype, draw = m.onBeforeRender, S = new THREE.Sphere(), each = (k) => { const g = m.geometry; for (const a of [g.index, ...Object.values(g.attributes)]) a?.gate?.[k](); };
  m.onBeforeRender = (r, s, c, g, mat) => draw.call(m, r, s, c, g.stub ??= { attributes: g.attributes, index: g.index, getIndex: () => ({ array: { BYTES_PER_ELEMENT: unit(g.index) } }) }, mat);
  m.addGeometry = (...a) => own(() => { each('blank'); const id = proto.addGeometry.apply(m, a); m.getBoundingSphereAt(id, S); return id; }); m.setGeometrySize = (...a) => own(() => { each('full'); return proto.setGeometrySize.apply(m, a); }); return m;
}
/** Сетка собрана, но ещё не показана: на видеокарту она уйдёт целиком, список правок ей не нужен. */
export const fresh = (m) => { for (const a of [m.geometry.index, ...Object.values(m.geometry.attributes)]) a?.clearUpdateRanges(); return m; };
/** Окно в чужой список вершин: правка видна обоим. */
export function windowOf(ix, from, n) { const a = new THREE.BufferAttribute(new Uint32Array(0), 1); a.count = n; return Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get: () => ix.array.subarray(from, from + n), set() {} }); }
/** Буфер, который собирается, когда его спросят: make() → массив. До видеокарты и обратно — без копии в памяти. */
export function lateAttr(make, size, count, norm = false) { const a = new THREE.BufferAttribute(new Float32Array(0), size, norm); a.count = count; return Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get: make, set() {} }); }
