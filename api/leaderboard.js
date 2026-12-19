'use strict';
/*
 * Bảng xếp hạng chung chạy trên Vercel Functions, lưu bằng Upstash Redis
 * (tích hợp "Upstash for Redis" của Vercel Marketplace, tự đặt KV_REST_API_URL và KV_REST_API_TOKEN).
 *
 *   GET    /api/leaderboard?lesson=16   -> {ok, lesson, rows:[{id,name,score,time,correct}]}
 *   POST   /api/leaderboard             -> body {id,lesson,name,score,time,correct}; mỗi tên chỉ giữ kết quả tốt nhất
 *   DELETE /api/leaderboard?lesson=16   -> xoá bảng; cần header x-admin-token trùng biến môi trường ADMIN_TOKEN
 *
 * Dữ liệu: một hash Redis cho mỗi bài, khoá "lb:<bài>", trường là tên viết thường, giá trị là JSON.
 * Hết hạn sau 30 ngày kể từ lần ghi cuối.
 *
 * Tiết kiệm chi phí: các lệnh GET được CDN của Vercel giữ 5 giây, nên dù cả lớp cùng tải bảng
 * thì Redis chỉ bị hỏi khoảng một lần mỗi 5 giây cho mỗi bài.
 *
 * Lưu ý: điểm do trình duyệt tính và gửi lên, nên API chỉ kiểm tra tính hợp lý, không chống gian lận triệt để.
 */
const crypto = require('crypto');

const MIN_LESSON = 13, MAX_LESSON = 25;
const MAX_Q = 20;
const MAX_SCORE = 3900;          // 20 câu x (100 + 50 thưởng tốc độ) + 850 thưởng chuỗi đúng
const MIN_TIME = 5000;           // ms, nhanh hơn mức này là không thể
const MAX_TIME = 1000000;        // ms
const TTL = 60 * 60 * 24 * 30;   // giây
const key = l => 'lb:' + l;

const clean = s => String(s == null ? '' : s).replace(/[|<>]/g, '').trim().slice(0, 20);
const num = v => (typeof v === 'number' ? v : parseFloat(v));
const better = (a, b) => a.score > b.score || (a.score === b.score && a.time < b.time);

function parseJSON(v) {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
  return null;
}
function getLesson(req) {
  let l;
  try { l = new URL(req.url, 'http://localhost').searchParams.get('lesson'); } catch (e) { l = null; }
  l = parseInt(l, 10);
  return l >= MIN_LESSON && l <= MAX_LESSON ? l : null;
}
function validate(b) {
  if (!b || typeof b !== 'object') return { error: 'body' };
  const lesson = parseInt(b.lesson, 10);
  if (!(lesson >= MIN_LESSON && lesson <= MAX_LESSON)) return { error: 'lesson' };
  const name = clean(b.name);
  if (!name) return { error: 'name' };
  const id = String(b.id || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return { error: 'id' };
  const score = Math.round(num(b.score)), correct = Math.round(num(b.correct)), time = Math.round(num(b.time));
  if (![score, correct, time].every(Number.isFinite)) return { error: 'number' };
  if (correct < 0 || correct > MAX_Q) return { error: 'correct' };
  if (score < 0 || score > MAX_SCORE) return { error: 'score' };
  if (score > correct * 150 + 850 || (correct === 0 && score !== 0)) return { error: 'score' };
  if (time < MIN_TIME || time > MAX_TIME) return { error: 'time' };
  return { entry: { id, lesson, name, score, time, correct, ts: Date.now() } };
}
function adminOk(req) {
  const want = process.env.ADMIN_TOKEN || '';
  const got = String(req.headers['x-admin-token'] || '');
  if (!want || !got) return false;
  const a = Buffer.from(want), b = Buffer.from(got);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  return b && typeof b === 'object' ? b : null;
}

function makeHandler(getRedis) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const redis = getRedis();
      if (req.method === 'GET') {
        const lesson = getLesson(req);
        if (!lesson) return res.status(400).json({ ok: false, error: 'lesson' });
        res.setHeader('Cache-Control', 'public, s-maxage=5, stale-while-revalidate=10');
        const h = (await redis.hgetall(key(lesson))) || {};
        const rows = Object.values(h).map(parseJSON).filter(Boolean)
          .map(r => ({ id: String(r.id || ''), name: clean(r.name), score: Number(r.score) || 0, time: Number(r.time) || 0, correct: Number(r.correct) || 0 }))
          .sort((a, b) => b.score - a.score || a.time - b.time).slice(0, 100);
        return res.status(200).json({ ok: true, lesson, rows });
      }
      if (req.method === 'POST') {
        const v = validate(readBody(req));
        if (v.error) return res.status(400).json({ ok: false, error: v.error });
        const e = v.entry, k = key(e.lesson), field = e.name.toLowerCase();
        const prev = parseJSON(await redis.hget(k, field));
        if (prev && !better(e, prev)) return res.status(200).json({ ok: true, saved: false });
        await redis.hset(k, { [field]: JSON.stringify(e) });
        await redis.expire(k, TTL);
        return res.status(200).json({ ok: true, saved: true });
      }
      if (req.method === 'DELETE') {
        if (!process.env.ADMIN_TOKEN) return res.status(403).json({ ok: false, error: 'chua-cau-hinh-ADMIN_TOKEN' });
        if (!adminOk(req)) return res.status(401).json({ ok: false, error: 'token' });
        const lesson = getLesson(req);
        if (!lesson) return res.status(400).json({ ok: false, error: 'lesson' });
        await redis.del(key(lesson));
        return res.status(200).json({ ok: true });
      }
      res.setHeader('Allow', 'GET, POST, DELETE');
      return res.status(405).json({ ok: false, error: 'method' });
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
module.exports.validate = validate;
