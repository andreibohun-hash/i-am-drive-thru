/* kit/suit.js — руки из модели и живот: варежка на костях, рукав, меховая манжета, пузо с ремнём. Модель одна на всё — kit/art/<имя>.glb (tools/hands).
   Кости кисти названы как у лепных рук, поэтому позы, хваты и жесты у них общие (hands.js). */
import { THREE } from './three.js';
import { parseGlb } from './glb.js';
import { shells, trim, furry, crisp } from './fur.js';
import { skipUnseen } from './shade.js';
import { mulberry32 } from './pure.js';
import { DEG, clamp, lerp, ease, smooth, add, sub, mul, len } from './math.js';

/** Мех по материалу модели: сколько слоёв, какой длины (м), как густо. */
const FUR = {
  knit: { n: 2, kind: 'fuzz', len: 0.0042, dense: 0.9, root: 0.25, vary: 0.5, fall: 0.15 },
  wool: { n: 1, kind: 'fuzz', len: 0.0022, dense: 1.6, root: 0.12, vary: 0.4, fall: 0.1 },
  fur: { n: 18, kind: 'fur', len: 0.027, dense: 1.5, root: 0.45, vary: 0.26, fall: 0.42 },
  shag: { n: 13, kind: 'fur', len: 0.050, dense: 1, root: 0.7, vary: 0.75, fall: 0.16, lay: 1.3, clump: 0.6 },
};
/** Тёмное существо ночью: fill — подсветка от глаз, только в темноте, чтобы бурое осталось бурым и без ламп; rim — тонкий край цветом того, что светит сзади: луна, огонь. По имени материала. */
const LIFT = { shag: { fill: 0.85, rim: 3.6 }, hide: { fill: 0.6, rim: 1 }, gear: { fill: 0.8, rim: 0.3 }, horn: { fill: 0.6, rim: 0.5 } };
function lift(m, { fill, rim }) {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m); m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `if (kOn > .5) { vec3 m_ = vec3(kR.x, kG.x, kB.x); float l_ = max(dot(m_, kLum), 1e-4), f_ = clamp(dot(geometryNormal, geometryViewDir), 0., 1.), e_ = pow(1. - f_, 3.); vec3 w_ = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix), b_ = transformNormalByInverseViewMatrix(-geometryViewDir, viewMatrix);
    outgoingLight += diffuseColor.rgb * mix(m_ / l_, vec3(1.), .7) * ${fill.toFixed(3)} * clamp(.5 - 1.7 * l_, .015, .04 + 1.9 * l_) * (.35 + .65 * f_);
    outgoingLight += (diffuseColor.rgb + .03) * kSoft(kIrr(normalize(w_ * .5 + b_ + vec3(0., .5, 0.)), 0.), .34) * ${rim.toFixed(3)} * e_; }
    #include <opaque_fragment>`); }; m.customProgramCacheKey = () => key() + '|lift' + [fill, rim]; return m;
}
/** Из чего состоит рука: чего в модели нет, то пропускаем. */
const ARM = ['mitten', 'sleeve', 'cuff', 'paw', 'pelt', 'gear'];

