/* kit/pile.js — стопка картинок. Гладкое, металл, ткань, вязаное, обои — у каждого свои мелкие картинки, а значит и свой вызов на каждую комнату. Здесь такие материалы одного файла лежат слоями
   одного массива (цвет, рельеф, шероховатость с металлом), и материал у них один: стены комнаты и вещи в ней рисуются разом. Номер слоя — в прозрачности цвета вершины: у непрозрачного она ни на что не нужна.
   Есть ли у слоя рельеф, сказано в красном канале шероховатости: в сжатой стопке (press.js) прозрачности нет.
   Слои мельче общего размера растягиваются тем же сглаживанием, каким их растянула бы видеокарта на стене, — вид тот же. Крупные картинки (пол, ёлка, плакаты) живут сами по себе. */
import { THREE } from './three.js';

export const PILE = { SIZE: 512, LEAST: 3, MOST: 64 };      // крупнее этого картинка в стопку не идёт; меньше стольких материалов стопка не нужна; слоёв
const srcOf = (glb, ref) => { const o = glb.textures[ref.index]; return o.extensions?.EXT_texture_webp?.source ?? o.source; }, rolls = (glb, ref) => { const s = glb.samplers[glb.textures[ref.index].sampler] ?? {}; return (s.wrapS ?? 10497) === 10497 && (s.wrapT ?? 10497) === 10497; };
/** Какие материалы файла ложатся в стопку. sizeOf(номер картинки) → [ширина, высота] или null, если пока не узнать. → { of: Map материал → слой, col, nor, orm — размеры } или null. */
export function planPile(glb, sizeOf) {
  const of = new Map(), size = { col: 1, nor: 1, orm: 1 }; glb.materials.forEach((o, i) => {
    const p = o.pbrMetallicRoughness ?? {}, refs = { col: p.baseColorTexture, nor: o.normalTexture, orm: p.metallicRoughnessTexture }; if (/^far_/.test(o.name ?? '') || (o.alphaMode ?? 'OPAQUE') !== 'OPAQUE' || o.doubleSided || o.occlusionTexture || o.emissiveTexture || o.emissiveFactor?.some((v) => v > 0) || Object.keys(o.extensions ?? {}).length || of.size >= PILE.MOST) return;
    const side = {}; for (const [k, r] of Object.entries(refs)) { if (!r) continue; const z = r.extensions?.KHR_texture_transform || (r.texCoord ?? 0) || !rolls(glb, r) ? null : sizeOf(srcOf(glb, r)); if (!z || Math.max(...z) > PILE.SIZE) return; side[k] = Math.max(...z); } for (const k in side) size[k] = Math.max(size[k], side[k]); of.set(i, of.size);
  }); return of.size >= PILE.LEAST ? { of, ...size } : null;
}
/** Стопка на видеокарте. image(номер) → раскодированная картинка или undefined. */
export function createPile({ renderer, glb, plan, image, aniso = 1, press = null }) {
  const n = plan.of.size, make = (size, color) => { const t = new THREE.WebGLArrayRenderTarget(size, size, n, { depthBuffer: false, colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, anisotropy: aniso }); return t; };
  const KINDS = ['col', 'nor', 'orm'], tight = !!press?.on, one = (size, color) => new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: aniso });
  const S = { of: plan.of, left: new Set(plan.of.keys()) };
  for (const k of KINDS) { if (!tight) { S[k] = make(plan[k], k === 'col'); continue; } const t = new THREE.DataArrayTexture(null, 1, 1, 1), like = one(1, k === 'col').texture, o = press.empty(like, plan[k], plan[k], press.levels(plan[k], plan[k]), n); S[k] = { texture: t, width: plan[k], height: plan[k], depth: n, o }; Object.assign(renderer.properties.get(t), { __webglTexture: o.x, __version: t.version }); }
  const U = { pC: { value: S.col.texture }, pN: { value: S.nor.texture }, pO: { value: S.orm.texture } };
  const mat = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: new THREE.Vector4() }, how: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D t; uniform vec4 k; uniform float how; varying vec2 u; void main(){ vec4 c = how > 0. ? texture2D(t, u) : vec4(1.); if (how > 2.5) c = vec4(.5 + (c.xy - .5) * k.x, c.z, 1.); else if (how > 1.5) c = vec4(k.x, c.g * k.y, c.b * k.z, 1.); else c = how < -1.5 ? vec4(.5, .5, 1., 1.) : c * k; gl_FragColor = c; }' });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const lay = (rt, layer, ref, color, k, how) => {
    let t = null; if (ref) { t = new THREE.Texture(image(srcOf(glb, ref))); t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; } mat.uniforms.t.value = t; mat.uniforms.k.value.set(...k); mat.uniforms.how.value = how;
    const was = renderer.getRenderTarget(), sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(rt, layer); renderer.render(scene, cam); renderer.setRenderTarget(was); renderer.shadowMap.needsUpdate = sh; t?.dispose();
  };
  /** Положить в стопку всё, чьи картинки уже раскодированы. rest — отдавать кадры. */
  S.fill = async (rest = null) => {
    const list = [...S.left].filter((i) => { const o = glb.materials[i], p = o.pbrMetallicRoughness ?? {}; return [p.baseColorTexture, o.normalTexture, p.metallicRoughnessTexture].every((r) => !r || image(srcOf(glb, r))); });
    const tmp = tight ? Object.fromEntries(KINDS.map((k) => [k, one(plan[k], k === 'col')])) : null;
    for (const [j, i] of list.entries()) { const o = glb.materials[i], p = o.pbrMetallicRoughness ?? {}, l = plan.of.get(i), c = p.baseColorFactor ?? [1, 1, 1, 1], r = p.roughnessFactor ?? 1, m = p.metallicFactor ?? 1, last = j === list.length - 1, rel = o.normalTexture ? 1 : 0, at = (k) => tight ? [tmp[k], 0] : [S[k], l]; if (!tight) for (const q of [S.col, S.nor, S.orm]) q.texture.generateMipmaps = last;
      lay(...at('col'), p.baseColorTexture, true, [c[0], c[1], c[2], 1], p.baseColorTexture ? 1 : 0); lay(...at('nor'), o.normalTexture, false, [o.normalTexture?.scale ?? 1, 0, 0, 0], o.normalTexture ? 3 : -2); lay(...at('orm'), p.metallicRoughnessTexture, false, p.metallicRoughnessTexture ? [rel, r, m, 0] : [rel, r, m, 1], p.metallicRoughnessTexture ? 2 : 0);
      if (tight) for (const k of KINDS) await press.into(tmp[k].texture, { o: S[k].o, layer: l }); S.left.delete(i); await rest?.(); }
    if (tmp) for (const k of KINDS) tmp[k].dispose();
  };
  /** Материал читает стопку. Звать до учителя света. */
  S.teach = (m) => {
    m.vertexColors = true; m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', 'varying vec2 kUv;\n#include <common>').replace('#include <begin_vertex>', 'kUv = uv;\n#include <begin_vertex>');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', 'varying vec2 kUv; uniform sampler2DArray pC, pN, pO;\n#include <common>').replace('#include <map_fragment>', 'vec3 kQ = vec3(kUv, floor(vColor.a * 255. + .5)); diffuseColor.rgb *= texture(pC, kQ).rgb;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;')
        .replace('#include <roughnessmap_fragment>', 'vec4 kO = texture(pO, kQ); float roughnessFactor = kO.g;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kO.b;')
        .replace('#include <normal_fragment_maps>', `{ vec4 q_ = texture(pN, kQ); vec3 n_ = mix(vec3(0., 0., 1.), vec3(q_.xy * 2. - 1., q_.z * 2. - 1.) * vec3(1., -1., 1.), kO.r), e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition); vec2 s0 = dFdx(kUv), s1 = dFdy(kUv); vec3 a_ = cross(e1, normal), b_ = cross(normal, e0), T_ = a_ * s0.x + b_ * s1.x, B_ = a_ * s0.y + b_ * s1.y; float d_ = max(dot(T_, T_), dot(B_, B_)), k_ = d_ == 0. ? 0. : inversesqrt(d_); normal = normalize(mat3(T_ * k_, B_ * k_, normal) * n_); }`);
    }; m.customProgramCacheKey = () => 'pile'; return m;
  };
  return S;
}
