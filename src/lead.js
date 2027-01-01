/* src/lead.js — рука на метке: «Tap the arrow: I'll walk there myself». Общая для всех глав и для любого входа (в том числе по ссылке #go=…, мимо урока).
   Десять секунд не стал ближе к цели и ни разу не тапал метку — рука и строка. Снова заблудился на 25 секунд — ещё раз; за сессию не больше трёх. Стал ближе или пошёл сам — убирается.
   Молчит, когда метка ведёт не к делу: тревога (там она — укрытие), укрытие, урок со своей рукой, сцены, открытый список. Часы в это время стоят. */
export const LEAD = { FIRST: 10, AGAIN: 25, MAX: 3, STEP: 1, FAR: 2, SHOW: 12 };      // с; с; раз; м — «стал ближе»; м — ближе этого цель уже под рукой; с — дольше рука не висит

/** Часы без экрана: tick(dt, { quiet, to, long, going, tapped }) → показывать ли руку. long — метры дороги до цели. */
export function createLost(C = LEAD) {
  const X = { on: false, shown: 0, lost: 0 }; let best = Infinity, key = '', left = 0;
  const found = () => { X.on = false; X.lost = 0; };
  X.tick = (dt, { quiet = false, to = null, long = 0, going = false, tapped = false } = {}) => {
    if (going) { found(); best = Infinity; return false; } if (quiet || !to) return false;
    const k = to.map((v) => v.toFixed(1)).join(); if (k !== key) { key = k; best = long; }      // цель сменилась — часы не с нуля: блуждающему карточка меняет её на ходу
    if (long < C.FAR) { found(); best = long; return false; } if (long < best - C.STEP) { best = long; found(); return false; }
    if (X.on) { left -= dt; if (left <= 0) found(); return X.on; }
    X.lost += dt; if (X.shown < C.MAX && X.lost >= (tapped || X.shown ? C.AGAIN : C.FIRST)) { X.on = true; X.shown++; left = C.SHOW; } return X.on;
  };
  /** Дело сделано — человек не потерялся. */
  X.reset = () => { found(); best = Infinity; };
  return X;
}

export function createLead({ g, way, go, busy = () => false }) {
  const P = g.player, X = createLost(), text = { en: 'Tap the arrow: I’ll walk there myself', ru: 'Тапни по стрелке — дойду сам' }, root = g.hud.root; let hand = null;
  const show0 = g.guide.show; g.guide.show = (s) => show0(s ?? hand);      // учебник каждый кадр стирает подсказку — рука живёт внутри его вызова
  for (const k of ['deed.step', 'deed.done', 'yank']) g.on(k, X.reset);      // не 'grab': потерявшийся как раз и собирает что попало
  const quiet = () => !P.enabled || !!P.hide || g.hud.opened || busy() || way.alarm || way.close || !way.at || !!g.tutor?.hint?.() || root.classList.contains('show') || root.classList.contains('titled');
  g.onFrame((dt) => { const q = quiet(), on = X.tick(dt, { quiet: q, to: way.goal, long: way.long, going: go.on, tapped: go.tapped }); hand = on && !q ? { do: 'tap', at: `screen:${way.at.join()}`, text } : null; });
  return X;
}
