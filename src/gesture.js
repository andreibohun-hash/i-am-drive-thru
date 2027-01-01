/* src/gesture.js — руки на пальце: одно на все главы (выросло из drag.js соседней игры).
   flick({ out }) — вещь в руке идёт за пальцем, взмах бросает: out({ dir: [вбок, вверх], side, fwd }). shake({ n, beat(i), done }) — тряска: каждые BEAT пути пальца — beat(i).
   pull({ tick(k), done }) — тянуть вниз. track({ sec, tick(dt, o), done }) — вести: пока палец на экране, зовёт tick; o.dx, o.dy — путь за такт, o.x, o.y — весь, o.k — готовность 0…1, за неё отвечает дело.
   Промахнуться нельзя: просто держать или нажимать тоже доводит до конца. Палец — с главной кнопки или с любого места экрана. Пока жест идёт, камеру он не крутит вовсе. */
export const GEST = { FLICK: 0.07, FAR: 0.4, READY: 0.22, WAIT: 3, HOLD: 1.5, COAST: 1.3, BEAT: 0.2, SLOW: 0.55, LOOK: 0, PULL: 0.34, LAZY: 1.5, LEAVE: 6, MISS: 2 };      // доли высоты экрана: меньше — не взмах, дальше — бросок без отпускания; с до броска; с без пальца — бросает сам; с удержания без движения — бросает сам; с — столько «ведёт» одно короткое нажатие; путь на удар; с на удар, если просто держат; тише взгляд; путь рывка вниз; с на рывок удержанием; с без пальца — жест окончен; столько раз подряд без движения — рука показывает снова
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createGesture({ g, L }) {
  const { W, player: P, audio: A } = g, root = g.hud.root, T = { on: null, down: false, miss: {}, seen: { ...(g.save.data.gest ?? {}) } }; let ptr = null, key = false, sens0 = null, calmAt = Infinity, hand = null, turned = [0, 0];
  const zero = () => ({ x: 0, y: 0, path: 0, last: [], dx: 0, dy: 0 }); let M = zero();
  const quiet = (on) => { if (on) { sens0 ??= g.input.sens; g.input.sens = sens0 * GEST.LOOK; calmAt = Infinity; } else calmAt = g.now + 0.4; };
  /** Палец прошёл dx, dy — в долях высоты экрана. */
  T.feed = (dx, dy) => { M.x += dx; M.y += dy; M.dx += dx; M.dy += dy; M.path += Math.hypot(dx, dy); M.last.push([dx, dy]); if (M.last.length > 7) M.last.shift(); };
  T.pull2 = () => [M.x, M.y]; T.path = () => M.path;
  T.press = () => { key = true; T.down = true; const o = T.on; if (!o) return false; o.taps++; o.idle = 0; if (o.kind === 'shake' && M.path < GEST.FLICK) o.extra += 1; if (o.kind === 'pull' && M.path < GEST.FLICK) o.lazy += 0.7; o.coast = W.t + GEST.COAST; return true; };
  T.release = () => { if (!ptr) { key = false; T.down = false; } };

  // ---------- палец ----------
  const at = (e) => g.display.at(e), H = () => g.view.size[1];
  addEventListener('pointerdown', (e) => { if (ptr) return; const btn = e.target?.closest?.('.btn.main, .busy-b'); if (!btn && (e.target?.tagName !== 'CANVAS' || !T.on)) return; const [x, y] = at(e); ptr = { id: e.pointerId, x, y }; T.down = true; if (!T.on || T.on.kind === 'flick') M = zero(); if (T.on) T.on.idle = 0; }, true);
  addEventListener('pointermove', (e) => { if (document.pointerLockElement) { if (T.on) T.feed(e.movementX / 500, e.movementY / 500); return; } if (!ptr || e.pointerId !== ptr.id) return; const [x, y] = at(e); T.feed((x - ptr.x) / H(), (y - ptr.y) / H()); ptr.x = x; ptr.y = y; }, true);
  const lift = (e) => { if (!ptr || e.pointerId !== ptr.id) return; ptr = null; key = false; T.down = false; }; for (const k of ['pointerup', 'pointercancel']) addEventListener(k, lift, true);
  /** Где палец на экране, в точках кадра; нет пальца — null. */
  T.at = () => (ptr ? [ptr.x, ptr.y] : null);

  // ---------- рука: показывает движение, пока его ни разу не сделали ----------
  const CAP = { flick: ['HOLD and FLICK UP', 'ДЕРЖИ и ВЗМАХНИ'], shake: ['HOLD and SHAKE', 'ДЕРЖИ и ТРЯСИ'], pull: ['HOLD and PULL DOWN', 'ДЕРЖИ и ТЯНИ ВНИЗ'], draw: ['HOLD and DRAW', 'ДЕРЖИ и РИСУЙ'], sing: ['HOLD, slide UP and DOWN', 'ДЕРЖИ, веди ВВЕРХ и ВНИЗ'], sway: ['HOLD, slide LEFT and RIGHT', 'ДЕРЖИ, веди ВЛЕВО и ВПРАВО'], pour: ['HOLD', 'ДЕРЖИ'] }, VERT = { flick: -1, pull: 1, sing: -1 };
  const show = (kind) => { if (hand && hand.kind !== kind) { hand.forEach((e) => e.remove()); hand = null; } if (!kind || hand) return; const src = root.querySelector('.guide .hand'), v = VERT[kind], e = g.hud.el('guide on ' + (kind === 'pour' ? 'do-hold' : 'do-look' + (v ? ' vert' : '')), '<div class="rail"></div>'), c = g.hud.el('guide-cap on strong gest-cap'); if (src) e.append(src.cloneNode(true)); c.textContent = L(CAP[kind]); const [w, h] = g.view.size; e.style.cssText += `;--dir:${v ?? 1};transform:translate(${w * (kind === 'pour' ? 0.86 : 0.66)}px, ${h * (kind === 'pour' ? 0.66 : 0.56)}px)`; c.style.transform = `translate(${w / 2}px, 0) translate(-50%, 0)`; root.append(e, c); hand = [e, c]; hand.kind = kind; };
  const missed = (k) => { T.miss[k] = (T.miss[k] ?? 0) + 1; }, teach = (k) => !T.seen[k] || (T.miss[k] ?? 0) >= GEST.MISS;
  const learnt = (k) => { T.miss[k] = 0; if (T.seen[k]) return; T.seen = { ...T.seen, [k]: 1 }; g.save.patch({ gest: T.seen }); };

  // ---------- рука на экране идёт за пальцем ----------
  const HAND = g.hands.table, base = { ...HAND.hold }; g.hands.add('gest', { ax: 0.34, ay: -0.3, z: -0.62, r: [30, 10, 60], c: 0.75, th: 0.5, sp: 0.15 }); const gest0 = { ...HAND.gest };
  const reach = (x, y) => { const [w, h] = g.view.size, dx = clamp(x, -0.5, 0.35) * 2 * h / w, dy = clamp(-y, -0.35, 0.5) * 1.5; HAND.hold.ax = base.ax + dx * 0.9; HAND.hold.ay = clamp(base.ay + dy, -0.8, 0.4); HAND.gest.ax = gest0.ax + dx * 0.9; HAND.gest.ay = clamp(gest0.ay + dy, -0.8, 0.4); };

  const begin = (o) => { if (T.on) finish(false); T.on = { at: W.t, idle: 0, taps: 0, extra: 0, beats: 0, held: 0, lazy: 0, k: 0, x: 0, y: 0, dx: 0, dy: 0, hint: o.kind, ...o }; M = zero(); g.hook?.go?.stop?.(); quiet(true); if (!P.held) g.hands.pose('gest', 'R'); g.emit('gest.start', { id: o.id ?? null, k: o.kind }); return true; };
  const finish = (ok = true, real = ok) => { const o = T.on; if (!o) return null; T.on = null; show(null); quiet(false); reach(0, 0); g.hands.pose(null); if (real) learnt(o.hint); if (!ok) o.stop?.(); g.emit('gest.end', { ok }); return o; };
  T.stop = () => finish(false); T.finish = () => finish(true);
  T.flick = (o) => begin({ kind: 'flick', label: ['Flick it!', 'Взмахни!'], ...o }); T.shake = ({ from = 0, ...o }) => begin({ kind: 'shake', label: ['Shake it!', 'Тряси!'], ...o, beats: from }); T.pull = (o) => begin({ kind: 'pull', label: ['Pull!', 'Тяни!'], ...o }); T.track = (o) => begin({ kind: 'track', hint: 'draw', label: ['Hold', 'Держи'], ...o });
  T.label = () => T.on?.label ?? null;
  const axes = () => ({ side: [Math.cos(P.yaw), 0, -Math.sin(P.yaw)], fwd: [-Math.sin(P.yaw), 0, -Math.cos(P.yaw)] });
  const toss = () => { const l = M.last.reduce((s, v) => [s[0] + v[0], s[1] - v[1]], [0, 0]), n = Math.hypot(...l), dir = n > 0.03 ? l.map((v) => v / n) : [0, 1], real = M.path > GEST.FLICK, o = finish(true, real); if (!real) missed(o.hint); A.sfx('throw', { vol: 0.9 }); g.fx.buzz([12, 8, 24]); o.out({ dir, real, ...axes() }); };
  T.step = (dt) => {
    if (W.t > calmAt && !ptr) { if (sens0 !== null) g.input.sens = sens0; sens0 = null; calmAt = Infinity; }
    const o = T.on; if (!o) return; const t = W.t - o.at; if (!P.enabled || o.need && !o.need()) { finish(false); return; } const down = T.down || o.kind === 'track' && W.t < (o.coast ?? 0); o.idle = down ? 0 : o.idle + dt; [o.x, o.y, o.dx, o.dy] = [M.x, M.y, M.dx, M.dy]; M.dx = M.dy = 0; const moved = Math.hypot(o.dx, o.dy);
    show((teach(o.hint) || o.teach) && t > 0.3 && M.path < GEST.FLICK * 1.5 ? o.hint : null); reach(o.sway ? o.sway(o)[0] : o.x, o.sway ? o.sway(o)[1] : o.y);
    if (o.kind === 'flick') { o.held = T.down && M.path < GEST.FLICK ? o.held + dt : 0; if (t < GEST.READY) return; if (!T.down && M.path > GEST.FLICK || Math.hypot(M.x, M.y) > GEST.FAR || !T.down && o.taps > 0 || o.idle > GEST.WAIT || o.held > GEST.HOLD || t > 9) toss(); return; }
    if (o.kind === 'shake') { if (T.down && moved < 0.002) o.held += dt; const k = Math.floor(M.path / GEST.BEAT) + Math.floor(o.held / GEST.SLOW) + o.extra; if (k > (o.hit ?? 0)) { o.hit = (o.hit ?? 0) + 1; o.beat(o.beats++, [o.dx, o.dy]); if (T.on !== o) return; if (o.beats >= o.n) { finish(); o.done?.(); return; } } if (o.idle > GEST.LEAVE) { missed(o.hint); finish(false); }; return; }
    if (o.kind === 'pull') { if (T.down && moved < 0.002) o.lazy += dt / GEST.LAZY; o.k = clamp(Math.max(0, o.y) / GEST.PULL + o.lazy, 0, 1); o.tick?.(o.k, dt); if (o.k >= 1) { finish(); o.done(); return; } if (!T.down) { M.y = Math.max(0, M.y - dt * 0.8); o.lazy = Math.max(0, o.lazy - dt * 0.25); } if (o.idle > GEST.LEAVE) { missed(o.hint); finish(false); }; return; }
    o.still = moved > 0.002 ? 0 : (o.still ?? 0) + dt; o.tick(dt, o, down); if (T.on !== o) return; if (o.k >= 1) { finish(); o.done(); return; } if (o.idle > GEST.LEAVE) { missed(o.hint); finish(false); };
  };
  void turned; return T;
}
