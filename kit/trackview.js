/* kit/trackview.js — отпечатки на снегу: один вызов на все. Рисунок не цвет, а множитель: тёмное дно, свет на дальней от луны стенке, приподнятый валик по краю — снег под ним остаётся своим, со своим светом и тенями.
   Память одна и та же: буферы — те самые, куда пишет kit/tracks.js; на видеокарту уходит только новое. Стареет и пропадает отпечаток в шейдере. */
import { THREE } from './three.js';
import { TRACKS } from './tracks.js';

const S = 64, KINDS = 4, UP = 0.22, DOWN = 0.2;      // точек на отпечаток; рисунков; м: на сколько видимый снег бывает выше и ниже оболочки
/* Форма: насколько точка внутри следа, −1…1 по ширине и длине (вперёд — вверх). Меньше нуля — внутри. */
const oval = (x, y, cx, cy, rx, ry) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry), or = Math.min;
const SHAPES = [
  (x, y) => or(oval(x, y, 0, 0.36, 0.36, 0.5), oval(x, y, 0, -0.62, 0.29, 0.28)),                                            // ботинок: подошва и каблук
  (x, y) => { const a = Math.abs(x), k = 0.05 + 0.1 * Math.max(0, y + 0.2); return Math.max(or(oval(a, y, 0.27 - 0.08 * y, 0.05, 0.27, 0.74), oval(a, y, 0.22, -0.72, 0.1, 0.12)), k - a); },      // копыто: две доли клином и две шпоры сзади
  (x, y) => or(or(oval(x, y, 0, -0.35, 0.42, 0.36), oval(Math.abs(x), y, 0.22, 0.52, 0.15, 0.24)), oval(Math.abs(x), y, 0.56, 0.18, 0.14, 0.23)),      // лапа
  (x, y) => or(or(oval(x, y, 0.02, 0.2, 0.3, 0.34), oval(x, y, -0.04, -0.5, 0.24, 0.3)), or(oval(x, y, 0.2, 0.74, 0.1, 0.13), or(oval(x, y, 0, 0.72, 0.075, 0.1), oval(x, y, -0.17, 0.62, 0.07, 0.09)))),      // босая нога
];
/** Карта высот: r, g — наклон, b — глубина 0–1, a — валик по краю. */
function atlas() {
  const px = new Uint8Array(S * KINDS * S * 4), H = new Float32Array(S * S), smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, D = (k, i, j) => SHAPES[k]((i + 0.5) / S * 2.5 - 1.25, (j + 0.5) / S * 2.5 - 1.25);
  for (let k = 0; k < KINDS; k++) {
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const d = D(k, i, j); H[j * S + i] = -smooth(0.05, -0.13, d) + 0.3 * smooth(0.24, 0.07, d) * smooth(-0.02, 0.07, d); }
    const h = (i, j) => H[Math.max(0, Math.min(S - 1, j)) * S + Math.max(0, Math.min(S - 1, i))];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = (j * S * KINDS + k * S + i) * 4, q = (v) => Math.max(0, Math.min(255, Math.round(v * 127 + 128))); px[o] = q((h(i + 1, j) - h(i - 1, j)) * 1.9); px[o + 1] = q((h(i, j + 1) - h(i, j - 1)) * 1.9); px[o + 2] = Math.round(Math.max(0, -h(i, j)) * 255); px[o + 3] = Math.round(Math.max(0, h(i, j)) / 0.3 * 255); }
  }
  const t = new THREE.DataTexture(px, S * KINDS, S, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function createTrackView({ T, W, view }) {
  const D = T.data, V = { sun: [-0.6, 0.45, 0.66], deep: [0.4, 0.47, 0.66] }; let mesh = null;      // sun — откуда светит луна; deep — во сколько раз темнее дно
  const make = () => {
    const g = new THREE.InstancedBufferGeometry(), at = (n, a) => { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); at('iAt', D.at); at('iDir', D.dir); at('iUp', D.tilt); g.instanceCount = TRACKS.MAX;
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, life: { value: TRACKS.LIFE }, map: { value: atlas() }, sun: { value: new THREE.Vector3() }, deep: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, toneMapped: false, fog: false,
      vertexShader: `uniform float t, life; attribute vec4 iAt, iDir, iUp; varying vec2 u; varying float k, a; varying vec2 fw;
        void main(){ float age = t - iAt.w; a = clamp((life - age) / ${TRACKS.FADE.toFixed(1)}, 0., 1.) * (iUp.w > 0. ? clamp(1. - (t - iUp.w) / ${TRACKS.SWEEP.toFixed(2)}, 0., 1.) : 1.); if (a <= 0. || age < -.5) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec3 up = normalize(iUp.xyz), f = normalize(vec3(iDir.x, 0., iDir.y) - up * dot(vec3(iDir.x, 0., iDir.y), up)), r = cross(f, up); float s = iDir.w * .625; u = position.xz; k = iDir.z; fw = iDir.xy;
          vec4 q = viewMatrix * vec4(iAt.xyz + up * .004 + (r * position.x + f * position.z) * s, 1.); gl_Position = projectionMatrix * q; float D = length(q.xyz); vec4 w = projectionMatrix * vec4(q.xyz * (1. - min(.3, (.03 + D * .006) / D)), 1.); gl_Position.z = w.z / w.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sun, deep; varying vec2 u; varying float k, a; varying vec2 fw;
        void main(){ vec4 h = texture2D(map, vec2((clamp(u.x * .5 + .5, .012, .988) + k) / ${KINDS}., u.y * .5 + .5)); vec2 n = (h.rg - .502) * 2.; vec3 g = vec3(-fw.y, 0., fw.x) * n.x + vec3(fw.x, 0., fw.y) * n.y; float l = -dot(g, sun) * 1.1;
          vec3 c = mix(vec3(1.), deep, h.b) * (1. + clamp(l, -.42, .34)) * (1. + h.a * .04); gl_FragColor = vec4(mix(vec3(1.), c, a), 1.); }`,
    });
    mesh = new THREE.Mesh(g, m); mesh.name = 'следы'; mesh.userData.shy = true; mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.castShadow = mesh.receiveShadow = false; view.scene.add(mesh); D.lo = 0; D.hi = TRACKS.MAX;
  };
  /* Ходят по оболочке, а видно сетку снега: она на пару сантиметров выше или ниже. Отпечаток сажаем на неё: ищем треугольник под точкой в тех кубиках места, над которыми он лежит. */
  const boxes = new WeakMap(), B = new THREE.Box3(), v = [0, 1, 2].map(() => new THREE.Vector3()), partsOf = (e) => { let l = boxes.get(e); if (l) return l; l = []; const n = e.isBatchedMesh ? e.instanceCount : 1; for (let i = 0; i < n; i++) { if (e.isBatchedMesh) e.getBoundingBoxAt(i, B); else { if (!e.geometry.boundingBox) e.geometry.computeBoundingBox(); B.copy(e.geometry.boundingBox); } B.applyMatrix4(e.matrixWorld); const o = e.isBatchedMesh ? e._geometryInfo[i] : null; l.push({ a: B.min.toArray(), b: B.max.toArray(), from: o ? o.start : 0, n: o ? o.count : e.geometry.index?.count ?? 0 }); } boxes.set(e, l); return l; };
  const snow = (x, y, z) => {
    let best = null; for (const P of view.places.values()) if (P.on) for (const e of P.root.children) {
      if (!e.isMesh || !e.geometry.index || e.userData.far || e.material.transparent) continue; const ix = e.geometry.index.array, p = e.geometry.attributes.position;
      for (const c of partsOf(e)) { if (x < c.a[0] || x > c.b[0] || z < c.a[2] || z > c.b[2] || c.a[1] > y + UP || c.b[1] < y - DOWN) continue;
        for (let i = c.from; i < c.from + c.n; i += 3) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, ix[i + k]).applyMatrix4(e.matrixWorld); const [A, C, D] = v, d = (C.z - D.z) * (A.x - D.x) + (D.x - C.x) * (A.z - D.z); if (Math.abs(d) < 1e-9) continue; const s = ((C.z - D.z) * (x - D.x) + (D.x - C.x) * (z - D.z)) / d, t = ((D.z - A.z) * (x - D.x) + (A.x - D.x) * (z - D.z)) / d; if (s < 0 || t < 0 || s + t > 1) continue; const h = s * A.y + t * C.y + (1 - s - t) * D.y; if (h > y + UP || h < y - DOWN || best && h <= best.y) continue; const n = C.clone().sub(A).cross(D.clone().sub(A)).normalize(); if (n.y < 0) n.negate(); best = { y: h, n }; } }
    } return best;
  };
  // программу собираем заранее, как только в мире появился снег: первый отпечаток не должен споткнуть кадр
  let was = -1; const warm = () => { const n = W.statics.length + W.zones.length; if (n === was) return; was = n; if (![...W.statics, ...W.zones].some((s) => s.surface === 'snow')) return; make(); view.renderer.compile(mesh, view.camera, view.scene); mesh.visible = false; };
  let seen = 0; const seat = () => { for (const i of T.since(seen)) { seen = Math.max(seen, T.seqOf(i)); const s = snow(D.at[i * 4], D.at[i * 4 + 1], D.at[i * 4 + 2]); if (!s) continue; D.at[i * 4 + 1] = s.y; D.tilt.set(s.n.toArray(), i * 4); } };
  /** Раз в кадр. Следов нет — нет и вызова. */
  V.frame = (t) => {
    const any = T.on && T.any(); if (!mesh) { warm(); if (!any) return; if (!mesh) make(); } mesh.visible = any; if (!any) return; const { uniforms: U } = mesh.material; U.t.value = t; U.life.value = T.life; U.sun.value.set(...V.sun).normalize(); U.deep.value.setRGB(...V.deep); seat();
    if (D.hi > D.lo) { for (const n of ['iAt', 'iDir', 'iUp']) { const b = mesh.geometry.attributes[n]; b.addUpdateRange(D.lo * 4, (D.hi - D.lo) * 4); b.needsUpdate = true; } D.lo = D.hi = 0; }
  };
  V.mesh = () => mesh; return V;
}
