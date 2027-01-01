/* src/tutor.js — первая минута: бургер мистеру Тексу (взмах) → щупальце → ролик → Гэри → LOOK BUSY! → виновата корова → список дел. Провалить нельзя. */
export function createTutorial({ g, D, X, C, T, boss, way, screen, L }) {
  const root = g.hud.root, S = { over: false }, on = () => !!g.tutor?.active, here = () => C.street.here() === 'tex';
  g.on('boss.busy', () => { S.busy = true; }); const show0 = g.guide.show; g.guide.show = (s) => { if (!s || !on() || s.at === undefined || typeof s.at === 'string') return show0(s); const o = { ...s, at: undefined }; if (T.on) return show0({ ...o, do: 'none', text: null }); if (X.now) return show0({ ...o, do: 'hold', at: 'btn:grab' }); return show0({ ...o, do: 'none' }); };
  g.on('deed.done', (e) => { if (e.id === 'toss' && on()) D.school(1); }); g.on('scene.end', (e) => { if (e.id === 'toss' && on()) { boss.nofail = true; X.freeze = true; boss.noise('any', { force: true, soon: 0.5 }); } }); g.on('boss.gone', () => { boss.nofail = false; if (!on() && !S.wait) return; S.over = true; S.wait = false; X.freeze = false; D.school(2); });
  g.tutorial([
    { id: 'toss', text: { en: 'HOLD and FLICK UP', ru: 'ДЕРЖИ и ВЗМАХНИ ВВЕРХ' }, at: () => X.guide().to, when: () => D.state.done.has('toss'), need: here, wait: 0.2 },
    { id: 'busy', text: { en: 'The boss! LOOK BUSY!', ru: 'Босс! СДЕЛАЙ ВИД!' }, at: 'btn:grab', when: () => S.busy || S.over, need: () => boss.hot(), wait: 0.1, early: true },
    { id: 'wait', do: 'none', when: () => S.over, wait: 0.2, early: true },
  ], { onDone: (e) => { root.classList.remove('lesson'); boss.nofail = false; X.freeze = false; if (D.state.school < 2) D.state.school = 2; if (!e?.skipped) g.after(0.5, () => screen.open(7)); } });
  g.onStep(() => { const a = on(); root.classList.toggle('lesson', a); }); void way; void L;
  T.lesson = on; return { want: () => null, begin: () => { D.pick('toss'); } };
}
