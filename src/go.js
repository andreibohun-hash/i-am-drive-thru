/* src/go.js — «иди сам»: тап по метке, стрелке у края, карточке дела или далёкой светящейся вещи — герой сам идёт по проходимому пути, доворачивает взгляд и встаёт лицом к цели.
   Палец на экране (стик или поворот) и клавиша шага отменяют сразу. Дорогу считает way.js. Ещё здесь: идёшь стиком к цели и не крутишь камеру — взгляд мягко подруливает по пути. */
import { clamp, ease, angDiff } from '../kit/math.js';

export const GO = {
  NEAR: 1.3, HIDE: 0.75,      // м: где встать у вещи; у входа в укрытие
  PACE: 0.75,                 // доля стика: шаг, а не бег — тише; в тревогу бежит
  TOES: 0.66, SLOW: 40,       // доля стика на цыпочках (рядом спят; круг тишины — 0,72, src/ch3.js); с: и столько на дорогу
  TURN: 0.2, RATE: 3.6,       // с и рад/с: как плавно и как быстро поворачивает взгляд
  STUCK: 0.7, MAX: 25,        // с без движения — новый путь, во второй раз (на улице — в четвёртый: там тесно от надувных) — стоп; дольше не идёт
  TAPS: 2, MOVED: 0.3, FREE: 1.2,        // столько тапов по метке подряд не сдвинули героя на столько метров за столько секунд — «I’m stuck» сам и дальше к цели
  HELP: 0.8, CONE: 0.9, QUIET: 0.5,      // подруливание: за сколько секунд, в каком секторе (рад), сколько ждать после поворота пальцем
};
/** Стик, который ведёт из pos в точку to, куда бы ни смотрел: [вбок, вперёд]. */
export function stickTo(pos, yaw, to, k = 1) { const x = to[0] - pos[0], z = to[2] - pos[2], l = Math.hypot(x, z); if (l < 1e-3) return [0, 0]; const s = Math.sin(yaw), c = Math.cos(yaw); return [(x * c - z * s) / l * k, (-x * s - z * c) / l * k]; }
export const yawTo = (pos, to) => Math.atan2(-(to[0] - pos[0]), -(to[2] - pos[2]));

