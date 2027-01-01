/* src/street.js — дорога мимо окна: машины едут по осевой, очередь светит фарами, у окна всегда один клиент. Общее для глав; кто приезжает и как — cast1.js.
   call(id) — этого клиента к окну: прежний уезжает, новый выезжает из очереди. Событие guest.here { id }, guest.gone { id }. order() — кто следующий. */
export const DRIVE = { IN: 8.5, OUT: 9, ACC: 7, BRAKE: 4.6, CREEP: 3, SHOW: 3 };      // м/с; м/с; м/с²; торможение; очередь подтягивается; столько машин видно в очереди
export function createStreet({ g, LANE, STOP, GAP, road = 0, cars, order }) {
  const { THREE } = g, curve = new THREE.CatmullRomCurve3(LANE.map(([x, z]) => new THREE.Vector3(x, road, z)), false, 'centripetal'), len = curve.getLength(); curve.arcLengthDivisions = 600; curve.updateArcLengths();
  let sStop = 0, best = 9; for (let i = 0; i <= 1000; i++) { const p = curve.getPointAt(i / 1000), d = Math.hypot(p.x - STOP[0], p.z - STOP[1]); if (d < best) { best = d; sStop = i / 1000 * len; } }
  const V = new THREE.Vector3(), Tn = new THREE.Vector3(), S = { cars, now: null, len, sStop, queue: [] };
  /** Точка и курс на осевой: s — метры от начала. */
  S.at = (s) => { const u = Math.max(0, Math.min(1, s / len)); curve.getPointAt(u, V); curve.getTangentAt(u, Tn); return { at: [V.x, V.y, V.z], yaw: Math.atan2(Tn.x, Tn.z) }; };
  for (const c of Object.values(cars)) Object.assign(c, { s: 0, v: 0, state: 'away', x: { yaw: 0, y: 0, roll: 0, pitch: 0, dz: 0, dx: 0 }, t: 0 });
  S.call = (id) => { const old = S.now; if (old?.id === id) return; if (old) S.leave(); const c = id ? cars[id] : null; S.now = c; if (!c) return; if (c.state !== 'queue') { c.s = sStop - GAP - (c.far ?? 3); c.v = 5; } c.state = 'in'; c.t = 0; c.show?.(0, 0); g.emit('guest.come', { id }); };
  S.leave = () => { const c = S.now; if (!c) return; S.now = null; c.state = 'out'; c.t = 0; g.emit('guest.gone', { id: c.id }); };
  S.here = () => (S.now?.state === 'park' ? S.now.id : null);
  S.step = (dt) => {
    const list = order().filter((id) => cars[id] && cars[id] !== S.now && cars[id].state !== 'out'); S.queue = list; for (const c of Object.values(cars)) if (c.state === 'queue' && !list.includes(c.id)) c.state = 'away';
    list.slice(0, DRIVE.SHOW).forEach((id, i) => { const c = cars[id], to = sStop - GAP * (i + 1) - 0.8; if (c.state === 'away') { c.state = 'queue'; c.s = Math.min(to, to - 2); c.v = 0; } if (c.state === 'queue') { if (c.s > to + 1) c.s = to; c.to = to; } }); list.slice(DRIVE.SHOW).forEach((id) => { if (cars[id].state === 'queue') cars[id].state = 'away'; });
    for (const c of Object.values(cars)) {
      c.t += dt; if (c.state === 'away') continue; const k = c.pace ?? 1;
      if (c.state === 'queue' || c.state === 'in') { const to = c.state === 'in' ? sStop : c.to, d = to - c.s, cap = c.state === 'in' ? DRIVE.IN * k : DRIVE.CREEP; c.v = Math.min(cap, c.v + DRIVE.ACC * k * dt, Math.sqrt(2 * DRIVE.BRAKE * Math.max(0, d)) + 0.12); c.s = Math.min(to, c.s + c.v * dt); if (d < 0.02) { c.v = 0; if (c.state === 'in') { c.state = 'park'; c.t = 0; g.emit('guest.here', { id: c.id }); } } }
      if (c.state === 'out') { c.v = Math.min(DRIVE.OUT, c.v + DRIVE.ACC * 0.9 * dt); c.s += c.v * dt; if (c.s > len - 1) { c.state = 'away'; c.v = 0; } }
    }
  };
  /** Поставить кузова и колёса; вызывается каждый кадр. */
  S.frame = (dt, now) => { for (const c of Object.values(cars)) { const on = c.state !== 'away' || !!c.hold; c.body.group.visible = on; if (!on) { c.place?.(null); continue; } if (c.hold) { c.hold(c, now, dt); continue; } const p = S.at(c.s), x = c.x; c.show?.(c.t, dt, now); const G = c.body.group, yaw = p.yaw + x.yaw; c.jolt = Math.max(0, (c.jolt ?? 0) - dt * 0.9); G.position.set(p.at[0] + x.dx, p.at[1] + x.y + Math.abs(Math.sin(now * 13 + c.s)) * 0.09 * Math.min(1, c.jolt), p.at[2] + x.dz); G.rotation.set(x.pitch, yaw, x.roll, 'YXZ'); for (const w of G.children) if (w.userData.wheel) w.children[0].rotation.x = w.children[1].rotation.x = c.s / 0.34; c.place?.(G, yaw); } };
  S.cut = (id, state = 'park') => { const c = cars[id]; if (S.now && S.now !== c) { S.now.state = 'away'; } S.now = c; c.state = state; c.s = sStop; c.v = 0; c.t = 9; };
  return S;
}
