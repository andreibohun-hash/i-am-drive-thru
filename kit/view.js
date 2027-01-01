/* kit/view.js — картинка: рендерер, свет, материал «мягкий пластик», запечённые тени в углах, пятна под предметами,
   белый контур цели, снимок. Состояние мира только читает. */
import { THREE } from './three.js';
import { DEG, clamp, lerp, ease, smooth, mix, add, sub, mul, dist, qSlerp, qRot, qMul, qEuler, qAxis, dirOf, norm } from './math.js';
import { rgb, build } from './shapes.js';
import { isLate } from './glb.js';
import { makeLens } from './lens.js';
import { createStage, PLATE, RUNGS, LOADS, AREA } from './stage.js';
import { createPace, guess } from './pace.js';
import { createLight } from './light.js';
import { createShots } from './shots.js';
import { watchUploads, kindOf, shed, stay, own } from './thrift.js';
import { createModels } from './models.js';
import { casters, propShade, thin, farLook, ebb, pauser, simplifier } from './shade.js';
import { createRooms, ROOMS } from './rooms.js';
import { panesOf } from './place.js';
import { createBlinds } from './blind.js';
import { createBatches } from './batch.js';
import { createLayers } from './layers.js';

export const LOOK = {
  FOV: 58,                         // градусов по вертикали
  NEAR: 0.04, FAR: 140,
  AO_RAYS: 14, AO_DIST: 1.15, AO: 0.85,      // лучей на вершину, м, сила затемнения углов
  OUTLINE: 3.2,                    // px: белый контур цели
  MODELS: 240,                     // столько разных моделей держим готовыми; сверх этого снятый предмет забывается
  BLOBS: 600,                      // теней-пятен сразу
  TEX: 300, NAP: 4,                // МБ сжатых картинок на видеокарте: больше — спрятанные места переходят на половинные; с: не раньше, чем через столько после ухода
};
const TINT = [0.36, 0.33, 0.52];      // цвет тени в углах: тёплого чёрного нет, уходит в фиолетовый

export function plastic({ glass = false } = {}) {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, specular: new THREE.Color(0.055, 0.055, 0.06), shininess: 26, transparent: glass, depthWrite: !glass, side: glass ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += diffuseColor.rgb * rim * 0.35;
      outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.15, vGlow);
      ${glass ? 'diffuseColor.a = saturate(diffuseColor.a + rim * 0.5);' : ''}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'plastic' + glass;
  return m;
}
export function toGeometry(M) {
  const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  f('position', M.pos, 3); f('normal', M.nor, 3); f('color', M.col, 4); f('glow', M.glow, 1);
  if (M.si) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(M.si, 4)); f('skinWeight', M.sw, 4); }
  g.setIndex(Array.from(M.idx)); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Телефон отобрал видеокарту (вкладка долго была в фоне): картинки и сетки оттуда уже не вернуть — страница поднимается заново, игра — с сохранения. Спрятанная вкладка ждёт, пока на неё посмотрят; два раза подряд за минуту не перезагружаемся. */
