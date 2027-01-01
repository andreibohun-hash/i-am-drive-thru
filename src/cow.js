/* src/cow.js — третий выговор: пятнадцать секунд в костюме коровы на обочине. Машины гудят, махать — быстрее. Дела и шкала целы. */
import { SPOT, START } from './room.js';

export const COW = { SEC: 15, WAVE: 1.1 };      // с на обочине; столько снимает один взмах
export function createCow({ g, L, gest: T, X, C, D, boss }) {
  const { player: P, W, audio: A, fx } = g, root = g.hud.root, K = { on: false, left: 0 }, box = Object.assign(document.createElement('div'), { className: 'cowtime', innerHTML: '<b></b><u><s></s></u><span></span>' }), fade = Object.assign(document.createElement('div'), { className: 'fade' }); root.append(box, fade); const [b, , s] = box.children, bar = box.querySelector('s'), wait = (t) => new Promise((ok) => g.after(t, ok)); K.fade = (on) => fade.classList.toggle('on', on);
  let next = 0, mus = null;
  const pass = () => { const done = Object.values(C.N.all).filter((c) => c !== C.street.now && c.state === 'away'); if (!done.length) return; const c = done[Math.floor(g.rng() * done.length)]; c.state = 'out'; c.s = C.street.sStop - 1; c.v = 6; c.t = 0; g.after(1.1, () => { A.sfx('honk', { pos: c.body.group.position.toArray(), pitch: 0.7 + g.rng() * 0.7 }); if (c.n || c.id === 'dog') C.N.say(c.id, [['NICE COW!', 'КЛАССНАЯ КОРОВА!'], ['MOOOO!', 'МУ-У-У!'], ['BEST COW IN TOWN!', 'ЛУЧШАЯ КОРОВА В ГОРОДЕ!'], ['LOOK, HONEY! A COW!', 'СМОТРИ, МИЛЫЙ! КОРОВА!']][mus = ((mus ?? -1) + 1) % 4], 1.6); }); };
  K.run = async () => {
    if (K.on) return; K.on = true; X.freeze = true; P.enabled = false; K.fade(true); A.sfx('trombone'); await wait(0.5); g.hands.set('human', { skin: '#fff6ec', sleeve: '#ff7a59' }); P.teleport(SPOT.cow, 180); P.slow = 0; P.pitch = 0.02; root.classList.add('cow'); await wait(0.25); K.fade(false); P.enabled = true; K.left = COW.SEC; next = g.now + 0.4; b.textContent = L(['YOU ARE THE COW NOW', 'ТЕПЕРЬ ТЫ — КОРОВА']); s.textContent = L(['Wave to go back sooner', 'Маши — вернёшься быстрее']); box.classList.add('on'); wave();
  };
  const wave = () => { if (!K.on || K.left <= 0) return; T.shake({ id: 'cow', label: ['Wave!', 'Маши!'], n: 99, beat: (i) => { K.left -= COW.WAVE; g.hands.gesture('wave', { sec: 0.7 }); if (i % 2 === 0) A.sfx('honk', { pos: [-4 + (i % 5), 0.6, -2], pitch: 0.8 + g.rng() * 0.6, vol: 0.7 }); fx.burst([SPOT.cow[0] + (g.rng() - 0.5) * 2, 1.5, SPOT.cow[2] + 1.8], i % 3 ? 'stars' : 'hearts', { n: 5 }); }, stop: () => g.after(0.3, wave) }); };
  K.step = (dt) => { if (!K.on || !box.classList.contains('on')) return; K.left -= dt; bar.style.width = Math.max(0, K.left / COW.SEC * 100) + '%'; if (g.now > next) { next = g.now + 2.6; pass(); } if (K.left <= 0) { box.classList.remove('on'); back(); } };
  const back = async () => { T.stop(); P.enabled = false; K.fade(true); await wait(0.45); g.hands.set('work'); C.dress?.(); root.classList.remove('cow'); P.slow = 1; P.teleport(START.at, START.yaw); boss.reset(); for (const c of Object.values(C.N.all)) if (c.state === 'out') c.state = 'away'; await wait(0.2); K.fade(false); P.enabled = true; X.freeze = false; K.on = false; D.save(); g.emit('cow.back', {}); };
  return K;
}
