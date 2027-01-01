/* src/scope.js — главы на одном движке. Общие модули (экран, метка, тревога, багажник) держат один объект, а отвечает за него та глава, что сейчас идёт.
   follow(get) — «тот, кто сейчас»: чтение и запись уходят в get(). scoped(g, live) — кит для одной главы: события, такты и кадры приходят, только пока она идёт. */
export const follow = (get) => new Proxy({}, { get: (_, k) => get()?.[k], set: (_, k, v) => { const o = get(); if (o) o[k] = v; return true; }, has: (_, k) => { const o = get(); return !!o && k in o; } });
export function scoped(g, live) { return new Proxy(g, { get(o, k) { if (k === 'on') return (kind, fn) => o.on(kind, (e) => { if (live()) fn(e); }); if (k === 'onStep' || k === 'onFrame') return (fn) => o[k]((a, b) => { if (live()) fn(a, b); }); return o[k]; } }); }
