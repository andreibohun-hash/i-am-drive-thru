/* kit/headless.js — та же игра без картинки: для sim.mjs и тестов в node. Физика, прицел, зоны, персонажи — настоящие; лица, звук и экран — пустышки.
     import { createHeadless } from './kit/headless.js';
     const g = await createHeadless({ player: PLAYER, theme: THEME }); buildScene(g.world, g.props.add, g.npc.add); g.start(); g.drive(2); */
import RAPIER from '../vendor/rapier.js';
import { createBus, mulberry32 } from './pure.js';
import { createWorld } from './world.js';
import { createTutor, createCheats } from './tutor.js';
import { DEG, add, sub, norm, len, flat } from './math.js';

export async function createHeadless({ player = {}, theme = {}, seed = 1 } = {}) {
  await RAPIER.init();
  const bus = createBus(), W = createWorld({ RAPIER, bus, player, pal: theme.palette }), P = W.player, steps = [], list = [], log = [];
  const get = (p) => typeof p === 'string' ? W.prop(p) : p, qy = (yaw) => [0, Math.sin(yaw * DEG / 2), 0, Math.cos(yaw * DEG / 2)];
  const g = { bus, on: bus.on, emit: (kind, d = {}) => bus.emit(kind, { t: W.t, ...d }), W, player: P, rng: mulberry32(seed), log, get now() { return W.t; }, after: W.after, onStep(fn) { steps.push(fn); return g; } };
  g.world = { box: W.box, plane: W.plane, ramp: W.ramp, stairs: W.stairs, room: W.room, model: W.model, zone: W.zone, inside: W.inside, ray: W.ray, cone: W.cone, noise: W.noise, light: () => ({}), label: () => ({ set() {}, remove() {} }), mirror: () => ({}), bake() {},
    build(spec) { const out = {}; for (const { k, ...o } of spec) { const f = { prop: g.props.add, npc: g.npc.add }[k] ?? g.world[k]; if (typeof f !== 'function') throw new Error('Сцена: не знаю k=' + k); const r = f(o), id = r?.id ?? o.id; if (id) out[id] = r ?? o; } return out; } };
  g.props = { get list() { return W.props; }, get: W.prop, add: W.addProp, remove: (p) => W.removeProp(get(p)), move: (p, at, yaw) => W.move(get(p), at, yaw === undefined ? undefined : qy(yaw)), break: (p, by) => W.breakProp(get(p), by), knock: W.knock, center: W.center, facing: W.facing, give: (p) => W.grab(get(p)), use: (p, on, by) => W.use(get(p), on, by), label() {} };
  /** Персонаж без лица: ходит, смотрит, берёт и падает по-настоящему; mood, say, play только запоминаются в c.said и c.moodName. */
  const wrap = (n, o) => {
    const c = { id: n.id, body: n, points: n.points, moodName: o.mood ?? 'calm', said: [], get pos() { return [...n.pos]; }, get state() { return n.state; }, get held() { return n.held; }, get yaw() { return n.yaw / DEG; }, get busy() { return !!n.goal && !n.goal.quiet; },
      goTo(to, opt) { n.asleep = false; W.goTo(n, to, opt); return c; }, stop() { W.stop(n); return c; }, follow(to = 'player', opt) { n.asleep = false; W.follow(n, to, opt); return c; }, turnTo(x) { const p = typeof x === 'number' ? null : W.spotOf(x, n); n.turnTo = p ? Math.atan2(p[0] - n.pos[0], p[2] - n.pos[2]) : x * DEG; return c; },
      eyes({ sight, fov, watch } = {}) { if (sight) n.sight = sight; if (fov) n.fov = fov; if (watch) n.watch = watch; return c; }, lookAt(x) { n.look = x ?? null; return c; }, mood(m) { c.moodName = m; n.asleep = m === 'asleep'; return c; }, say(t) { c.said.push([W.t, t]); return c; }, play: () => c, pose: () => c, walk: () => c, quiet: () => c, wear: () => c, show: () => c, sit(on = true, yaw) { n.sits = !!on; if (yaw !== undefined) n.yaw = yaw * DEG; return c; },
      hold(p) { W.npcHold(n, get(p)); return c; }, drop() { W.npcDrop(n); return c; }, throwAt(to, sp) { W.after(0.16, () => W.npcThrow(n, to, sp)); return c; }, catch(w = true) { n.catching = w; return c; }, fall(i, lie) { W.fall(n, i, 'world', lie); return c; }, canSee: (x) => W.viewOf(n, x).seen, viewOf: (x) => W.viewOf(n, x), headPos: () => W.headOf(n),
      teleport(at, yaw) { W.stop(n); n.pos = [...(Array.isArray(at) ? at : W.spotOf(at, n))]; n.prev = [...n.pos]; if (yaw !== undefined) n.yaw = n.prevYaw = yaw * DEG; return c; } }; list.push(c); return c;
  };
  g.npc = { get list() { return list; }, get: (id) => list.find((c) => c.id === id), add: (o) => wrap(W.addNpc(o), o) };
  g.reset = (o) => W.reset(o);
  /** Туториал и читы — та же логика, что в браузере, без картинки: g.tutor.hint() говорит, что показала бы рука. */
  let free = false; g.tutor = null; Object.defineProperty(g, 'nofail', { get: () => free || !!g.tutor?.active }); g.tutorial = (st, o = {}) => { g.tutor = createTutor(st, bus, { ...o, now: () => W.t }); if (o.onDone) bus.on('tutor.done', o.onDone); return g.tutor; };
  g.cheats = (o = {}) => createCheats(o, { emit: g.emit, unlock: (on) => g.emit('unlock', { on }), money: () => {}, tutor: () => g.tutor, nofail: (v) => { if (v !== undefined) { free = !!v; g.emit('nofail', { on: free }); } return free; } });
  const none = new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : none, apply: () => none }); for (const k of ['hud', 'audio', 'fx', 'hands', 'input', 'view']) g[k] = none;
  /** Уложить сцену и включить события. */
  g.start = (settle = 1.2) => { W.settle(settle); bus.on('*', (e) => log.push(e)); return g; };
  g.step = () => { W.step(); g.tasks?.tick(W.t); g.tutor?.tick(W.t); for (const f of steps) f(W.dt, W.t); };
  g.drive = (sec) => { for (let i = Math.round(sec / W.dt); i > 0; i--) g.step(); return g; };

  // ---------- бот: те же действия, что у пальцев ----------
  const at = (x) => Array.isArray(x) ? x : W.prop(x) ? W.center(W.prop(x)) : add(W.spotOf(x), [0, 1, 0]);
  g.bot = {
    look(x, miss = 0) { const d = norm(sub(at(x), W.eye())); P.yaw = Math.atan2(-d[0], -d[2]) + (g.rng() - 0.5) * 2 * miss * DEG; P.pitch = Math.asin(d[1]) + (g.rng() - 0.5) * 2 * miss * DEG; return g.bot; },
    /** Идти к точке джойстиком; упёрся — прыгает; true — дошёл. */
    walk(x, { near = 1.1, sec = 6 } = {}) { const to = at(x), end = W.t + sec; let stuck = 0; while (W.t < end && flat(P.pos, to) > near) { const a = Math.atan2(-(to[0] - P.pos[0]), -(to[2] - P.pos[2])); P.yaw = a; P.move = [0, 1]; g.step(); stuck = Math.hypot(P.vel[0], P.vel[2]) < P.speed * 0.2 ? stuck + W.dt : 0; if (stuck > 0.4) { stuck = 0; P.wantJump(); } } P.move = [0, 0]; return flat(P.pos, to) <= near + 0.05; },
    main: () => W.main(), throw: (o) => W.throwHeld(o), hit: () => W.hit(), jump: () => P.wantJump(), tp: (p, yaw = 0) => { P.teleport(p, yaw); P.pitch = 0; },
  };
  g.dispose = () => W.free?.(); g.len = len;
  return g;
}
