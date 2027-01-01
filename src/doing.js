/* src/doing.js — «что под рукой»: выбор места дела для главной кнопки и доворот взгляда. Одно на все главы; сами дела — ch1.js.
   Место дела (spot): { id, deed, at, label, icon, r?, held?, do() }. held — можно с вещью в руках; through — стены не мешают; own — подходит, только если это дело на карточке. */
import { angDiff } from '../kit/math.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const NEAR = 1.9, LOOKS = 0.62;      // м: рядом; рад: «смотрит в ту сторону» — после первых дел кнопка ждёт этого (X.aims)
export function doing({ g, D, X, HANDS, gest: T }) {
  const { W, player: P } = g, S = D.state;
  const sight = (q) => { const e = W.eye(), r = W.ray(e, q, { onlyStatic: true, glass: true }); return r.clear || dist(r.pos, q) < 0.45; }, off = (q) => { const e = W.eye(), d = W.dir(), v = q.map((x, i) => x - e[i]); return Math.acos(Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (Math.hypot(...v) || 1))); };
  /** Что сделает главная кнопка: рядом с делом карточки — куда бы ни смотрел. */
  X.find = () => { if (!P.enabled || X.off || X.busy() || T.on) return null; const m = X.only ?? D.main()?.id, s0 = m && HANDS[m]?.spot(); if (!s0) return null; const s = { id: m, ...s0, deed: m }, h = P.held; if (flat(s.at, P.pos) > (s.r ?? NEAR) || h && !s.held || !s.through && !sight(s.at) || X.aims?.() && off(s.at) > LOOKS && off(s.face ?? s.at) > LOOKS) return null; return s; };
  let seenAt = -1; X.look = () => { if (g.now - seenAt > 0.08 || g.now < seenAt) { seenAt = g.now; X.now = X.find(); } return X.now; }; X.fresh = () => { seenAt = -1; };
  let turn = null; X.face = (q, sec = 0.24) => { const e = W.eye(), v = q.map((x, i) => x - e[i]); turn = { t: 0, sec, y0: P.yaw, p0: P.pitch, y: P.yaw + angDiff(P.yaw, Math.atan2(-v[0], -v[2])), p: Math.max(-1.1, Math.min(0.95, Math.atan2(v[1], Math.hypot(v[0], v[2])))) }; }; X.turning = () => !!turn;
  X.act = (s) => { if (S.pick !== s.deed && !S.done.has(s.deed)) D.pick(s.deed); const q = s.face ?? s.at, a = off(q); if (a > 0.12 && !X.aims?.() || a > 0.3) X.face(q, Math.min(0.34, 0.12 + a * 0.15)); s.do(); seenAt = -1; g.emit('deed.act', { id: s.id }); return true; };
  /** Кит берёт вещь рукой, а она — чьё-то дело: делаем дело. */
  X.instead = (p) => { const s = X.look(); if (s?.prop && (s.prop === p.id || s.prop === p.tag)) { X.act(s); return true; } return false; };
  X.HANDS = HANDS;
  X.hands = (dt) => { if (!turn) return; turn.t += dt; const k = Math.min(1, turn.t / turn.sec), e = k * k * (3 - 2 * k); P.yaw = turn.y0 + (turn.y - turn.y0) * e; P.pitch = turn.p0 + (turn.p - turn.p0) * e; if (k >= 1) turn = null; };
}
