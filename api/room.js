'use strict';
/*
 * Phòng thi trực tiếp (giống Kahoot): giáo viên mở phòng cho MỘT bài, học sinh quét QR vào phòng,
 * nhập tên rồi chờ; giáo viên bấm Bắt đầu và chuyển từng câu, cả lớp làm cùng một câu một lúc.
 * Lưu trong Upstash Redis như api/leaderboard.js.
 *
 *   GET  /api/room?code=1234            -> trạng thái công khai (học sinh hỏi mỗi ~1,5 giây; CDN giữ 1 giây)
 *   GET  /api/room?code=1234&host=1     -> trạng thái cho giáo viên (danh sách tên, số bạn đã trả lời); header x-host-key
 *   GET  /api/room?list=1               -> các phòng đang mở {rooms:[{code, lesson, state, qi, total, count, created}]}; header x-admin-token
 *   POST /api/room {action:'create', lesson, limits:[giây mỗi câu]}   header x-admin-token = ADMIN_TOKEN -> {code, hostKey, closed}
 *        Mở phòng mới thì tự đóng mọi phòng cũ còn mở (closed: mã các phòng vừa đóng).
 *   POST /api/room {action:'close', code}                             header x-admin-token -> đóng (kết thúc) một phòng
 *   POST /api/room {action:'join', code, name, pid}                   -> {me, room}
 *   POST /api/room {action:'answer', code, name, pid, qi, ok}         -> {pts, bonus, score, streak}
 *   POST /api/room {action:'start'|'reveal'|'next'|'end', code, qi}   header x-host-key
 *
 * Trạng thái phòng: lobby (chờ) -> question (câu qi, bắt đầu lúc qStart, hết giờ lúc qEnd) -> reveal (hiện đáp án)
 * -> question (câu tiếp) ... -> end.  Mỗi câu có 3 giây "chuẩn bị" (LEAD) để mọi máy kịp nhận câu và bắt đầu cùng lúc.
 * Thời gian trả lời đo bằng đồng hồ máy chủ, tính từ qStart.
 *
 * Dữ liệu: "room:<mã>" (JSON trạng thái), "room:<mã>:p" (hash người chơi, trường là tên viết thường),
 * "room:<mã>:a<qi>" (hash ai đã trả lời câu qi, để mỗi người chỉ trả lời một lần). Hết hạn sau 6 giờ.
 * Hash "live" (trường là mã phòng, giá trị {lesson, exp}): các phòng đang mở, để api/practice.js khoá chế độ
 * tự ôn của bài đó cho tới khi phòng kết thúc hoặc hết hạn.
 *
 * Lưu ý: đúng/sai do trình duyệt học sinh chấm rồi gửi lên (giống bảng xếp hạng), nên không chống gian lận triệt để.
 */
const crypto = require('crypto');

const MIN_LESSON = 13, MAX_LESSON = 25;
const TTL = 6 * 60 * 60;        // giây
const LEAD = 3000;              // ms chuẩn bị trước mỗi câu
const GRACE = 2500;             // ms nhận câu trả lời trễ sau khi hết giờ (độ trễ mạng)
const MAX_PLAYERS = 200;
const LIVE = 'live';
const rk = c => 'room:' + c, pk = c => 'room:' + c + ':p', ak = (c, i) => 'room:' + c + ':a' + i;

const clean = s => String(s == null ? '' : s).replace(/[|<>]/g, '').trim().slice(0, 20);
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const getCode = v => (/^\d{4}$/.test(String(v || '')) ? String(v) : null);
const okPid = v => /^[A-Za-z0-9_-]{6,40}$/.test(String(v || ''));

function parseJSON(v) {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } }
  return null;
}
function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  return b && typeof b === 'object' ? b : null;
}
function query(req) {
  try { return new URL(req.url, 'http://localhost').searchParams; } catch (e) { return new URLSearchParams(); }
}
function adminOk(req) {
  const want = process.env.ADMIN_TOKEN || '', got = String(req.headers['x-admin-token'] || '');
  return !!want && !!got && same(want, got);
}
const hostOk = (req, room) => same(sha(req.headers['x-host-key'] || ''), room.hostHash);

