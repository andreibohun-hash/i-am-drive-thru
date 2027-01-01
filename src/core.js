/* src/core.js — правила дел и шкалы Viral, одни на все главы. Чистый модуль: ни DOM, ни three.js — годится тестам и симулятору.
   Шкала идёт от 0 к 100. Дело даёт cost; клиент снял ролик и ты в кадре — ещё половину. Список дел, финал и числа — книга главы (book1.js). */
export const ROMP = { PER: 2.5, CAP: 25, CHAIN: 3.5 };      // шума на процент; потолок, %; с: пауза длиннее — серия кончилась
export const FINE = 3;      // %: Гэри стирает ролик
export const clipOf = (d) => Math.round(d.cost * 0.45);

/** emit(kind, data): viral { v, d, why } · deed.step { id, n, of } · deed.done { id } · deed.clip { id } · final.ready · strike { n } · won. */
export function createDeeds({ emit = () => {}, save = {}, book } = {}) {
  const { DEEDS, FINAL, START, CAP, NIGH } = book, byId = (id) => DEEDS.find((d) => d.id === id) ?? (id === FINAL.id ? FINAL : null);
  const S = { v: save.v ?? 0, done: new Set(save.done ?? []), clips: new Set(save.clips ?? []), parts: new Map(Object.entries(save.parts ?? {}).map(([k, a]) => [k, new Set(a)])), toys: new Set(save.toys ?? []), romp: save.romp ?? 0, mess: save.mess ?? 0, school: save.school ?? 0, strikes: save.strikes ?? 0, cow: save.cow ?? 0, likes: save.likes ?? 0, won: !!save.won, ripe: !!save.ripe, told: false, all: false, pick: null };
  const D = { state: S, book, list: DEEDS, final: FINAL, byId };
  const gain = (d, why) => { const was = S.v; S.v = S.won ? 100 : Math.min(why === FINAL.id ? 100 : CAP, Math.max(0, S.v + d)); emit('viral', { v: S.v, d: S.v - was, why }); tell(); return S.v - was; };
  const tell = () => { if (!S.told && !S.won && D.ready()) { S.told = S.ripe = true; emit('final.ready', {}); } };
  D.count = (id) => S.parts.get(id)?.size ?? 0;
  D.ready = () => !S.won && (S.all || S.ripe || S.v >= NIGH || S.done.size >= FINAL.need);
  /** Сделан шаг дела; key — какой именно, дважды не считается. */
  D.step = (id, key) => {
    const d = byId(id); if (!d?.n || S.done.has(id)) return false; const set = S.parts.get(id) ?? new Set(), k = String(key ?? set.size); if (set.has(k)) return false; set.add(k); S.parts.set(id, set); S.pick = id;
    emit('deed.step', { id, n: set.size, of: d.n }); if (set.size >= d.n) D.finish(id); return true;
  };
  D.finish = (id) => { const d = byId(id); if (!d || S.done.has(id)) return false; S.done.add(id); if (S.pick === id) S.pick = null; emit('deed.done', { id, n: S.done.size }); gain(d.cost, id); return true; };
  /** Клиент снял ролик про дело id, и ты был в кадре. */
  D.clip = (id) => { const d = byId(id); if (!d || S.clips.has(id) || !S.done.has(id)) return 0; S.clips.add(id); S.likes += 1200 + S.clips.size * 3700; emit('deed.clip', { id, n: S.clips.size }); return gain(clipOf(d), 'clip'); };
  /** Баловство мимо дел: первый раз каждое даёт процент. */
  D.toy = (id) => { if (S.toys.has(id) || S.won) return false; S.toys.add(id); emit('toy', { id, n: S.toys.size }); gain(1, 'toy'); return true; };
  /** Погром без карточек: k — сколько шума наделал. Каждые ROMP.PER — процент, до четверти шкалы. Серию считает main.js. → сколько прибавил. */
  D.romp = (k = 1) => { if (S.won) return 0; S.mess += k; const give = Math.min(ROMP.CAP, Math.floor(S.mess / ROMP.PER)) - S.romp; if (give <= 0) return 0; S.romp += give; return gain(give, 'romp'); };
  /** Реакция клиента who на вещь группы k: первая — со своей платой (шум на процент, после финала — лайки). */
  D.react = (who, k) => { const id = who + ':' + k; if (S.toys.has(id)) return false; S.toys.add(id); S.likes += 2500; emit('react', { who, k, n: D.reacts() }); D.romp(ROMP.PER); return true; }; D.reacts = () => [...S.toys].filter((t) => t.includes(':')).length;
  /** Урок: 1 — первый бросок, 2 — Гэри ушёл. */
  D.school = (k) => { if (S.school >= k) return false; S.school = k; gain(START, 'school'); return true; };
  /** Выговор. → true, если это третий: пора в костюм коровы. */
  D.strike = () => { S.strikes++; emit('strike', { n: S.strikes }); if (!S.won) gain(-FINE, 'strike'); if (S.strikes < book.STRIKES) return false; S.strikes = 0; S.cow++; return true; };
  /** Открытые карточки, главная первой: выбранная → начатая → по порядку. */
  D.open = () => { const l = DEEDS.filter((d) => !S.done.has(d.id)), hot = l.find((d) => d.id === S.pick) ?? l.find((d) => D.count(d.id) > 0) ?? l[0]; return hot ? [hot, ...l.filter((d) => d !== hot)] : []; };
  D.pick = (id) => { S.pick = id; };
  /** Что на главной карточке: дело или финал. */
  D.main = () => (S.won ? D.open()[0] ?? null : D.ready() && (S.pick === FINAL.id || !D.open().length || S.pick === null && !S.more) ? FINAL : D.open()[0] ?? null);
  D.gold = () => S.done.size === DEEDS.length;
  D.win = () => { if (S.won) return false; S.won = true; gain(100, FINAL.id); emit('won', {}); return true; };
  D.set = (v) => { S.v = v; gain(0, 'cheat'); }; D.unlock = (on) => { S.all = on; tell(); };
  D.save = () => ({ v: S.v, done: [...S.done], clips: [...S.clips], parts: Object.fromEntries([...S.parts].map(([k, s]) => [k, [...s]])), toys: [...S.toys], romp: S.romp, mess: S.mess, school: S.school, strikes: S.strikes, cow: S.cow, likes: S.likes, won: S.won, ripe: S.ripe });
  return D;
}
/** Середина хода едет за пальцем: увёл его куда угодно — качать можно и там. c — середина, x — палец, r — ход в одну сторону. */
export const slack = (c, x, r) => Math.max(x - r, Math.min(x + r, c));
/** Серия погрома: hit({ id, tag }, now) → [длина серии, платить ли]. Та же вещь подряд — не серия и не платит; такая же, но другая — платит, а серию не растит и не продлевает. */
export function createChain(sec = ROMP.CHAIN) {
  let n = 0, at = -99, id = null, tag = null;
  return { hit(o, now) { if (now - at >= sec) { n = 0; if (now - at >= sec * 3) id = null; tag = null; } if (o.id && o.id === id) return [n, false]; id = o.id ?? null; if (n && o.tag && o.tag === tag) return [n, true]; tag = o.tag ?? null; n++; at = now; return [n, true]; } };
}
