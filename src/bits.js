/* src/bits.js — мелочь россыпью одним вызовом отрисовки: картошка, монеты, капли, розовая пена. Летит по параболе, падает на пол или прилавок, через life секунд тает. Физики кита не трогает. */
export function createBits({ g, geo, mat, n = 120, floor = () => 0, grav = 9 }) {
  const { THREE, view } = g, mesh = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), L = []; let next = 0, live = 0; mesh.frustumCulled = false; mesh.count = n; mesh.userData.shy = true; mesh.visible = false; view.scene.add(mesh);
  for (let i = 0; i < n; i++) { M.makeScale(0, 0, 0); mesh.setMatrixAt(i, M); L.push(null); }
  const X = { mesh, get live() { return live; } };
  /** at — откуда, v — скорость; k — размер; life — с; to — { at, sec } прилететь в точку и пропасть; stop — лежать, не тая. */
  X.add = (at, v, { k = 1, life = 3, rest = true, color = null, to = null, done = null } = {}) => { const i = next; next = (next + 1) % n; L[i] = { p: [...at], a: [...at], v: [...v], r: [g.rng() * 6, g.rng() * 6, g.rng() * 6], w: [(g.rng() - 0.5) * 16, (g.rng() - 0.5) * 16, (g.rng() - 0.5) * 16], k, t: 0, life, rest, to, done, down: false }; if (color) { mesh.setColorAt(i, new THREE.Color(color)); mesh.instanceColor.needsUpdate = true; } mesh.visible = true; return L[i]; };
  X.spray = (at, v, count, spread = 1, o = {}) => { for (let i = 0; i < count; i++) X.add(at.map((x) => x + (g.rng() - 0.5) * 0.12), v.map((x) => x + (g.rng() - 0.5) * 2 * spread), { ...o, k: (o.k ?? 1) * (0.75 + g.rng() * 0.5), ...(o.colors && { color: o.colors[Math.floor(g.rng() * o.colors.length)] }) }); };
  X.clear = () => { for (let i = 0; i < n; i++) if (L[i]) L[i].t = 99; };
  X.frame = (dt) => {
    if (!mesh.visible) return; live = 0; for (let i = 0; i < n; i++) {
      const o = L[i]; if (!o) continue; o.t += dt; if (o.to) { const k = Math.min(1, o.t / o.to.sec), q = typeof o.to.at === 'function' ? o.to.at() : o.to.at; o.p = o.a.map((v, j) => v + (q[j] - v) * k + (j === 1 ? Math.sin(k * Math.PI) * (o.to.up ?? 0.5) : 0)); if (k >= 1) { o.done?.(); L[i] = null; M.makeScale(0, 0, 0); mesh.setMatrixAt(i, M); continue; } }
      else if (!o.down) { o.v[1] -= grav * dt; o.p = o.p.map((v, j) => v + o.v[j] * dt); const y = floor(o.p); if (o.p[1] < y + 0.008 && o.v[1] < 0) { o.p[1] = y + 0.008; if (o.v[1] < -1.6 && o.rest) { o.v[1] *= -0.28; o.v[0] *= 0.5; o.v[2] *= 0.5; } else { o.down = true; o.r[0] = o.flat ?? 0; o.r[2] = 0; } } }
      if (o.t > o.life) { L[i] = null; M.makeScale(0, 0, 0); mesh.setMatrixAt(i, M); continue; } live++; if (!o.down) for (let j = 0; j < 3; j++) o.r[j] += o.w[j] * dt; const s = o.k * Math.min(1, (o.life - o.t) * 3); M.compose(V.set(...o.p), Q.setFromEuler(E.set(...o.r)), S.setScalar(s)); mesh.setMatrixAt(i, M);
    } mesh.instanceMatrix.needsUpdate = true; if (!live) mesh.visible = false;
  };
  return X;
}
