/* src/boss.js — Гэри: когда выходит и что будет. Чистый модуль, без картинки; сцену играет gary.js.
   Одно правило: ключи и шаги (KEYS) → отсчёт (COUNT) и кнопка LOOK BUSY! Нажал до нуля — не ловят никогда, не нажал — выговор всегда.
   Пока занят жестом или снимают (hold), Гэри ждёт за дверью: часы до выхода стоят. */
export const BOSS = {
  KEYS: 1.8, COUNT: 4.2,       // с: слышно ключи и шаги; отсчёт с кнопкой
  LOOK: 4.4, SCOLD: 14, SORRY: 1.8,      // с: смотрит и винит корову; ругает, пока не извинишься, но не дольше; с какого мига можно извиниться
  GAP: 55, FIRST: 45,          // с: от конца одного прихода до следующего; после урока — не раньше
  SOON: 2.2,                   // с: после грохота выходит через столько
};
/** emit: keys · count { sec } · busy · look.end · caught · gone { why }. */
export function createBoss({ emit = () => {}, C = BOSS } = {}) {
  const B = { C, mode: 'calm', t: 0, rest: C.FIRST, due: 0, why: null, off: false, nofail: false, n: 0, ok: false };
  const go = (m) => { B.mode = m; B.t = 0; };
  /** Грохот: Гэри пойдёт смотреть, если давно не приходил. force — в уроке. */
  B.noise = (why = null, { force = false, soon = C.SOON } = {}) => { if (B.mode !== 'calm' || B.due || B.off && !force || B.rest > 0 && !force) return false; B.due = soon; B.why = why; return true; };
  /** Кнопка LOOK BUSY!: годится с первого звона ключей. */
  B.press = () => { if (B.mode !== 'keys' && B.mode !== 'count' || B.ok) return false; B.ok = true; emit('busy', { left: B.mode === 'count' ? Math.max(0, C.COUNT - B.t) : C.COUNT }); return true; };
  /** «Sorry, boss!»: пойманный сам отпускает Гэри — поимку нельзя проморгать. */
  B.sorry = () => { if (!B.meek()) return false; end('caught'); return true; }; B.meek = () => B.mode === 'scold' && B.t >= C.SORRY;
  B.hot = () => (B.mode === 'keys' || B.mode === 'count') && !B.ok;
  B.on = () => B.mode !== 'calm';
  B.reset = () => { go('calm'); B.due = 0; B.ok = false; B.rest = Math.max(B.rest, 20); };
  const end = (why) => { go('calm'); B.ok = false; B.why = null; B.rest = C.GAP; emit('gone', { why }); };
  B.tick = (dt, hold = false) => {
    if (B.mode === 'calm') { if (B.rest > 0) B.rest = Math.max(0, B.rest - dt); if (B.due > 0 && !hold) { B.due -= dt; if (B.due <= 0) { B.due = 0; B.n++; go('keys'); emit('keys', { why: B.why }); } } return; }
    B.t += dt;
    if (B.mode === 'keys' && B.t >= C.KEYS) { if (B.ok) { go('look'); emit('look', { why: B.why }); } else { go('count'); emit('count', { sec: C.COUNT }); } }
    else if (B.mode === 'count') { if (B.ok) { go('look'); emit('look', { why: B.why }); } else if (B.t >= C.COUNT) { if (B.nofail) { go('look'); emit('look', { why: B.why }); } else { go('scold'); emit('caught', {}); } } }
    else if (B.mode === 'look' && B.t >= C.LOOK) end('busy'); else if (B.mode === 'scold' && B.t >= C.SCOLD) end('caught');
  };
  return B;
}