// ---------- длинная шерсть: волосы причёсаны и к кончикам сходятся в пряди ----------
/* Картинка волос: r — высота, g — оттенок, b и a — где середина пряди. Чем выше слой, тем ближе к ней волос; между прядями — просвет. */
let tuft = null; const TUFT = { N: 512, G: 5 };
function tufts() {
  if (tuft) return tuft; const { N, G } = TUFT, R = mulberry32(12), S = N / G, d = new Uint8Array(N * N * 4), wrap = (v) => ((v % N) + N) % N, mid = Array.from({ length: G * G }, (_, i) => [(i % G + 0.15 + R() * 0.7) * S, ((i / G | 0) + 0.15 + R() * 0.7) * S, 0.72 + R() * 0.28, R()]);
  const own = (x, y) => { const a = Math.floor(x / S), b = Math.floor(y / S); let best = 1e9, o = null; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const m = mid[((b + j + G) % G) * G + (a + i + G) % G], ox = (a + i < 0 ? -N : a + i >= G ? N : 0), oy = (b + j < 0 ? -N : b + j >= G ? N : 0), X = x - m[0] - ox, Y = y - m[1] - oy, q = X * X + Y * Y; if (q < best) { best = q; o = [X, Y, m[2], m[3], Math.sqrt(q) / S]; } } return o; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = own(x + 0.5, y + 0.5), i = (y * N + x) * 4; d[i + 2] = clamp(o[0] / S / 2 + 0.5) * 255; d[i + 3] = clamp(o[1] / S / 2 + 0.5) * 255; }
  for (let i = 0; i < 1500; i++) {
    const x = R() * N, y = R() * N, m = own(x, y), top = (0.45 + 0.55 * Math.sqrt(R())) * m[2] * (1 - 0.5 * m[4] * m[4]) * 1.08, tint = clamp(m[3] * 0.4 + R() * 0.6), r = 7 + R() * 6;
    for (let j = Math.floor(y - r); j <= y + r; j++) for (let k = Math.floor(x - r); k <= x + r; k++) { const q = Math.hypot(k + 0.5 - x, j + 0.5 - y) / r; if (q >= 1) continue; const h = Math.min(1, top * (1 - q * q * 0.85)) * 255, o = (wrap(j) * N + wrap(k)) * 4; if (h > d[o]) { d[o] = h; d[o + 1] = tint * 255; } }
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return tuft = t;
}
/** Плавники: сбоку слои видны с торца и рассыпаются на точки, а разрез поперёк них — сплошные пряди. Картинка волос та же, вызов тот же; в индексах — после первых пяти слоёв, вразброс: слабая ступень рисует слои и часть плавников. */
function fins(g, src) {
  const M = src.index.count, n = g.userData.layers, ix = src.index.array, uv = src.attributes.uv, col = src.attributes.color, R = mulberry32(3), seen = new Set(), list = [], H = [0, 0.3, 0.62, 1];
  for (let t = 0; t < M; t += 3) for (let e = 0; e < 3; e++) { const a = ix[t + e], b = ix[t + (e + 1) % 3], k = Math.min(a, b) * 65536 + Math.max(a, b); if (seen.has(k)) continue; seen.add(k); const along = Math.abs(uv.getX(a) - uv.getX(b)) < 1e-4, round = Math.abs(uv.getY(a) - uv.getY(b)) < 1e-4; if ((along || round) && Math.min(col.getW(a), col.getW(b)) > 0.12 && R() < (along ? 0.62 : 0.2)) list.push([a, b]); }
  const m = Math.ceil(list.length * 36 / M), N = g.attributes.position.count, V = N + list.length * 8, sh = g.attributes.aSh.array;
  for (const [k, a] of Object.entries(g.attributes)) { const w = a.itemSize, d = new a.array.constructor(V * w); d.set(a.array); list.forEach((ab, i) => { for (let j = 0; j < 8; j++) for (let c = 0; c < w; c++) d[(N + i * 8 + j) * w + c] = k === 'aSh' ? H[j >> 1] : a.array[ab[j & 1] * w + c]; }); g.setAttribute(k, new THREE.BufferAttribute(d, w, a.normalized)); }
  const was = g.index.array, out = new was.constructor(was.length + m * M); const lead = M * Math.min(6, 1 + n); out.set(was.subarray(0, lead)); let o = lead; for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } list.forEach((_, i) => { for (let j = 0; j < 3; j++) { const v = N + i * 8 + j * 2; for (const q of [v, v + 1, v + 2, v + 1, v + 3, v + 2, v, v + 2, v + 1, v + 1, v + 2, v + 3]) out[o++] = q; } }); out.set(was.subarray(lead), lead + m * M); g.setIndex(new THREE.BufferAttribute(out, 1)); g.userData = { layer: M, layers: n + m }; return g;
}
/** Поверх furry: aComb — куда лежит волос (оси модели) и насколько густо растёт. */
function shaggy(m, { lay, clump }) {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m); m.userData.fur.tHair.value = tufts();
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r); s.vertexShader = s.vertexShader.replace('attribute float aSh;', 'attribute float aSh; attribute vec4 aComb; varying float vThick;').replace('vec3 g_ = ', `vThick = aComb.w; vec3 g_ = (skinMatrix * vec4(aComb.xyz, 0.)).xyz * uLen * ${lay.toFixed(3)} + `);
    s.fragmentShader = s.fragmentShader.replace('uniform sampler2D tHair;', 'uniform sampler2D tHair; varying float vThick;').replace('vec4 h_ = texture2D(tHair, vFu);', `vec4 h_ = texture2D(tHair, vFu); float q_ = vSh * vSh * ${clump.toFixed(3)}, e_ = min(1., length(h_.ba - .5) * 2.2); h_ = textureGrad(tHair, vFu + (h_.ba - .5) * ${(2 / TUFT.G).toFixed(4)} * q_ / (1. - q_), dFdx(vFu), dFdy(vFu)); h_.r *= vThick;`).replace('sqrt(vSh)', 'sqrt(max(vSh, 0.))').replace('diffuseColor.a = c_;', 'diffuseColor.a = c_; diffuseColor.rgb *= mix(vec3(1.), vec3(1.5, 1.43, 1.36), vSh * vSh * (.35 + .65 * h_.g)) * mix(1.12, .6, e_ * e_ * step(.001, vSh));');
  };
  m.customProgramCacheKey = () => key() + '|shag' + [lay, clump]; return m;
}
const all = new Map();
export function createSuits({ view }) {
  const { models, light } = view, S = {};
  /** Загрузить костюм: 'santa' — из kit/art, иначе путь к .glb. */
  S.load = (name) => { let p = all.get(name); if (!p) { const url = /\.glb$/.test(name) ? name : new URL(`./art/${name}.glb`, import.meta.url).href; all.set(name, p = fetch(url).then((r) => { if (!r.ok) throw new Error('Нет рук ' + url); return r.arrayBuffer(); }).then(async (b) => { const glb = parseGlb(b, name), pack = await models.load(glb, url.replace(/[^/]+$/, '')); return prepare(name, glb, pack); })); } return p; };
  /** Запись набора рук — рядом с моделью: в сборку игры попадает только свой. */
  S.look = (name) => fetch(new URL(`./art/${name}.json`, import.meta.url)).then((r) => { if (!r.ok) throw new Error('Нет набора рук ' + name); return r.json(); });
  function prepare(name, glb, pack) {
    const D = { name, glb, geo: {}, mat: {}, pull: { value: new THREE.Vector3() }, cuts: [] }, prims = new Map(glb.nodes.filter((n) => n.mesh !== null).map((n) => [n.name, glb.mesh(n.mesh).prims[0]]));
    for (const [k, prim] of prims) { const f = FUR[glb.materials[prim.mat].name], g = models.geometry(pack, prim, null); if (prim.at._COMB) g.setAttribute('aComb', new THREE.BufferAttribute(prim.at._COMB.a, 4, true)); D.geo[k] = f ? shells(g, f.n) : g; if (f?.lay) fins(D.geo[k], g); if (f) D.cuts.push([D.geo[k], f.n]); D.mat[k] = prim.mat; }
    D.material = (part, tweak) => { const o = glb.materials[D.mat[part]], f = FUR[o.name], m = models.material(glb, D.mat[part], 'dyn', { colors: true, tweak: (m) => { m.side = THREE.FrontSide; if (f) furry(m, f, { pull: D.pull }); if (f?.lay) shaggy(m, f); if (LIFT[o.name]) lift(m, LIFT[o.name]); tweak?.(m); } }); m.name = name + '.' + o.name; return m; };
    D.mats = {}; for (const k of ARM) if (D.geo[k]) D.mats[k] = D.material(k);
    D.trim = (k, samples) => { D.cuts.forEach(([g]) => trim(g, k)); crisp(samples); }; return D;
  }
  /** Рука: та же запись, что у createRig, — { mesh, bones, tris }. */
  S.arm = (D) => {
    const group = new THREE.Group(), J = D.glb.json.skins[0].joints, B = {}, list = J.map((i) => { const n = D.glb.nodes[i], b = new THREE.Bone(); b.name = n.name; b.position.set(...n.t); B[n.name] = b; return b; }); J.forEach((i, k) => { const up = D.glb.nodes[i].up; if (up >= 0 && J.includes(up)) list[J.indexOf(up)].add(list[k]); });
    group.add(list[0]); group.updateMatrixWorld(true); const sk = new THREE.Skeleton(list), rest = {}; for (const b of list) rest[b.name] = b.position.toArray(); let tris = 0;
    for (const k of ARM) if (D.geo[k]) { const m = new THREE.SkinnedMesh(D.geo[k], D.mats[k]); m.name = k; m.frustumCulled = false; group.add(m); m.bind(sk, new THREE.Matrix4()); tris += D.geo[k].index.count / 3; }
    return { mesh: group, bones: B, tris, rest, tick: B.bell0 ? S.bells(B) : null };
  };
  /** Рога на голове: обычно за верхним краем кадра, видны, когда смотришь вверх или резко крутишь головой. Тяжёлые — в повороте отстают. */
  S.horns = (D) => {
    const root = new THREE.Group(), mat = D.material('horn'), st = { k: 0, lag: 0, v: 0, hold: 0 }, side = [1, -1].map((x) => { const m = new THREE.Mesh(D.geo.horn, mat); m.frustumCulled = false; m.scale.x = x; root.add(m); return { m, x }; }); root.name = 'рога'; root.visible = false; view.front.add(root);
    return { root, st, free: () => root.removeFromParent(),
      /** yaw, pitch — скорость взгляда, рад/с; up — куда смотрим, рад. */
      frame(yaw, pitch, up, dt) {
        const cam = view.camera, Z = 0.5, hh = Z * Math.tan(cam.fov * DEG / 2), hw = hh * view.size[0] / view.size[1], fast = smooth((Math.hypot(yaw, pitch * 0.7) - 2.6) / 1.8); st.hold = fast > 0.3 ? 0.35 : st.hold - dt; const to = Math.max(smooth((up - 0.16) / 0.34), st.hold > 0 ? 0.85 : 0); st.k = lerp(st.k, to, ease(dt, to > st.k ? 0.07 : 0.16)); root.visible = st.k > 0.01; if (!root.visible) return;
        const h = Math.min(dt, 0.033); st.v += ((-yaw * 0.012 - st.lag) * 260 - st.v * 15) * h; st.lag = clamp(st.lag + st.v * h, -0.07, 0.07); root.position.copy(cam.position); root.quaternion.copy(cam.quaternion);
        for (const { m, x } of side) { m.position.set(x * (hw - 0.055) + st.lag * 0.5, hh + lerp(0.13, -0.012, st.k) - x * st.lag * 0.35, -Z); m.rotation.set(-0.12 * (1 - st.k), 0, st.lag * 1.4); }
      } };
  };
  /** Тень рогатого: туша, уши, рога и лапы одной грубой сеткой, которую видит только карта тени фонарика. Глазу она не рисуется; без чужого луча её нет вовсе. */
  S.shade = (W, eye) => {
    const pos = [], idx = [], put = (g, m) => { g.applyMatrix4(m); const b = pos.length / 3; pos.push(...g.attributes.position.array); for (const i of g.index.array) idx.push(i + b); }, M = (x, y, z, sx = 1, sy = sx, sz = sx, rz = 0, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)), ball = () => new THREE.SphereGeometry(1, 12, 8);
    const top = eye + 0.02; put(ball(), M(0, top * 0.5, 0.02, 0.31, top * 0.42, 0.27)); put(ball(), M(0, top * 0.74, 0.02, 0.27, 0.24, 0.22)); put(ball(), M(0, top, 0, 0.135, 0.17, 0.15)); put(new THREE.ConeGeometry(0.05, 0.2, 5), M(0, top - 0.2, -0.1, 1, 1, 1, 0, 2.7));
    for (const x of [1, -1]) { put(new THREE.ConeGeometry(0.045, 0.2, 5), M(x * 0.19, top + 0.02, 0.02, 1, 0.85, 0.5, -x * 1.32)); put(new THREE.CapsuleGeometry(0.085, top * 0.42, 2, 8), M(x * 0.33, top * 0.56, -0.05, 1, 1, 1, x * 0.24, 0.25)); put(new THREE.CapsuleGeometry(0.1, top * 0.2, 2, 8), M(x * 0.14, top * 0.12, 0, 1)); const c = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => { const t = i / 11, a = (212 - t * 365) * DEG, R = lerp(0.15, 0.045, t); return new THREE.Vector3(x * (0.24 + Math.cos(a) * R), top + 0.17 + Math.sin(a) * R, 0.02 - t * 0.05); })), g = new THREE.TubeGeometry(c, 22, 0.034, 6), P = g.attributes.position; for (let i = 0; i <= 22; i++) { const q = c.getPointAt(i / 22), k = lerp(1.15, 0.2, (i / 22) ** 1.2); for (let j = 0; j <= 6; j++) { const n = i * 7 + j; P.setXYZ(n, lerp(q.x, P.getX(n), k), lerp(q.y, P.getY(n), k), lerp(q.z, P.getZ(n), k)); } } put(g, M(0, 0, 0)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); m.material.userData.lit = 'dyn'; m.name = 'тень рогатого'; m.frustumCulled = false; m.visible = false; m.userData.person = true; view.scene.add(m); const P = W.player, at = view.light.U.tAt.value;
    return { mesh: m, free: () => { m.removeFromParent(); g.dispose(); }, frame() { const c = view.camera.position; m.visible = view.light.U.tCol.value.lengthSq() > 1e-6 && Math.hypot(at.x - c.x, at.z - c.z) > 0.75; if (!m.visible) return; m.position.set(c.x + Math.sin(P.yaw) * 0.16, P.pos[1], c.z + Math.cos(P.yaw) * 0.16); m.rotation.y = P.yaw; m.scale.y = clamp((c.y - P.pos[1]) / eye, 0.4, 1.1); } };
  };
  /** Бубенцы на ремешке: маятники в мире. Рука дёрнулась, игрок побежал — отстают и звякают; сквозь ремень не проваливаются. tick(dt) → громкость 0…1. */
  S.bells = (B) => {
    const L = 0.03, near = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), inv = new THREE.Matrix4(), at = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), all = ['bell0', 'bell1'].map((k) => B[k]).filter(Boolean).map((b) => ({ b, n: new THREE.Vector3(b.position.x, b.position.y / 0.81, 0).normalize(), tip: null, v: new THREE.Vector3(), was: new THREE.Vector3(), va: new THREE.Vector3() })); let ring = 0;
    return (dt) => {
      const h = clamp(dt, 0.001, 0.034), N = Math.ceil(h / 0.009), e = h / N; B.arm.updateWorldMatrix(true, false); near.set(0, 0, 1).transformDirection(B.arm.matrixWorld); inv.copy(B.arm.matrixWorld).invert(); let loud = 0;
      for (const q of all) {
        at.copy(q.b.position).applyMatrix4(B.arm.matrixWorld); n.copy(q.n).transformDirection(B.arm.matrixWorld); if (!q.tip || q.was.distanceTo(at) > 0.6) { q.tip = at.clone().addScaledVector(down, L); q.v.set(0, 0, 0); q.was.copy(at); }
        q.va.copy(at).sub(q.was).divideScalar(h); u.copy(q.was); for (let i = 1; i <= N; i++) { u.lerpVectors(q.was, at, i / N); q.v.y -= 9.8 * e; d.copy(q.tip).addScaledVector(q.v, e).sub(u).normalize(); const in_ = d.dot(n); if (in_ < 0.45) { d.addScaledVector(n, -in_); if (d.lengthSq() < 0.02) d.addScaledVector(near, 0.2); d.normalize().multiplyScalar(0.893).addScaledVector(n, 0.45); }      // лёг на ремень: скользит по нему, а с самого верха съезжает к локтю
          d.multiplyScalar(L).add(u); q.v.copy(d).sub(q.tip).divideScalar(e); q.v.sub(q.va).multiplyScalar(Math.exp(-e * 3.2)).clampLength(0, 3).add(q.va); q.tip.copy(d); }
        loud += q.v.distanceTo(q.va); q.was.copy(at); d.copy(q.tip).sub(at).transformDirection(inv); q.b.quaternion.setFromUnitVectors(down, d);
      }
      ring = lerp(ring, clamp(loud / all.length / 1.1 - 0.05), ease(dt, 0.04)); return ring;
    };
  };

  // ---------- живот ----------
  /* Живот держится у нижнего края кадра и слегка идёт за взглядом: посмотрел вниз — вот он весь. Стоит в мире, а не в проходе рук: палец человека видно перед ним, полку и дверь — тоже.
     Три ступени: 0 стройный, 1 круглый, 2 огромный. ay — где на экране верхний край, доли полуэкрана; w, h, z — размер от модели. */
  S.BELLY = [{ ay: -0.74, w: 0.80, h: 0.74, z: 0.70, far: 0.36, fold: 1 }, { ay: -0.52, w: 1, h: 1, z: 1, far: 0.42, fold: 0.7 }, { ay: -0.34, w: 1.32, h: 1.28, z: 1.22, far: 0.48, fold: 0.35 }];
  const R0 = [0.345, 0.265, 0.285], SOFT = `
    uniform vec4 bDent[3]; uniform vec3 bWob; uniform float bRip, bTime;
    float bAt(vec3 p){ float h = 0.; for (int i = 0; i < 3; i++) { float k = bDent[i].w; if (abs(k) < 1e-4) continue; vec3 q = p - bDent[i].xyz; float d = length(q), a = atan(q.x, q.z - q.y); h += k * (-exp(-d * d / .00125) * .72 - exp(-d * d / .0115) * .34 + .26 * exp(-pow((d - .105) / .036, 2.)) + .10 * cos(a * 7. + float(i)) * exp(-pow((d - .062) / .030, 2.))); if (i == 0) h += bRip * sin(d * 58. - bTime * 26.) * exp(-d * 7.); } return h; }`;
  S.belly = (D, W) => {
    const U = { bDent: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, bWob: { value: new THREE.Vector3() }, bRip: { value: 0 }, bTime: { value: 0 } }, soft = (m) => {
      const was = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (s, r) => { was?.call(m, s, r); Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + SOFT)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 n0_ = objectNormal; { vec3 t_ = normalize(cross(objectNormal, vec3(0., .31, .95))), b_ = cross(objectNormal, t_); float h_ = bAt(position), e_ = .006; objectNormal = normalize(objectNormal - t_ * (bAt(position + t_ * e_) - h_) / e_ - b_ * (bAt(position + b_ * e_) - h_) / e_); }')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += n0_ * bAt(position) + bWob * smoothstep(-.12, .24, position.y);'); }; m.customProgramCacheKey = () => (key ? key() : '') + '|belly'; };
    const root = new THREE.Group(), g = new THREE.Group(); root.add(g); for (const k of ['belly', 'strap']) { const m = new THREE.Mesh(D.geo[k], D.material(k, soft)); m.name = k; m.frustumCulled = false; g.add(skipUnseen(m)); } root.name = 'живот'; root.userData.person = true; view.scene.add(root);
    const B = { root, size: 1, want: 1, dents: [], tris: (D.geo.belly.index.count + D.geo.strap.index.count) / 3 }, st = { p: null, v: null, w: [0, 0, 0], u: [0, 0, 0], flat: 1, push: { x: 0, v: 0 }, fingers: new Map() }, V = new THREE.Vector3(), P = W.player;
    const look = (s) => { const a = S.BELLY[Math.min(1, Math.floor(s))], b = S.BELLY[Math.min(2, Math.floor(s) + 1)], k = s - Math.min(1, Math.floor(s)), o = {}; for (const n in a) o[n] = lerp(a[n], b[n], k); return o; };
    /** Размер 0…2. Растёт с перелётом: пузо догоняет само себя. */
    B.set = (s) => { B.want = clamp(s, 0, 2); return B; };
    /** Тычок: at — место в мире или доля [поперёк −1…1, от ремня к гребню 0…1]; depth — м; sec — сколько вмятина держится. */
    B.poke = (at = [0, 0.6], { depth = 0.05, sec = 0.35, rip = 0.004 } = {}) => { const p = at.length === 3 ? B.near(at) : B.local(...at); B.dents.unshift({ p, depth, sec, t: 0 }); B.dents.length = Math.min(B.dents.length, 2); st.rip = rip; st.u[1] -= depth * 5; st.u[2] += depth * 7; return B; };
    /** Палец, который держат на животе: пока точка внутри, вмятина идёт за ним. null — убрали. */
    B.finger = (id, at) => { if (!at) { const f = st.fingers.get(id); st.fingers.delete(id); if (f?.depth > 0.015) B.dents.unshift({ p: f.p, depth: f.depth, sec: 0, t: 0 }); } else st.fingers.set(id, { at, p: st.fingers.get(id)?.p ?? null, depth: st.fingers.get(id)?.depth ?? 0 }); };
    /** Толкнуть животом. */
    B.bump = () => { st.push.v = 3.4; st.u[1] += 0.25; return B; };
    const on = (x, ph) => { const k = (1 - Math.min(1, Math.abs(x / R0[0])) ** 2.5) ** 0.4; return [x, R0[1] * k * Math.sin(ph), -R0[2] * k * Math.cos(ph)]; };
    B.local = (x, y) => on(x * R0[0] * 0.8, lerp(1.68, 1.18, y));
    /** Точка живота в мире: куда тянуть палец. */
    B.point = (x = 0, y = 0.6) => { g.updateWorldMatrix(true, false); V.set(...B.local(x, y)).applyMatrix4(g.matrixWorld); return [V.x, V.y, V.z]; };
    B.normal = (x = 0, y = 0.6) => { const p = B.local(x, y); V.set(p[0] / R0[0] ** 2, p[1] / R0[1] ** 2, p[2] / R0[2] ** 2).transformDirection(g.matrixWorld); return [V.x, V.y, V.z]; };
    const inv = new THREE.Matrix4(), toLocal = (at) => { g.updateWorldMatrix(true, false); V.set(...at).applyMatrix4(inv.copy(g.matrixWorld).invert()); return [V.x, V.y, V.z]; };
    B.near = (at) => { const l = toLocal(at), x = clamp(l[0], -R0[0] * 0.85, R0[0] * 0.85); return on(x, clamp(Math.atan2(l[1] / R0[1], -l[2] / R0[2]), 0, 2.6)); };
    B.frame = (now, dt) => {
      const cam = view.camera, T = Math.tan(cam.fov * DEG / 2), h = Math.min(dt, 0.033); st.gv = (st.gv ?? 0) + ((B.want - B.size) * 60 - (st.gv ?? 0) * 9) * h; B.size = clamp(B.size + st.gv * h, -0.12, 2.2); const o = look(clamp(B.size, 0, 2)), over = B.size - clamp(B.size, 0, 2);
      // стена впереди: живот плющится, а не лезет в неё
      const f = [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)], reachZ = o.far + R0[2] * o.z, eye = cam.position, hit = W.ray([eye.x, eye.y - 0.3, eye.z], [eye.x + f[0] * (reachZ + 0.1), eye.y - 0.3, eye.z + f[2] * (reachZ + 0.1)], { onlyStatic: true }); st.flat = lerp(st.flat, hit.clear ? 1 : clamp((Math.hypot(hit.pos[0] - eye.x, hit.pos[2] - eye.z) - 0.02) / reachZ, 0.45, 1), ease(dt, 0.05));
      st.push.v += (-st.push.x * 320 - st.push.v * 17) * h; st.push.x += st.push.v * h; const br = Math.sin(now * 1.7) * 0.006 + 1, zz = o.z * st.flat, ry = R0[1] * o.h * br, rz = R0[2] * zz, d0 = o.far * lerp(0.75, 1, st.flat), m = -o.ay * T, y0 = -m * d0 - Math.sqrt(ry * ry + m * m * rz * rz);
      root.position.copy(cam.position); root.rotation.set(clamp(P.pitch, -1.35, 1.2) * 0.5, P.yaw, 0, 'YXZ'); g.position.set(0, y0, -d0 - st.push.x); g.scale.set(o.w * (1 + (1 - st.flat) * 0.25 + over * 0.3), o.h * br * (1 + over * 0.3), zz * (1 + over * 0.3)); g.rotation.x = st.push.x * 0.8; root.updateMatrixWorld(true); { const e = g.matrixWorld.elements; P.bulk = { at: [e[12], e[13], e[14]], r: [R0[0] * g.scale.x, R0[1] * g.scale.y, R0[2] * g.scale.z] }; }
      // масса на пружине: отстаёт от шага, прыжка и поворота
      const at = [cam.position.x + f[0] * 0.4, cam.position.y, cam.position.z + f[2] * 0.4], v = st.p && dt > 0 ? mul(sub(at, st.p), 1 / Math.max(dt, 0.004)) : [0, 0, 0], a = st.v ? sub(v, st.v) : [0, 0, 0]; st.p = at; st.v = v;
      if (len(a) < 6) st.u = st.u.map((q, i) => q - a[i] * 0.55); st.u = st.u.map((q, i) => q + (-st.w[i] * 420 - q * 7) * h); st.w = st.w.map((q, i) => clamp(q + st.u[i] * h, -0.05, 0.05)); V.set(...st.w).applyQuaternion(root.quaternion.clone().invert()); U.bWob.value.set(V.x / o.w, V.y / o.h, V.z / zz).multiplyScalar(lerp(0.45, 1, clamp(B.size / 2)));
      // вмятины: пальцы и следы тычков
      const D3 = U.bDent.value; let i = 0; for (const q of st.fingers.values()) { if (i > 2) break; const l = toLocal(q.at), s = B.near(q.at), dep = len(s) - len(l); if (dep > -0.01) q.p = s; q.depth = lerp(q.depth, clamp(dep + 0.012, 0, 0.11), ease(dt, 0.03)); if (q.p) D3[i++].set(...q.p, q.depth); }
      for (const q of B.dents) { q.t += dt; const e = q.t - q.sec, k = e < 0 ? smooth(q.t / 0.07) : Math.exp(-e * 7) * Math.cos(e * 19); if (i < 3) D3[i++].set(...q.p, q.depth * k); } B.dents = B.dents.filter((q) => q.t < q.sec + 0.9); for (; i < 3; i++) D3[i].w = 0;
      st.rip = (st.rip ?? 0) * Math.exp(-dt * 4.5); U.bRip.value = D3[0].w ? st.rip : 0; U.bTime.value = now;
    };
    B.free = () => { root.removeFromParent(); P.bulk = null; };
    return B;
  };
  return S;
}