/* Điểm giống chế độ tự làm: đúng được 100, thêm tối đa 50 theo tốc độ, thêm thưởng chuỗi đúng liên tiếp. */
function points(ok, ms, limMs, streak) {
  if (!ok) return { pts: 0, bonus: 0 };
  const bonus = Math.min(50, (streak - 1) * 10);
  return { pts: 100 + Math.round(50 * Math.max(0, 1 - ms / limMs)) + bonus, bonus };
}
function ranking(h) {
  return Object.values(h || {}).map(parseJSON).filter(Boolean)
    .map(p => ({ name: clean(p.name), score: p.score || 0, correct: p.correct || 0, time: p.time || 0 }))
    .sort((a, b) => b.score - a.score || a.time - b.time || a.name.localeCompare(b.name));
}
function pub(room, now) {
  const live = room.state === 'question' || room.state === 'reveal';
  return { code: room.code, lesson: room.lesson, state: room.state, qi: room.qi, total: room.limits.length,
    limit: live ? room.limits[room.qi] : 0, qStart: live ? room.qStart : 0, qEnd: live ? room.qEnd : 0, now };
}
function toQuestion(room, qi, now) {
  room.state = 'question'; room.qi = qi;
  room.qStart = now + LEAD; room.qEnd = room.qStart + room.limits[qi] * 1000;
}

