'use strict';
/*
 * Phòng thi trực tiếp (giống Kahoot): giáo viên mở phòng cho MỘT bài, học sinh quét QR vào phòng,
 * nhập tên rồi chờ; giáo viên bấm Bắt đầu và chuyển từng câu, cả lớp làm cùng một câu một lúc.
 * Lưu trong Upstash Redis như api/leaderboard.js.
 *
 * File này chỉ có phần của HỌC SINH (không cần đăng nhập):
 *   GET  /api/room?code=1234                                  -> trạng thái công khai (học sinh hỏi mỗi ~1,5 giây; CDN giữ 1 giây).
 *                                                                Lúc phòng đang chờ (lobby) kèm names: tên các bạn đã vào (chỉ tên, theo thứ tự vào phòng).
 *   POST /api/room {action:'join', code, name, pid}           -> {me, room}; me.ans = {qi, ok, pts, bonus} nếu đã trả lời câu đang làm
 *                                                                (tải lại trang, hoặc trả lời ở tab khác). Chỉ có trong join, không có trong GET (GET bị CDN giữ chung).
 *   POST /api/room {action:'answer', code, name, pid, qi, ok} -> {pts, bonus, score, streak}
 *   POST /api/room {action:'rename', code, name, pid, newName} -> {me:{name}, room}; chỉ khi phòng đang chờ, tên mới trùng người khác thì 409 name-taken
 * Mở, điều khiển, đóng phòng nằm ở api/admin.js (cần đăng nhập), dùng chung các hàm trong store() bên dưới.
 *
 * Trạng thái phòng: lobby (chờ) -> question (câu qi, bắt đầu lúc qStart, hết giờ lúc qEnd) -> reveal (hiện đáp án)
 * -> question (câu tiếp) ... -> end.  Mỗi câu có 3 giây "chuẩn bị" (LEAD) để mọi máy kịp nhận câu và bắt đầu cùng lúc.
 * Thời gian trả lời đo bằng đồng hồ máy chủ, tính từ qStart.
 *
 * Dữ liệu: "room:<mã>" (JSON trạng thái, có owner = tài khoản giáo viên đã mở phòng),
 * "room:<mã>:p" (hash người chơi, trường là tên viết thường; giá trị có t = lúc vào phòng),
 * "room:<mã>:a<qi>" (hash ai đã trả lời câu qi, để mỗi người chỉ trả lời một lần; giá trị {ok, pts, bonus},
 * bản cũ là "1"). Hết hạn sau 3 giờ.
 * Hash "live" (trường là mã phòng, giá trị {lesson, exp, owner}): các phòng đang mở, để liệt kê phòng của từng
 * giáo viên và để api/practice.js khoá chế độ tự ôn của bài đó cho tới khi phòng kết thúc hoặc hết hạn.
 *
 * Chống phá: lọc tên tục (badName), tối đa 20 tên mới / 10 giây từ một địa chỉ mạng, giáo viên mời ra (kick, tên vào "room:<mã>:k").
 * Lưu ý: đúng/sai do trình duyệt học sinh chấm rồi gửi lên (giống bảng xếp hạng), nên không chống gian lận triệt để.
 */
const crypto = require('crypto');

const MIN_LESSON = 13, MAX_LESSON = 25;
const TTL = 3 * 60 * 60;        // giây
const LEAD = 3000;              // ms chuẩn bị trước mỗi câu
const GRACE = 2500;             // ms nhận câu trả lời trễ sau khi hết giờ (độ trễ mạng)
const MAX_PLAYERS = 55;
const LIVE = 'live';
const rk = c => 'room:' + c, pk = c => 'room:' + c + ':p', ak = (c, i) => 'room:' + c + ':a' + i;
const kk = c => 'room:' + c + ':k';   // hash tên (viết thường) đã bị giáo viên mời ra: không vào lại bằng tên đó
const JOIN_MAX = 20, JOIN_WIN = 10;   // tối đa 20 tên mới từ cùng một địa chỉ mạng trong 10 giây (cả lớp chung wifi vẫn đủ)
const clientIp = req => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '').split(',')[0].trim() || 'unknown';

/* Lọc tên tục: từ có dấu (so nguyên từ), từ viết tắt không dấu (so nguyên từ), cụm viết liền, và vài cụm tiếng Trung.
   Không so "lon", "cac", "deo", "buoi" không dấu vì trùng tên/từ bình thường. */
