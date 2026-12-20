'use strict';
/*
 * Quản trị cho giáo viên (trang /giao-vien), cần đăng nhập bằng tài khoản.
 *
 * Tài khoản: hash Redis "accounts", trường là tên đăng nhập (chữ thường), giá trị {role, salt, hash, ver, created}.
 *   Mật khẩu băm bằng scrypt (có sẵn trong Node). role: "admin" (quản trị, quản lý tài khoản) hoặc "teacher".
 *   ver tăng mỗi lần đổi mật khẩu, làm mọi phiên cũ của tài khoản đó hết hiệu lực.
 * Phiên: cookie "hq_sess" (HttpOnly, Secure, SameSite=Strict, chỉ gửi tới /api/admin), giá trị ngẫu nhiên 32 byte.
 *   Redis giữ "sess:<sha256(cookie)>" = {u, ver}, hết hạn sau 12 giờ không dùng (mỗi lần dùng thì gia hạn).
 * Chặn đoán mật khẩu: sai 5 lần với một tài khoản (hoặc 30 lần từ một địa chỉ IP) thì khoá 15 phút.
 * Lệnh POST có header Origin khác tên miền của trang thì bị từ chối.
 * ADMIN_TOKEN (biến môi trường) chỉ dùng cho lệnh "setup": tạo tài khoản quản trị đầu tiên, hoặc đặt lại mật khẩu
 *   quản trị khi quên. Nên đặt ADMIN_TOKEN là chuỗi dài, ngẫu nhiên.
 *
 * Không cần đăng nhập:
 *   POST {action:'setup', token, username, password}   -> tạo/đặt lại tài khoản quản trị (cần ADMIN_TOKEN), đăng nhập luôn
 *   POST {action:'login', username, password}          -> đặt cookie phiên
 *   POST {action:'logout'}
 * Cần đăng nhập (không có phiên thì 401 {error:'login', needSetup}):
 *   GET  ?a=me                          -> {user:{name, role}}
 *   GET  ?a=rooms                       -> phòng đang mở của mình (quản trị: mọi phòng)
 *   GET  ?a=room&code=1234              -> trạng thái cho giáo viên (danh sách tên, số bạn đã trả lời)
 *   POST {action:'createRoom', lesson, limits}  -> mở phòng; tự đóng các phòng cũ còn mở của mình (closed)
 *   POST {action:'start'|'reveal'|'next'|'end'|'closeRoom', code, qi}  -> điều khiển phòng của mình
 *   POST {action:'kick', code, name}            -> mời một bạn ra khỏi phòng (không vào lại bằng tên đó)
 *   POST {action:'practice', lesson, open}      -> mở/khoá bài cho tự ôn
 *   GET  ?a=lessons                             -> các bài đã tải lên (bản đang dùng, ai sửa, số bản cũ)
 *   GET  ?a=lessonFile&n=N                      -> file Excel gốc của bản đang dùng (base64)
 *   POST {action:'publishLesson', lesson, file} -> xuất bản bài từ file Excel (lesson đã đọc ở trình duyệt, máy chủ kiểm tra lại)
 *   POST {action:'revertLesson', n}             -> quay lại bản trước
 *   POST {action:'clearBoard', lesson}          -> xoá bảng xếp hạng của một bài
 *   POST {action:'password', old, password}     -> đổi mật khẩu của mình
 * Chỉ quản trị:
 *   GET  ?a=users
 *   POST {action:'deleteLesson', n}
 *   POST {action:'createUser', username, password, role} | {action:'deleteUser', username} | {action:'resetPassword', username, password}
 */
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const room = require('./room');
const practice = require('./practice');
const leaderboard = require('./leaderboard');
const lessons = require('./lessons');
const LessonFormat = require('../js/lesson-format.js');

const ACCTS = 'accounts';
const COOKIE = 'hq_sess';
const SESS_TTL = 12 * 60 * 60;            // giây
const LOCK_TTL = 15 * 60;                 // giây
const MAX_FAIL_USER = 5, MAX_FAIL_IP = 30;
const ROLES = ['admin', 'teacher'];

