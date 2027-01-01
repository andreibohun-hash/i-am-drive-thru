/* kit/sees.js — видит ли тебя персонаж: 0–1. У кого в руке горит фонарик, тот видит только то, на что светит; у остальных — глаза (npc.eyes).
   Край пятна на стене и край того, что видно, — один и тот же: вышел из света — вышел из взгляда. Без картинки: в node считается так же. */
import { clamp, smooth, add, sub, dot, len, DEG } from './math.js';

export const SEES = {
  NEAR: 2.2, FAR: 9, DIM: 0.35,      // м: ближе NEAR — полный счёт; у FAR остаётся DIM, дальше — ноль
  PARTS: { head: 0.4, belly: 0.4, feet: 0.2 }, FULL: 0.6,      // вклад каждой точки тела; с какой суммы видно целиком
  SMALL: 0.35,                       // м: вещь мельче этого не укрытие — луч проходит мимо
};
export function createSees({ W, torch }) {
  const P = W.player;
  const bodyOf = (x) => x === 'player' || x === P || !x ? P : typeof x === 'string' ? W.prop(x) ?? W.npc(x) : x.kind ? x : x.body;
  /** Три точки тела с поперечником: [имя, точка, радиус]. */
  const points = (o) => { const r = o.radius ?? 0.2, h = o === P ? P.eye : o.height; if (o.model) { const c = W.center(o); return [['belly', c, o.size * 0.3]]; } if (o === P && P.seat) return [['head', W.eye(), 0.14], ['belly', add(P.pos, [0, P.eye * 0.6, 0]), r * 0.8]]; const top = o === P ? W.eye() : W.headOf(o); return [['head', top, 0.14], ['belly', add(o.pos, [0, h * 0.6, 0]), r * 0.85], ['feet', add(o.pos, [0, 0.22, 0]), r * 0.5]]; };
  const open = (from, to, skip) => { for (let i = 0; i < 5; i++) { const h = W.ray(from, to, { ignore: skip }); if (h.clear) return null; const p = h.by?.kind === 'prop' ? W.prop(h.by.id) : null; if (!p || p.size >= SEES.SMALL) return h.by ?? { kind: 'world' }; skip.push(p.id); } return null; };
  /** Подробно: { k: 0–1, by: 'beam' | 'eyes' | null, dist, parts: { head, belly, feet }, block — что заслоняет }. */
  const detail = (who, x = 'player') => {
    const n = typeof who === 'string' ? W.npc(who) : who?.kind === 'npc' ? who : who?.body, o = bodyOf(x), R = { k: 0, by: null, dist: Infinity, parts: {}, block: null }; if (!n || !o || n.asleep || n.state !== 'up' && n.state !== 'rising') return R;
    const lamp = torch.by === n.id, from = lamp ? torch.at : W.headOf(n); R.dist = len(sub(o === P ? W.eye() : o.model ? W.center(o) : W.headOf(o), from)); if (o === P && P.hidden) return R;      // спрятался — не найдёт, сколько ни свети
    if (lamp && torch.level < 0.3) return R; R.by = lamp ? 'beam' : 'eyes'; const pts = points(o), lim = lamp ? torch.spread * DEG : n.fov / 2 * DEG, dir = lamp ? torch.dir : null, yaw = n.yaw + n.headYaw; let sum = 0, all = 0;
    for (const [name, p, r] of pts) {
      const w = SEES.PARTS[name], v = sub(p, from), D = Math.max(len(v), 1e-3); all += w; const a = lamp ? Math.acos(clamp(dot(dir, v) / D, -1, 1)) : Math.abs(Math.atan2(Math.sin(Math.atan2(v[0], v[2]) - yaw), Math.cos(Math.atan2(v[0], v[2]) - yaw)));
      const lit = 1 - smooth((a - Math.asin(Math.min(0.95, r / D)) * 0.8 - lim * 0.92) / (lim * 0.12)); if (lit <= 0) { R.parts[name] = 0; continue; } const b = open(from, p, [n.id, ...(P.held ? [P.held.id] : []), ...(o === P ? [] : [o.id])]); if (b) R.block ??= b; R.parts[name] = b ? 0 : lit; sum += b ? 0 : lit * w;
    }
    const far = lamp ? SEES.FAR : n.sight, dk = R.dist > far ? 0 : 1 - (1 - SEES.DIM) * clamp((R.dist - SEES.NEAR) / (far - SEES.NEAR)); R.k = clamp(sum / all / SEES.FULL) * dk; return R;
  };
  /** g.sees('mia') → 0–1: насколько ясно она видит игрока; g.sees('mia', 'mug') — вещь или другого человека. */
  const sees = (who, x) => detail(who, x).k; sees.detail = detail; return sees;
}
