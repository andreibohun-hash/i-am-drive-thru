/* I Am Drive-Thru — сборка на ките: тема, общий экран и правила, главная кнопка, читы. Сама глава — ch1.js: модули общие, следующие главы встают рядом. Карта файлов — README.md. */
import { createGame } from '../kit/index.js';
import * as CH1 from './ch1.js';
import { GARY, READY, START } from './room.js';
import { createBoss } from './boss.js';
import { createChain } from './core.js';
import { createGary } from './gary.js';
import { createCow } from './cow.js';
import { createGesture } from './gesture.js';
import { createScreen, ICON } from './hud.js';
import { createSay } from './say.js';
import { createWay } from './way.js';
import { createGo } from './go.js';
import { createLead } from './lead.js';
import { createTutorial } from './tutor.js';
import { createFinale } from './finale.js';
import { createSound } from './sound.js';
import { createStall } from './stall.js';

/* «Играет игрок, а не игра» — один флаг серии. GO — в скольких первых делах кнопка сама ведёт («Go»); потом ходит игрок (тап по метке ведёт всегда), а «Go» вернётся, если IDLE секунд без дела. AIM — с какого дела камера сама не доводится: на место дела надо посмотреть. */
export const PLAYER = { on: true, GO: 3, IDLE: 6, AIM: 3 };
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./moo.css', import.meta.url).href });
const g = await createGame({
  id: 'i-am-drive-thru-2', hook: 'I_AM_DRIVE_THRU', title: { en: 'I Am Drive-Thru', ru: 'Я — окошко' }, seed: 11, settle: 0.8, save: { ch1: null, ch: 1 },
  theme: { palette: {}, sky: ['#0b0c22', '#3a2350'], fog: { near: 24, far: 74, color: '#241a3c' }, grade: READY ? { vignette: 0.28 } : { bloom: 0.42, knee: 1, vignette: 0.24, contrast: 1.05, sat: 1.06 }, hud: { ink: '#3a1420', accent: '#d8323f', good: '#1f7a55', paper: '#fffaf0', soft: '#8a5a5a', bad: '#b3341f', round: 12 }, light: { hemi: { sky: '#8a86c8', ground: '#5a3a3c', power: 0.62 }, sun: { color: '#8fa4ff', power: 0.35, dir: [-0.5, 0.7, -0.5] } } },
  player: { at: START.at, yaw: START.yaw, eye: 1.58, radius: 0.24, speed: 3.1, jump: 0.3, reach: 2.3, strength: 5, climb: 0.2, arms: 'work', quickTurn: true },
  buttons: ['grab'],
  text: { ru: { Grab: 'Взять', Throw: 'Бросить', Put: 'Поставить', Use: 'Нажать', Go: 'Идти' } },
});
document.head.append(css); document.documentElement.classList.add('wide');
const { player: P, W } = g, ru = g.lang === 'ru', L = (x) => (Array.isArray(x) ? x[ru ? 1 : 0] : x ?? ''), root = g.hud.root, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const [GLOVES] = await Promise.all([fetch('assets/models/hands.json').then((r) => r.json()), g.npc.clips('assets/anims/base').then(() => Promise.all(['gary', 'crew'].map((n) => g.npc.load('assets/people/' + n))))]), dress = () => g.hands.set(GLOVES); dress();      // перчатки и полосатый рукав — модель цеха
const boss = createBoss({ emit: (k, d) => g.emit('boss.' + k, d) }), T = createGesture({ g, L }), C = await CH1.create({ g, L, save: g.save.data[CH1.KEY] ?? {}, gest: T, boss }), { D, X } = C, S = D.state; C.dress = dress; { const f = g.view.front.userData; f.hemi.color.set('#ffe9d0'); f.hemi.groundColor.set('#a06a5a'); f.hemi.intensity = 1.7; f.sun.color.set('#ffd0a0'); f.sun.intensity = 1.5; f.sun.position.set(-0.6, 1, 0.2); }
const gary = createGary({ g, boss, L, talk: C.talk, X, C, D, headOf: (n) => C.N.joint(n, 'Head', 0.1) }), cow = createCow({ g, L, gest: T, X, C, D, boss }); C.cow = cow.run; C.calm = () => { T.stop(); g.hook?.go?.stop?.(); };
const press = () => { if (boss.press()) { g.fx.buzz(20); return true; } return false; }, screen = createScreen({ g, D, X, T, boss, L, press }), alarm = { busy: () => boss.on(), film: 0 };
const way = createWay({ g }), scene = () => X.freeze || cow.on || C.F?.on, go = createGo({ g, way, busy: () => boss.on() || !!T.on || scene() }), say = createSay({ g, alarm }), sound = createSound({ g, boss, C }); const F = C.F = createFinale({ g, C, D, X, L, screen, sound, boss, gary });
const TU = createTutorial({ g, D, X, C, T, boss, way, screen, L });

