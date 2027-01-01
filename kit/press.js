/* kit/press.js — сжать картинку прямо на видеокарте. Файлы остаются WebP, а на видеокарте вместо четырёх байт на точку лежит один: ASTC 4×4.
   Как: картинка приезжает как обычно, шейдер считает из неё сжатые кубики (16 байт на 4×4 точки) в целую цель, оттуда они через буфер ложатся в сжатую текстуру. Процессор точек не видит.
   Кубик — отрезок между двумя цветами и восемь ступеней на нём (концы по 8 бит, вес 3 бита). Когда в каналах лежат разные вещи (три лампы, рельеф, шероховатость с металлом), один канал идёт со своими весами: что точнее — решает шейдер на каждый кубик. Прозрачности в нём нет: картинки с прозрачностью сюда не давать.
   Видеокарта не умеет ASTC или проверка при старте не сошлась — on: false, и всё работает без сжатия. */
import { THREE } from './three.js';

export const PRESS = { TILE: 256, LEAST: 64, HALF: 512 };      // кубиков в стороне одного куска (256 — миллион точек за раз); мельче этого не сжимаем; от этого размера спрятанное место живёт на половинных картинках
const FS = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D t; uniform ivec2 at; uniform int lod, enc; uniform uint near[64], five[32]; out uvec4 o;
vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-7)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 c[16], e0, e1;
/* Отрезок через цвета кубика: главная ось, края, потом дважды наименьшие квадраты под n ступеней. only — какие каналы в счёт. */
void line(vec3 only, vec3 a, vec3 p, vec3 q, float n){
  a *= only; p *= only; q *= only * only.yzx; vec3 d = p.x >= p.y && p.x >= p.z ? vec3(p.x, q.x, q.z) : p.y >= p.z ? vec3(q.x, p.y, q.y) : vec3(q.z, q.y, p.z);
  for (int k = 0; k < 6; k++) { d = vec3(dot(vec3(p.x, q.x, q.z), d), dot(vec3(q.x, p.y, q.y), d), dot(vec3(q.z, q.y, p.z), d)); d /= max(max(abs(d.x), max(abs(d.y), abs(d.z))), 1e-6); }
  float l = length(d); d = l > 1e-3 ? d / l : vec3(0.); float lo = 1e9, hi = -1e9; for (int i = 0; i < 16; i++) { float s = dot(c[i] * only - a, d); lo = min(lo, s); hi = max(hi, s); } e0 = a + d * lo; e1 = a + d * hi;
  for (int k = 0; k < 2; k++) { vec3 r = e1 - e0, A = vec3(0.), B = vec3(0.); float rr = dot(r, r), aa = 0., ab = 0., bb = 0.; if (rr < .25) break;
    for (int i = 0; i < 16; i++) { float w = floor(clamp(dot(c[i] * only - e0, r) / rr, 0., 1.) * n + .5) / n, u = 1. - w; aa += u * u; ab += u * w; bb += w * w; A += c[i] * only * u; B += c[i] * only * w; }
    float det = aa * bb - ab * ab; if (abs(det) < 1e-3) break; e0 = (A * bb - B * ab) / det; e1 = (B * aa - A * ab) / det; }
  e0 = clamp(e0, 0., 255.); e1 = clamp(e1, 0., 255.); if (dot(e1 - e0, vec3(1.)) < 0.) { vec3 s = e0; e0 = e1; e1 = s; }      // сумма второго не меньше: иначе режим читает концы по-другому
}
uint code(float v){ int i = int(v + .5); return near[i >> 2] >> (i & 3) * 8 & 255u; }      // ближайшее из 160 значений
float back(uint k){ uint m = k & 31u, A = (m & 1u) * 511u, T = (k >> 5) * 6u + (m >> 1 << 5 | m >> 4) ^ A; return float(A & 128u | T >> 2); }
uint three(uint a, uint b, uint d){ uint i = (d >> 5) * 25u + (b >> 5) * 5u + (a >> 5), Q = five[i >> 2] >> (i & 3u) * 8u & 255u; return a & 31u | (Q & 7u) << 5 | (b & 31u) << 8 | (Q >> 3 & 3u) << 13 | (d & 31u) << 15 | (Q >> 5) << 20; }      // три числа в 22 бита
void main(){
  ivec2 b = (ivec2(gl_FragCoord.xy) + at) * 4, m = textureSize(t, lod) - 1; vec3 a = vec3(0.);
  for (int i = 0; i < 16; i++) { vec3 v = texelFetch(t, min(b + ivec2(i & 3, i >> 2), m), lod).rgb; if (enc == 1) v = srgb(v); c[i] = v * 255.; a += c[i]; } a /= 16.;
  vec3 p = vec3(0.), q = vec3(0.); for (int i = 0; i < 16; i++) { vec3 d = c[i] - a; p += d * d; q += d * d.yzx; }      // p — xx yy zz, q — xy yz zx
  line(vec3(1.), a, p, q, 7.); uvec3 u0 = uvec3(e0 + .5), u1 = uvec3(e1 + .5); if (u1.x + u1.y + u1.z < u0.x + u0.y + u0.z) { uvec3 s = u0; u0 = u1; u1 = s; }
  vec3 f0 = vec3(u0), r = vec3(u1) - f0; float rr = max(dot(r, r), 1e-6), miss = 0.;
  o = uvec4(0x10053u | u0.r << 17 | u1.r << 25, u1.r >> 7 | u0.g << 1 | u1.g << 9 | u0.b << 17 | u1.b << 25, u1.b >> 7, 0u);
  for (int i = 0; i < 16; i++) { float s = floor(clamp(dot(c[i] - f0, r) / rr, 0., 1.) * 7. + .5); uint w = uint(s); vec3 d = f0 + r * s / 7. - c[i]; miss += dot(d, d); for (int j = 0; j < 3; j++) { int k = 127 - i * 3 - j; uint v = w >> j & 1u; if (k >= 96) o.w |= v << (k - 96); else o.z |= v << (k - 64); } }      // веса — с конца, задом наперёд
  if (miss < 48.) return;
  // каналы живут каждый сам по себе: самый независимый — со своими весами, по четыре ступени на каждый набор
  vec3 own = p - max(q * q / max(p.yzx, 1e-3), q.zxy * q.zxy / max(p.zxy, 1e-3)); int k = own.x > own.y && own.x > own.z ? 0 : own.y > own.z ? 1 : 2; vec3 K = vec3(equal(ivec3(k), ivec3(0, 1, 2)));
  line(1. - K, a, p, q, 3.); vec3 g0 = e0, g1 = e1; line(K, a, p, q, 3.); g0 += e0 * K; g1 += e1 * K;
  uvec3 k0 = uvec3(code(g0.x), code(g0.y), code(g0.z)), k1 = uvec3(code(g1.x), code(g1.y), code(g1.z)); g0 = vec3(back(k0.x), back(k0.y), back(k0.z)); g1 = vec3(back(k1.x), back(k1.y), back(k1.z)); if (dot(g1 - g0, vec3(1.)) < 0.) { uvec3 s = k0; k0 = k1; k1 = s; vec3 h = g0; g0 = g1; g1 = h; }
  vec3 rA = (g1 - g0) * (1. - K), rB = (g1 - g0) * K; float ra = max(dot(rA, rA), 1e-6), rb = max(dot(rB, rB), 1e-6), miss2 = 0.; uint x = three(k0.r, k1.r, k0.g), y = three(k1.g, k0.b, k1.b); uvec4 z = uvec4(0x10442u | x << 17, x >> 15 | y << 7 | uint(k) << 30, 0u, 0u);
  for (int i = 0; i < 16; i++) { vec3 v = c[i] - g0; float s = floor(clamp(dot(v, rA) / ra, 0., 1.) * 3. + .5), h = floor(clamp(dot(v, rB) / rb, 0., 1.) * 3. + .5); vec3 d = rA * s / 3. + rB * h / 3. - v; miss2 += dot(d, d); uint w = uint(s) | uint(h) << 2; for (int j = 0; j < 4; j++) { int n = 63 - i * 4 - j; uint v = w >> j & 1u; if (n >= 32) z.w |= v << (n - 32); else z.z |= v << n; } }
  if (miss2 < miss) o = z;
}`;
/** Таблицы второго режима: 160 значений конца и тройки пятеричных цифр. */
const pack = (a) => { const o = new Uint32Array(Math.ceil(a.length / 4)); a.forEach((v, i) => { o[i >> 2] = (o[i >> 2] | v << (i & 3) * 8) >>> 0; }); return o; };
const back = (k) => { const m = k & 31, A = (m & 1) * 511, T = (k >> 5) * 6 + (m >> 1 << 5 | m >> 4) ^ A; return A & 128 | T >> 2; }, VALS = Array.from({ length: 160 }, (_, k) => back(k));
export const NEAR = Array.from({ length: 256 }, (_, v) => VALS.reduce((b, x, k) => Math.abs(x - v) < Math.abs(VALS[b] - v) ? k : b, 0));
export const FIVE = (() => { const o = Array(125).fill(-1); for (let Q = 0; Q < 128; Q++) { const b = (i) => Q >> i & 1; let a, c, d; if ((Q >> 1 & 3) === 3 && Q >> 5 === 0) { d = b(0) << 2 | (b(4) & ~b(0)) << 1 | b(3) & ~b(0); c = a = 4; } else { let C; if ((Q >> 1 & 3) === 3) { d = 4; C = (Q >> 3 & 3) << 3 | (~(Q >> 5) & 3) << 1 | b(0); } else { d = Q >> 5; C = Q & 31; } if ((C & 7) === 5) { c = 4; a = C >> 3; } else { c = C >> 3; a = C & 7; } } const i = d * 25 + c * 5 + a; if (i < 125 && a < 5 && o[i] < 0) o[i] = Q; } return o; })();

export function createPress(renderer) {
  const gl = renderer.getContext(), { state, properties } = renderer, ext = gl.getExtension('WEBGL_compressed_texture_astc'), S = { on: false, bytes: 0, ready: Promise.resolve(false) }; if (!ext) return S;
  const N = PRESS.TILE, rt = new THREE.WebGLRenderTarget(N, N, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { t: { value: null }, at: { value: new THREE.Vector2() }, lod: { value: 0 }, enc: { value: 0 }, near: { value: pack(NEAR) }, five: { value: pack(FIVE) } }, vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FS, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad); let pbo = null;
  const FILTER = { [THREE.NearestFilter]: gl.NEAREST, [THREE.LinearFilter]: gl.LINEAR, [THREE.LinearMipmapLinearFilter]: gl.LINEAR_MIPMAP_LINEAR, [THREE.LinearMipmapNearestFilter]: gl.LINEAR_MIPMAP_NEAREST, [THREE.NearestMipmapLinearFilter]: gl.NEAREST_MIPMAP_LINEAR, [THREE.NearestMipmapNearestFilter]: gl.NEAREST_MIPMAP_NEAREST }, WRAP = { [THREE.RepeatWrapping]: gl.REPEAT, [THREE.ClampToEdgeWrapping]: gl.CLAMP_TO_EDGE, [THREE.MirroredRepeatWrapping]: gl.MIRRORED_REPEAT }, EXT = renderer.extensions.get('EXT_texture_filter_anisotropic');
  const sizeOf = (w, h, n, layers) => { let s = 0; for (let i = 0; i < n; i++) s += (Math.max(1, w >> i) + 3 >> 2) * (Math.max(1, h >> i) + 3 >> 2) * 16; return s * (layers || 1); };
  /** Пустая сжатая текстура с теми же правилами чтения, что у like. layers — стопка. */
  S.empty = (like, w, h, levels, layers = 0) => {
    const T = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, x = gl.createTexture(), srgb = like.colorSpace === THREE.SRGBColorSpace, f = srgb ? ext.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : ext.COMPRESSED_RGBA_ASTC_4x4_KHR; state.activeTexture(gl.TEXTURE0); state.bindTexture(T, x); layers ? gl.texStorage3D(T, levels, f, w, h, layers) : gl.texStorage2D(T, levels, f, w, h);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, WRAP[like.wrapS]); gl.texParameteri(T, gl.TEXTURE_WRAP_T, WRAP[like.wrapT]); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, FILTER[like.magFilter]); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, levels > 1 ? FILTER[like.minFilter] : gl.LINEAR); if (EXT && like.anisotropy > 1 && levels > 1) gl.texParameterf(T, EXT.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(like.anisotropy, renderer.capabilities.getMaxAnisotropy()));
    const o = { x, T, f, w, h, levels, layers, srgb, bytes: sizeOf(w, h, levels, layers) }; S.bytes += o.bytes; return o;
  };
  S.drop = (o) => { if (!o?.x) return; gl.deleteTexture(o.x); state.unbindTexture?.(); S.bytes -= o.bytes; o.x = null; };
  /** Сжать картинку src (она уже на видеокарте, с уровнями) в текстуру o. from — какой уровень src ложится в нулевой уровень o; rest — отдавать кадр после каждого большого куска. */
  S.into = async (src, { o, from = 0, layer = 0 }, rest = null) => {
    const u = mat.uniforms; pbo ??= gl.createBuffer(); for (let l = 0; l < o.levels; l++) { const w = Math.max(1, o.w >> l), h = Math.max(1, o.h >> l), bw = w + 3 >> 2, bh = h + 3 >> 2;
      for (let y = 0; y < bh; y += N) for (let x = 0; x < bw; x += N) { const nx = Math.min(N, bw - x), ny = Math.min(N, bh - y), size = nx * ny * 16, was = renderer.getRenderTarget(), sh = renderer.shadowMap.needsUpdate, auto = renderer.autoClear;
        u.t.value = src; u.at.value.set(x, y); u.lod.value = l + from; u.enc.value = o.srgb ? 1 : 0; renderer.shadowMap.needsUpdate = false; renderer.autoClear = false; rt.viewport.set(0, 0, nx, ny); rt.scissor.set(0, 0, nx, ny); renderer.setRenderTarget(rt); renderer.render(scene, cam);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY); gl.readPixels(0, 0, nx, ny, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); renderer.setRenderTarget(was); renderer.shadowMap.needsUpdate = sh; renderer.autoClear = auto;
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, pbo); state.activeTexture(gl.TEXTURE0); state.bindTexture(o.T, o.x); const pw = Math.min(nx * 4, w - x * 4), ph = Math.min(ny * 4, h - y * 4); if (o.layers) gl.compressedTexSubImage3D(o.T, l, x * 4, y * 4, layer, pw, ph, 1, o.f, size, 0); else gl.compressedTexSubImage2D(o.T, l, x * 4, y * 4, pw, ph, o.f, size, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
        if (rest && nx * ny > N * N / 2) await rest(); } } u.t.value = null; return o;
  };
  S.levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
  /** Проверка на деле: сжать пятнышко и прочитать обратно. Не сошлось — живём без сжатия. → Promise */
  S.ready = (async () => {
    renderer.compile(scene, cam); const from = performance.now(), q = properties.get(mat); while (q.currentProgram && !q.currentProgram.isReady() && performance.now() - from < 15000) await new Promise((ok) => setTimeout(ok, 15));
    const d = new Uint8Array(16 * 8 * 4); for (let i = 0; i < 128; i++) { const x = i % 16, y = i >> 4; d.set(x < 8 ? [40 + x * 12, 60 + x * 10 + y * 2, 200 - x * 14, 255] : [x * 9, y * 30, (x ^ y) * 9, 255], i * 4); }      // слева — ровный переход, справа — каналы вразнобой
    const t = new THREE.DataTexture(d, 16, 8); t.needsUpdate = true; t.minFilter = t.magFilter = THREE.NearestFilter; let o = null, a = null; try {
      renderer.initTexture(t); o = S.empty(t, 16, 8, 1); await S.into(t, { o }); const v = new THREE.Texture(), r8 = new THREE.WebGLRenderTarget(16, 8, { depthBuffer: false }), look = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { t: { value: v } }, vertexShader: mat.vertexShader, fragmentShader: 'precision highp float; uniform sampler2D t; out vec4 o; void main(){ o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); }', depthTest: false, depthWrite: false, blending: THREE.NoBlending }), was = renderer.getRenderTarget(), auto = renderer.autoClear, sh = renderer.shadowMap.needsUpdate;
      Object.assign(properties.get(v), { __webglTexture: o.x, __version: v.version }); quad.material = look; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(r8); renderer.render(scene, cam); a = new Uint8Array(d.length); renderer.readRenderTargetPixels(r8, 0, 0, 16, 8, a); renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.shadowMap.needsUpdate = sh; r8.dispose(); look.dispose();
    } catch (e) { a = null; console.warn('Сжатие картинок не работает: ' + e.message); } finally { quad.material = mat; t.dispose(); S.drop(o); }
    S.miss = a ? a.reduce((s, x, i) => s + Math.abs(x - d[i]), 0) / 384 : 999; S.on = S.miss < 6; S.ms = Math.round(performance.now() - from); return S.on;
  })();
  return S;
}
