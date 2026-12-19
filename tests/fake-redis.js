'use strict';
/* Redis giả trong bộ nhớ, mô phỏng cách @upstash/redis tự giải mã JSON khi đọc. */
module.exports = function fakeRedis() {
  const hashes = new Map(), log = [];
  const parse = v => { try { return JSON.parse(v); } catch (e) { return v; } };
  return {
    log,
    async hget(k, f) { log.push('hget'); const h = hashes.get(k); return h && f in h ? parse(h[f]) : null; },
    async hset(k, obj) { log.push('hset'); hashes.set(k, Object.assign(hashes.get(k) || {}, obj)); return 1; },
    async hgetall(k) { log.push('hgetall'); const h = hashes.get(k); if (!h) return null; const o = {}; for (const f in h) o[f] = parse(h[f]); return o; },
    async expire(k, s) { log.push('expire:' + s); return 1; },
    async del(k) { log.push('del'); hashes.delete(k); return 1; }
  };
};
