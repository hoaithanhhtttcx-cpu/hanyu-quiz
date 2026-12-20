'use strict';
/*
 * Bài học tải lên từ file Excel (trang giáo viên, tab Bài học). Bài dùng chung cả tổ.
 * GET /api/lessons -> {ok, lessons:{N: {n,title,name,tips,forms,qs,by,at,ver}}, deleted:[N]}
 *   Trang học sinh/giáo viên nạp sau các file js/data/lessonN.js: bài ở đây thay bài cùng số trong file, bài trong deleted bị ẩn.
 *   CDN giữ 5 giây; trang giáo viên thêm ?t=... để lấy bản mới nhất.
 * Ghi (xuất bản, quay lại bản trước, xoá) ở api/admin.js, dùng store() bên dưới.
 *
 * Dữ liệu: hash "lessons" (trường = số bài, giá trị = bản đang dùng, hoặc {deleted:true,...}),
 * hash "lessonhist:<N>" (trường = ver, giá trị = các bản trước, giữ 5 bản mới nhất),
 * hash "lessonfiles" (trường = "<N>:<ver>", giá trị = file Excel gốc dạng base64, để giáo viên tải về sửa tiếp).
 */
const LS = 'lessons', HK = n => 'lessonhist:' + n, FK = 'lessonfiles', KEEP = 5;

function parseJSON(v) {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
  return null;
}

function store(redis) {
  const all = async () => {
    const h = (await redis.hgetall(LS)) || {}, out = {};
    for (const k of Object.keys(h)) { const x = parseJSON(h[k]); if (x) out[k] = x; }
    return out;
  };
  const get = async n => parseJSON(await redis.hget(LS, String(n)));
  const hist = async n => {
    const h = (await redis.hgetall(HK(n))) || {};
    return Object.keys(h).map(k => parseJSON(h[k])).filter(Boolean).sort((a, b) => b.ver - a.ver);
  };
  /* Cất bản đang dùng vào lịch sử (giữ KEEP bản), xoá file của các bản bị bỏ. */
  async function archive(n) {
    const cur = await get(n);
    if (!cur) return;
    await redis.hset(HK(n), { [String(cur.ver)]: JSON.stringify(cur) });
    const old = (await hist(n)).slice(KEEP);
    for (const x of old) { await redis.hdel(HK(n), String(x.ver)); await redis.hdel(FK, n + ':' + x.ver); }
  }
  const nextVer = async (n, now) => Math.max(now, ((await get(n)) || {}).ver + 1 || 0, ...((await hist(n)).map(x => x.ver + 1)));
  async function publish(lesson, file, by, now) {
    const n = lesson.n;
    const ver = await nextVer(n, now);
    await archive(n);
    const entry = { ...lesson, by, at: now, ver, file: !!file };
    await redis.hset(LS, { [String(n)]: JSON.stringify(entry) });
    if (file) await redis.hset(FK, { [n + ':' + ver]: file });
    return entry;
  }
  async function remove(n, by, now) {
    const ver = await nextVer(n, now);
    await archive(n);
    const entry = { n, deleted: true, by, at: now, ver };
    await redis.hset(LS, { [String(n)]: JSON.stringify(entry) });
    return entry;
  }
  /* Quay lại bản trước: lấy bản mới nhất trong lịch sử; không còn lịch sử thì bỏ bản tải lên, dùng lại bài có sẵn trong mã nguồn. */
  async function revert(n) {
    const cur = await get(n);
    if (!cur) return 'none';
    const prev = (await hist(n))[0];
    if (cur.file) await redis.hdel(FK, n + ':' + cur.ver);
    if (prev) { await redis.hset(LS, { [String(n)]: JSON.stringify(prev) }); await redis.hdel(HK(n), String(prev.ver)); }
    else await redis.hdel(LS, String(n));
    return null;
  }
  const file = async n => { const cur = await get(n); return cur && cur.file ? redis.hget(FK, n + ':' + cur.ver) : null; };
  return { all, get, hist, publish, remove, revert, file };
}

function makeHandler(getRedis) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'method' }); }
    try {
      const h = await store(getRedis()).all(), lessons = {}, deleted = [];
      for (const k of Object.keys(h)) {
        const x = h[k];
        if (x.deleted) deleted.push(Number(k));
        else if (Array.isArray(x.qs)) { const { file, ...pub } = x; lessons[k] = pub; }
      }
      res.setHeader('Cache-Control', 'public, s-maxage=5, stale-while-revalidate=30');
      return res.status(200).json({ ok: true, lessons, deleted });
    } catch (err) {
      return res.status(500).json({ ok: false, error: 'server' });
    }
  };
}

let _redis = null;
function realRedis() {
  if (!_redis) { const { Redis } = require('@upstash/redis'); _redis = Redis.fromEnv(); }
  return _redis;
}

module.exports = makeHandler(realRedis);
module.exports.makeHandler = makeHandler;
module.exports.store = store;
