/* src/talk.js — реплики: облачко над говорящим, одно на человека, всегда целиком в кадре и не на карточке. Голос и рот — у кита (n.say), место — здесь. Общее для глав. */
export function createTalk({ g, L }) {
  const root = g.hud.root, list = new Map(), T = {}; let card = null;
  /** who — ключ; at() → точка головы; n — персонаж кита (шевелит ртом), voice — голос, если персонажа нет. loud — крупно. */
  T.say = (who, text, sec, { at, n = null, voice = 'man', mood = 'happy', loud = false } = {}) => {
    const s = L(text); sec ??= Math.min(5, 1.3 + s.length * 0.05); let b = list.get(who); if (!b) { b = { e: document.createElement('div') }; root.append(b.e); list.set(who, b); } Object.assign(b, { at, to: g.now + sec }); b.off = b.was = null; b.e.className = 'talk on' + (loud ? ' loud' : ''); b.e.textContent = s; void b.e.offsetWidth; b.w = b.e.offsetWidth; b.h = b.e.offsetHeight; b.e.style.animation = 'none'; void b.e.offsetWidth; b.e.style.animation = '';
    if (n) n.say(s, sec); else if (voice) g.audio.voice(voice, mood, { sec: Math.min(1.6, 0.3 + s.length * 0.035), pos: at() }); return sec;
  };
  T.quiet = (who) => { for (const [k, b] of list) if (!who || k === who) b.to = 0; }; T.on = (who) => (who ? list.get(who)?.to > g.now : [...list.values()].some((b) => b.to > g.now));
  T.frame = () => {
    const [W, H] = g.view.size; card ??= root.querySelector('.deeds'); const left = card && !root.classList.contains('show') && !root.classList.contains('lesson') ? card.offsetLeft + card.offsetWidth + 8 : 10, top = root.classList.contains('hot') ? 78 : root.querySelector('.tell.on, .gest-cap') ? 62 : 10, set = [];
    for (const b of list.values()) { const on = b.to > g.now; if (on !== b.was) { b.was = on; b.e.classList.toggle('on', on); } if (!on) continue; const p = b.at(), s = g.view.toScreen([p[0], p[1] + 0.42, p[2]]), P = g.player; let x = s.x, y = s.y, off = false; if (!s.front || x < -60 || x > W + 60) { const r = (p[0] - P.pos[0]) * Math.cos(P.yaw) - (p[2] - P.pos[2]) * Math.sin(P.yaw) > 0; x = r ? W : 0; y = H * 0.4; off = true; } if (off !== b.off) { b.off = off; b.e.classList.toggle('off', off); }
      if (off && root.classList.contains('show')) { b.e.style.transform = 'translate(-999px, 0)'; continue; } const hw = b.w / 2; x = Math.max(left + hw, Math.min(W - 118 - hw, x)); y = Math.max(top + b.h, Math.min(H * 0.72, y)); for (const q of set) if (Math.abs(q.x - x) < q.hw + hw && Math.abs(q.y - y) < Math.max(q.h, b.h) + 4) y = q.y + b.h + 8; set.push({ x, y, hw, h: b.h }); b.e.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`; }
  };
  return T;
}