function makeHandler(getRedis, clock) {
  const nowMs = clock || Date.now;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const redis = getRedis();
      const load = async code => parseJSON(await redis.get(rk(code)));
      const markLive = (room, now) => room.state === 'end'
        ? redis.hdel(LIVE, room.code)
        : redis.hset(LIVE, { [room.code]: JSON.stringify({ lesson: room.lesson, exp: now + TTL * 1000 }) });
      const save = async (room, now) => { await redis.set(rk(room.code), JSON.stringify(room), { ex: TTL }); await markLive(room, now); };
      /* Các phòng đang mở, theo hash "live"; dọn luôn mục đã hết hạn hoặc không còn phòng. */
      const openRooms = async (now) => {
        const h = (await redis.hgetall(LIVE)) || {}, out = [], stale = [];
        for (const code of Object.keys(h)) {
          const x = parseJSON(h[code]), room = x && x.exp > now ? await load(code) : null;
          if (room && room.state !== 'end') out.push(room); else stale.push(code);
        }
        if (stale.length) await redis.hdel(LIVE, ...stale);
        return out;
      };

      if (req.method === 'GET') {
        const q = query(req);
        if (q.get('list') === '1') {
          if (!adminOk(req)) return res.status(401).json({ ok: false, error: 'token' });
          const rooms = await openRooms(nowMs());
          const out = [];
          for (const r of rooms) out.push({ code: r.code, lesson: r.lesson, state: r.state, qi: r.qi, total: r.limits.length,
            count: (await redis.hlen(pk(r.code))) || 0, created: r.created });
          out.sort((a, b) => b.created - a.created);
          return res.status(200).json({ ok: true, rooms: out });
        }
        const code = getCode(q.get('code'));
        if (!code) return res.status(400).json({ ok: false, error: 'code' });
        const room = await load(code);
        if (!room) return res.status(404).json({ ok: false, error: 'room' });
        const now = nowMs();
        if (q.get('host') === '1') {
          if (!hostOk(req, room)) return res.status(401).json({ ok: false, error: 'host' });
          const players = ranking(await redis.hgetall(pk(code)));
          const answered = room.state === 'question' || room.state === 'reveal' ? (await redis.hlen(ak(code, room.qi))) || 0 : 0;
          return res.status(200).json({ ok: true, ...pub(room, now), players, answered });
        }
        res.setHeader('Cache-Control', 'public, s-maxage=1');
        const out = { ok: true, ...pub(room, now) };
        if (room.state === 'reveal' || room.state === 'end') {
          out.ranking = ranking(await redis.hgetall(pk(code))).slice(0, MAX_PLAYERS);
          out.count = out.ranking.length;
        } else out.count = (await redis.hlen(pk(code))) || 0;
        return res.status(200).json(out);
      }

      if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ ok: false, error: 'method' }); }
      const b = readBody(req);
      if (!b) return res.status(400).json({ ok: false, error: 'body' });
      const now = nowMs();

      if (b.action === 'create') {
        if (!process.env.ADMIN_TOKEN) return res.status(403).json({ ok: false, error: 'chua-cau-hinh-ADMIN_TOKEN' });
        if (!adminOk(req)) return res.status(401).json({ ok: false, error: 'token' });
        const lesson = parseInt(b.lesson, 10);
        if (!(lesson >= MIN_LESSON && lesson <= MAX_LESSON)) return res.status(400).json({ ok: false, error: 'lesson' });
        const limits = Array.isArray(b.limits) ? b.limits.map(x => Math.round(Number(x))) : [];
        if (!limits.length || limits.length > 40 || !limits.every(x => x >= 5 && x <= 120)) return res.status(400).json({ ok: false, error: 'limits' });
        const hostKey = crypto.randomBytes(16).toString('hex');
        for (let tries = 0; tries < 30; tries++) {
          const code = String(1000 + crypto.randomInt(9000));
          const room = { code, lesson, limits, state: 'lobby', qi: -1, qStart: 0, qEnd: 0, hostHash: sha(hostKey), created: now };
          const r = await redis.set(rk(code), JSON.stringify(room), { nx: true, ex: TTL });
          if (r) {
            await markLive(room, now);
            const closed = [];   // mở phòng mới thì đóng các phòng cũ còn mở
            for (const old of await openRooms(now)) {
              if (old.code === code) continue;
              old.state = 'end'; await save(old, now); closed.push(old.code);
            }
            return res.status(200).json({ ok: true, code, hostKey, closed, room: pub(room, now) });
          }
        }
        return res.status(503).json({ ok: false, error: 'busy' });
      }

      const code = getCode(b.code);
      if (!code) return res.status(400).json({ ok: false, error: 'code' });

      if (b.action === 'close') {
        if (!adminOk(req)) return res.status(401).json({ ok: false, error: 'token' });
        const old = await load(code);
        if (!old) { await redis.hdel(LIVE, code); return res.status(404).json({ ok: false, error: 'room' }); }
        if (old.state !== 'end') { old.state = 'end'; await save(old, now); }
        return res.status(200).json({ ok: true, room: pub(old, now) });
      }

      const room = await load(code);
      if (!room) return res.status(404).json({ ok: false, error: 'room' });

      if (b.action === 'join') {
        const name = clean(b.name);
        if (!name) return res.status(400).json({ ok: false, error: 'name' });
        if (!okPid(b.pid)) return res.status(400).json({ ok: false, error: 'pid' });
        if (room.state === 'end') return res.status(409).json({ ok: false, error: 'ended' });
        const field = name.toLowerCase();
        let me = parseJSON(await redis.hget(pk(code), field));
        if (me && me.pid !== b.pid) return res.status(409).json({ ok: false, error: 'name-taken' });
        if (!me) {
          if (((await redis.hlen(pk(code))) || 0) >= MAX_PLAYERS) return res.status(409).json({ ok: false, error: 'full' });
          me = { name, pid: b.pid, score: 0, correct: 0, streak: 0, best: 0, time: 0, lq: -1 };
          await redis.hset(pk(code), { [field]: JSON.stringify(me) });
          await redis.expire(pk(code), TTL);
        }
        return res.status(200).json({ ok: true, me: { name: me.name, score: me.score, correct: me.correct, streak: me.streak }, room: pub(room, now) });
      }

      if (b.action === 'answer') {
        const qi = parseInt(b.qi, 10), field = clean(b.name).toLowerCase();
        if (room.state !== 'question' || room.qi !== qi) return res.status(409).json({ ok: false, error: 'closed' });
        if (now > room.qEnd + GRACE) return res.status(409).json({ ok: false, error: 'late' });
        const me = parseJSON(await redis.hget(pk(code), field));
        if (!me || me.pid !== b.pid) return res.status(403).json({ ok: false, error: 'player' });
        const first = await redis.hsetnx(ak(code, qi), field, '1');
        await redis.expire(ak(code, qi), TTL);
        if (!first) return res.status(409).json({ ok: false, error: 'answered' });
        const ok = b.ok === true, limMs = room.limits[qi] * 1000;
        const ms = Math.min(Math.max(0, now - room.qStart), limMs);
        me.streak = ok ? (me.lq === qi - 1 ? me.streak : 0) + 1 : 0;   // bỏ câu trước thì mất chuỗi
        me.best = Math.max(me.best || 0, me.streak);
        const p = points(ok, ms, limMs, me.streak);
        me.score += p.pts; if (ok) { me.correct++; me.time += ms; } me.lq = qi;   // thời gian chỉ cộng câu đúng: bằng điểm thì ai đúng nhanh hơn xếp trên
        await redis.hset(pk(code), { [field]: JSON.stringify(me) });
        return res.status(200).json({ ok: true, pts: p.pts, bonus: p.bonus, score: me.score, streak: me.streak });
      }

      if (['start', 'reveal', 'next', 'end'].includes(b.action)) {
        if (!hostOk(req, room)) return res.status(401).json({ ok: false, error: 'host' });
        const qi = parseInt(b.qi, 10);
        if (b.action === 'start') {
          if (room.state !== 'lobby') return res.status(409).json({ ok: false, error: 'state' });
          toQuestion(room, 0, now);
        } else if (b.action === 'reveal') {
          if (room.state !== 'question' || room.qi !== qi) return res.status(409).json({ ok: false, error: 'state' });
          room.state = 'reveal';
        } else if (b.action === 'next') {
          if (room.state !== 'reveal' || room.qi !== qi) return res.status(409).json({ ok: false, error: 'state' });
          if (qi + 1 < room.limits.length) toQuestion(room, qi + 1, now); else room.state = 'end';
        } else room.state = 'end';
        await save(room, now);
        return res.status(200).json({ ok: true, room: pub(room, now) });
      }
      return res.status(400).json({ ok: false, error: 'action' });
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
module.exports.LEAD = LEAD;