const normUser = u => String(u == null ? '' : u).trim().toLowerCase();
const okUser = u => /^[a-z0-9._-]{3,32}$/.test(u);
const okPass = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };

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
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) {} }
  });
  return out;
}
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`);
}
const clientIp = req => String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim() || 'unknown';
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch (e) { return false; }
}

async function hashPw(pw, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  return { salt, hash: (await scrypt(String(pw), salt, 64)).toString('hex') };
}
async function checkPw(pw, acct) {
  if (typeof pw !== 'string' || pw.length > 200) return false;
  return same((await hashPw(pw, acct.salt)).hash, acct.hash);
}
const DUMMY = { salt: '0'.repeat(32), hash: '0'.repeat(128) };   // băm thử khi tên không tồn tại, để thời gian trả lời như nhau
async function newAcct(role, pw, now) { return { role, ...(await hashPw(pw)), ver: 1, created: now }; }

function makeHandler(getRedis, clock) {
  const nowMs = clock || Date.now;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const send = (code, obj) => res.status(code).json(obj);
    const bad = (code, error, extra) => send(code, { ok: false, error, ...(extra || {}) });
    try {
      const redis = getRedis(), st = room.store(redis), now = nowMs(), q = query(req);
      const acctOf = async u => (u ? parseJSON(await redis.hget(ACCTS, u)) : null);
      const failCount = async k => parseInt(await redis.get(k), 10) || 0;
      const fail = async k => { if ((await redis.incr(k)) === 1) await redis.expire(k, LOCK_TTL); };
      async function newSession(u, a) {
        const id = crypto.randomBytes(32).toString('base64url');
        await redis.set('sess:' + sha(id), JSON.stringify({ u, ver: a.ver }), { ex: SESS_TTL });
        setCookie(res, id, SESS_TTL);
      }
      async function session() {
        const id = cookies(req)[COOKIE];
        if (!id || id.length > 100) return null;
        const k = 'sess:' + sha(id), s = parseJSON(await redis.get(k));
        if (!s) return null;
        const a = await acctOf(s.u);
        if (!a || a.ver !== s.ver) { await redis.del(k); return null; }
        await redis.expire(k, SESS_TTL); setCookie(res, id, SESS_TTL);   // gia hạn phiên
        return { name: s.u, role: a.role };
      }

      let b = {};
      if (req.method === 'POST') {
        if (!originOk(req)) return bad(403, 'origin');
        b = readBody(req);
        if (!b) return bad(400, 'body');
      } else if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); return bad(405, 'method'); }
      const action = req.method === 'GET' ? q.get('a') : b.action;

      /* ---------- Không cần đăng nhập ---------- */
      if (req.method === 'POST' && action === 'login') {
        const u = normUser(b.username), ku = 'lf:u:' + sha(u), ki = 'lf:ip:' + sha(clientIp(req));
        if ((await failCount(ku)) >= MAX_FAIL_USER || (await failCount(ki)) >= MAX_FAIL_IP) return bad(429, 'locked', { minutes: LOCK_TTL / 60 });
        const a = okUser(u) ? await acctOf(u) : null;
        const ok = (await checkPw(b.password, a || DUMMY)) && !!a;
        if (!ok) { await fail(ku); await fail(ki); return bad(401, 'credentials'); }
        await redis.del(ku);
        await newSession(u, a);
        return send(200, { ok: true, user: { name: u, role: a.role } });
      }
      if (req.method === 'POST' && action === 'setup') {
        const want = process.env.ADMIN_TOKEN || '';
        if (!want) return bad(403, 'chua-cau-hinh-ADMIN_TOKEN');
        const ki = 'lf:setup:' + sha(clientIp(req));
        if ((await failCount(ki)) >= MAX_FAIL_USER) return bad(429, 'locked', { minutes: LOCK_TTL / 60 });
        if (!same(want, String(b.token || ''))) { await fail(ki); return bad(401, 'token'); }
        const u = normUser(b.username);
        if (!okUser(u)) return bad(400, 'username');
        if (!okPass(b.password)) return bad(400, 'password');
        const old = await acctOf(u);
        if (old && old.role !== 'admin') return bad(409, 'exists');
        const a = await newAcct('admin', b.password, now);
        if (old) { a.ver = (old.ver || 0) + 1; a.created = old.created; }
        await redis.hset(ACCTS, { [u]: JSON.stringify(a) });
        await newSession(u, a);
        return send(200, { ok: true, user: { name: u, role: 'admin' }, reset: !!old });
      }
      if (req.method === 'POST' && action === 'logout') {
        const id = cookies(req)[COOKIE];
        if (id && id.length <= 100) await redis.del('sess:' + sha(id));
        setCookie(res, '', 0);
        return send(200, { ok: true });
      }

      /* ---------- Cần đăng nhập ---------- */
      const me = await session();
      if (!me) return bad(401, 'login', { needSetup: !((await redis.hlen(ACCTS)) || 0) });
      const isAdmin = me.role === 'admin';
      const mine = r => isAdmin || r.owner === me.name;

      if (action === 'me') return send(200, { ok: true, user: { name: me.name, role: me.role } });

      if (action === 'rooms') {
        const out = [];
        for (const r of (await st.openRooms(now)).filter(mine))
          out.push({ code: r.code, lesson: r.lesson, state: r.state, qi: r.qi, total: r.limits.length, count: await st.count(r.code), owner: r.owner || '', created: r.created || 0 });
        out.sort((x, y) => y.created - x.created);
        return send(200, { ok: true, rooms: out });
      }
      if (action === 'createRoom' && req.method === 'POST') {
        const c = await st.create(b.lesson, b.limits, me.name, now);
        if (c.error) return bad(c.error === 'busy' ? 503 : 400, c.error);
        const closed = [];   // mở phòng mới thì đóng các phòng cũ còn mở của mình (phòng không có chủ: quản trị đóng)
        for (const old of await st.openRooms(now)) {
          if (old.code === c.room.code || !(old.owner === me.name || (!old.owner && isAdmin))) continue;
          await st.control(old, 'end', 0, now); closed.push(old.code);
        }
        return send(200, { ok: true, code: c.room.code, closed, room: await st.hostView(c.room, now) });
      }
      if (['room', 'start', 'reveal', 'next', 'end', 'closeRoom', 'kick'].includes(action)) {
        if (action !== 'room' && req.method !== 'POST') return bad(405, 'method');
        const code = room.getCode(action === 'room' ? q.get('code') : b.code);
        if (!code) return bad(400, 'code');
        const r = await st.load(code);
        if (!r) return bad(404, 'room');
        if (!mine(r)) return bad(403, 'owner');
        if (action === 'kick') {
          const err = await st.kick(r, b.name);
          if (err) return bad(err === 'player' ? 404 : 400, err);
        } else if (action !== 'room') {
          const err = await st.control(r, action === 'closeRoom' ? 'end' : action, b.qi, now);
          if (err) return bad(409, err);
        }
        return send(200, { ok: true, room: await st.hostView(r, now) });
      }
      if (req.method === 'POST' && action === 'practice') {
        const e = await practice.setOpen(redis, b.lesson, b.open);
        if (e) return bad(400, e);
        return send(200, { ok: true, ...(await practice.readState(redis, now)) });
      }
      /* ---------- Bài học tải lên từ Excel (dùng chung cả tổ) ---------- */
      const ls = lessons.store(redis);
      const lessonN = v => { const n = parseInt(v, 10); return n >= 13 && n <= 25 ? n : null; };
      const liveOn = async n => (await st.openRooms(now)).some(r => r.lesson === n);
      if (action === 'lessons') {
        const h = await ls.all(), out = [];
        for (const k of Object.keys(h)) {
          const x = h[k];
          out.push({ n: Number(k), title: x.title || '', count: Array.isArray(x.qs) ? x.qs.length : 0, deleted: !!x.deleted,
            by: x.by || '', at: x.at || 0, file: !!x.file, hist: (await ls.hist(Number(k))).length });
        }
        return send(200, { ok: true, lessons: out });
      }
      if (action === 'lessonFile') {
        const n = lessonN(q.get('n'));
        if (!n) return bad(400, 'lesson');
        const f = await ls.file(n);
        if (!f) return bad(404, 'file');
        return send(200, { ok: true, file: f });
      }
      if (req.method === 'POST' && ['publishLesson', 'revertLesson', 'deleteLesson'].includes(action)) {
        if (action === 'deleteLesson' && !isAdmin) return bad(403, 'admin');
        let n, L;
        if (action === 'publishLesson') {
          const c = LessonFormat.cleanLesson(b.lesson);
          if (c.error) return bad(400, c.error);
          L = c.lesson; n = L.n;
          if (b.file != null && (typeof b.file !== 'string' || b.file.length > 1500000 || !/^[A-Za-z0-9+/=]*$/.test(b.file))) return bad(400, 'file');
        } else { n = lessonN(b.n); if (!n) return bad(400, 'lesson'); }
        if (await liveOn(n)) return bad(409, 'live');
        if (action === 'publishLesson') return send(200, { ok: true, lesson: await ls.publish(L, b.file || null, me.name, now) });
        if (action === 'deleteLesson') { await ls.remove(n, me.name, now); return send(200, { ok: true }); }
        const e = await ls.revert(n);
        if (e) return bad(404, e);
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && action === 'clearBoard') {
        const e = await leaderboard.clear(redis, b.lesson);
        if (e) return bad(400, e);
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && action === 'password') {
        const a = await acctOf(me.name);
        if (!(await checkPw(b.old, a))) return bad(401, 'old');
        if (!okPass(b.password)) return bad(400, 'password');
        Object.assign(a, await hashPw(b.password)); a.ver = (a.ver || 0) + 1;   // các phiên khác của tài khoản này hết hiệu lực
        await redis.hset(ACCTS, { [me.name]: JSON.stringify(a) });
        await newSession(me.name, a);
        return send(200, { ok: true });
      }

      /* ---------- Chỉ quản trị ---------- */
      if (['users', 'createUser', 'deleteUser', 'resetPassword'].includes(action)) {
        if (!isAdmin) return bad(403, 'admin');
        if (action === 'users') {
          const h = (await redis.hgetall(ACCTS)) || {};
          const users = Object.entries(h).map(([u, v]) => { const a = parseJSON(v) || {}; return { name: u, role: a.role, created: a.created || 0 }; })
            .sort((x, y) => x.name.localeCompare(y.name));
          return send(200, { ok: true, users });
        }
        if (req.method !== 'POST') return bad(405, 'method');
        const u = normUser(b.username);
        if (!okUser(u)) return bad(400, 'username');
        if (action === 'createUser') {
          if (!ROLES.includes(b.role)) return bad(400, 'role');
          if (!okPass(b.password)) return bad(400, 'password');
          if (!(await redis.hsetnx(ACCTS, u, JSON.stringify(await newAcct(b.role, b.password, now))))) return bad(409, 'exists');
          return send(200, { ok: true });
        }
        const a = await acctOf(u);
        if (!a) return bad(404, 'user');
        if (action === 'deleteUser') {
          if (u === me.name) return bad(409, 'self');
          await redis.hdel(ACCTS, u);
          return send(200, { ok: true });
        }
        if (!okPass(b.password)) return bad(400, 'password');
        Object.assign(a, await hashPw(b.password)); a.ver = (a.ver || 0) + 1;
        await redis.hset(ACCTS, { [u]: JSON.stringify(a) });
        return send(200, { ok: true });
      }
      return bad(400, 'action');
    } catch (err) {
      return bad(500, 'server');
    }
  };
}

module.exports = makeHandler(room.realRedis);
module.exports.makeHandler = makeHandler;
module.exports.COOKIE = COOKIE;
