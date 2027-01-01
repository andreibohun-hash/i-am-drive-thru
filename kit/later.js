/* kit/later.js — догрузка: то, без чего игра уже играется. Начинается после g.start(), по одному делу за раз, чтобы не спорить с игрой за сеть и кадры.
   Порядок: сперва то, чего уже ждут (need), потом меньший rank, потом ближнее к игроку, потом кто раньше записался. Без DOM. */
export function createLater({ emit = () => {}, log = () => {} } = {}) {
  const L = { list: [], on: false }, all = new Map(); let busy = null;
  /** Записать дело: id — 'house/kitchen', 'npc/denise', своё имя; run — что сделать; near() — сколько метров до игрока. → Promise */
  L.add = (id, run, { rank = 1, near = null } = {}) => {
    if (all.has(id)) return all.get(id).job; const o = { id, run, rank, near, n: all.size, want: 0, state: 'wait', tries: 0 }; o.job = new Promise((ok) => { o.ok = ok; }); all.set(id, o); L.list.push(o); if (L.on) next(); return o.job;
  };
  /** Ещё не готово: дело есть и не кончено. */
  L.waits = (id) => { const o = all.get(id); return !!o && o.state !== 'done'; };
  /** Нужно сейчас: эти дела идут первыми, даже если игра ещё не началась. → Promise, когда готовы все. */
  L.need = (ids) => { const list = [ids].flat().map((id) => all.get(id)).filter(Boolean); for (const o of list) if (o.state === 'wait') o.want ||= 1; if (list.some((o) => o.state === 'wait') && !L.on) L.start(); return Promise.all(list.map((o) => o.job)); };
  L.start = () => { L.on = true; next(); };
  const best = () => { const k = (o) => [-o.want, o.rank, o.near ? o.near() : 0, o.n]; return L.list.reduce((a, b) => { const x = k(a), y = k(b), i = x.findIndex((v, j) => v !== y[j]); return i >= 0 && y[i] < x[i] ? b : a; }); };
  async function next() {
    if (busy || !L.on || !L.list.length) return; const o = busy = best(); o.state = 'run'; const from = Date.now();
    try { await o.run(); o.state = 'done'; L.list.splice(L.list.indexOf(o), 1); log('later', o.id, `${Date.now() - from} мс`); o.ok(true); emit('later', { id: o.id, left: L.list.length }); }
    catch (e) { o.state = 'wait'; o.tries++; console.error('Догрузка ' + o.id + ':', e.message ?? e); if (!o.want) o.rank += 100; if (o.want || L.list.every((x) => x.tries)) await new Promise((r) => setTimeout(r, Math.min(8000, 400 * 2 ** o.tries))); }      // сеть моргнула — ещё раз, после остальных и всё реже; бросать нельзя: без этого куска в комнате темно
    busy = null; next();
  }
  return L;
}
