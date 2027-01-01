/* kit/edge.js — где на экране показать точку мира: она сама или стрелка у края, куда повернуть. Без DOM: проверяется в test.mjs. */
import { clamp } from './math.js';
/** s — { x, y, front } из view.toScreen; v — [dx, dz] от игрока до точки; yaw — взгляд; size — экран; was — прошлый ответ: у самой границы и ровно за спиной сторона не дрожит.
    → { x, y, out: null | 'left' | 'right' | 'up' | 'down' } */
export function edgeOf(s, v, yaw, [X, Y], was = null, pad = 46) {
  const g = was && !was.out ? -10 : 8, L = pad + g, inX = s.front && s.x > L && s.x < X - L, inY = s.y > 58 + g && s.y < Y - 20 - g; if (inX && inY) return { x: s.x, y: s.y, out: null };
  if (inX) { const up = s.y < Y / 2; return { x: s.x, y: up ? 92 : Y * 0.7, out: up ? 'up' : 'down' }; }
  const right = v[0] * Math.cos(yaw) - v[1] * Math.sin(yaw), fwd = -(v[0] * Math.sin(yaw) + v[1] * Math.cos(yaw)), back = fwd < 0 && Math.abs(right) < -fwd * 0.18, out = back && (was?.out === 'left' || was?.out === 'right') ? was.out : right < 0 ? 'left' : 'right';
  return { x: out === 'left' ? pad : X - pad, y: s.front ? clamp(s.y, Y * 0.3, Y * 0.5) : Y * 0.42, out };
}
