/* src/say.js — одна подсказка за раз (из соседней игры). Очередь на весь экран: тревога → знак «сделано» → дело → совет. Место одно: сверху, правее карточки. */
export const RANK = { alarm: 4, sign: 3, deed: 2, tip: 1 };
export const WAIT = { deed: 9, tip: 6 };      // с: дольше не ждёт — уже не к месту
export function createQueue() {
  const Q = { now: null, list: [] };
  Q.ask = (o, now) => { const e = { sec: 3, rank: 'tip', ...o, at: now, till: now + WAIT[o.rank ?? 'tip'] }; Q.list = Q.list.filter((x) => x.id !== e.id && x.rank !== e.rank); if (Q.now?.id === e.id) { Q.now.to = Math.max(Q.now.to, now + e.sec); return Q.now; } Q.list.push(e); return e; };
  Q.tick = (now, busy = 0) => {
    const c = Q.now; if (c && now >= c.to) Q.now = null; else if (c && busy > RANK[c.rank]) { Q.now = null; const left = c.to - now; if (c.rank === 'deed' && left > 1.5) Q.list.push({ ...c, sec: left, till: now + WAIT.deed }); }
    Q.list = Q.list.filter((x) => x.till > now).sort((a, b) => RANK[b.rank] - RANK[a.rank]); const n = Q.list[0];
    if (n && busy < RANK[n.rank] && (!Q.now || RANK[n.rank] > RANK[Q.now.rank])) { Q.list.shift(); Q.now = { ...n, to: now + n.sec }; } return Q.now;
  };
  Q.drop = (id) => { if (Q.now?.id === id) Q.now = null; Q.list = Q.list.filter((x) => x.id !== id); };
  return Q;
}
export function createSay({ g, alarm }) {
  const root = g.hud.root, q = createQueue(), X = { q }, box = Object.assign(document.createElement('div'), { className: 'tell', innerHTML: '<b></b><span></span>' }), [head, sub] = box.children; root.append(box); let shown = null;
  X.busy = () => (alarm.busy() || alarm.film > 0 || g.hides.now ? RANK.alarm : root.querySelector('.sign') || root.classList.contains('titled') ? RANK.sign : root.querySelector('.guide-cap.on') ? RANK.tip : 0);
  X.free = (rank = 'tip') => { const r = RANK[rank]; return X.busy() < r && !(shown && RANK[shown.rank] >= r); };
  X.tell = (h, s = '', { id = h, sec = 3.6, rank = 'tip' } = {}) => q.ask({ id, head: h, sub: s, sec, rank }, g.now); X.drop = (id) => q.drop(id);
  g.onFrame((dt, now) => { const n = q.tick(now, g.hud.opened || !g.player.enabled ? RANK.alarm : X.busy()); if (n?.id === shown?.id) return; shown = n; if (n) { head.textContent = n.head; sub.textContent = n.sub; box.className = 'tell on ' + n.rank; } else box.classList.remove('on'); });
  return X;
}