// ---------- главная кнопка одна: LOOK BUSY! → жест → дело под рукой → поза на ролик → бросить → вещь → идти к делу ----------
const main0 = W.main, will0 = W.mainWill; let play = 0, playAt = -99; const played = () => play >= 2 && g.now - playAt < 12; for (const k of ['deed.step', 'deed.done']) g.on(k, () => { play = 0; });      // два баловства мимо дела — кнопка снова ведёт к делу
const fin = () => !S.won && D.main() === D.final; const what = () => { if (F.wave) return 'wave'; if (!P.enabled && boss.mode !== 'scold') return null; if (boss.hot()) return 'busy'; if (boss.meek()) return 'sorry'; if (T.on) return 'gest'; if (boss.on()) return null; if (X.posing) return 'pose'; const s = X.look(); if (s) return 'deed'; if (fin()) return P.held ? 'put' : way.goal && flat(way.goal, P.pos) > 1.2 ? 'go' : null; const far = way.goal && flat(way.goal, P.pos) > 1.2; if (P.held) { const o = X.guide(); return far && o.to && (C.home.has(P.held.id) || C.seek.main()) && X.carrying() && (leads() || C.seek.lead()) ? 'go' : X.carrying() && far ? null : 'put'; } const w = will0(), a = P.aim; if (w && !(far && (played() || C.seek.lead())) && a?.kind !== 'npc' && !root.classList.contains('lesson')) return 'kit'; return way.goal && far && (leads() || C.seek.lead()) ? 'go' : w && a?.kind !== 'npc' ? 'kit' : null; };
let busyAt = 0; for (const k of ['deed.step', 'deed.done', 'scene.end', 'guest.here', 'boss.gone', 'gest.start', 'grab', 'throw', 'go.start']) g.on(k, () => { busyAt = g.now; }); const leads = () => !PLAYER.on || S.done.size < PLAYER.GO || g.now - busyAt > PLAYER.IDLE; X.aims = () => PLAYER.on && !fin() && S.done.size >= PLAYER.AIM && !leads() && !C.seek.lead();      // постоял без дела — кнопка снова ведёт и взгляд доводит
X.carrying = () => { const m = D.main()?.id; if (C.seek.main()) return !!P.held && !!X.guide().to; return P.held && { karen: 'card', dog: 'bone', cop: 'rod' }[m] === P.held.id; };
let now = null, at = -1; const look = () => { if (at !== g.now) { at = g.now; now = what(); } return now; };
W.mainWill = () => { const w = look(); return w === 'kit' ? will0() : w === 'put' ? 'drop' : w ? 'use' : null; };
W.main = () => { at = -1; const w = look(); T.press(); if (!w) return null; if (w === 'busy') return press() && 'use'; if (w === 'gest') return 'use'; if (w === 'deed') return X.act(X.look()) && 'use'; if (w === 'wave') { F.hello(); return 'use'; } if (w === 'sorry') { g.hands.gesture('wave'); g.audio.sfx('squeak2'); return boss.sorry() && 'use'; } if (w === 'pose') { X.poses = (X.poses ?? 0) + 1; g.hands.gesture(['cheer', 'thumbs', 'wave', 'roar'][X.poses % 4]); for (const q of [-0.6, 0.6]) { const e = W.eye(), f = W.dir(); g.fx.burst([e[0] + f[0] * 0.8 - f[2] * q, e[1] + 0.3, e[2] + f[2] * 0.8 + f[0] * q], 'hearts', { n: 3 }); } S.likes += 500; return 'use'; } if (w === 'put') { const p = P.held; W.throwHeld(); play = g.now - playAt > 12 ? 1 : play + 1; playAt = g.now; if (p) g.after(0.7, () => toyed(p)); return 'throw'; } if (w === 'go') { go.way(); return 'use'; } return main0(); };
/** Баловство: бросил что-то в окно — клиент отвечает, а первый раз это ещё и процент. */
const toyed = (p) => { if (!W.props.includes(p) || p.pos[2] > -0.1) return; C.romp(1.5, p); const id = C.street.here(); if (id && !X.hold && C.react(id, p)) return; if (id && !X.hold) C.N.say(id, [['HEY! …Do it again.', 'ЭЙ! …Ещё раз.'], ['I did NOT order that!', 'Я это НЕ заказывал!'], ['Free stuff!', 'Бесплатно!']][play % 3], 1.6); };
go.ready = (q) => { const s = X.look(); return !!s && flat(s.at, q) < 1; }; go.look = () => { const s = X.look(); if (!s) return false; X.face(s.face ?? s.at); return true; }; go.room = () => 1.25;
let down = false, kept = null; g.on('button', (e) => { if (e.id !== 'grab') return; down = e.down; if (!e.down) { kept = null; T.release(); } });
const face = g.input.face, FACE = { busy: { icon: ICON.mop, label: ['LOOK BUSY!', 'ВИД!'] }, pose: { icon: ICON.pose, label: ['Pose!', 'Поза!'] }, sorry: { icon: ICON.face, label: ['Sorry, boss!', 'Извините!'] }, wave: { icon: ICON.pose, label: ['Wave!', 'Махать!'] }, go: { icon: ICON.walk, label: ['Go', 'Идти'] }, put: { icon: 'throw', label: ['Throw', 'Бросить'] } };
g.input.face = (id, o) => { if (id !== 'grab') return face(id, o); const w = look(); if (down && kept && w !== 'gest') return face(id, kept); let f; if (!w) f = { ...o, hidden: true }; else if (w === 'gest') f = { ...o, icon: T.on.kind === 'flick' ? 'throw' : 'use', label: L(T.label()), dim: false, hidden: false }; else if (w === 'deed') f = { ...o, icon: X.now.icon, label: L(X.now.label), dim: false, hidden: false }; else if (FACE[w]) f = { ...o, icon: FACE[w].icon, label: L(FACE[w].label), dim: false, hidden: false }; else f = { ...o, hidden: false }; if (down) kept = f; return face(id, f); };      // что было на кнопке в миг нажатия, то на ней и стоит, пока палец не отпущен
const grab0 = W.grab; W.grab = (p) => (!X.mine && p && (T.on || X.instead(p)) ? true : grab0(p)); const act = X.act; X.act = (s) => { X.mine = true; try { return act(s); } finally { X.mine = false; } };
g.on('grab', () => { if (!X.mine) { play = g.now - playAt > 12 ? 1 : play + 1; playAt = g.now; } });

