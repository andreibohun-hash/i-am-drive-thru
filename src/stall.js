/* src/stall.js — дом не доехал: вместо вечного чёрного экрана — строка и кнопка, как на экране загрузки (index.html).
   Ждём под чёрным (travel.wait, place.wait) или под затемнением главы (wait()); дольше SLOW секунд, а без сети сразу — показываем. Доехало само — строка уходит. */
export const STALL = { SLOW: 9, OFF: 1.5 };      // секунд ожидания до строки; то же, когда сети нет
/** Пора ли показать строку: sec — сколько ждём, online — есть ли сеть. */
export const stalled = (sec, online) => sec >= (online ? STALL.SLOW : STALL.OFF);
export function createStall({ g, wait = () => false, keep = () => {} }) {
  const L = g.lang === 'ru' ? ['Связь прервалась. Попробуем ещё раз?', 'Ещё раз'] : ['Bad connection. Try again?', 'Try again'];
  const box = Object.assign(document.createElement('div'), { className: 'stall' }), text = document.createElement('p'), again = Object.assign(document.createElement('button'), { type: 'button', textContent: L[1] }); text.textContent = L[0]; box.append(text, again); document.body.append(box);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.stall { position: fixed; inset: 0; z-index: 60; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; background: #050302; } .stall.on { display: flex; } .stall p { margin: 0; max-width: 30ch; color: #f6e7c8; font: 800 19px/1.35 KitFont, system-ui, sans-serif; text-shadow: 0 2px 8px #000; } .stall button { min-height: 48px; padding: 0 30px; border: 0; border-radius: 10px; background: #1f7a55; color: #fff6e4; font: 900 18px KitFont, system-ui, sans-serif; box-shadow: 0 3px 0 #0f3f2c; }` }));
  let since = 0, black = false; g.on('travel.wait', () => { black = true; }); g.on('place.wait', () => { black = true; }); for (const k of ['travel.mid', 'travel.done']) g.on(k, () => { black = false; });
  // дверь без перехода (place.wait) кончается не событием, а светом: пока ждём, герой стоит
  const tick = () => { const now = performance.now() / 1000; if (black && !g.travelling) black = false; if (!black && !wait()) { since = 0; box.classList.remove('on'); return; } since ||= now; box.classList.toggle('on', stalled(now - since, navigator.onLine !== false)); }; setInterval(tick, 300);
  again.addEventListener('click', () => { try { keep(); g.save.flush?.(); } catch (e) { console.error(e); } location.reload(); });
  return { get on() { return box.classList.contains('on'); } };
}