const BAD_VI = ['lồn', 'cặc', 'buồi', 'đéo', 'đụ', 'địt', 'đĩ', 'cứt', 'ỉa', 'đái'];
const BAD_ASCII = ['dm', 'dcm', 'dkm', 'dmm', 'đm', 'đcm', 'đkm', 'vcl', 'vkl', 'vl', 'cl', 'clm', 'clgt', 'fuck', 'fck', 'shit', 'bitch', 'ditme', 'cailon'];
const BAD_JOINED = ['ditme', 'ditmia', 'ditcon', 'dumay', 'dume', 'cailon', 'fuck', 'shit', 'bitch', 'occho'];
const BAD_ZH = ['操你', '傻逼', '妈的', '他妈', '屌', '鸡巴', '肏'];
const strip = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
function badName(name) {
  const low = String(name || '').toLowerCase().normalize('NFC');
  if (BAD_ZH.some(w => low.includes(w))) return true;
  const toks = low.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (toks.some(t => BAD_VI.includes(t) || BAD_ASCII.includes(t) || BAD_ASCII.includes(strip(t)))) return true;
  const joined = strip(low).replace(/[^a-z0-9]/g, '');
  return BAD_JOINED.some(w => joined.includes(w));
}

const clean = s => String(s == null ? '' : s).replace(/[|<>]/g, '').trim().slice(0, 20);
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
/* Tên các bạn trong phòng chờ, theo thứ tự vào phòng (không có pid, điểm). */
function lobbyNames(h) {
  return Object.values(h || {}).map(parseJSON).filter(Boolean)
    .sort((a, b) => (a.t || 0) - (b.t || 0) || clean(a.name).localeCompare(clean(b.name)))
    .map(p => clean(p.name)).filter(Boolean).slice(0, MAX_PLAYERS);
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

/* Thao tác phòng dùng chung cho api/room.js và api/admin.js. */
function store(redis) {
  const load = async code => parseJSON(await redis.get(rk(code)));
  const markLive = (room, now) => room.state === 'end'
    ? redis.hdel(LIVE, room.code)
    : redis.hset(LIVE, { [room.code]: JSON.stringify({ lesson: room.lesson, exp: now + TTL * 1000, owner: room.owner || '' }) });
  const save = async (room, now) => { await redis.set(rk(room.code), JSON.stringify(room), { ex: TTL }); await markLive(room, now); };
  /* Các phòng chưa kết thúc, theo hash "live"; dọn luôn mục đã hết hạn hoặc không còn phòng. */
  async function openRooms(now) {
    const h = (await redis.hgetall(LIVE)) || {}, out = [], stale = [];
    for (const code of Object.keys(h)) {
      const x = parseJSON(h[code]), room = x && x.exp > now ? await load(code) : null;
      if (room && room.state !== 'end') out.push(room); else stale.push(code);
    }
    if (stale.length) await redis.hdel(LIVE, ...stale);
    return out;
  }
  /* Mở phòng; trả {room} hoặc {error}. */
  async function create(lesson, limitsIn, owner, now) {
    lesson = parseInt(lesson, 10);
    if (!(lesson >= MIN_LESSON && lesson <= MAX_LESSON)) return { error: 'lesson' };
    const limits = Array.isArray(limitsIn) ? limitsIn.map(x => Math.round(Number(x))) : [];
    if (!limits.length || limits.length > 40 || !limits.every(x => x >= 5 && x <= 120)) return { error: 'limits' };
    for (let tries = 0; tries < 30; tries++) {
      const code = String(1000 + crypto.randomInt(9000));
      const room = { code, lesson, limits, state: 'lobby', qi: -1, qStart: 0, qEnd: 0, owner, created: now };
      if (await redis.set(rk(code), JSON.stringify(room), { nx: true, ex: TTL })) { await markLive(room, now); return { room }; }
    }
    return { error: 'busy' };
  }
  /* Giáo viên điều khiển: start | reveal | next | end. Trả mã lỗi hoặc null; đã lưu nếu thành công. */
  async function control(room, action, qi, now) {
    qi = parseInt(qi, 10);
    if (action === 'start') {
      if (room.state !== 'lobby') return 'state';
      toQuestion(room, 0, now);
    } else if (action === 'reveal') {
      if (room.state !== 'question' || room.qi !== qi) return 'state';
      room.state = 'reveal';
    } else if (action === 'next') {
      if (room.state !== 'reveal' || room.qi !== qi) return 'state';
      if (qi + 1 < room.limits.length) toQuestion(room, qi + 1, now); else room.state = 'end';
    } else if (action === 'end') {
      if (room.state === 'end') return null;
      room.state = 'end';
    } else return 'action';
    await save(room, now);
    return null;
  }
  /* Trạng thái cho giáo viên: kèm danh sách người chơi và số bạn đã trả lời câu đang làm. */
  async function hostView(room, now) {
    const players = ranking(await redis.hgetall(pk(room.code)));
    const answered = room.state === 'question' || room.state === 'reveal' ? (await redis.hlen(ak(room.code, room.qi))) || 0 : 0;
    return { ...pub(room, now), owner: room.owner || '', players, answered };
  }
  const count = async code => (await redis.hlen(pk(code))) || 0;
  /* Giáo viên mời một bạn ra: xoá khỏi danh sách và ghi tên vào danh sách cấm của phòng. */
  async function kick(room, name) {
    const field = clean(name).toLowerCase();
    if (!field) return 'name';
    if (!(await redis.hget(pk(room.code), field))) return 'player';
    await redis.hdel(pk(room.code), field);
    await redis.hset(kk(room.code), { [field]: '1' });
    await redis.expire(kk(room.code), TTL);
    return null;
  }
  const kicked = async code => Object.keys((await redis.hgetall(kk(code))) || {});
  return { load, save, openRooms, create, control, hostView, count, kick, kicked };
}

/* Trạng thái gửi về sau join/rename (không qua CDN): lúc chờ thì kèm danh sách tên. */
async function lobbyPub(redis, room, now) {
  const out = pub(room, now);
  if (room.state === 'lobby') { out.names = lobbyNames(await redis.hgetall(pk(room.code))); out.count = out.names.length; }
  return out;
}

function makeHandler(getRedis, clock) {
  const nowMs = clock || Date.now;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const redis = getRedis(), st = store(redis);

      if (req.method === 'GET') {
        const code = getCode(query(req).get('code'));
        if (!code) return res.status(400).json({ ok: false, error: 'code' });
        const room = await st.load(code);
        if (!room) return res.status(404).json({ ok: false, error: 'room' });
        res.setHeader('Cache-Control', 'public, s-maxage=1');
        const out = { ok: true, ...pub(room, nowMs()) };
        if (room.state === 'reveal' || room.state === 'end') {
          out.ranking = ranking(await redis.hgetall(pk(code))).slice(0, MAX_PLAYERS);
          out.count = out.ranking.length;
        } else if (room.state === 'lobby') {
          out.names = lobbyNames(await redis.hgetall(pk(code)));
          out.count = out.names.length;
        } else out.count = await st.count(code);
        const k = await st.kicked(code);
        if (k.length) out.kicked = k;   // máy của bạn bị mời ra tự nhận ra và rời phòng
        return res.status(200).json(out);
      }

      if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ ok: false, error: 'method' }); }
      const b = readBody(req);
      if (!b) return res.status(400).json({ ok: false, error: 'body' });
      const now = nowMs();
      const code = getCode(b.code);
      if (!code) return res.status(400).json({ ok: false, error: 'code' });
      const room = await st.load(code);
      if (!room) return res.status(404).json({ ok: false, error: 'room' });

      if (b.action === 'join') {
        const name = clean(b.name);
        if (!name) return res.status(400).json({ ok: false, error: 'name' });
        if (!okPid(b.pid)) return res.status(400).json({ ok: false, error: 'pid' });
        if (room.state === 'end') return res.status(409).json({ ok: false, error: 'ended' });
        const field = name.toLowerCase();
        if (await redis.hget(kk(code), field)) return res.status(409).json({ ok: false, error: 'kicked' });
        let me = parseJSON(await redis.hget(pk(code), field));
        if (me && me.pid !== b.pid) return res.status(409).json({ ok: false, error: 'name-taken' });
        if (!me) {
          if (room.state !== 'lobby') return res.status(409).json({ ok: false, error: 'started' });   // đã bấm Bắt đầu: khoá tên mới
          if (badName(name)) return res.status(400).json({ ok: false, error: 'badname' });
          const rl = 'rj:' + code + ':' + crypto.createHash('sha256').update(clientIp(req)).digest('hex').slice(0, 16);
          const n = await redis.incr(rl); if (n === 1) await redis.expire(rl, JOIN_WIN);
          if (n > JOIN_MAX) return res.status(429).json({ ok: false, error: 'slow' });
          if ((await st.count(code)) >= MAX_PLAYERS) return res.status(409).json({ ok: false, error: 'full' });
          me = { name, pid: b.pid, score: 0, correct: 0, streak: 0, best: 0, time: 0, lq: -1, t: now };
          await redis.hset(pk(code), { [field]: JSON.stringify(me) });
          await redis.expire(pk(code), TTL);
        }
        const out = { name: me.name, score: me.score, correct: me.correct, streak: me.streak };
        if (room.state === 'question' || room.state === 'reveal') {
          const a = await redis.hget(ak(code, room.qi), field), x = parseJSON(a);
          if (x && typeof x === 'object') out.ans = { qi: room.qi, ok: x.ok === true, pts: Number(x.pts) || 0, bonus: Number(x.bonus) || 0 };
          else if (a != null) out.ans = { qi: room.qi, answered: true };   // bản cũ chỉ lưu "1"
        }
        return res.status(200).json({ ok: true, me: out, room: await lobbyPub(redis, room, now) });
      }

      /* Đổi tên trong phòng chờ: chuyển bản ghi sang trường tên mới (cùng pid), xoá trường cũ. */
      if (b.action === 'rename') {
        const name = clean(b.newName), old = clean(b.name).toLowerCase();
        if (!okPid(b.pid)) return res.status(400).json({ ok: false, error: 'pid' });
        if (!name) return res.status(400).json({ ok: false, error: 'name' });
        if (room.state !== 'lobby') return res.status(409).json({ ok: false, error: 'state' });
        const me = parseJSON(await redis.hget(pk(code), old));
        if (!me || me.pid !== b.pid) return res.status(403).json({ ok: false, error: 'player' });
        const field = name.toLowerCase();
        if (badName(name)) return res.status(400).json({ ok: false, error: 'badname' });
        if (await redis.hget(kk(code), field)) return res.status(409).json({ ok: false, error: 'kicked' });
        me.name = name;
        if (field === old) await redis.hset(pk(code), { [field]: JSON.stringify(me) });   // chỉ đổi hoa/thường
        else {
          if (!(await redis.hsetnx(pk(code), field, JSON.stringify(me)))) {
            const other = parseJSON(await redis.hget(pk(code), field));
            if (!other || other.pid !== b.pid) return res.status(409).json({ ok: false, error: 'name-taken' });
            await redis.hset(pk(code), { [field]: JSON.stringify(me) });
          }
          await redis.hdel(pk(code), old);
        }
        return res.status(200).json({ ok: true, me: { name }, room: await lobbyPub(redis, room, now) });
      }

      if (b.action === 'answer') {
        const qi = parseInt(b.qi, 10), field = clean(b.name).toLowerCase();
        if (room.state !== 'question' || room.qi !== qi) return res.status(409).json({ ok: false, error: 'closed' });
        if (now > room.qEnd + GRACE) return res.status(409).json({ ok: false, error: 'late' });
        const me = parseJSON(await redis.hget(pk(code), field));
        if (!me || me.pid !== b.pid) return res.status(403).json({ ok: false, error: 'player' });
        const ok = b.ok === true, limMs = room.limits[qi] * 1000;
        const ms = Math.min(Math.max(0, now - room.qStart), limMs);
        const streak = ok ? (me.lq === qi - 1 ? me.streak : 0) + 1 : 0;   // bỏ câu trước thì mất chuỗi
        const p = points(ok, ms, limMs, streak);
        /* Ghi kết quả câu này (để join báo lại khi tải lại trang); đã có thì là trả lời lần hai. */
        const first = await redis.hsetnx(ak(code, qi), field, JSON.stringify({ ok, pts: p.pts, bonus: p.bonus }));
        await redis.expire(ak(code, qi), TTL);
        if (!first) return res.status(409).json({ ok: false, error: 'answered' });
        me.streak = streak; me.best = Math.max(me.best || 0, me.streak);
        me.score += p.pts; if (ok) { me.correct++; me.time += ms; } me.lq = qi;   // thời gian chỉ cộng câu đúng: bằng điểm thì ai đúng nhanh hơn xếp trên
        await redis.hset(pk(code), { [field]: JSON.stringify(me) });
        return res.status(200).json({ ok: true, pts: p.pts, bonus: p.bonus, score: me.score, streak: me.streak });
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
module.exports.store = store;
module.exports.getCode = getCode;
module.exports.realRedis = realRedis;
module.exports.LEAD = LEAD;
module.exports.MAX_PLAYERS = MAX_PLAYERS;
module.exports.badName = badName;
