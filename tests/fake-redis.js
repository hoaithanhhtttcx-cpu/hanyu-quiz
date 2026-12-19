'use strict';
/* Redis giả trong bộ nhớ, mô phỏng cách @upstash/redis tự giải mã JSON khi đọc. */
module.exports = function fakeRedis() {
  const hashes = new Map(), strings = new Map(), log = [];
  const parse = v => { try { return JSON.parse(v); } catch (e) { return v; } };
  return {
    log,
    async hget(k, f) { log.push('hget'); const h = hashes.get(k); return h && f in h ? parse(h[f]) : null; },
    async hset(k, obj) { log.push('hset'); hashes.set(k, Object.assign(hashes.get(k) || {}, obj)); return 1; },
    async hgetall(k) { log.push('hgetall'); const h = hashes.get(k); if (!h) return null; const o = {}; for (const f in h) o[f] = parse(h[f]); return o; },
    async expire(k, s) { log.push('expire:' + s); return 1; },
    async del(k) { log.push('del'); hashes.delete(k); strings.delete(k); return 1; },
    async get(k) { log.push('get'); return strings.has(k) ? parse(strings.get(k)) : null; },
    async set(k, v, o = {}) { log.push('set'); if (o.nx && strings.has(k)) return null; strings.set(k, typeof v === 'string' ? v : JSON.stringify(v)); return 'OK'; },
    async hdel(k, ...fs) { log.push('hdel'); const h = hashes.get(k); let n = 0; if (h) for (const f of fs) if (f in h) { delete h[f]; n++; } return n; },
    async incr(k) { log.push('incr'); const n = (parseInt(strings.get(k), 10) || 0) + 1; strings.set(k, String(n)); return n; },
    async hlen(k) { log.push('hlen'); const h = hashes.get(k); return h ? Object.keys(h).length : 0; },
    async hsetnx(k, f, v) { log.push('hsetnx'); const h = hashes.get(k) || {}; if (f in h) return 0; h[f] = v; hashes.set(k, h); return 1; }
  };
};
