/* kit/shots.js — снимки комнат для отражений. Шесть граней и размытие разложены по кадрам: за кадр — кусок не дороже четверти обычного кадра, поэтому рывка нет, а прежнее отражение стоит, пока новое не готово.
   Снимается то, что видно из точки комнаты: стены и вещи с той подробностью, какую различит грань в 128–256 точек. Людей, рук, частиц и мелочи на снимке нет. */
import { THREE } from './three.js';
import { LIGHT } from './light.js';
import { unit } from './thrift.js';

export const SHOT = { CALLS: 12, TRIS: 16000, PART: 0.25, TINY: 2, WALL: 1.2, BLACK: 8 };      // вызовов и треугольников за кадр — не меньше этого; какую долю обычного кадра можно добавить; вещь меньше стольких точек грани не снимаем; на сколько точек может ошибиться стена; под чёрным экраном — во столько раз больше
const SIDES = [[0, 1, [0, 1, 0]], [1, 1, [0, 0, -1]], [2, 1, [0, 1, 0]], [0, -1, [0, 1, 0]], [1, -1, [0, 0, 1]], [2, -1, [0, 1, 0]]];      // ось, знак, верх — порядок граней PMREMGenerator
/** view — { renderer, scene, light }; stand(at, px, P, fn) — поставить сцену так, как она видна из точки; roots() — группы, чьи дети прячутся по одному; skip(o) — чего на снимке не бывает. */
export function createShots({ renderer, scene, light, stand, roots, skip = () => false }) {
  const S = { queue: [], job: null, calls: 0, tris: 0, done: 0 }, cam = new THREE.PerspectiveCamera(90, 1, 0.05, 200), M = new THREE.Matrix4(), B = new THREE.Sphere(), V = new THREE.Vector3(), info = renderer.info.render, view = new THREE.Vector4(); let spare = null;
  const skinned = new WeakMap(), alive = (o) => { let v = skinned.get(o); if (v === undefined) { v = false; o.traverse((e) => { if (e.isSkinnedMesh) v = true; }); skinned.set(o, v); } return v; };
  const lit = new WeakMap(), hasLight = (o) => { let v = lit.get(o); if (v === undefined) { v = false; o.traverse((e) => { if (e.isLight) v = true; }); lit.set(o, v); } return v; };      // спрятать лампу нельзя: у всех материалов сменится программа
  /** Что и чем рисовать: { e, t — прозрачное, o — очередь, n — вызовов, list: [x, y, z, r, tris, from, count, id] × кусок }. */
  const look = (at, size) => {
    const out = [], px = size / 2, add = (e, list, n = 1) => { if (!list.length) return; const m = [e.material].flat()[0] ?? {}; out.push({ e, t: !!m.transparent, o: e.renderOrder, n, list }); };
    const mesh = (e, unit, list) => { const g = e.geometry; if (!e.layers.test(cam.layers) || !g?.attributes?.position) return 0; if (!g.boundingSphere) g.computeBoundingSphere(); B.copy(g.boundingSphere).applyMatrix4(e.matrixWorld); if (unit !== e && !e.isInstancedMesh && B.radius * 2 * px < SHOT.TINY * V.set(...at).distanceTo(B.center)) return 0; const c = Math.min(g.drawRange.count, g.index?.count ?? g.attributes.position.count) / 3; list.push(B.center.x, B.center.y, B.center.z, e.frustumCulled && !e.isInstancedMesh ? B.radius : 1e6, c * (e.isInstancedMesh ? e.count : 1), 0, 0, 0); return 1; };
    const unit = (e, top) => {
      if (!e.visible || e.isLight || skip(e) || top && !e.isMesh && alive(e) || e.isSkinnedMesh) return; const list = [];
      if (e.isBatchedMesh) {
        const box = e.userData.boxes, G = e._geometryInfo; if (box) V.set(...at).applyMatrix4(M.copy(e.matrixWorld).invert()); for (let i = 0; i < e._instanceInfo.length; i++) { const q = e._instanceInfo[i]; if (!q.visible || !q.active) continue; const g = G[q.geometryIndex]; let from = g.start, n = g.count;
          if (box) { const k = px / Math.max(0.1, box[i].distanceToPoint(V)); if (g.far) for (const f of g.far) if (f.err * k < SHOT.WALL) { from = f.from; n = f.n; } box[i].getBoundingSphere(B).applyMatrix4(e.matrixWorld); } else { e.getMatrixAt(i, M); e.getBoundingSphereAt(q.geometryIndex, B).applyMatrix4(M); if (B.radius * 2 * px < SHOT.TINY * V.set(...at).distanceTo(B.center)) continue; }
          if (n) list.push(B.center.x, B.center.y, B.center.z, B.radius, n / 3, from, n, i); }
        return add(e, list);
      }
      let n = 0; if (e.isMesh || e.isSprite || e.isPoints || e.isLine) { if (e.isMesh) n += mesh(e, e, list); else return; } else e.traverseVisible((c) => { if (c.isMesh && !c.isSkinnedMesh) n += mesh(c, e, list); }); add(e, list, n);
    };
    const walk = (box, top) => { for (const e of box.children) { if (e.isLight) continue; if (all.has(e) || hasLight(e)) { if (e.visible && !skip(e)) walk(e, false); } else unit(e, top); } }, all = new Set(roots()); walk(scene, true); return out;
  };
  /** Грань: что в неё попадает, в том порядке, в каком рисовал бы three.js. */
  const faceOf = (items, at, [axis, sign]) => {
    const [u, v] = [0, 1, 2].filter((k) => k !== axis), out = []; for (const it of items) { const L = it.list, sel = []; let near = 1e9, tris = 0; for (let i = 0; i < L.length; i += 8) { const r = L[i + 3] * 1.42, d = (L[i + axis] - at[axis]) * sign; if (d + r < 0 || Math.abs(L[i + u] - at[u]) > d + r || Math.abs(L[i + v] - at[v]) > d + r) continue; const D = Math.hypot(L[i] - at[0], L[i + 1] - at[1], L[i + 2] - at[2]) - L[i + 3]; sel.push(i); near = Math.min(near, D); tris += L[i + 4]; } if (!sel.length) continue; if (it.t && it.e.isBatchedMesh && sel.length > 1) { const far = (i) => Math.hypot(L[i] - at[0], L[i + 1] - at[1], L[i + 2] - at[2]); sel.sort((a, b) => far(b) - far(a)); } out.push({ it, sel, near, tris }); }
    return out.sort((a, b) => a.it.t - b.it.t || a.it.o - b.it.o || (a.it.t ? b.near - a.near : a.near - b.near));
  };
  /** Пачке — рисовать только эти куски: список читает её onBeforeRender (batch.js, shade.js). */
  const take = (it, sel) => { const L = it.list, n = sel.length, q = { from: new Int32Array(n), n: new Int32Array(n), id: new Int32Array(n) }; sel.forEach((i, k) => { q.from[k] = L[i + 5]; q.n[k] = L[i + 6]; q.id[k] = L[i + 7]; }); return q; };
  /** Отрезать от грани кусок по бюджету. */
  const slice = (face, calls, tris) => {
    const out = []; let n = 0, t = 0; while (face.length) { const f = face[0]; if (n && (n + f.it.n > calls || t + f.tris > tris && !f.it.e.isBatchedMesh)) break; let sel = f.sel; if (f.it.e.isBatchedMesh && t + f.tris > tris) { let k = 0, s = 0; while (k < sel.length && (t + s + f.it.list[sel[k] + 4] <= tris || !n && !k)) s += f.it.list[sel[k++] + 4]; if (!k) break; f.sel = sel.slice(k); f.tris -= s; sel = sel.slice(0, k); t += s; out.push([f.it, sel]); n++; if (f.sel.length) break; face.shift(); continue; } n += f.it.n; t += f.tris; out.push([f.it, sel]); face.shift(); } return out;
  };
  /** Нарисовать кусок грани: на мгновение в сцене остаётся только он. */
  const draw = (job, parts) => {
    const was = [], all = new Set(roots()), hide = (box) => { for (const e of box.children) { if (e.isLight) continue; was.push(e, e.visible); if (all.has(e)) { hide(e); e.visible = true; } else if (hasLight(e)) { if (e.visible) hide(e); } else e.visible = false; } }; hide(scene); for (const [it, sel] of parts) { it.e.visible = true; if (it.e.isBatchedMesh) it.e.userData.take = take(it, sel); }
    const rt = renderer.getRenderTarget(), { toneMapping, autoClear } = renderer, sh = renderer.shadowMap.needsUpdate, bg = scene.background, auto = scene.matrixWorldAutoUpdate, sun = light.sun.shadow, k = sun.intensity; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; if (bg?.isColor) scene.background = null; renderer.shadowMap.needsUpdate = !sun.map; scene.matrixWorldAutoUpdate = !!job.fresh; sun.intensity = 0; const dark = [light.U.tCol, light.U.tBnc].map((u) => [u, u.value.clone()]), cols = job.far.map((m) => m.color.clone()); for (const [u] of dark) u.value.setScalar(0); for (const m of job.far) m.color.multiplyScalar(LIGHT.FAR);      // фонарик идёт за игроком, а снимок живёт долго
    renderer.setRenderTarget(job.rt); try { renderer.render(scene, cam); } finally { job.far.forEach((m, i) => m.color.copy(cols[i])); for (const [u, v] of dark) u.value.copy(v); sun.intensity = k; scene.matrixWorldAutoUpdate = auto; renderer.shadowMap.needsUpdate = sh; scene.background = bg; Object.assign(renderer, { toneMapping, autoClear }); renderer.setRenderTarget(rt); for (const [it] of parts) it.e.userData.take = null; for (let i = 0; i < was.length; i += 2) was[i].visible = was[i + 1]; }
  };
  /** Снимок по шагам: step(calls, tris) — true, когда готов. */
  const begin = (room, P, fresh = false) => {
    const pm = light.pm(), size = light.shotSize(); pm._setSize(size); let rt = spare; spare = null; if (!rt) { rt = pm._allocateTargets(); rt.depthBuffer = true; } const job = { room, P, rt, face: -1, left: [], blur: 0, far: [...P.far], fresh }, col = new THREE.Color(), bg = scene.background; if (bg?.isColor) col.copy(bg); else renderer.getClearColor(col);
    const box = (x, y, w, h) => { rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h); }; let items = null; cam.layers.set(0);
    job.step = (calls, tris) => {
      if (!items) { items = stand(room.at, size / 2, P, () => look(room.at, size)); const old = renderer.getRenderTarget(), c0 = renderer.getClearColor(new THREE.Color()), a0 = renderer.getClearAlpha(); box(0, 0, rt.width, rt.height); renderer.setRenderTarget(rt); renderer.setClearColor(col, 1); renderer.clear(); renderer.setRenderTarget(old); renderer.setClearColor(c0, a0); if (!fresh) return false; }
      while (job.face < 6) {
        if (!job.left.length) { if (++job.face > 5) break; job.left = faceOf(items, room.at, SIDES[job.face]); } if (!job.left.length) continue; const [axis, sign, up] = SIDES[job.face], parts = slice(job.left, calls, tris).filter(([it]) => it.e.parent); if (!parts.length) continue;
        cam.up.set(...up); cam.position.set(...room.at); cam.lookAt(...room.at.map((v, k) => v + (k === axis ? sign : 0))); cam.updateMatrixWorld(); box(job.face % 3 * size, job.face > 2 ? size : 0, size, size); const c0 = info.calls, t0 = info.triangles; draw(job, parts); calls -= info.calls - c0; tris -= info.triangles - t0; if (calls < 4 || tris < 1500) return false;
      }
      const old = renderer.getRenderTarget(), { autoClear } = renderer, sh = renderer.shadowMap.needsUpdate; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; const many = calls > 40; do { job.blur++; pm._applyGGXFilter(rt, job.blur - 1, job.blur); } while (many && job.blur < pm._lodMeshes.length - 1); renderer.autoClear = autoClear; renderer.shadowMap.needsUpdate = sh; rt.scissorTest = false; box(0, 0, rt.width, rt.height); renderer.setRenderTarget(old); return job.blur >= pm._lodMeshes.length - 1;
    };
    return job;
  };
  const keep = (rt) => { if (!rt) return; if (spare || rt.width !== 3 * Math.max(light.shotSize(), 112)) rt.dispose(); else spare = rt; };
  /** Переснять комнату по ходу игры. → Promise: снимок готов. */
  S.ask = (room, P) => { let q = S.queue.find((x) => x.room === room); if (!q) { q = { room, P }; q.done = new Promise((ok) => { q.ok = ok; }); S.queue.push(q); } room.dirty = false; return q.done; };
  /** Сразу, под экраном загрузки. twice — в два прохода: во втором металл видит уже освещённую комнату. */
  S.now = (rooms, P, twice = false) => { for (let k = 0; k < (twice ? 2 : 1); k++) { const all = rooms.map((r) => { const j = begin(r, P, true); while (!j.step(1e9, 1e9)); return [r, j.rt]; }); for (const [r, rt] of all) keep(light.accept(r, rt)); } if (spare) { spare.dispose(); spare = null; } };
  /** Раз в кадр, до самого кадра. calls, tris — сколько стоил обычный кадр; black — экран чёрный, рывка не видно. */
  S.step = (calls, tris, black = false) => {
    S.calls = S.tris = 0; if (!S.job && !S.queue.length) return false; if (!S.job) { const near = S.queue.findIndex((q) => q.room === light.here), q = S.queue.splice(Math.max(0, near), 1)[0]; if (q.room.pl.rooms.get(q.room.id) !== q.room) { q.ok(false); return true; } S.job = Object.assign(begin(q.room, q.P), { ok: q.ok }); }
    const c0 = info.calls, t0 = info.triangles, k = black ? SHOT.BLACK : 1, j = S.job; if (j.step(Math.max(SHOT.CALLS, calls * SHOT.PART) * k, Math.max(SHOT.TRIS, tris * SHOT.PART) * k)) { S.job = null; S.done++; if (j.room.pl.rooms.get(j.room.id) === j.room) keep(light.accept(j.room, j.rt)); else keep(j.rt); j.ok(true); } S.calls = info.calls - c0; S.tris = info.triangles - t0; return true;
  };
  return S;
}
/** Пачка рисует только то, что взял снимок. Зовут onBeforeRender пачек. ids — вещи стоят по своим местам из таблицы, у стен таблица не нужна. */
export function takeOnly(m, g, ids) {
  const q = m.userData.take; if (!q) return false; const k = unit(g.index), n = q.from.length; for (let i = 0; i < n; i++) { m._multiDrawStarts[i] = q.from[i] * k; m._multiDrawCounts[i] = q.n[i]; if (ids) m._indirectTexture.image.data[i] = q.id[i]; } m._multiDrawCount = n; if (ids) { m._indirectTexture.needsUpdate = true; m._visibilityChanged = true; } return true;
}