// ---------- погром: серия, реакция, процент ----------
const chain0 = createChain(); let oops = 0, grown = 0; C.romp = (k = 1, o = {}) => { if (root.classList.contains('lesson') || F.on || cow.on) return; const [chain, pays] = chain0.hit(o, g.now); if (!pays) return; D.romp(k); if (chain === grown) return; grown = chain; screen.combo(chain); if (chain % 4 === 0) { const id = C.street.here(); if (id && !X.hold && !T.on) { C.N.say(id, [['HA! Do MORE!', 'ХА! ЕЩЁ!'], ['Best. Service. EVER.', 'Лучший. Сервис. В МИРЕ.'], ['MY TURN! MY TURN!', 'МОЯ ОЧЕРЕДЬ!'], ['Is this a restaurant or a CIRCUS?', 'Это ресторан или ЦИРК?']][oops++ % 4], 1.9, { loud: chain > 7 }); C.N.all[id].jolt = 1; C.N.all[id].n?.mood('happy', 2).play('laugh', 1.6); } } if (chain === 6) boss.noise('any'); };
g.on('break', (e) => { if (e.by === 'player') C.romp(2, e); }); g.on('land', (e) => { if (e.by === 'player' && e.bounce === 0 && e.speed > 2.4 && e.id !== 'player' && !T.on && !X.hold) C.romp(e.speed > 6 ? 1.3 : 0.8, e); }); g.on('npc.hit', (e) => { if (e.by === 'player' || e.with) C.romp(1.5, e); });

// ---------- такт и кадр ----------
g.onStep((dt, t) => { if (P.held) P.held.roomOf = 'held'; /* выпустил — кит тут же узнаёт, в какой она теперь комнате: иначе вещь из кабинета летит невидимой */ const hold = !!T.on || !!X.hold || !!F.on || cow.on || X.freeze && !g.tutor?.active; if (!boss.off) boss.tick(dt, hold); go.step(dt, t); X.step(dt); T.step(dt); gary.step(dt); cow.step(dt); F.step(dt); });
let G = { id: null, text: null }; const ui = (dt, t) => { G = X.guide(); const hide = g.hud.opened || scene() || !!T.on || boss.on() || !!X.hold; way.set(hide || root.classList.contains('lesson') ? null : G.to, { glow: hide ? [] : G.glow ?? [] }); way.close = !!X.now; way.frame(dt, t, hide); X.frame(dt, t); screen.frame(G); sound.frame(t); }; g.onFrame(ui);

