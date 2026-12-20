'use strict';
/*
 * Mở cho ôn tập: bài nào học sinh được tự làm ở trang ôn tập (/on-tap).
 * - Bài mới mặc định KHOÁ: học sinh chỉ làm được trong phòng thi do giáo viên mở.
 * - Giáo viên mở/khoá từng bài cho tự ôn ở trang giáo viên (api/admin.js, cần đăng nhập).
 * - Khi có phòng thi đang mở cho một bài, bài đó tự khoá cho tới khi phòng kết thúc hoặc hết hạn,
 *   kể cả khi giáo viên đã mở cho tự ôn (api/room.js ghi danh sách phòng đang mở vào hash "live").
 *
 *   GET /api/practice   -> {ok, open:[16], live:[17]}  (CDN giữ 3 giây)
 *
 * Một bài được tự ôn khi nằm trong open và không nằm trong live.
 * Dữ liệu: hash "practice" (trường là số bài, giá trị "1"), hash "live" (trường là mã phòng, giá trị {lesson, exp, owner}).
 *
 * Lưu ý: câu hỏi vẫn nằm trong file JS công khai của trang, nên khoá này chỉ chặn ở giao diện,
 * không ngăn được người mở mã nguồn trang.
 */
const MIN_LESSON = 13, MAX_LESSON = 25;
const OPEN_KEY = 'practice', LIVE_KEY = 'live';

function parseJSON(v) {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
  return null;
}
const okLesson = l => Number.isInteger(l) && l >= MIN_LESSON && l <= MAX_LESSON;

/* Đọc trạng thái; dọn luôn các phòng đã quá hạn trong hash "live". */
async function readState(redis, now) {
  const [openH, liveH] = await Promise.all([redis.hgetall(OPEN_KEY), redis.hgetall(LIVE_KEY)]);
  const open = Object.keys(openH || {}).map(Number).filter(okLesson).sort((a, b) => a - b);
  const live = new Set(), stale = [];
  for (const [code, v] of Object.entries(liveH || {})) {
    const x = parseJSON(v);
    if (x && okLesson(x.lesson) && x.exp > now) live.add(x.lesson); else stale.push(code);
  }
  if (stale.length) { try { await redis.hdel(LIVE_KEY, ...stale); } catch (e) {} }
  return { open, live: [...live].sort((a, b) => a - b) };
}
/* Giáo viên mở/khoá một bài (gọi từ api/admin.js). Trả mã lỗi hoặc null. */
async function setOpen(redis, lesson, open) {
  lesson = parseInt(lesson, 10);
  if (!okLesson(lesson)) return 'lesson';
  if (typeof open !== 'boolean') return 'open';
  if (open) await redis.hset(OPEN_KEY, { [lesson]: '1' });
  else await redis.hdel(OPEN_KEY, String(lesson));
  return null;
}

function makeHandler(getRedis, clock) {
  const nowMs = clock || Date.now;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'method' }); }
      const st = await readState(getRedis(), nowMs());
      res.setHeader('Cache-Control', 'public, s-maxage=3');
      return res.status(200).json({ ok: true, ...st });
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
module.exports.readState = readState;
module.exports.setOpen = setOpen;
