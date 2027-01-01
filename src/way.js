/* src/way.js — «куда теперь»: одна метка на экране. Ведёт по проходимому пути: сначала к углу, потом к цели. Стрелка не заходит на кнопки справа внизу: тап по кнопке попадал в неё. Цель в кадре — булавка над ней; за кадром — стрелка у того края, куда повернуть, и метры дороги.
   Стоишь на месте 2,5 с — от ног до цели загораются светящиеся следы; в уроке и пока герой идёт сам (go.js) они видны сразу. Тревога — метка сама переходит на укрытие.
   Сама цель светится, место, куда нести, обведено кольцом. Что показывать, решает steps.js. */
import { clamp } from '../kit/math.js';
import { createPath } from './path.js';

const STILL = 2.5, STEPS = 26, GAP = 0.42;      // стоит столько секунд — следы

export function createWay({ g }) {
  const { THREE, view, player: P } = g, ru = g.lang === 'ru', L = { to: null, ring: null, glow: [] };
  let half = 0, pushed = 0; const e = Object.assign(document.createElement('div'), { className: 'way', innerHTML: '<i><svg viewBox="0 0 40 40"><path d="M9 6 31 20 9 34l5-14Z"/></svg></i><b></b>' }); g.hud.root.append(e); const b = e.lastChild; let txt = '', on = false, x = 0, y = 0;
  { const m0 = g.hud.marker; g.hud.marker = (pos, label, o = {}) => (o.id === 'tutor' || o.id === 'hide' ? undefined : m0(pos, label, o)); }      // метку учебной руки заменяет эта: две на одной цели путают

  // ---------- свечение вещи: точки одним вызовом; кольцо места — вторым ----------
  const N = 10, c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), q = c.getContext('2d'); { const r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,248,225,.9)'); r.addColorStop(0.18, 'rgba(255,205,110,.5)'); r.addColorStop(0.5, 'rgba(255,180,70,.14)'); r.addColorStop(1, 'rgba(255,170,60,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); q.globalCompositeOperation = 'lighter'; for (const [w, h] of [[128, 3], [3, 128]]) { const s = q.createRadialGradient(64, 64, 0, 64, 64, 60); s.addColorStop(0, 'rgba(255,250,230,.9)'); s.addColorStop(1, 'rgba(255,210,140,0)'); q.fillStyle = s; q.fillRect(64 - w / 2, 64 - h / 2, w, h); } }
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffdf8a', fog: false }), dots = new THREE.Points(geo, mat); dots.frustumCulled = false; dots.renderOrder = 6; dots.visible = false; view.scene.add(dots);
  const rm = new THREE.MeshBasicMaterial({ color: '#ffd45c', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), rm); ring.renderOrder = 6; ring.visible = false; view.scene.add(ring);

  /** to — точка или null; ring — { at, r, up } контур места; glow — точки вещей. */
  L.set = (to, { ring: r = null, glow = [] } = {}) => { L.to = to; L.ring = r; L.glow = glow; };
  let cards = null; const under = () => { cards ??= g.hud.root.querySelector('.deeds'); return cards?.offsetHeight ? Math.min(cards.offsetTop + cards.offsetHeight + 52, view.size[1] - 60) : 0; };      // слева стоят карточки дел: стрелка — под ними
  L.word = null;      // своя подпись у светящегося укрытия: «Спрячься и смотри»
  L.close = false;      // цель под рукой (near.js): у стрелки не метры, а «Здесь»
  L.side = 0; L.walk = null; L.path = []; L.long = 0;
  // ---------- дорога ----------
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), lvl = () => 0, road = createPath({ g }); let planAt = 0, goalKey = '', still = 0, lastPos = null, walk = 0;
  /** Дорога до точки: [углы…, цель]. */
  L.route = (to) => {
    return road.to(to);
  }; L.road = road;
  function plan(to) { L.path = L.walk ?? L.route(to); while (!L.walk && L.path.length > 1 && flat(L.path[0], P.pos) < 0.7) L.path.shift(); let a = P.pos; L.long = 0; for (const q of L.path) { L.long += flat(a, q); a = q; } L.long += flat(a, to); L.spot = spot(to); }
  /** Куда ставить метку: угол дороги, до которого идти прямо; он под ногами — чуть дальше по дороге, пока видно. Сквозь стену не показывает никогда. */
  const sees = (q) => g.world.ray(g.W.eye(), [q[0], q[1] + 1, q[2]], { onlyStatic: true }).clear;
  function spot(to) {
    const l = L.path; if (l.length < 2) return sees([to[0], to[1] - 1, to[2]]) || flat(to, P.pos) < 1.5 ? null : l[0] ?? null; let best = l[0], a = l[0], left = 2.4 - flat(l[0], P.pos); if (left < 0.8) return best;
    for (let i = 1; i < l.length && left > 0; i++) { const q = l[i], d = flat(a, q); if (Math.abs(q[1] - a[1]) > 0.5) break; for (let s = 0.3; s < d + 0.3 && left > 0; s += 0.3, left -= 0.3) { const k = Math.min(1, s / d), m = [a[0] + (q[0] - a[0]) * k, a[1], a[2] + (q[2] - a[2]) * k]; if (!sees(m)) return best; best = m; } a = q; }
    return best;
  }
  /** Куда идти прямо сейчас: ближайший угол дороги или сама цель. */
  L.next = () => (L.to || L.alarm ? (L.path.length > 1 ? L.path[0] : L.goal) : null);
  const hoof = (() => { const s = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), q2 = s.getContext('2d'); q2.fillStyle = '#fff'; q2.beginPath(); q2.ellipse(32, 20, 11, 15, 0, 0, 7); q2.fill(); q2.beginPath(); q2.ellipse(32, 50, 8, 9, 0, 0, 7); q2.fill(); const geo2 = new THREE.PlaneGeometry(0.17, 0.2); geo2.rotateX(-Math.PI / 2); const m = new THREE.InstancedMesh(geo2, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(s), color: '#ffd45c', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3 }), STEPS); m.frustumCulled = false; m.renderOrder = 6; m.visible = false; view.scene.add(m); return m; })(), M4 = new THREE.Matrix4();
  function trail(dt, now, on) {
    if (!lastPos || flat(lastPos, P.pos) > 0.35) { if (lastPos) walk = now; lastPos = [...P.pos]; still = now; } L.lost = on && (now - still > STILL || !!L.walk || !!g.tutor?.active); if (L.lost) L.trailTo = now + 3; const want = on && (L.lost || now < (L.trailTo ?? 0)) ? 0.55 + 0.25 * Math.sin(now * 4) : 0, m = hoof.material; m.opacity += (want - m.opacity) * Math.min(1, dt * 6); hoof.visible = m.opacity > 0.02; if (!hoof.visible) return;
    let a = P.pos, n = 0, left = 0.5; for (const q of [...L.path]) { const d = flat(a, q), yaw = Math.atan2(-(q[0] - a[0]), -(q[2] - a[2])); if (!road.area && Math.abs(q[1] - lvl(P.pos[1])) > 1) break; for (; left < d && n < STEPS; left += GAP) { const k = left / d, s = n % 2 ? 0.1 : -0.1; M4.makeRotationY(yaw); M4.setPosition(a[0] + (q[0] - a[0]) * k + Math.cos(yaw) * s, road.area ? a[1] + (q[1] - a[1]) * k + 0.07 : lvl(P.pos[1]) + 0.03, a[2] + (q[2] - a[2]) * k - Math.sin(yaw) * s); hoof.setMatrixAt(n++, M4); } left -= d; a = q; }
    for (let i = n; i < STEPS; i++) { M4.makeScale(0, 0, 0); hoof.setMatrixAt(i, M4); } hoof.instanceMatrix.needsUpdate = true;
  }
  L.frame = (dt, now, hide) => {
    const H = g.hides, c = H.lit !== null && !H.now && !g.hud.opened ? [L.refuge?.() ?? H.closest()?.h].filter(Boolean).map((h) => ({ h }))[0] ?? null : null; L.hide = c?.h ?? null; L.alarm = !!c; const goal = c ? [(c.h.exit ?? c.h.at)[0], (c.h.exit ?? c.h.at)[1] + 0.9, (c.h.exit ?? c.h.at)[2]] : hide ? null : L.to; L.goal = goal; if (c) L.to = null;
    if (goal) { const k = goal.map((v) => v.toFixed(1)).join(); if (now > planAt || k !== goalKey) { planAt = now + 0.3; goalKey = k; plan(goal); } } else L.path = [];
    const far = goal && !(L.close && !c) && flat(goal, P.pos) > 1.5; trail(dt, now, !!far && !L.mute); const corner = far ? L.spot : null, p = !goal ? null : corner ? [corner[0], corner[1] + 0.8, corner[2]] : goal, beat = 0.5 + 0.5 * Math.sin(now * 4.2); dots.visible = !hide && L.glow.length > 0; ring.visible = !hide && !!L.ring;
    if (dots.visible) { const cam = view.camera.position; for (let i = 0; i < N; i++) { const a = L.glow[i]; if (a) { const v = [cam.x - a[0], cam.y - a[1], cam.z - a[2]], D = Math.hypot(...v) || 1, k = Math.min(0.3, D * 0.3) / D; pos.set([a[0] + v[0] * k, a[1] + v[1] * k, a[2] + v[2] * k], i * 3); } else pos.set([0, -99, 0], i * 3); } geo.attributes.position.needsUpdate = true; mat.size = 0.62 + beat * 0.5; { const a = L.glow[0], d = Math.hypot(a[0] - cam.x, a[2] - cam.z); mat.opacity = (0.45 + beat * 0.45) * Math.min(1, Math.max(0.3, (d - 1) / 3)); } }
    if (ring.visible) { const R = L.ring; ring.position.set(...R.at); if (R.up) ring.rotation.set(-Math.PI / 2, 0, 0); else ring.lookAt(view.camera.position); ring.scale.setScalar(R.r * (1 + beat * 0.07)); rm.opacity = 0.35 + beat * 0.5; }
    if (!p) { if (on) { on = false; e.classList.remove('on'); } L.side = 0; L.at = null; return; }
    const [X, Y] = view.size, s = view.toScreen([p[0], p[1] + 0.25, p[2]]), v = [p[0] - P.pos[0], p[2] - P.pos[2]], right = v[0] * Math.cos(P.yaw) - v[1] * Math.sin(P.yaw) > 0, R = X - 168, inside = s.front && s.x > 44 && s.x < R && s.y > 78 && s.y < Y - 24, side = inside ? 0 : s.front && s.x > 44 && s.x < R ? (s.y >= Y - 24 ? 2 : -2) : right ? 1 : -1;      // правее R — мешок и кнопки: метка под ними открывала бы мешок, поэтому там стрелка
    L.side = side;
    const tx = side === 0 ? s.x : side === 2 ? Math.min(s.x, X - 216) : side === -2 ? s.x : side > 0 ? X - 168 : 60, ty = side === 0 ? s.y : side === 2 ? Y - 96 : side === -2 ? 96 : Math.max(Y * 0.42, side < 0 ? under() : 0), low = (side === 0 || side === -2) && tx < 300 ? Math.max(ty, under()) : (side === 0 || side === -2) && g.hook?.say?.q.now ? Math.max(ty, 146) : ty, k = on ? 1 - Math.exp(-dt * (side ? 14 : 40)) : 1; x += (tx - x) * k; y += (low - y) * k;      // и булавка в кадре не ложится на карточку дела и на строку под шкалой
   
    if (!on) { on = true; e.classList.add('on'); } e.classList.toggle('off', side !== 0); e.style.setProperty('--a', { 0: 90, 1: 0, '-1': 180, 2: 90, '-2': -90 }[side] + 'deg'); e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const D = L.long, m = ru ? D.toFixed(0) + ' м' : D.toFixed(0) + ' m', go = !g.hook?.go || g.hook.go.used || g.hook.go.on ? '' : ru ? 'Идти · ' : 'Go · ', late = !!c && !L.word && L.safe?.(c.h) === false, t = c ? (late ? (ru ? 'Прочь отсюда' : 'Get out') : L.word ?? c.h.label) + (D > 1.5 ? ' · ' + m : '') : D < 1.5 && !side ? '' : L.close && side ? (ru ? 'Здесь' : 'Here') : go + m; if (late !== L.late) e.classList.toggle('late', L.late = late); const tap = D > 1.5 || !!side; L.at = tap ? [(x / X).toFixed(3), ((y - (side ? 0 : 26)) / Y).toFixed(3)] : null; if (tap !== L.tap) e.classList.toggle('tap', L.tap = tap); if (t !== txt) { b.textContent = txt = t; half = b.offsetWidth / 2; }
    const push = half ? Math.max(0, 8 + half - x) - Math.max(0, x + half + 8 - X) : 0; if (Math.abs(push - pushed) > 0.5) { pushed = push; b.style.translate = push.toFixed(0) + 'px 0'; }      // длинная подпись не вылезает за край
  };
  return L;
}