// ---------- хранение ----------
const keep = () => g.save.patch({ [C.key]: D.save(), ch: 1 }); for (const k of ['deed.step', 'deed.done', 'deed.clip', 'viral', 'strike', 'won']) g.on(k, () => queueMicrotask(keep));
g.on('final.ready', () => { D.pick(null); g.after(4, () => { if (!C.F.on) say.tell(L(['The shake machine is making a noise…', 'Коктейльный аппарат подаёт голос…']), L(['Broken since 2019. Until tonight', 'Сломан с 2019 года. До сегодня']), { rank: 'deed', sec: 4 }); }); }); g.on('cow.back', () => say.tell(L(['Back to work. You were a great cow', 'Снова за работу. Корова вышла отличная']), '', { rank: 'deed', sec: 3 }));
g.on('boss.fooled', () => { if (S.school >= 2) D.toy('fooled'); });

// ---------- читы и ссылки ----------
const skip = () => { if (g.tutor?.active) g.tutor.skip(); T.stop(); boss.reset(); X.freeze = false; if (S.school < 2) S.school = 2; P.enabled = true; };
const cheats = g.cheats({
  go: () => CH1.places().map((p) => ({ ...p, done: S.done.has(p.id) })),
  onGo(id) { skip(); const to = CH1.SPOTS[id]; if (to) return P.teleport(to.at, to.yaw ?? 0); if (id === D.final.id) { D.unlock(true); D.pick(D.final.id); P.teleport([0.35, 0, 1.6], -90); return; } if (S.done.has(id)) { S.done.delete(id); S.parts.delete(id); S.clips.delete(id); } D.pick(id); if (C.whoOf(id)) { X.hold = null; if (C.N.ready(C.whoOf(id))) C.street.call(C.whoOf(id)); } const q = X.guide().to ?? START.at, far = flat(q, [0, 0, 1]) > 2.2; P.teleport(far ? CH1.SPOTS[id === 'dog' ? 'cooler' : id === 'karen' ? 'office' : 'kitchen'].at : START.at, far ? 90 : 0); },
  onUnlock(on) { D.unlock(on); }, onNofail(on) { boss.nofail = on; },
  extra: [{ id: 'viral10', label: { en: 'Viral +10%', ru: 'Слава +10 %' }, on: () => D.set(Math.min(94, S.v + 10)) }, { id: 'final', label: { en: 'Open the finale', ru: 'Открыть финал' }, on: () => { D.unlock(true); D.pick(D.final.id); } }, { id: 'gary', label: { en: 'Call Gary', ru: 'Позвать Гэри' }, on: () => { boss.rest = 0; boss.noise('any', { force: true, soon: 0.3 }); } }, { id: 'cow', label: { en: 'Wear the cow', ru: 'Надеть корову' }, on: () => cow.run() }, { id: 'nogary', label: { en: 'Gary sleeps', ru: 'Гэри спит' }, on: () => { boss.off = !boss.off; } }, { id: 'wipe', label: { en: 'Start over', ru: 'Начать заново' }, on: () => F.again() }],
});
createStall({ g, wait: () => false, keep }); createLead({ g, way, go, busy: () => boss.on() || scene() || !!T.on || !say.free('tip') });
const title = () => { const e = Object.assign(document.createElement('div'), { className: 'title', innerHTML: `<b>${L(['NIGHT SHIFT. WINDOW 1.', 'НОЧНАЯ СМЕНА. ОКНО 1.'])}</b><span>${L(['You are the new guy', 'Ты здесь новенький'])}</span>` }); root.append(e); setTimeout(() => e.classList.add('off'), 1500); setTimeout(() => e.remove(), 2100); };
g.on('tutor.start', () => { TU.begin(); title(); });
await g.start(); Object.assign(g.hook, { core: D, D, X, C, T, boss, gary, cow, way, go, say, sound, screen, finale: F, tutor: TU, cheats, g, will: look, GARY, ui: () => { at = -1; ui(0.016, g.now); } });
if (g.tutor?.active) { TU.begin(); title(); }