const revive = (e) => { e.preventDefault(); const go = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', go); let was = 0; try { was = +sessionStorage.getItem('iam-revive') || 0; sessionStorage.setItem('iam-revive', Date.now()); } catch { /* приватный режим */ } if (Date.now() - was > 60000) location.reload(); }; document.addEventListener('visibilitychange', go); setTimeout(go, 300); };
export function createView({ canvas, W, theme, dev, quality = {}, small = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' }), stage = createStage({ renderer, palette: theme.palette, grade: { exposure: theme.exposure ?? 1, ...theme.grade } });
  watchUploads(renderer); canvas.addEventListener('webglcontextlost', revive);
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), front = new THREE.Scene(), camera = new THREE.PerspectiveCamera(LOOK.FOV, 1, LOOK.NEAR, LOOK.FAR), P = W.player;
  scene.add(camera);
  const light = createLight({ renderer, scene, front }), MAT = light.teach(plastic()), GLASS = light.teach(plastic({ glass: true })), pal = theme.palette;
  const C = (c) => new THREE.Color(...rgb(c, pal)), models = createModels({ view: { scene }, light, renderer, theme, small });

  // ---------- свет и небо ----------
  const L = { hemi: { sky: '#ffffff', ground: '#efe2f4', power: 2.6 }, sun: { color: '#fff1d6', power: 1.8, dir: [-0.5, 1, 0.65] }, ...theme.light };
  for (const s of [scene, front]) {
    const h = new THREE.HemisphereLight(C(L.hemi.sky), C(L.hemi.ground), L.hemi.power), d = new THREE.DirectionalLight(C(L.sun.color), L.sun.power); d.position.set(...L.sun.dir); s.add(h, d);
    s.userData = { hemi: h, sun: d };
  }
  const sky = theme.sky ?? ['#7cc8ff', '#e6f6ff'];
  if (theme.fog !== false) scene.fog = new THREE.Fog(C(theme.fog?.color ?? sky[1]), theme.fog?.near ?? 26, theme.fog?.far ?? 90);
  const dome = (() => {
    const g = new THREE.SphereGeometry(LOOK.FAR * 0.9, 20, 12), a = C(sky[0]), b = C(sky[1]), c = [], p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = clamp(p.getY(i) / (LOOK.FAR * 0.9) * 1.8 + 0.1); c.push(lerp(b.r, a.r, k), lerp(b.g, a.g, k), lerp(b.b, a.b, k)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); m.renderOrder = -10; m.frustumCulled = false; scene.add(m); return m;
  })();
  const lamps = [];
  const addLight = (o) => { const l = new THREE.PointLight(C(o.color ?? '#ffd9a0'), o.power ?? 6, o.range ?? 6, 1.6); l.position.set(...o.at); scene.add(l); lamps.push(l); return { set power(v) { l.intensity = v; }, get power() { return l.intensity; }, set color(c) { l.color.copy(C(c)); }, set at(p) { l.position.set(...p); } }; };

  // ---------- неподвижный мир: одна сетка на участок, тени в углах посчитаны лучами ----------
  const chunks = new THREE.Group(); scene.add(chunks);
  const rays = Array.from({ length: LOOK.AO_RAYS }, (_, i) => { const u = (i + 0.5) / LOOK.AO_RAYS, r = Math.sqrt(u), a = i * 2.399963; return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });
  function occlusion(p, n, cache) {
    const key = p.map((v) => Math.round(v * 40)).join() + n.map((v) => Math.round(v * 3)).join(); let v = cache.get(key); if (v !== undefined) return v;
    const t = norm(Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0]), b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], o = add(p, mul(n, 0.03)); let s = 0;
    for (const r of rays) { const d = [t[0] * r[0] + b[0] * r[1] + n[0] * r[2], t[1] * r[0] + b[1] * r[1] + n[1] * r[2], t[2] * r[0] + b[2] * r[1] + n[2] * r[2]], h = W.ray(o, add(o, mul(d, LOOK.AO_DIST)), { onlyStatic: true }); if (!h.clear) { const D = dist(o, h.pos); if (D < 1e-3) { s = rays.length * 0.3; break; } s += 1 - D / LOOK.AO_DIST * 0.75; } }      // вершина утоплена в соседнее тело — её не видно, полную тьму на соседей не тянем
    cache.set(key, v = s / rays.length); return v;
  }
  // длинные грани делим пополам, пока ребро не станет короче lim: иначе тень угла расползается на всю стену. Общее ребро делится одинаково — щелей нет
  function refine(M, lim) {
    const pos = [...M.pos], nor = [...M.nor], col = [...M.col], glow = [...M.glow], idx = [], mid = new Map(), L = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
    const half = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let m = mid.get(k); if (m === undefined) { m = pos.length / 3; mid.set(k, m); for (const [arr, n] of [[pos, 3], [nor, 3], [col, 4], [glow, 1]]) for (let i = 0; i < n; i++) arr.push((arr[a * n + i] + arr[b * n + i]) / 2); } return m; };
    const go = (a, b, c) => { const ab = L(a, b), bc = L(b, c), ca = L(c, a), m = Math.max(ab, bc, ca); if (m <= lim) { idx.push(a, b, c); return; } if (m === ab) { const h = half(a, b); go(a, h, c); go(h, b, c); } else if (m === bc) { const h = half(b, c); go(b, h, a); go(h, c, a); } else { const h = half(c, a); go(c, h, b); go(h, a, b); } };
    // четырёхугольник делим ровной сеткой: полосы тени идут вдоль ребра, без зубцов
    const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], edge = new Map();
    const line = (a, b, n) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let l = edge.get(k); if (!l) { l = [a < b ? a : b]; const e = a < b ? b : a, s = l[0]; for (let i = 1; i < n; i++) l.push(mixV(s, e, i / n)); l.push(e); edge.set(k, l); } return a < b ? l : [...l].reverse(); };
    const mixV = (a, b, t) => { const m = pos.length / 3; for (const [arr, n] of [[pos, 3], [nor, 3], [col, 4], [glow, 1]]) for (let i = 0; i < n; i++) arr.push(arr[a * n + i] * (1 - t) + arr[b * n + i] * t); return m; };
    const I = M.idx; for (let i = 0; i < I.length; i += 3) {
      let a = I[i], b = I[i + 1], c = I[i + 2]; const t = I.slice(i + 3, i + 6); for (let r = 0; r < 2 && t.includes(b); r++) [a, b, c] = [b, c, a]; const d = t.find((v) => v !== a && v !== b && v !== c);
      if (t.length === 3 && t.includes(a) && t.includes(c) && d !== undefined && dist(add(P(a), P(c)), add(P(b), P(d))) < 1e-4) {
        const n = Math.max(1, Math.ceil(L(a, b) / lim)), m = Math.max(1, Math.ceil(L(b, c) / lim)); i += 3; if (n === 1 && m === 1) { idx.push(a, b, c, a, c, d); continue; }
        const top = line(a, b, n), bot = line(d, c, n), le = line(a, d, m), ri = line(b, c, m), row = (j) => j === 0 ? top : j === m ? bot : top.map((_, x) => x === 0 ? le[j] : x === n ? ri[j] : mixV(le[j], ri[j], x / n)); let r0 = row(0);
        for (let j = 1; j <= m; j++) { const r1 = row(j); for (let x = 0; x < n; x++) idx.push(r0[x], r0[x + 1], r1[x + 1], r0[x], r1[x + 1], r1[x]); r0 = r1; }
      } else go(a, b, c);
    }
    return { pos, nor, col, glow, idx };
  }
  function bake() {
    const group = new Map(), cache = new Map(), t0 = performance.now();
    chunks.clear();
    for (const s of W.statics) if (s.visible !== false) for (const [M0, mat] of [[s.model.body, 'body'], [s.model.glass, 'glass']]) {
      if (!M0 || !M0.idx.length) continue; const big = Math.max(...s.model.box.h) * 2, M = mat === 'glass' || big < 1.2 ? M0 : refine(M0, clamp(big / 14, 0.45, 5));
      const room = light.rooms.size ? light.roomAt(add(s.pos, qRot(s.q, s.model.box.c))) : null, key = `${mat},${room?.key ?? ''},${Math.round(s.pos[0] / 14)},${Math.round(s.pos[2] / 14)}`; if (!group.has(key)) group.set(key, { mat, room, pos: [], nor: [], col: [], glow: [], idx: [] });
      const o = group.get(key), base = o.pos.length / 3;
      for (let i = 0; i < M.pos.length / 3; i++) {
        const p = add(s.pos, qRot(s.q, [M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2]])), n = qRot(s.q, [M.nor[i * 3], M.nor[i * 3 + 1], M.nor[i * 3 + 2]]), k = M.glow[i] > 0.5 || mat === 'glass' ? 0 : occlusion(p, n, cache) * LOOK.AO * (theme.ao ?? 1);
        o.pos.push(...p); o.nor.push(...n); o.glow.push(M.glow[i]); for (let j = 0; j < 3; j++) o.col.push(M.col[i * 4 + j] * (1 - k * (1 - TINT[j]))); o.col.push(M.col[i * 4 + 3]);
      }
      for (const i of M.idx) o.idx.push(i + base);
    }
    for (const o of group.values()) { const m = new THREE.Mesh(toGeometry(o), o.mat === 'glass' ? GLASS : MAT); m.matrixAutoUpdate = false; if (o.mat === 'glass') m.renderOrder = 5; m.userData.room = o.room; chunks.add(m); } sightKey = '~';
    view.bakeMs = Math.round(performance.now() - t0);
  }

  // ---------- надписи ----------
  function label({ text, at = [0, 0, 0], size = [0.6, 0.2], color = '#222222', bg = null, rot, yaw = 0, font, weight = 900, pad = 0.12, glow = false }) {
    const c = document.createElement('canvas'), H = 128, w = Math.round(H * size[0] / size[1]); c.width = Math.min(1024, w); c.height = H; const x = c.getContext('2d');
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), glow ? new THREE.MeshBasicMaterial({ transparent: true }) : new THREE.MeshLambertMaterial({ transparent: true })), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; mesh.material.map = tex; mesh.material.polygonOffset = true; mesh.material.polygonOffsetFactor = -2;
    mesh.position.set(...at); mesh.quaternion.set(...(rot ? qEuler(...rot) : qEuler(0, yaw, 0))); mesh.renderOrder = 2;
    const css = (k) => pal?.[k] ?? k;
    mesh.userData.write = (t, col = color) => {
      x.clearRect(0, 0, c.width, H); if (bg) { x.fillStyle = css(bg); x.beginPath(); x.roundRect(0, 0, c.width, H, H * 0.16); x.fill(); }
      const lines = String(t).split('\n'); let px = H * (1 - pad * 2) / lines.length * 0.95; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = css(col);
      const set = () => { x.font = `${weight} ${px}px ${font ?? theme.font?.family ?? 'KitFont'}, sans-serif`; }; set();
      const wide = Math.max(...lines.map((l) => x.measureText(l).width)); if (wide > c.width * (1 - pad)) { px *= c.width * (1 - pad) / wide; set(); }
      lines.forEach((l, i) => x.fillText(l, c.width / 2, H / 2 + (i - (lines.length - 1) / 2) * px * 1.08 + px * 0.04)); tex.needsUpdate = true;
    };
    mesh.userData.write(text); return mesh;
  }

  // ---------- предметы ----------
  const geos = new Map(), meshes = new Map();
  const LATE = { body: new THREE.BufferGeometry(), glass: null }, geoOf = (model) => { if (isLate(model)) return LATE; let g = geos.get(model); if (!g) geos.set(model, g = model.glb ? { body: models.outline(model), glass: null } : { body: model.body.idx.length ? toGeometry(model.body) : null, glass: model.glass ? toGeometry(model.glass) : null }); return g; };
  function modelMesh(model, at = null) {      // at — точка или готовая запись комнаты
    if (model.glb) return models.mesh(model, { room: Array.isArray(at) ? light.roomAt(at) : at }); const g = geoOf(model), o = new THREE.Group(); if (g.body) o.add(new THREE.Mesh(g.body, MAT)); if (g.glass) { const m = new THREE.Mesh(g.glass, GLASS); m.renderOrder = 5; o.add(m); } return o;
  }
  const partCache = new Map();
  /** Меш прямо из таблицы деталей: шляпа, вещь на персонаже, украшение. */
  const partsMesh = (parts) => { const key = JSON.stringify(parts); let m = partCache.get(key); if (!m) partCache.set(key, m = build(parts, { pal, shade: 0 })); return modelMesh(m); };
  const batches = createBatches({ scene }), shade = propShade({ scene });
  function meshOf(p) {
    let m = meshes.get(p); if (m) return m;
    const own = places.get(p.place), room = !light.rooms.size ? null : own && !own.on ? light.roomAt(W.center(p), own.lit) : light.roomFor(W.center(p), own?.lit); m = modelMesh(p.model, room); m.userData.room = room; for (const l of [p.spec.label ?? []].flat()) { const t = label(l); m.add(t); (m.userData.labels ??= []).push(t); }
    m.userData.p = p; m.userData.late = isLate(p.model); meshes.set(p, m); scene.add(m); batches.add(p, m); return m;
  }
  /** Вещь перенесли в другую комнату: там свой свет стен и свои отражения. */
  function rehome(p) {
    const m = meshes.get(p); if (!m || !light.rooms.size) return; const now = light.roomFor(W.center(p), places.get(p.place)?.lit, m.userData.room); if (now === m.userData.room) return; if (!p.model.glb) { m.userData.room = now; return; }
    batches.remove(p); const o = models.mesh(p.model, { room: now }); let i = 0; for (const e of m.children) if (e.isMesh && !e.userData.write) e.material = o.children[i++].material; m.userData.room = now; if (view.batches) batches.add(p, m);
  }
  /** Снять надпись вместе с её холстом: иначе каждая остаётся в памяти видеокарты. */
  const dropLabel = (m) => { m.removeFromParent(); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); };
  const dropMesh = (p) => {
    const m = meshes.get(p); if (!m) return; batches.remove(p); shade.drop(p); m.userData.labels?.forEach(dropLabel); m.removeFromParent(); meshes.delete(p);
    if (geos.size > LOOK.MODELS && ![...meshes.keys()].some((q) => q.model === p.model)) { const g = geos.get(p.model); g?.body?.dispose(); g?.glass?.dispose(); geos.delete(p.model); }   // бургеров из разных слоёв за вечер — сотни
  };

  // контур цели: та же сетка, вывернутая и раздутая на ровное число пикселей
  const outMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { px: { value: new THREE.Vector2() }, c: { value: new THREE.Color('#ffffff') } },
    vertexShader: 'uniform vec2 px; void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy; float l = length(n); if (l > 1e-5) p.xy += n / l * px * p.w; gl_Position = p; }',
    fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.0); }',
  });
  const outline = new THREE.Mesh(new THREE.BufferGeometry(), outMat); outline.visible = false; outline.frustumCulled = false; scene.add(outline);

  // тени-пятна
  const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: C('#2a1f45'), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), LOOK.BLOBS);
  blobs.frustumCulled = false; blobs.renderOrder = 1; scene.add(blobs);
  const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), QT = new THREE.Quaternion();
  let blobN = 0;
  const blob = (x, y, z, sx, sz, yaw = 0) => { if (blobN < LOOK.BLOBS) blobs.setMatrixAt(blobN++, M4.compose(V3.set(x, y + 0.006, z), QT.setFromAxisAngle(S3.set(0, 1, 0), yaw), S3.set(sx, 1, sz))); };
  const extent = (p) => { const [x, y, z, w] = p.q, h = p.model.box.h; return [Math.abs(1 - 2 * (y * y + z * z)) * h[0] + Math.abs(2 * (x * y - z * w)) * h[1] + Math.abs(2 * (x * z + y * w)) * h[2], Math.abs(2 * (x * z - y * w)) * h[0] + Math.abs(2 * (y * z + x * w)) * h[1] + Math.abs(1 - 2 * (x * x + y * y)) * h[2], Math.abs(2 * (x * y + z * w)) * h[0] + Math.abs(1 - 2 * (x * x + z * z)) * h[1] + Math.abs(2 * (y * z - x * w)) * h[2]]; };

  // ---------- кадр ----------
  const view = { renderer, scene, front, camera, MAT, GLASS, label, dropLabel, modelMesh, partsMesh, meshOf, dropMesh, geoOf, addLight, bake, size: [1, 1], px: 2, bob: 0, fov: null, kick: 0, eyeY: null, hideTarget: false, lens: null, roll: 0, calls: 0, tris: 0, ms: 16, lamps, dome, stage, light, models };
  // ---------- места из Blender: загружено может быть несколько, видно то, где игрок ----------
  const places = view.places = new Map(), base = { ...stage.grade }, shownAt = (id) => places.get(id)?.on !== false;
  /* Комнаты за стеной: sight — что видно оттуда, где камера (kit/rooms.js); null — рисуется всё. */
  const rooms = view.rooms = createRooms({ W }), lastSeen = new Map(), veiled = new Set(); let sight = null, sightKey = '', open = 0, air = null, jambs = null; const floors = new Map();      // floors: комната → клетки пола, которые отсюда видно
  /** Общий дом: все места, что на виду, разом — комнаты, оболочки, двери. Заглушек, чьё место уже здесь, в нём нет. */
  const homes = new Map(), houseOf = (list) => { const on = list.map((P) => P.name), key = on.join(); let H = homes.get(key); if (!H) { const rs = list.flatMap((P) => [...P.lit.rooms.values()]), gone = (s) => on.includes(s.unless), shells = list.flatMap((P) => P.shells ?? []); homes.set(key, H = { key, on, has: new Set(rs), lit: { rooms: new Map(rs.map((r) => [r.key, r])) }, shells: shells.filter((s) => !gone(s)), gone: shells.filter(gone), panes: () => list.flatMap((P) => P.data ? panesOf(P) : []), doors: list.flatMap((P) => Object.values(P.doors ?? {})) }); } return H; };
  view.house = () => { const on = [...places.values()].filter((P) => P.on && P.lit); return on.length ? houseOf(on) : null; };
  /** Просчитать заранее, что откуда видно, когда эти места будут на виду вместе. */
  const study = async (list, rest) => { const H = houseOf(list.sort((a, b) => [...places.keys()].indexOf(a.name) - [...places.keys()].indexOf(b.name))); while (!rooms.work(H, 4)) await rest(); };
  const inSight = (r) => !sight || !r?.box || !home?.has.has(r) || sight.has(r), bx = new THREE.Box3(), BX = new THREE.Box3(); let home = null;
  /** Клетки пола под сеткой места: у цельной — одна маска, у нарезанной — своя на каждый кубик. */
  const under = (e, r) => { const box = (b) => { b.applyMatrix4(e.matrixWorld); return rooms.cells(r, b.min.toArray(), b.max.toArray()); }; if (e.isBatchedMesh) return Array.from({ length: e.instanceCount }, (_, i) => box(e.getBoundingBoxAt(i, bx))); if (!e.geometry.boundingBox) e.geometry.computeBoundingBox(); return [box(bx.copy(e.geometry.boundingBox))]; };
  const underAll = async (list, rest) => { for (const e of [...list]) if (e.isMesh && e.userData.room?.box) { e.userData.under ??= under(e, e.userData.room); await rest?.(); } };
  const ballsOf = (e) => { const list = [], put = (b) => { b.applyMatrix4(e.matrixWorld); const c = b.getCenter(V3); list.push(c.x, c.y, c.z, b.getSize(S3).length() / 2); }; if (e.isBatchedMesh) for (let i = 0; i < e.instanceCount; i++) put(e.getBoundingBoxAt(i, bx)); else { if (!e.geometry.boundingBox) e.geometry.computeBoundingBox(); put(bx.copy(e.geometry.boundingBox)); } return new Float32Array(list); }, through = (b, i) => rooms.through(air, b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]);
  const lay = (e, r, seen, key, out) => { const u = e.userData; if (u.floorKey === key) return u.floorOn; u.floorKey = key; if (seen) u.under ??= under(e, r); if (out) u.balls ??= ballsOf(e); let any = false; if (e.isBatchedMesh) for (let i = 0; i < e.instanceCount; i++) { const on = !u.off?.[i] && (!seen || rooms.meet(u.under[i], seen)) && (!out || through(u.balls, i)); e.setVisibleAt(i, on); any ||= on; } else any = (!seen || rooms.meet(u.under[0], seen)) && (!out || through(u.balls, 0)); return u.floorOn = any; };
  /** Правила места «чего отсюда не видно»: сетку прятать целиком — true; у слитой стены спрятать можно и часть — кубики её узлов. */
  const blinds = view.blinds = createBlinds({ spots: () => new Set(W.spots.values()) }), blind = (e, place) => { const u = e.userData, owns = u.owns?.length > 1 ? u.owns : null; if (u.blindKey === blinds.key) return u.blind; u.blindKey = blinds.key; if (!owns) return u.blind = blinds.hides(place, e.name); const was = u.off; let n = 0, off = null; for (const o of owns) if (blinds.hides(place, o.name)) { off ??= new Uint8Array(e.instanceCount); off.fill(1, o.a, o.b); n++; } u.off = off; if (was || off) u.floorKey = null; return u.blind = n === owns.length; };
  const veil = (key) => { key = blinds.key + '/' + key; if (key === sightKey) return; sightKey = key; const shut = sight && ![...sight].some(rooms.open); for (const [e, place, yard] of [...[...places.values()].flatMap((P) => P.on ? P.root.children.map((e) => [e, P.name, isYard(P)]) : []), ...chunks.children.map((e) => [e, null, false])]) { if (yard && shut || place && blind(e, place)) { e.visible = false; continue; }      // ни одного окна в кадре — ни двора, ни неба: в щели у косяка темно
       const r = e.userData.room, own = !(e.userData.far && e.name.split('_')[1] !== r?.id), jamb = sight && e.userData.owns?.length > 1 && jambs?.get(r); let seen = sight && r && own ? floors.get(r) ?? null : null; if (jamb) seen = !inSight(r) ? jamb : seen && seen.map((v, k) => v | jamb[k]); e.visible = !e.userData.wait && !(e.userData.unless && places.get(e.userData.unless)?.on) && (!own || inSight(r) || !!jamb) ; const out = sight && air && yard && (e.isBatchedMesh || e.frustumCulled); if (e.visible && (r?.box || out || e.userData.floorKey !== undefined || e.userData.off)) e.visible = lay(e, r, seen, (seen ? seen.join() : '') + (out ? air.key : ''), out); } };
  /** Двор: место, где все комнаты — улица. Из дома оно видно только в окна и открытые двери. */
  const isYard = (P) => P.yard ??= [...P.lit.rooms.values()].every((r) => !r.box || rooms.open(r)), inAir = (c, r) => !air || rooms.through(air, c[0], c[1], c[2], r);
  /** Стоит ли вещь (человек) в комнате r там, куда отсюда не заглянуть. at — где стоит, box() — [середина, полуразмеры]; u — где запомнить её клетки, пока не сдвинулась. */
  const behind = (r, at, box, u) => { const seen = sight && r && floors.get(r); if (!seen) return false; let c = u.floor; if (!c || c.r !== r || c.x !== at[0] || c.y !== at[1] || c.z !== at[2]) { const [m, h] = box(); c = u.floor = { r, x: at[0], y: at[1], z: at[2], m: rooms.cells(r, m.map((v, k) => v - h[k]), m.map((v, k) => v + h[k])) }; } return !rooms.meet(c.m, seen); };
  /** Видна ли отсюда вещь. Дверь стоит в толще стены, и видна она из обеих комнат; двор — только если за ней одна комната: межкомнатные снаружи ни к чему. */
  const inView = (p, u) => { if (!sight) return true; const spot = () => [W.center(p), extent(p)]; if (air && u.room?.box && rooms.open(u.room) && !p.moved) { if (u.airKey !== air.key) { u.airKey = air.key; u.airOn = inAir(W.center(p), p.size * 0.87); } if (!u.airOn) return false; } if (!p.born?.name.startsWith('door_')) return inSight(u.room) && !behind(u.room, p.pos, spot, u); if (u.sidesOf !== home) { u.sidesOf = home; const all = light.roomsBy(qRot(p.base.q, p.model.box.c).map((v, k) => v + p.base.pos[k]), 0.35).filter((r) => home.has.has(r)), shut = all.filter((r) => !rooms.open(r)); u.sides = (shut.length > 1 ? shut : all).map((r) => ({ r, u: {} })); } return u.sides.length ? u.sides.some((s) => inSight(s.r) && !behind(s.r, p.pos, spot, s.u)) : inSight(u.room); };
  const LOOKV = new THREE.Vector3(), dirIn = () => camera.getWorldDirection(LOOKV).toArray(), watch = (now) => {
    const H = home = view.house(); blinds.look([...places.values()].filter((P) => P.on), camera.position.toArray()); if (!H || !rooms.on || open) { sight = null; veil('*'); return; } if (!rooms.done(H)) rooms.work(H); const set = rooms.from(H, camera.position.toArray(), { dir: dirIn(), v: camera.fov * DEG / 2, h: Math.atan(Math.tan(camera.fov * DEG / 2) * camera.aspect) }); if (!set) { sight = null; veil('*'); return; }
    for (const r of set) lastSeen.set(r, now); for (const [r, t] of lastSeen) if (now - t < ROOMS.LINGER && now >= t && H.has.has(r)) set.add(r); else if (!set.has(r)) lastSeen.delete(r); sight = set; air = set.air ?? null; jambs = set.jamb ?? null; for (const r of floors.keys()) if (!set.has(r)) floors.delete(r); if (rooms.fine !== false) for (const r of set) { const c = set.cells.get(r); if (c) floors.set(r, c); else if (set.own?.has(r)) floors.delete(r); } else floors.clear(); veil(keyOf(set));
  };
  const keyOf = (set) => [...set].map((r) => r.key + ':' + (floors.get(r)?.join('.') ?? '')).sort().join() + (air ? '|' + air.key : '') + (jambs?.size ? '|' + [...jambs].map(([r, c]) => r.key + ':' + c.join('.')).join() : '');
  /** Показать всё на время: снимок, зеркало, отражения снимаются не оттуда, где игрок. */
  const unveiled = (fn) => { if (open || !sight && !blinds.near) return fn(); open++; const was = sight, on = [...places.values()].filter((P) => P.on), key = sightKey.slice(blinds.key.length + 1); sight = null; blinds.look(on, null); veil('*'); for (const o of veiled) o.visible = true; batches.sync(); try { return fn(); } finally { open--; sight = was; blinds.look(on, camera.position.toArray()); veil(key); for (const o of veiled) o.visible = false; } };
  /** Поставить сцену на мгновение так, как она видна из точки at: комнаты и вещи, которых оттуда не видно, спрятаны, px — точек на метр в метре от глаза. Место P может быть и спрятано — оно встаёт на вид вместе со своими соседями. Всё возвращается, как было. */
  let posed = false; const stand = (at, px, P, fn) => {
    const all = [...places.values()], was = all.map((q) => q.on), with_ = (q) => q === P || q === P.lord || q.lord === P && q.whole || P.with?.includes(q.name), near = P.on || P.lord?.on ? (q) => q.on || q === P : with_, set = (on) => all.forEach((q, i) => { q.on = q.lit.on = q.root.visible = on[i]; }), full = sightKey.slice(blinds.key.length + 1), keep = { home, sight, air, jambs }, cells = [...floors], had = new Set(all.filter((q) => q.on)), vis = [];
    open++; set(all.map(near)); const H = home = view.house(), see = H && rooms.on && rooms.done(H) ? rooms.from(H, at) : null; sight = see; air = see?.air ?? null; jambs = see?.jamb ?? null; floors.clear(); if (see && rooms.fine !== false) for (const [r, c] of see.cells) floors.set(r, c); blinds.look(all.filter((q) => q.on), at); veil(see ? 'из точки:' + keyOf(see) : '*');
    for (const p of W.props) { const m = meshes.get(p); if (!m || m.parent !== scene) continue; vis.push(m, m.visible); if (p.state !== 'free' && p.state !== 'float' || p.place && !places.get(p.place)?.on) { m.visible = false; continue; } if (!posed || !p.moved || p.place && !had.has(places.get(p.place))) { QA(m, p.q); m.position.set(...p.pos); } m.visible = !!p.fly || !blinds.hidesProp(p) && inView(p, m.userData); }
    batches.sync({ x: at[0], y: at[1], z: at[2] }, px); scene.updateMatrixWorld();
    try { return fn(); } finally { open--; for (let i = 0; i < vis.length; i += 2) vis[i].visible = vis[i + 1]; set(was); ({ home, sight, air, jambs } = keep); floors.clear(); for (const [r, c] of cells) floors.set(r, c); blinds.look(all.filter((q) => q.on), camera.position.toArray()); veil(full); }
  };
  const shots = view.shots = createShots({ renderer, scene, light, stand, roots: () => [chunks, ...[...places.values()].map((P) => P.root)], skip: (o) => o === outline || o === dome || o === blobs || o.userData.person || o.userData.shy });      // shy — своим сеткам игры: на снимке отражений их нет
  // комнаты у точки: стоит внутри дома — двор, чья коробка накрывает и дом, не в счёт
  const around = (p, d) => { const near = light.roomsBy(p, d), shut = near.filter((r) => !rooms.open(r)); return shut.some((r) => p.every((v, k) => v >= r.box[0][k] && v <= r.box[1][k])) ? shut : near; };
  /** Человек в комнате, которой отсюда не видно. */
  view.unseen = (n) => { if (!sight || P_held(n)) return false; const near = around(n.pos, 0.5); return near.length > 0 && !near.some((r) => inSight(r) && (rooms.open(r) ? inAir([n.pos[0], n.pos[1] + n.height / 2, n.pos[2]], n.height * 0.7) : !behind(r, n.pos, () => [n.pos, [0.5, 0, 0.5]], {}))); };
  /** Видно ли отсюда это место — для своих сеток игры: root.visible = g.view.canSee([x, y, z], 0.5). */
  view.canSee = (at, r = 0.5) => { if (!sight) return true; const near = around(at, r); return !near.length || near.some((q) => inSight(q) && (rooms.open(q) ? inAir(at, r) : !behind(q, at, () => [at, [r, r, r]], {}))); }; const P_held = (n) => n.state === 'lifted' || n.state === 'flying';
  /** Своей тяжёлой сетке игры — дальние облегчённые копии, как у людей: await g.view.farLook(mesh). */
  view.farLook = async (o, rest = () => new Promise((ok) => setTimeout(ok, 6))) => { const list = []; o.traverse((m) => { if (m.isMesh && !m.isBatchedMesh && m.geometry.index?.count > 6000) list.push(m); }); for (const m of list) { await thin(m.geometry, rest); farLook(m); } return o; };
  /** Общая тень вещей: сетка, расставленная как в этом кадре. */
  view.propShade = () => shade.sync(meshes, veiled);
  view.sight = () => sight && [...sight].map((r) => r.id);
  /** Показать загруженное место: свои сетки и карты, пробы для подвижного, отражения; заливка и солнце темы гаснут. on: false — только подготовить; rest — отдавать кадры, пока грузится. */
  view.showPlace = async (P, { on = true, rest = null } = {}) => {
    P.lord = P.host ? places.get(P.host) : null; P.shades ??= []; await view.tools; await models.place(P, { see: (a, b) => W.ray(a, b, { onlyStatic: true }).clear, rest }); places.set(P.name, P); P.on = P.lit.on = false; P.grade = { ...base, ...PLATE, ...P.data.json.grade, ...theme.grade }; P.shades = [await casters(P.root, rest)].filter(Boolean); for (const s of P.shades) scene.add(s); await underAll(P.root.children, rest);
    // комнаты, которых ещё нет: в проёме темно, а не дыра в небо
    P.veils = new Map(); for (const q of P.data.glb.parts) { const b = !q.ready && P.data.json.reflect?.find((r) => r.id === q.id); if (!b?.min) continue; const m = new THREE.Mesh(new THREE.BoxGeometry(...b.max.map((v, k) => v - b.min[k] - 0.06)), dusk); m.position.set(...b.max.map((v, k) => (v + b.min[k]) / 2)); m.name = 'темно:' + q.id; m.userData.place = P.name; P.veils.set(q.id, m); P.root.add(m); m.updateMatrixWorld(true); }
    P.reach = clamp(Math.hypot(P.max[0] - P.min[0], P.max[2] - P.min[2]) * 1.1, LOOK.FAR, 600);
    P.air = createLayers({ light }); P.air.use(P);
    if (view.batches) { const mine = [], pause = pauser(rest); for (const p of W.props.filter((p) => p.place === P.name)) { mine.push([p, meshOf(p)]); await pause(); } await batches.build(mine, true, rest); await rest?.(); view.prepare(P); }
    if (P.lord) P.lord.air.on ? P.lord.air.frame(W.t, true) : P.lord.air.use(P.lord);      // хозяин считает свет и для пристройки
    if (P.lord && rest && view.batches) { await P.job; await study([P.lord, ...[...places.values()].filter((q) => q.lord === P.lord && (q === P || q.whole))], rest); await reflectAll(P); } P.whole = true; later(P.root.children);
    if (on) view.turnPlace(P, true); return P;
  };
  /** Стенам — дальние списки треугольников: в фоне, по одной сетке, ближние комнаты вперёд. Пока не посчитано — рисуется всё целиком. */
  const ebbs = new Set(); let ebbing = 0; const later = (list) => { for (const e of list) if (e.isBatchedMesh) ebbs.add(e); if (ebbing) view.ebb(); };
  view.ebb = async (rest = () => new Promise((ok) => setTimeout(ok, 6))) => { if (ebbing > 1) return; ebbing = 2; const far = (e) => e.userData.room?.box ? BX.set(V3.set(...e.userData.room.box[0]), S3.set(...e.userData.room.box[1])).distanceToPoint(camera.position) : 99; while (ebbs.size) { const e = [...ebbs].reduce((a, b) => far(b) < far(a) ? b : a); await ebb(e, rest); ebbs.delete(e); await rest(); } ebbing = 1; };
  /** Игра идёт, всё доехало — отпустить память, которая нужна была только загрузке. Сам себя зовёт раз в несколько секунд; по картинке за кадр. */
  /** keep(/static_living_/) — эти сетки места игра режет на ходу (cut.js): их вершины остаются в памяти. Читать вершины обратно с видеокарты посреди игры — ждать всю её очередь. Звать сразу после createGame. */
  const keeps = []; view.keep = (re) => { keeps.push(re); done = ''; };
  let thriftAt = 0, busy = false, quiet = '', done = '', calm = 0; view.thrift = async (rest = () => new Promise((ok) => setTimeout(ok, 6))) => { if (busy) return; const sum = () => [batches.news, places.size, models.news(), ebbs.size, ebbing, [...places.values()].some((P) => P.filling || !P.whole), scene.children.length].join(), at = sum(); if (at === done) { thriftAt = performance.now(); return; } busy = true; try {
      const list = [...places.values()].filter((P) => P.whole && !P.filling); await models.thrift(list, rest); const news = batches.news + '/' + places.size + '/' + ebbs.size; if (news !== quiet || ebbs.size || ebbing > 1) { quiet = news; return; }      // ещё что-то едет — подождём
      for (const P of list) if (!P.late?.size && !P.filling && P.spent !== true) { panesOf(P); const own = new Set(P.statics), other = new Set(P.data.glb.nodes.filter((n) => n.mesh !== null && !own.has(n)).map((n) => n.mesh)); models.free(P.data.glb, P.statics.map((n) => n.mesh).filter((m) => m !== null && !other.has(m))); P.spent = true; await rest(); } models.free();
      const all = new Set([...batches.list, ...list.flatMap((P) => [...P.root.children, ...P.shades]), shade.mesh]); scene.traverse((o) => { if (o.isSkinnedMesh) all.add(o); }); for (const e of all) if (e?.geometry && keeps.some((re) => [e, ...e.children].some((m) => re.test(m.name)))) stay(e.geometry); else if (e?.geometry && shed(e.geometry, batches.list.includes(e) || e === shade.mesh || e.name === 'тень места')) await rest();
      if (++calm > 1) { done = at; calm = 0; }      // прошли дважды — больше нечего, пока что-нибудь не появится
    } finally { busy = false; thriftAt = performance.now(); } };
  /* Видеопамять. Пока сжатые картинки всех мест укладываются в TEX, лежат все: вернуться в место ничего не стоит. Не укладываются — место, спрятанное дольше всех (не меньше NAP секунд), переходит на половинные; показать его можно сразу, резкость вернётся следом.
     Что из спрятанного дома сейчас на виду (вещь в руках, на улице), остаётся целым. */
  const gone = new Map(); let napAt = 0, napping = false; view.texLimit = LOOK.TEX;
  const usedOf = (P) => { const mats = new Set(), glb = P.data.glb, take = (e) => { if (e.isMesh && !e.isBatchedMesh) for (const m of [e.material].flat()) if (m?.userData.place === P.name) mats.add(m); }; for (const [p, m] of meshes) if (p.model.glb === glb && p.state !== 'broken' && p.state !== 'gone' && (!p.place || places.get(p.place)?.on)) m.traverse(take); for (const o of scene.children) if (o !== P.root && !o.isBatchedMesh) o.traverseVisible(take); return models.needs(mats); };
  const over = () => models.press.bytes > view.texLimit * 1048576, nap = async (wait = LOOK.NAP) => {
    if (napping) return; napping = true; const rest = () => new Promise((ok) => setTimeout(ok, 6)), now = performance.now(), busy = (P) => !P.shot || !P.whole || P.filling || P.waking || shots.job?.P === P || shots.queue.some((q) => q.P === P); try {
      for (const P of places.values()) { if (P.on || busy(P)) gone.delete(P.name); else if (!gone.has(P.name)) gone.set(P.name, now); if (!P.waking && models.asleep(P) && (P.on || usedOf(P).size)) view.wake(P.name, P.on ? null : usedOf(P)); }
      const old = [...gone].filter(([, t]) => now - t >= wait * 1000).sort((a, b) => a[1] - b[1]); for (const [id] of old) { if (!over()) break; const P = places.get(id); if (P && !P.on) await models.doze(P, usedOf(P), rest); }
    } finally { napping = false; napAt = performance.now(); } };
  /** Вернуть местам полный размер картинок заранее: g.view.wake('house') — пока дверь ещё закрыта. Переход (g.travel) зовёт сам. names — имя или список; пристройки — вместе с хозяином; only — только эти записи. Мест много и бюджет полон — сперва уменьшится то, откуда ушли. → Promise */
  view.wake = async (names, only = null) => {
    const ids = [names].flat(), list = [...places.values()].filter((P) => P.lit && (ids.includes(P.name) || !only && P.lord && ids.includes(P.lord.name)) && models.asleep(P)), rest = async () => { if (stage.fade < 1) await new Promise((ok) => setTimeout(ok, 6)); }, room = async () => { for (let i = 0; i < 15 && over(); i++) { await nap(0); if (!over() || !stage.fade) break; await new Promise((ok) => setTimeout(ok, 80)); } };
    for (const P of list) { P.waking = (P.waking ?? 0) + 1; gone.delete(P.name); } try { for (const P of list) await models.wake(P, { rest, only, room }); } finally { for (const P of list) P.waking--; }
  };
  /** Есть ли у этих мест уменьшенные картинки. */
  view.dozing = (names) => [...places.values()].some((P) => (names.includes(P.name) || P.lord && names.includes(P.lord.name)) && P.lit && models.asleep(P));
  /** Всё, что собрано до старта, — на видеокарту и сжать, пока идёт загрузка: иначе первый кадр отправит туда несжатое разом. */
  view.stow = () => models.stow([...places.values()]);
  view.ebbs = ebbs; view.tools = simplifier();      // упроститель нужен раньше первой пачки вещей
  /** Снять отражения места, пока игрок его не видит: в два прохода — во втором металл отражает уже освещённую комнату. */
  const reflectAll = async (P) => { for (let k = 0; k < 2; k++) for (const r of [...P.lit.rooms.values()]) await shots.ask(r, P); P.shot = true; };
  /** Прогреть то, чего ещё нет в сцене: картинки — на видеокарту по одной, программы собраны — тогда первый кадр с ним не споткнётся. */
  view.warmUp = async (o, rest = () => new Promise((ok) => setTimeout(ok, 6))) => { const tex = new Set(); o.traverse((e) => { for (const m of [e.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture) tex.add(v); }); for (const t of tex) await models.send(t, rest); renderer.compile(o, camera, scene); const from = performance.now(); while (!(renderer.info.programs ?? []).every((q) => !q.isReady || q.isReady()) && performance.now() - from < 20000) await rest(); };
  const dusk = new THREE.MeshBasicMaterial({ color: '#070504', fog: false });
  /** Приехала комната (place.first): собрать её стены и вещи, прогреть и показать разом. rest — отдавать кадры по ходу. */
  view.fillPlace = async (...a) => { const [P] = a; P.filling = (P.filling ?? 0) + 1; try { return await fillPart(...a); } finally { P.filling--; } };
  const fillPart = async (P, part, rest) => {
    const { glb } = P.data, own = new Set(part.nodes), nodes = P.statics.filter((n) => own.has(n.i) && P.late.delete(n)); await models.feed(glb, part); await rest(); const panes = P.panes ? [...P.panes.values()].flat().length : 0; if (panesOf(P).length > panes) for (const H of homes.values()) if (H.on.includes(P.name)) rooms.forget(H);      // в новой комнате есть окна
    const made = await P.fill(nodes, { hold: true, rest }), low = made.length ? await casters(made, rest) : null, n0 = batches.list.length;
    const mine = [...meshes].filter(([p, m]) => m.userData.late && !isLate(p.model)); for (const [p, m] of mine) { await rest(); if (meshes.get(p) !== m) continue; m.userData.late = false; m.add(...models.mesh(p.model, { room: m.userData.room }).children); } if (view.batches) await batches.build(mine, true, rest);
    const list = [...made, ...batches.list.slice(n0)]; await models.upload(P, rest); for (const e of list) renderer.compile(e, camera, scene); const from = performance.now(); while (!(renderer.info.programs ?? []).every((q) => !q.isReady || q.isReady()) && performance.now() - from < 20000) await rest(); await touch(P, () => rest(), list); await underAll(made, rest);
    for (const e of made) e.userData.wait = false; later(made); sightKey = '~'; const dark = P.veils.get(part.id); if (dark) { P.root.remove(dark); dark.geometry.dispose(); P.veils.delete(part.id); } if (low) { P.shades.push(low); scene.add(low); } P.air.frame(W.t, true); stale = true;
    for (const r of P.lit.rooms.values()) r.dirty = true; if (P.on) for (const r of new Set(made.map((e) => e.userData.room).filter(Boolean))) view.reflect(r, P); return { walls: made.length, things: mine.length };
  };
  /** Подготовить спрятанное место в фоне: картинки — на видеокарту по одной, программы собирает сама видеокарта. Готово — P.ready; переход этого ждёт под чёрным экраном. */
  view.prepare = async (P) => {
    if (P.ready || P.job) return P.job; const rest = (ms = 25) => new Promise((ok) => setTimeout(ok, ms)), from = performance.now(); return P.job = (async () => { await models.upload(P, rest); renderer.compile(P.root, camera, scene); for (const e of batches.list) if (e.material.userData.place === P.name) renderer.compile(e, camera, scene); const ok = () => (renderer.info.programs ?? []).every((q) => !q.isReady || q.isReady()); while (!ok() && performance.now() - from < 20000) await rest(40); await touch(P, rest); P.ready = true; if (!P.lord) reflectAll(P); P.prepMs = Math.round(performance.now() - from); return P; })();
  };
  /** Нарисовать каждый материал места по разу в крошечную картинку — такую же, как кадр, и такую же, как снимок отражений: иначе видеокарта достраивает их в первом кадре все разом. */
  const known = new Set(), sortOf = (e) => { const m = e.material; return [renderer.properties.get(m).currentProgram?.cacheKey ?? m.uuid, m.side, m.transparent, m.depthWrite, m.blending, !!e.isBatchedMesh, ...Object.entries(e.geometry.attributes).map(([k, a]) => k + a.itemSize + kindOf(a) + a.normalized)].join('|'); };      // что видеокарта уже достроила: та же программа с тем же форматом вершин второй раз не нужна
  const touch = async (P, rest, only = null) => {
    const list = [], take = (e) => { if (!e.isMesh || e.userData.of) return; const k = sortOf(e); if (known.has(k)) return; known.add(k); list.push(e); }; if (only) only.forEach(take); else { P.root.traverse(take); for (const e of batches.list) if (e.material.userData.place === P.name) take(e); }
    const a = stage.like(), b = new THREE.WebGLRenderTarget(16, 16, { type: stage.half || THREE.UnsignedByteType }); if (!a) return b.dispose();
    for (const e of list) {
      const kids = scene.children.filter((o) => !o.isLight), vis = kids.map((o) => o.visible), own = P.root.children.map((o) => o.visible), cull = e.frustumCulled, on = e.visible, rt = renderer.getRenderTarget(); kids.forEach((o) => { o.visible = o === e || o === P.root && e.parent === P.root; }); if (e.parent === P.root) P.root.children.forEach((o) => { o.visible = o === e; }); e.visible = true; e.frustumCulled = false; if (e.isBatchedMesh && e.parent === P.root) { e.perObjectFrustumCulled = false; e.setVisibleAt(0, false); e.setVisibleAt(0, true); } const sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
      for (const t of [a, b]) { renderer.setRenderTarget(t); renderer.render(scene, camera); } renderer.setRenderTarget(rt); renderer.shadowMap.needsUpdate = sh; kids.forEach((o, i) => { o.visible = vis[i]; }); if (e.parent === P.root) P.root.children.forEach((o, i) => { o.visible = own[i]; }); e.visible = on; e.frustumCulled = cull; if (e.isBatchedMesh) e.perObjectFrustumCulled = true; await rest(12);
    } a.dispose(); b.dispose();
  };
  /** Место видно или спрятано. Спрятанное не рисуется вовсе; его вещи и люди живут, но не показываются. */
  view.turnPlace = (P, on = true) => {
    P.on = P.lit.on = on; P.root.visible = on; stale = true; sightKey = '~'; for (const q of places.values()) if (q.lord === P && q.whole && q.on !== on) view.turnPlace(q, on);      // пристройки — вместе с хозяином
    if (on) { P.shot = true; view.wake(P.name); }
    if (!on) { if (view.placed === P) view.placed = [...places.values()].find((q) => q.on && !q.lord) ?? null; return P; }
    if (P.lord) { P.ready = true; P.air.frame(W.t, true); for (const p of W.props) if (p.place !== P.name && meshes.has(p) && [...P.lit.rooms.values()].includes(light.roomAt(W.center(p)))) rehome(p); for (const e of chunks.children) if (e.userData.room) { bx.setFromObject(e); if ([...P.lit.rooms.values()].some((r) => r.box && bx.intersectsBox(BX.set(V3.set(...r.box[0]), S3.set(...r.box[1]))))) e.userData.room = null; } if (view.batches) view.reflect(null, P); return P; }      // главным остаётся хозяин: его цвет кадра и даль
    view.placed = P; P.ready = true; if (theme.fog === undefined) scene.fog = null; Object.assign(stage.grade, P.grade); camera.far = P.reach;
    if (light.on) { for (const s of [scene, front]) s.userData.hemi.visible = s.userData.sun.visible = false; light.sun.visible = light.sunF.visible = true; blobs.material.color.setHex(0x0a0503); blobs.material.opacity = 0.62; blobs.material.map = soft ??= softBox(); }
    if (view.batches) view.reflect(null, P); return P;
  }; let soft = null;
  /** Чей это человек: его место названо в npc.add({ place }) или то, в чьей комнате он стоит. true — место спрятано, рисовать не надо. */
  view.away = (n) => places.size > 1 && (n.spec.place ? !shownAt(n.spec.place) : light.placeOf(n.pos)?.on === false);
  /** Снять отражения заново: место изменилось (погас свет, наступил вечер). room — только эту комнату. Снимок идёт по кускам, прежнее отражение стоит, пока новое не готово; комнату без снимка снимает сразу. → Promise. */
  view.reflect = (room = null, P = view.placed) => { if (!P || !light.on) return; const list = room ? [room] : [...P.lit.rooms.values()], bare = list.filter((r) => !r.env); if (bare.length) shots.now(bare, P, true); return Promise.all(list.filter((r) => !bare.includes(r)).map((r) => { if (room) return shots.ask(r, P); r.dirty = true; })); };
  view.layers = { frame: (now) => { for (const P of places.values()) if (P.on) P.air.frame(now); } }; const layers = view.layers;
  /** Мягкое пятно под вещью: прямоугольник со скруглением, край растушёван. */
  const softBox = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createImageData(64, 64); for (let j = 0; j < 4096; j++) { const u = (j % 64 - 31.5) / 32, w = ((j >> 6) - 31.5) / 32, k = Math.min(1, clamp(1 - (Math.abs(u) ** 2.6 + Math.abs(w) ** 2.6) ** (1 / 2.6), 0, 1) / 0.62); d.data.set([255, 255, 255, 255 * k * k * (3 - 2 * k)], j * 4); } x.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); };

  view.fovBase = theme.fov ?? LOOK.FOV; view.fovNow = () => view.fov ?? view.fovBase;
  // ---------- качество: ступень картинки под устройство; правила — pace.js ----------
  const phone = /Android/i.test(navigator.userAgent) ? 'android' : '', first = guess({ saved: quality.saved, mem: navigator.deviceMemory, cores: navigator.hardwareConcurrency, phone }, { rungs: RUNGS.length, loads: LOADS.length });
  if (quality.rung !== undefined && quality.rung !== null) Object.assign(first, { rung: Math.min(RUNGS.length - 1, quality.rung), load: 0 });
  const pace = view.pace = createPace({ rungs: RUNGS.length, loads: LOADS.length, rung: first.rung, load: first.load, mode: quality.rung !== undefined && quality.rung !== null ? 'rich' : quality.mode ?? 'auto' }); let dpr = 1; view.load = first.load; stage.set(first.rung);
  view.resize = (w, h) => {
    view.size = [w, h]; const k = view.k ?? 1; dpr = Math.min(globalThis.devicePixelRatio || 1, RUNGS[stage.rung].dpr, Math.sqrt(AREA / (w * h * k * k))); renderer.setPixelRatio(dpr * k); renderer.setSize(w, h, false); stage.size(w * k * dpr, h * k * dpr); camera.aspect = w / h; outMat.uniforms.px.value.set(LOOK.OUTLINE * 2 / w, LOOK.OUTLINE * 2 / h);
  };
  view.dpr = () => dpr; view.rung = () => stage.rung;
  view.setRung = (r) => { const q = stage.set(r); light.shadowMap(q.map); light.sun.shadow.intensity = q.sh ? 1 : 0; stale = true; view.resize(...view.size); };
  function adapt(ms, free) { view.ms = lerp(view.ms, Math.min(ms, 100), 0.05); const go = pace.frame({ t: performance.now() / 1000, gap: ms, cpu: view.cpu ?? 4, live: view.live !== false, heavy: true, free }); if (!go) return; if (go.rung !== stage.rung) view.setRung(go.rung); view.load = go.load; quality.on?.(go, pace.keep()); }
  const QA = (o, q) => o.quaternion.set(q[0], q[1], q[2], q[3]);
  /** Поставить камеру: глаза игрока между тактами, поворот — без задержки. */
  view.place = (k, dt, fx) => {
    const p = mix(P.prev, P.pos, k), y = p[1] + P.eye; view.eyeY = view.eyeY === null || Math.abs(y - view.eyeY) > 0.9 || !P.grounded ? y : lerp(view.eyeY, y, ease(dt, 0.05));
    const run = Math.hypot(P.vel[0], P.vel[2]) / P.speed, ph = P.stepped * 4.2; view.run = lerp(view.run ?? 0, P.grounded ? run : 0, ease(dt, 0.1));
    if (P.landed && P.landed !== view.lastLand) { view.lastLand = P.landed; view.dip = { x: 0, v: -Math.min(2.2, P.landed.speed * 0.28) }; }
    if (view.dip) { const d = view.dip; d.v += (-d.x * 190 - d.v * 19) * Math.min(dt, 0.03); d.x += d.v * Math.min(dt, 0.03); }
    const calm = view.calm ? 0.25 : 1, bobY = Math.abs(Math.sin(ph)) * 0.022 * view.run * calm, sh = fx?.shakeNow?.() ?? [0, 0, 0];
    camera.position.set(p[0] + sh[0] * 0.05, view.eyeY + bobY + (view.dip?.x ?? 0) * 0.5 * calm + sh[1] * 0.05, p[2]);
    QA(camera, qMul(qAxis([0, 1, 0], P.yaw + sh[0] * 0.012), qMul(qAxis([1, 0, 0], P.pitch + sh[1] * 0.012), qAxis([0, 0, 1], view.roll + sh[2] * 0.02 + Math.sin(ph) * 0.003 * view.run * calm))));
    camera.fov = view.fovNow() + view.kick; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    dome.position.copy(camera.position);
  };
  /** Собрать вещи из моделей в пачки по материалам — на старте, когда всё расставлено. */
  view.pack = () => { batches.build([...meshes]); view.batches = batches; view.reflect(); for (const P of places.values()) if (P.on && P !== view.placed) view.reflect(null, P); };
  view.sync = (k, now) => {      // предметы и пятна под ними
    blobN = 0; posed = true; watch(now); veiled.clear();
    for (const p of W.props) {
      if (p.place) { if (p === P.held || p.state === 'worn') p.place = view.placed?.name; else if (!places.get(p.place)?.on) { const m = meshes.get(p); if (m) m.visible = false; continue; } }      // взял с собой — вещь переехала вместе с игроком
      const m = meshOf(p), show = p.state === 'free' || p.state === 'float'; if (p.state === 'broken' || p.state === 'worn' || p.state === 'gone' || p.state === 'sack') { m.visible = false; continue; }
      if (!show) { m.visible = p.state !== 'held' || !!p.shown; continue; }      // в руке: место задают hands.js и npc.js
      if (m.parent !== scene) { scene.add(m); m.scale.setScalar(1); } m.visible = p.fly || !blinds.hidesProp(p) && inView(p, m.userData) || (veiled.add(m), false);
      let a = p.moved || p.fixed ? mix(p.prev.pos, p.pos, p.moved ? k : 1) : p.pos, q = p.moved ? qSlerp(p.prev.q, p.q, k) : p.q;
      const f = p.fly; if (f) { const t = (now - f.t) / f.dur; if (t >= 1) { p.fly = null; m.scale.setScalar(1); } else { const e = smooth(t); a = mix(f.pos, a, e); q = qSlerp(f.q, q, e); m.scale.setScalar(lerp(f.k ?? 1, 1, e)); } }
      m.position.set(...a); QA(m, q); if (p.roomOf !== p.state || (!p.moved && p.wasMoved)) { p.roomOf = p.state; rehome(p); } p.wasMoved = p.moved;
      if (!p.fixed && dist(a, P.pos) < 16) {
        if (p.moved || p.shY === undefined) { const c = W.center(p), h = W.ray(add(c, [0, 0, 0]), add(c, [0, -2.5, 0]), { onlyStatic: true, ignore: [p.id] }); p.shY = h.clear ? null : h.pos[1]; p.shC = c; p.shE = extent(p); }
        if (p.shY !== null && light.on) { const h = p.model.box.h, gap = p.shC[1] - p.shE[2] - p.shY, e = 0.03 + Math.min(h[1] * 2, 0.3) * 0.22, a = clamp(1 - gap / 0.5, 0, 1), s = 0.64 * a; if (s > 0.05) blob(p.shC[0] - 0.012, p.shY - 0.0048, p.shC[2] - 0.008, (p.shE[0] * 2 + e) * s, (p.shE[1] * 2 + e) * s); }
        else if (p.shY !== null) { const gap = Math.max(0, p.shC[1] - p.shE[0] * 0 - p.model.box.h[1] - p.shY), s = 1.35 * clamp(1 - gap / 2.2, 0, 1); if (s > 0.1) blob(p.shC[0], p.shY, p.shC[2], Math.max(0.03, p.shE[0] * s), Math.max(0.03, p.shE[1] * s)); }
      }
    }
    for (const n of W.npcs) { if (n.state === 'sack') continue; const a = mix(n.prev, n.pos, k), s = n.state === 'up' ? 1 : 1.7; blob(a[0], a[1], a[2], n.radius * 1.35 * s, n.radius * 1.35 * s); }
    blobs.count = blobN; blobs.instanceMatrix.needsUpdate = true;
    // контур
    const t = !view.hideTarget && P.aim && P.aim.model && P.aim.state === 'free' && now - (P.aim.spill ?? -9) > 0.9 ? P.aim : null; outline.visible = !!t;
    if (t) { const g = geoOf(t.model), m = meshOf(t); outline.geometry = g.body ?? g.glass; outline.position.copy(m.position); outline.quaternion.copy(m.quaternion); outline.scale.copy(m.scale); }
  };
  let tick = 0, stale = true, plain = [0, 0];      // plain — сколько стоил прошлый кадр без съёмки отражений
  const gl = renderer.getContext(), hand = (cam) => { gl.depthRange(0, 0.02); renderer.render(front, cam); gl.depthRange(0, 1); };      // руки поверх мира: им отдан самый ближний кусочек глубины, глубина комнаты цела — она нужна лучам и отражениям
  const draw = () => { batches.sync(camera.position, view.size[1] * Math.min(dpr, 1.5) / (2 * Math.tan(camera.fov * DEG / 2))); renderer.render(scene, camera); if (view.showFront !== false) hand(camera); };
  view.render = (ms = 16, dt = ms / 1000, free = true) => {
    adapt(ms, free); const sh = RUNGS[stage.rung].sh, f = view.dirXZ ?? [0, 0, -1]; renderer.info.reset(); tick++; if (light.on) { light.frame(P.pos, f, dt); layers.frame(W.t); const r = light.here; if (r?.dirty) shots.ask(r, [...places.values()].find((q) => q.lit === r.pl)); shots.step(plain[0], plain[1], stage.fade >= 1); if (stale || sh && tick % sh === 0) { renderer.shadowMap.needsUpdate = true; stale = false; } }
    stage.frame(draw, camera, light.U); view.calls = renderer.info.render.calls + (view.beam?.calls ?? 0); view.tris = renderer.info.render.triangles + (view.beam?.tris ?? 0); plain = [view.calls - shots.calls, view.tris - shots.tris]; if (!busy && performance.now() - thriftAt > 3000) view.thrift(); if (!napping && places.size > 1 && performance.now() - napAt > 1000) nap();
  };

  // ---------- снимок ----------
  const shotCam = new THREE.PerspectiveCamera();
  /** Рисует ровно тот кадр, что описан в lens (kit/lens.js): поза, угол и вырез одни и те же у видоискателя, снимка и оценки.
      size — [ширина, высота] картинки; before(i) — подготовить сцену к i-му подкадру (для смаза), frames — сколько подкадров усреднить. */
  view.shoot = (L, o) => unveiled(() => shoot(L, o)); const shoot = (L, { size = [512, 512], frames = 1, before, hands = false } = {}) => {
    const out = document.createElement('canvas'); [out.width, out.height] = size; const x = out.getContext('2d'), full = [size[0] / L.crop.w, size[1] / L.crop.h];
    shotCam.fov = L.fov; shotCam.aspect = L.aspect; shotCam.near = 0.05; shotCam.far = LOOK.FAR; shotCam.position.set(...L.pos); QA(shotCam, qMul(qAxis([0, 1, 0], L.yaw), qAxis([1, 0, 0], L.pitch)));
    shotCam.setViewOffset(full[0], full[1], full[0] * L.crop.x, full[1] * L.crop.y, size[0], size[1]); shotCam.updateProjectionMatrix(); shotCam.updateMatrixWorld();
    const cw = canvas.width, ch = canvas.height, k = Math.min(cw / size[0], ch / size[1], 2), w = Math.round(size[0] * k), h = Math.round(size[1] * k);
    const was = outline.visible, dp = dome.position.clone(); outline.visible = false; dome.position.copy(shotCam.position);
    for (let i = 0; i < frames; i++) { before?.(i); batches.sync(); stage.shoot(() => { renderer.render(scene, shotCam); if (hands) hand(shotCam); }, w, h, shotCam, light.U); x.globalAlpha = 1 / (i + 1); x.drawImage(canvas, 0, ch - h, w, h, 0, 0, size[0], size[1]); }
    renderer.setViewport(0, 0, view.size[0], view.size[1]); outline.visible = was; dome.position.copy(dp);
    view.render(view.ms);      // вернуть обычный кадр до показа: мигания не будет
    return out;
  };
  // ---------- зеркало: вторая камера в текстуру ----------
  view.mirrors = []; let tickN = 0;
  view.mirror = ({ at = [0, 1.5, 0], yaw = 0, size = [0.5, 0.3], px = 256, every = 3, camera: cam, fov = 60 }) => {
    const rt = new THREE.WebGLRenderTarget(px, Math.round(px * size[1] / size[0]), { samples: 0, type: stage.half || THREE.UnsignedByteType }), m = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ map: rt.texture })), c = new THREE.PerspectiveCamera(fov, size[0] / size[1], 0.05, 40); m.position.set(...at); m.rotation.y = yaw * DEG; if (!cam) m.scale.x = -1, m.material.side = THREE.DoubleSide; scene.add(m);
    const M = { mesh: m, on: true, draw() { const n = new THREE.Vector3(Math.sin(yaw * DEG), 0, Math.cos(yaw * DEG)); if (cam) { c.position.set(...cam.from); c.lookAt(...cam.at); } else { const v = m.position.clone().sub(camera.position); if (v.dot(n) > -0.05) return; c.position.copy(m.position).addScaledVector(n, 0.03); c.lookAt(m.position.clone().add(v.reflect(n))); } m.visible = false; const o = outline.visible; outline.visible = false; dome.position.copy(c.position); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); m.visible = true; outline.visible = o; dome.position.copy(camera.position); } };
    M.every = every; view.mirrors.push(M); return M;
  };
  const MV = new THREE.Vector3(); view.mirrorsFrame = () => { tickN++; for (const M of view.mirrors) if (M.on && tickN % M.every === 0) { MV.copy(M.mesh.position).project(camera); if (MV.z < 1 && Math.abs(MV.x) < 1.4 && Math.abs(MV.y) < 1.4) { renderer.info.reset(); unveiled(() => M.draw()); } } };
  view.warm = () => { outline.visible = true; const g = [...geos.values()][0]; if (g?.body) outline.geometry = g.body; renderer.compile(scene, camera); renderer.compile(front, camera); stage.compile(); };
  view.toScreen = (p) => { V3.set(...p).project(camera); return { x: (V3.x + 1) / 2 * view.size[0], y: (1 - V3.y) / 2 * view.size[1], front: V3.z < 1 }; };
  view.rayDir = (x, y) => { V3.set(x / view.size[0] * 2 - 1, 1 - y / view.size[1] * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return [V3.x, V3.y, V3.z]; };
  return view;
}