export function createGo({ g, way, busy = () => false }) {
  const P = g.player, G = { on: false, tapped: false, used: !!g.save.data.goUsed, hush: () => false }, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]); let A = null, after = null, lookAt = -9, last = P.yaw;
  const level = () => Math.abs(P.pos[1]) < 0.35;
  const stop = (why) => { if (!A) return; A = null; G.on = false; way.walk = null; P.move = [0, 0]; g.emit('go.end', { why }); };
  G.stop = () => stop('stop');      // G.look — цель под рукой: не идти, а повернуть взгляд (near.js)
  // G.edge(дорога, цель) → опасное место впереди или null (edge.js): там встаёт и отдаёт стик игроку
  G.edge = () => null;
  // G.hush — «рядом спят»: идёт на цыпочках (глава 3 подставляет своё)
  /** to — точка или функция (цель может переехать); near — где встать; done — позвать, дойдя; run — бегом; keep — не бросать в тревогу; sure — не бросать, даже пока идёт чья-то реакция (hunt.js: нырок). */
  G.to = (to, { near = GO.NEAR, done = null, run = false, keep = false, sure = false } = {}) => {
    const f = typeof to === 'function' ? to : () => to, p = f(); if (!p || !sure && busy() || P.hide || !P.enabled) return false;
    const path = way.route(p), edge = keep || sure || done || flat(p, P.pos) < near ? null : G.edge(path, p); if (edge) { if (!G.used) { G.used = true; g.save.patch({ goUsed: true }); } g.emit('go.edge', { edge, next: [...(path[0] ?? p)] }); return false; }
    knock(); A = { f, near, done, run, keep, sure, to: [...p], path, t: 0, best: Infinity, at: 0, tries: 0, face: 0 }; G.on = true; if (P.seat) P.seat = null; if (!G.used) { G.used = true; g.save.patch({ goUsed: true }); } g.emit('go.start', {}); return true;
  };
  /** Страховка: игрок жмёт «иди», а герой стоит. Считает начатые походы; дошёл, встал у края или занят сценой — не счёт. */
  const J = { from: null, n: 0, at: 0 }, knock = () => { if (!J.from || flat(J.from, P.pos) > GO.MOVED) { J.from = [...P.pos]; J.n = 0; } J.n++; J.at = g.now; };
  const jam = (now) => {
    if (J.n < GO.TAPS || now - J.at < GO.FREE) return; const p = way.goal; if (flat(J.from, P.pos) > GO.MOVED || P.hide || P.seat || P.held?.grab === 'drag' || !P.enabled || g.hud.opened || busy() || !way.alarm && (!p || flat(p, P.pos) < GO.NEAR + 0.35 && Math.abs(p[1] - P.pos[1]) < 2.4)) { J.n = 0; return; }
    J.n = 0; J.from = null; stop('jam'); if (!g.unstick?.()) return; G.freed = (G.freed ?? 0) + 1; g.emit('go.free', { at: [...P.pos] }); g.after(0.3, () => { if (!A) G.way(); });
  };
  /** К тому, на что показывает метка: к делу или, в тревогу, к укрытию. */
  G.room = () => null;      // своё расстояние до места: у камина — на шаг дальше (ch1.js)
  G.way = () => (way.alarm ? G.hide?.(way.hide ?? g.hides.closest()?.h) : G.look?.() || G.to(() => way.goal, { near: G.room(way.goal) ?? GO.NEAR })) || false;

  /** То же, но пальцем по самой метке: значит, про неё уже знает (lead.js). */
  G.tap = () => { if (!way.alarm) G.tapped = true; return G.way(); };

  // ---------- отмена: любой палец на мире, любая клавиша шага ----------
  let down = null; addEventListener('pointerdown', (e) => { down = null; after = null; if (e.target?.tagName !== 'CANVAS') { if (e.target?.closest?.('.way')) stop('touch'); return; } stop('touch'); down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; }, true);      // время — самого касания, а не обработчика: на занятом потоке он опаздывает, и тап казался долгим
  // метка в кадре пальцу не мешает: свайп поверх неё — это взгляд, короткий тап рядом с ней — «иди»
  addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || way.side || !way.at || e.timeStamp - d.t > 380 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return; const m = g.hud.root.querySelector('.way i').getBoundingClientRect(); if (Math.hypot(d.x - m.x - m.width / 2, d.y - m.y - m.height / 2) < 38) setTimeout(() => G.tap(), 0); }, true);
  addEventListener('keydown', (e) => { after = null; if (/^(Key[WASD]|Arrow)/.test(e.code)) stop('key'); }, true);
  // ---------- на что нажать ----------
  const tap = (sel, fn) => { let s = null; g.hud.root.addEventListener('pointerdown', (e) => { const el = e.target.closest?.(sel); s = el ? [e.clientX, e.clientY] : null; if (el) e.stopPropagation(); }, true); g.hud.root.addEventListener('pointerup', (e) => { if (s && Math.hypot(e.clientX - s[0], e.clientY - s[1]) < 24) fn(); s = null; }, true); };
  tap('.way i, .way b', () => G.tap()); g.hud.root.addEventListener('click', (e) => { if (e.target.closest?.('.deed')) setTimeout(() => G.way(), 260); }, true);      // карточка меняет дело — метка переедет через такт
  g.on('far', (e) => { if (way.goal && e.pos && flat(e.pos, way.goal) < 1.2) G.way(); });

  /** Кнопка горит, и горит на то, к чему шли. */
  const ready = (at) => { if (!g.W.mainWill()) return false; return !!G.ready?.(at); };
  const turn = (dt, yaw, pitch) => { const d = angDiff(P.yaw, yaw); P.yaw += clamp(d * ease(dt, GO.TURN), -GO.RATE * dt, GO.RATE * dt); P.pitch += (pitch - P.pitch) * ease(dt, GO.TURN); return Math.abs(d) + Math.abs(pitch - P.pitch); };
  G.step = (dt, now) => {
    if (P.hide) { after = null; J.n = 0; } jam(now);      // спрятался — прежний поход забыт: сам к делу не пойдёт
    // пришёл, а вещь отъехала (пнул, задел) и пальцем ещё не трогали — догоняем, не больше двух раз
    if (!A && after) { const w = after, p = w.f(); if (now > w.till || w.n > 1 || !p || P.held || way.alarm || busy()) after = null; else if ((w.off = ready(p) ? 0 : w.off + dt) > 0.35) { after = null; if (G.to(w.f)) A.again = w.n + 1; } }
    if (!A) { help(dt, now); last = P.yaw; return; } last = P.yaw; lookAt = -9;
    if (!A.sure && busy() || P.hide || !P.enabled || g.hud.opened || !A.keep && g.hides.lit !== null) return stop('busy'); A.t += dt; if (A.t > (G.hush() ? GO.SLOW : GO.MAX)) return stop('long');
    const p = A.f(); if (!p) return stop('gone'); if (flat(p, A.to) > 0.4 && level()) { A.path = way.route(p); A.to = [...p]; A.best = Infinity; }
    const same = true; while (A.path.length > 1 && flat(A.path[0], P.pos) < 0.22 && true) { A.path.shift(); A.best = Infinity; } way.walk = A.path;
    const D = flat(p, P.pos), end = A.path.length < 2;
    if (A.face || same && end && D < A.near) {
      P.move = [0, 0]; if (A.done) { const f = A.done; stop('there'); f(); return; }
      // дошёл — это когда вещь в прицеле и кнопка горит. Лежит под ногами или отъехала от пинка — отступаем, подходим, доворачиваем
      A.face += dt; const near = way.glow.filter((q) => flat(q, p) < 1).sort((a, b) => flat(a, P.pos) - flat(b, P.pos))[0] ?? p, e = g.W.eye(), d = flat(near, e), left = turn(dt, yawTo(P.pos, near), clamp(Math.atan2(near[1] - e[1], Math.max(0.3, d)), -1.1, 0.9));
      if (left < 0.05 && A.face > 0.25 && ready(near) || A.face > 3) { if (!ready(near)) g.emit('go.blind', { pos: [...near] }); after = { till: now + 5, off: 0, f: A.f, n: A.again ?? 0 }; return stop('there'); }
      if (A.face > 0.35) { if (d < 0.75 && near[1] < e[1] - 0.9) P.move = [0, -0.45]; else if (d > 1.05) P.move = stickTo(P.pos, P.yaw, near, 0.4); } return;
    }
    if (!A.keep && !A.sure && !A.done && now > (A.edgeAt ?? 0)) { A.edgeAt = now + 0.1; const edge = G.edge(A.path, p), next = A.path[0] ?? p; if (edge) { stop('edge'); g.emit('go.edge', { edge, next: [...next] }); return; } }
    if (now > (A.doorAt ?? 0)) { A.doorAt = now + 0.3; const D0 = way.road.closed?.(A.path[0] ?? p); if (D0) g.W.use(D0, true, 'player'); }      // закрытая дверь на дороге — толкает
    const q = A.path[0] ?? p, d = flat(q, P.pos); if (d < A.best - 0.12) { A.best = d; A.at = A.t; } else if (A.t - A.at > GO.STUCK) { A.at = A.t; A.best = Infinity; if (same && D < A.near + 0.9 && !A.done || A.tries++ > (1)) { if (same && D < 2.4) { A.face = 0.01; return; } return stop('stuck'); } way.road.bump?.(q); A.path = way.route(p); return; }
    turn(dt, yawTo(P.pos, q), same && D < 2.4 && end ? clamp(Math.atan2(p[1] - g.W.eye()[1], D), -0.8, 0.6) : -0.12);
    const back = Math.max(0, Math.cos(angDiff(P.yaw, yawTo(P.pos, q)))), k = A.run ? 1 : (G.hush() ? GO.TOES : GO.PACE) * (0.35 + 0.65 * back); P.move = stickTo(P.pos, P.yaw, q, k);
  };
  /** Ведёт стик в сторону цели, камеру не трогают — взгляд чуть подруливает к следующему углу дороги. */
  function help(dt, now) {
    if (Math.abs(angDiff(last, P.yaw)) > 1e-4) lookAt = now; const m = P.move; if (now - lookAt < GO.QUIET || !(m[1] > 0.5) || Math.abs(m[0]) > 0.5 || P.hide || P.seat || P.held?.grab === 'drag' || busy()) return;
    const q = way.next(); if (!q || flat(q, P.pos) < 0.9) return; const d = angDiff(P.yaw, yawTo(P.pos, q)); if (Math.abs(d) < GO.CONE) P.yaw += clamp(d * ease(dt, GO.HELP), -0.9 * dt, 0.9 * dt);
  }
  return G;
}
