/* kit/hideview.js — укрытие изнутри: передний план вокруг щели (ветки, штора, пальто, доска, спинка), темнота по краям, свечение мест снаружи.
   Передний план — обычные сетки в проходе рук: их освещает та же комната, и луч фонарика ложится на них по-настоящему. Логика — kit/hides.js. */
import { THREE } from './three.js';
import { DEG, clamp, lerp, ease, smooth } from './math.js';
import { mulberry32 } from './pure.js';

const Z = 0.62, FILL = 0.1;      // м: до переднего плана от глаз; собственный свет ткани и дерева
export function createHideView({ S, W, view, hands, audio, hud }) {
  const { light, front, scene } = view, V = {}, root = new THREE.Group(), kinds = new Map(), st = { h: null, k: 0, build: null, kick: 0, v: 0 }; root.visible = false; root.name = 'укрытие'; front.add(root);
  const lit = (o) => light.teach(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, ...(o.map && { emissiveMap: o.map, emissive: new THREE.Color().setScalar(FILL) }), ...o }));      // в укрытии темно, но ткань и дерево читаются
  // ---------- ткань: переплетение и клетка рисуются один раз ----------
  const cloth = ({ color = '#6a1f24', plaid = null, rib = 0 }) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = mulberry32(7); x.fillStyle = color; x.fillRect(0, 0, 256, 256);
    if (plaid) for (const [col, at, w] of [[plaid[0], 0, 62], [plaid[0], 128, 26], [plaid[1] ?? '#d9b45a', 96, 5], [plaid[1] ?? '#d9b45a', 200, 5]]) { x.globalAlpha = 0.5; x.fillStyle = col; x.fillRect(at, 0, w, 256); x.fillRect(0, at, 256, w); } x.globalAlpha = 1;
    const d = x.getImageData(0, 0, 256, 256), p = d.data; for (let i = 0; i < p.length; i += 4) { const X = i / 4 % 256, Y = i / 1024 | 0, k = 0.86 + ((X + Y) % 4 < 2 ? 0.1 : 0) + r() * 0.12 - (rib && X % rib < 2 ? 0.2 : 0); p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; } x.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return lit({ map: t, vertexColors: true });
  };
  /** Лист: x0…x1, y0…y1; z(u, v) — складки, dx(u, v) — кромка. */
  const sheet = (m, { x0, x1, y0, y1, nx = 40, ny = 10, z = () => 0, dx = () => 0, tile = 5, deep = 0, shade = null }) => {      // deep — глубина складок: в глубине темнее
    const pos = [], uv = [], col = [], idx = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, X = lerp(x0, x1, u) + dx(u, v), Y = lerp(y0, y1, v); const q = z(u, v), sh = deep ? clamp(0.42 + 0.58 * (q + deep) / (2 * deep)) : shade ? shade(u, v) : 1; pos.push(X, Y, q); col.push(sh, sh, sh); uv.push(X * tile * 1.25, Y * tile); if (i < nx && j < ny) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const e = new THREE.Mesh(g, m); e.frustumCulled = false; return e;
  };
  /** Рукав: труба вниз с заломами и манжетой. */
  const sleeve = (m, { x, top, end, r = 0.07, lean = 0, z = 0.05 }) => {
    // сплюснутая труба: заломы у локтя и у манжеты, сама манжета подвёрнута, внутри темно
    const n = 48, k = 22, pos = [], uv = [], col = [], idx = [], bend = (v, a) => { let q = 0; for (const [c, w, h, p] of [[0.3, 0.035, 0.055, 0.4], [0.38, 0.03, 0.07, 1.9], [0.47, 0.04, 0.05, 3.1], [0.74, 0.03, 0.045, 0.9], [0.81, 0.025, 0.055, 2.6]]) q -= h * Math.exp(-(((v - c - 0.035 * Math.sin(a + p)) / w) ** 2)) * (0.65 + 0.35 * Math.cos(a - p)); return q; };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= k; i++) { const inn = j === n, v = Math.min(j / (n - 1), 1), a = i / k * Math.PI * 2, cuff = v > 0.9 ? 1.1 + 0.03 * Math.sin((v - 0.9) * 31) : 1, R = r * (1.06 - v * 0.24 + 0.05 * Math.sin(v * 5 + 0.6)) * cuff * (1 + bend(v, a)) * (inn ? 0.2 : 1); pos.push(x + lean * v * v + 0.012 * Math.sin(v * 4 + x * 20) + Math.cos(a) * R, lerp(top, end, inn ? 0.97 : v), z + Math.sin(a) * R * 0.72); uv.push(i / k * r * 32, v * Math.abs(top - end) * 5.5); const q = inn ? 0.04 : 0.45 + 0.55 * clamp(1 + bend(v, a) * 11) * (v > 0.885 && v < 0.9 ? 0.4 : 1); col.push(q, q, q); if (i < k && j < n) { const b = j * (k + 1) + i; idx.push(b, b + 1, b + k + 1, b + 1, b + k + 2, b + k + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const e = new THREE.Mesh(g, m); e.frustumCulled = false; return e;
  };
  // ---------- еловая лапа: ось, веточки, иголки треугольниками ----------
  const paws = (list, seed) => {
    const r = mulberry32(seed), pos = [], nor = [], col = [], tri = (a, b, c, n, ca, cb) => { pos.push(...a, ...b, ...c); nor.push(...n, ...n, ...n); col.push(...ca, ...ca, ...cb); };
    const dark = [0.02, 0.07, 0.035], mid = [0.06, 0.2, 0.08], tip = [0.2, 0.42, 0.15], wood = [0.1, 0.06, 0.03];
    const twig = (o, d, len, needle, z0, deep) => {
      const l = Math.hypot(...d); d = d.map((v) => v / l); const n = [-d[1], d[0], 0], N = Math.round(len / 0.0021); let p = [...o]; const at = (t) => [o[0] + d[0] * len * t, o[1] + d[1] * len * t - len * 0.16 * t * t, o[2] + d[2] * len * t];
      for (let i = 0; i < 8; i++) { const a = at(i / 8), b = at((i + 1) / 8), w = 0.0032 * (1 - i / 9) * (deep ? 1 : 0.6), q = [n[0] * w, n[1] * w, 0]; tri([a[0] + q[0], a[1] + q[1], a[2]], [a[0] - q[0], a[1] - q[1], a[2]], b, [0, 0, 1], wood, wood); }
      for (let i = 0; i < N; i++) { const t = (i + r()) / N; p = at(t); const s = i % 2 ? 1 : -1, f = 0.55 + r() * 0.35, L = needle * (0.75 + r() * 0.45) * (t > 0.92 ? 0.75 : 1), lift = (r() - 0.45) * 0.9, e = [p[0] + (d[0] * f + n[0] * s * (1 - f * 0.45)) * L, p[1] + (d[1] * f + n[1] * s * (1 - f * 0.45)) * L, p[2] + lift * L], w = 0.0017 + r() * 0.0011, q = [d[0] * w, d[1] * w, 0], k = r(), base = dark.map((v, j) => lerp(v, mid[j], k * 0.7)), top = mid.map((v, j) => lerp(v, tip[j], k * 0.8 * (0.4 + t * 0.6))); const nn = [n[0] * s * 0.45, n[1] * s * 0.45 + 0.35, 0.8]; tri([p[0] - q[0], p[1] - q[1], p[2]], [p[0] + q[0], p[1] + q[1], p[2]], e, nn, base, top); }
      if (deep) for (let i = 1; i < 10; i++) { const t = i / 10.5, s = i % 2 ? 1 : -1, a = 0.62 + r() * 0.2; twig(at(t), [d[0] * a + n[0] * s * 0.7, d[1] * a + n[1] * s * 0.7, (r() - 0.4) * 0.35], len * (0.46 - t * 0.2) * (0.8 + r() * 0.4), needle * 0.86, z0, false); }
    };
    for (const [o, d, len] of list) twig(o, d, len, 0.034, 0, true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i)); return g;
  };
  const firMat = () => kinds.get('firMat') ?? kinds.set('firMat', lit({ vertexColors: true, roughness: 0.72 })).get('firMat');
  /* Наборы: (g — { L, R, C }: левая, правая и общая части, F — { hw, hh, w } половина кадра на глубине Z и щель, o — настройки). */
  const FRONT = {
    fir(g, F) {
      const r = mulberry32(11), side = (s) => { const list = []; for (let q = 0; q < 2; q++) for (let i = 0; i < 6; i++) { const y = lerp(-1.1, 1.15, (i + q * 0.5) / 5.5) * F.hh, reach = F.hw * (q ? 1.0 - F.w * 0.8 : 1.3 - F.w * (0.9 + (i % 3) * 0.12)); list.push([[s * F.hw * (q ? 1.16 : 1.32), y + (r() - 0.5) * 0.05, q ? -0.1 : -0.02 + (i % 3) * 0.04], [-s, (r() - 0.5) * 0.6 - y * 0.6, 0], reach]); } const e = new THREE.Mesh(paws(list, s > 0 ? 5 : 9), firMat()); e.frustumCulled = false; return e; };
      g.L.add(side(-1)); g.R.add(side(1)); const c = new THREE.Mesh(paws([[[-0.42 * F.hw, F.hh * 1.3, 0], [0.35, -1, 0], F.hh * 0.62], [[0.3 * F.hw, F.hh * 1.32, 0.03], [-0.2, -1, 0], F.hh * 0.5], [[0.62 * F.hw, F.hh * 1.3, -0.03], [0.1, -1, 0], F.hh * 0.66], [[-0.55 * F.hw, -F.hh * 1.3, 0.02], [0.5, 1, 0], F.hh * 0.6], [[0.5 * F.hw, -F.hh * 1.3, 0], [-0.4, 1, 0], F.hh * 0.62]], 21), firMat()); c.frustumCulled = false; g.C.add(c);
      const ball = (p, rad, color) => { const e = new THREE.Mesh(new THREE.SphereGeometry(rad, 24, 16), lit({ color, roughness: 0.16, metalness: 0.35 })), cap = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.2, rad * 0.22, rad * 0.3, 10), lit({ color: '#c9a44c', roughness: 0.3, metalness: 0.7 })); cap.position.y = rad * 1.08; e.add(cap); e.position.set(...p); e.frustumCulled = cap.frustumCulled = false; return e; };
      g.R.add(ball([F.hw * (F.w + 0.13), F.hh * 0.42, 0.05], 0.036, '#b01522')); g.L.add(ball([-F.hw * (F.w + 0.2), -F.hh * 0.3, 0.04], 0.028, '#c08a2a'));
      const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc46a').multiplyScalar(5) }), bulb = new THREE.SphereGeometry(0.0055, 8, 6); for (const [s, x, y] of [[-1, 0.05, 0.62], [-1, 0.16, 0.1], [-1, 0.1, -0.62], [1, 0.07, 0.8], [1, 0.2, 0.02], [1, 0.05, -0.4], [1, 0.24, -0.75]]) { const e = new THREE.Mesh(bulb, glow); e.position.set(s * F.hw * (F.w + x), y * F.hh, 0.03); e.frustumCulled = false; (s < 0 ? g.L : g.R).add(e); }
    },
    curtain(g, F, o) {
      const m = cloth({ color: o.color ?? '#5d1a20', plaid: o.plaid === true ? ['#16382a', '#c9a050'] : o.plaid ?? null }); for (const s of [-1, 1]) (s < 0 ? g.L : g.R).add(sheet(m, { x0: s * F.hw * F.w, x1: s * F.hw * 1.7, y0: -F.hh * 1.35, y1: F.hh * 1.35, nx: 72, ny: 12, deep: 0.045, z: (u, v) => 0.035 * Math.sin(u * 37 + v * 1.4 * s) * (0.55 + 0.45 * Math.sin(u * 9 + 1)) + 0.012 * Math.sin(u * 83 + v * 3) - (u < 0.02 ? 0.02 : 0), dx: (u, v) => s * (0.03 * Math.sin(v * 3.1 + s) * (1 - u) + 0.05 * v * v * (1 - u)) }));
    },
    coats(g, F, o) {
      const c = o.colors ?? ['#3d4a66', '#a8804f', '#8c2b2b', '#5f6844'], M = [cloth({ color: c[0], rib: 0 }), cloth({ color: c[1] }), cloth({ color: c[2], plaid: ['#141414', '#141414'] }), cloth({ color: c[3], rib: 9 })], back = (s, m) => sheet(m, { x0: s * F.hw * (F.w + 0.06), x1: s * F.hw * 1.7, y0: -F.hh * 1.35, y1: F.hh * 1.35, nx: 64, ny: 20, deep: 0.075, z: (u, v) => 0.055 * Math.sin(u * 13 + v * 1.6 + s) + 0.018 * Math.sin(u * 29 - v * 3) - 0.07 * Math.exp(-((u / 0.05) ** 2)), dx: (u, v) => s * 0.06 * Math.sin(v * 3.4 + 1) * (1 - u) });
      g.L.add(back(-1, M[0]), sleeve(M[1], { x: -F.hw * (F.w + 0.26), top: F.hh * 1.4, end: -F.hh * 0.55, r: 0.085, lean: 0.06 }), sleeve(M[0], { x: -F.hw * (F.w + 0.02), top: F.hh * 1.4, end: F.hh * 0.05, r: 0.066, lean: -0.03, z: 0.02 })); g.R.add(back(1, M[3]), sleeve(M[2], { x: F.hw * (F.w + 0.2), top: F.hh * 1.4, end: -F.hh * 0.78, r: 0.088, lean: -0.05 }), sleeve(M[3], { x: F.hw * (F.w + 0.62), top: F.hh * 1.4, end: -F.hh * 0.3, r: 0.08, lean: 0.04 }));
    },
    /** Доска, стенка шкафа, корпус часов: side — 'left', 'right' или обе. */
    wood(g, F, o) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 512; const x = c.getContext('2d'), r = mulberry32(3); x.fillStyle = o.color ?? '#6b4025'; x.fillRect(0, 0, 128, 512); for (let i = 0; i < 150; i++) { x.strokeStyle = r() > 0.5 ? '#0003' : '#ffffff0c'; x.lineWidth = 0.6 + r() * 1.6; const X = r() * 128; x.beginPath(); x.moveTo(X, 0); x.bezierCurveTo(X + r() * 9 - 4, 170, X + r() * 9 - 4, 340, X + r() * 6 - 3, 512); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; const m = lit({ map: t, roughness: 0.42 }); for (const s of [-1, 1]) { if (o.side && o.side !== (s < 0 ? 'left' : 'right')) continue; const prof = (u) => u < 0.03 ? -0.06 + u * 2 : u < 0.1 ? 0.012 * Math.sin((u - 0.03) * 45) : u < 0.13 ? -0.012 : u < 0.2 ? 0.006 : 0; (s < 0 ? g.L : g.R).add(sheet(m, { x0: s * F.hw * F.w, x1: s * F.hw * 1.7, y0: -F.hh * 1.35, y1: F.hh * 1.35, nx: 90, ny: 1, z: prof, tile: 1.1 })); }
    },
    /** Спинка дивана, край стола: закрывает низ кадра. */
    sofa(g, F, o) {
      // валик сверху, под ним шов с кантом, ниже — стёганая спинка с пуговицами
      const m = cloth({ color: o.color ?? '#84543a' }), top = -F.hh * (o.top ?? 0.34), roll = 0.8, bx = (u) => u * 11, tuft = (u, v) => { const j = v < 0.34 ? 0 : 1, X = bx(u) + j * 0.5, d = Math.hypot((X - Math.round(X)) * 1.5, (v - (j ? 0.5 : 0.18)) * 5); return Math.exp(-d * d * 9); };
      g.C.add(sheet(m, { x0: -F.hw * 1.7, x1: F.hw * 1.7, y0: -F.hh * 1.5, y1: top, nx: 150, ny: 34, z: (u, v) => v > roll ? 0.05 * Math.sqrt(Math.max(0, 1 - ((v - roll) / (1 - roll) * 2 - 1) ** 2)) + 0.01 : 0.014 - 0.03 * tuft(u, v), dx: () => 0, shade: (u, v) => v > roll ? 0.5 + 0.6 * smooth((v - roll) / (1 - roll)) : (v > roll - 0.05 ? 0.3 : 0.62 * (1 - 0.55 * tuft(u, v)) * (0.75 + 0.25 * v)) }));
    },
  };
  // ---------- темнота внутри ----------
  const dark = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.scale(1, 0.5); const g = x.createRadialGradient(128, 128, 40, 128, 128, 150); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.6, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,.8)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false })); m.renderOrder = -5; m.frustumCulled = false; m.position.z = -0.12; return m; })();
  /* Передний план собирается заранее — пока место подсвечено или рядом, — и лежит готовым: в момент, когда прячешься, кадр не дёргается. */
  const ready = new Map(); let made = 0; const keyOf = (h) => JSON.stringify([h.front?.make ? h.id : h.front, h.width]), asp = () => view.size[0] / view.size[1];
  const toss = () => { for (const g of ready.values()) for (const q of [g.L, g.R, g.C]) { q.removeFromParent(); q.traverse((e) => { e.geometry?.dispose(); if (e.material && e.material !== firMat()) { e.material.map?.dispose(); e.material.dispose(); } }); } ready.clear(); };
  /** Нарисовать один раз в крошечный кадр: программы и буферы уже на видеокарте, когда понадобятся. */
  const warm1 = (g) => { const t = view.stage.like(); if (!t) return; const R = view.renderer, was = R.getRenderTarget(), vis = front.children.map((o) => o.visible), on = root.visible; for (const o of front.children) if (!o.isLight) o.visible = o === root; root.add(g.L, g.R, g.C, dark); root.position.copy(view.camera.position); root.quaternion.copy(view.camera.quaternion); R.setRenderTarget(t); R.render(front, view.camera); R.setRenderTarget(was); root.remove(g.L, g.R, g.C, dark); front.children.forEach((o, i) => { o.visible = vis[i]; }); root.visible = on; t.dispose(); };
  const make = (h) => {
    if (made !== asp()) { toss(); made = asp(); } const key = keyOf(h); if (ready.has(key)) return ready.get(key);
    const hh = Math.tan(view.fovBase * DEG / 2) * Z, F = { hh, hw: hh * made, w: clamp(h.width, 0.15, 0.95) }, o = typeof h.front === 'string' ? { k: h.front } : h.front ?? {}, g = { L: new THREE.Group(), R: new THREE.Group(), C: new THREE.Group(), F, asp: made, low: o.k === 'sofa' };
    if (o.url) { const t = new THREE.TextureLoader().load(o.url); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(F.hw * 2.5, F.hh * 2.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color().setScalar(o.light ?? 0.5) })); m.frustumCulled = false; g.C.add(m); } else if (typeof o.make === 'function') o.make(g, F, THREE); else if (o.k) { if (!FRONT[o.k]) throw new Error(`Передний план: нет «${o.k}», есть: ${Object.keys(FRONT).join(', ')}`); FRONT[o.k](g, F, o); }
    ready.set(key, g); if (S.now !== h) warm1(g); return g;
  };
  const free = () => { if (st.build) root.remove(st.build.L, st.build.R, st.build.C, dark); st.build = null; }, use = (h) => { free(); const g = make(h); root.add(g.L, g.R, g.C, dark); dark.scale.set(g.F.hw * 1.45, g.F.hh * 1.45, 1); st.build = g; };
  /** Собрать все сразу — под экраном загрузки. */
  V.warm = () => { for (const h of S.list) make(h); };
  let prepAt = 0; const prep = (now) => { if (S.now || Math.abs(now - prepAt) < 0.15) return; prepAt = now; const h = S.near ?? (S.lit !== null ? S.list.find((x) => S.lights(x) && (made !== asp() || !ready.has(keyOf(x)))) : null); if (h) make(h); };
  // ---------- свечение мест ----------
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.4, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const warm = new THREE.Color('#ffcf7a'), hMat = new THREE.SpriteMaterial({ map: halo, color: warm, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), rMat = new THREE.MeshBasicMaterial({ color: warm, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), ringG = new THREE.RingGeometry(0.34, 0.42, 40).rotateX(-Math.PI / 2), marks = new Map(); let glow = 0;
  const shine = (now, dt) => {
    glow = lerp(glow, S.lit !== null && !S.now ? 1 : 0, ease(dt, 0.18)); const on = glow > 0.01, p = 0.75 + 0.25 * Math.sin(now * 3.4); hMat.color.copy(warm).multiplyScalar(glow * p * 0.34); rMat.color.copy(warm).multiplyScalar(glow * p * 2.4);
    for (const h of S.list) { let m = marks.get(h); const want = on && (S.lit === null || S.lights(h)); if (!m && want) { const s = new THREE.Sprite(hMat), r = new THREE.Mesh(ringG, rMat), q = h.exit ?? h.at; s.scale.set(2.1, 2.7, 1); s.position.set(h.at[0], h.at[1] + 1, h.at[2]); r.position.set(q[0], q[1] + 0.02, q[2]); marks.set(h, m = { s, r }); s.renderOrder = r.renderOrder = 6; r.userData.shy = true; scene.add(s, r); } if (m) m.s.visible = m.r.visible = want; }
    for (const [h, m] of marks) if (!S.list.includes(h)) { m.s.removeFromParent(); m.r.removeFromParent(); marks.delete(h); }
    const c = S.lit !== null && !S.now ? S.closest() : null; if ((c?.h ?? null) !== st.mark) { st.mark = c?.h ?? null; hud.marker(c ? [c.h.at[0], c.h.at[1] + 1.5, c.h.at[2]] : null, c?.h.label ?? 'Hide', { id: 'hide' }); }
  };
  V.frame = (now, dt) => {
    shine(now, dt); prep(now); const h = S.now, going = S.phase === 'out'; if (h && h !== st.h) { st.h = h; use(h); hands.pose('hide'); audio.sfx('rustle', { pitch: 0.8 }); st.v = 5; } if (going && !st.left) { st.left = true; audio.sfx('rustle', { pitch: 1.15 }); hands.pose(null); st.v = -4; }
    st.k = lerp(st.k, h && !going ? 1 : 0, ease(dt, going || !h ? 0.07 : 0.085)); if (!h && st.h && st.k < 0.02) { st.h = null; st.left = false; st.k = 0; root.visible = false; view.roll = 0; free(); } if (!h && st.h && !st.left) { st.left = true; hands.pose(null); } root.visible = !!st.build; if (!st.build) return;
    if (st.build.asp !== asp()) use(st.h); const { L, R, C, F } = st.build, cam = view.camera, p = S.peek, open = 1 - st.k; st.v += (-st.kick * 60 - st.v * 6) * Math.min(dt, 0.04); st.kick += st.v * Math.min(dt, 0.04); const sw = Math.sin(now * 1.1) * 0.006 + st.kick * 0.05;
    root.position.copy(cam.position); root.quaternion.copy(cam.quaternion); root.scale.setScalar(Math.tan(cam.fov * DEG / 2) / Math.tan(view.fovBase * DEG / 2)); root.scale.z = 1; view.roll = -p * 3 * DEG * st.k;
    L.position.set(-F.hw * (open * 1.1 + Math.max(0, -p) * 0.75 - Math.max(0, p) * 0.1), 0, -Z); R.position.set(F.hw * (open * 1.1 + Math.max(0, p) * 0.75 - Math.max(0, -p) * 0.1), 0, -Z); C.position.set(-p * F.hw * 0.12, (st.build.low ? -1 : 0) * open * F.hh * 1.2 - Math.abs(p) * 0.01, -Z); C.scale.setScalar(1 + open * 0.8); L.rotation.z = sw; R.rotation.z = -sw; C.rotation.z = sw * 0.5; dark.position.z = -Z - 0.12; dark.material.opacity = st.k * 0.9;
  };
  V.kinds = Object.keys(FRONT); S.view = V; return V;
}
