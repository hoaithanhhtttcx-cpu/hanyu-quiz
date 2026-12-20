'use strict';
/* Test trang quản trị (api/admin.js): tài khoản, phiên đăng nhập, chặn đoán mật khẩu, phân quyền, phòng thi theo chủ phòng. */
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const admin = require('../api/admin');
const roomApi = require('../api/room');

(async () => {
  let now = 1e12;
  const r = fakeRedis(), A = admin.makeHandler(() => r, () => now), R = roomApi.makeHandler(() => r, () => now);
  /* Mỗi "trình duyệt" giữ cookie của mình, như trình duyệt thật. */
  function browser(ip = '1.1.1.1') {
    const jar = {};
    const call = (method, { q = '', body, headers = {} } = {}) => new Promise(resolve => {
      const h = Object.assign({ 'x-forwarded-for': ip, host: 'quiz.test' }, headers);
      if (jar.c) h.cookie = 'hq_sess=' + jar.c;
      const res = { headers: {}, code: 200,
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; if (k.toLowerCase() === 'set-cookie') { const m = /hq_sess=([^;]*)/.exec(v); jar.c = m && m[1] && !/Max-Age=0/.test(v) ? m[1] : ''; jar.raw = v; } },
        status(c) { this.code = c; return this; },
        json(o) { resolve({ code: this.code, body: o, headers: this.headers }); } };
      A({ method, url: '/api/admin' + q, headers: h, body }, res);
    });
    return { jar, get: (a, extra = '') => call('GET', { q: '?a=' + a + extra }), post: (body, headers) => call('POST', { body, headers }) };
  }
  const T = 'admin-token-very-long-123';
  let x;

  // Chưa có tài khoản nào: báo cần tạo tài khoản quản trị
  const g = browser();
  x = await g.get('me'); assert.strictEqual(x.code, 401); assert.strictEqual(x.body.needSetup, true);
  delete process.env.ADMIN_TOKEN;
  x = await g.post({ action: 'setup', token: 'x', username: 'co.lan', password: 'matkhau-123' }); assert.strictEqual(x.code, 403, 'chưa đặt ADMIN_TOKEN');
  process.env.ADMIN_TOKEN = T;
  x = await g.post({ action: 'setup', token: 'sai', username: 'co.lan', password: 'matkhau-123' }); assert.strictEqual(x.code, 401);
  x = await g.post({ action: 'setup', token: T, username: 'C', password: 'matkhau-123' }); assert.strictEqual(x.code, 400, 'tên quá ngắn');
  x = await g.post({ action: 'setup', token: T, username: 'co.lan', password: 'ngan' }); assert.strictEqual(x.code, 400, 'mật khẩu dưới 8 ký tự');
  x = await g.post({ action: 'setup', token: T, username: 'Co.Lan', password: 'matkhau-123' });
  assert.strictEqual(x.code, 200); assert.deepStrictEqual(x.body.user, { name: 'co.lan', role: 'admin' });
  const ck = g.jar.raw;
  assert.ok(/HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Strict/.test(ck) && /Path=\/api\/admin/.test(ck), 'cookie phiên an toàn: ' + ck);
  assert.ok(g.jar.c.length >= 40, 'mã phiên đủ dài, ngẫu nhiên');
  const stored = JSON.parse(JSON.stringify(await r.hget('accounts', 'co.lan')));
  assert.ok(!JSON.stringify(stored).includes('matkhau-123') && stored.hash && stored.salt, 'không lưu mật khẩu gốc');
  assert.ok(!(await r.get('sess:' + g.jar.c)), 'Redis không giữ mã phiên gốc (chỉ giữ bản băm)');
  x = await g.get('me'); assert.strictEqual(x.code, 200); assert.strictEqual(x.body.user.name, 'co.lan');

  // Đăng xuất / đăng nhập
  x = await g.post({ action: 'logout' }); assert.strictEqual(x.code, 200); assert.ok(/Max-Age=0/.test(g.jar.raw));
  x = await g.get('me'); assert.strictEqual(x.code, 401); assert.strictEqual(x.body.needSetup, false);
  x = await g.post({ action: 'login', username: 'co.lan', password: 'sai-mat-khau' }); assert.strictEqual(x.code, 401); assert.strictEqual(x.body.error, 'credentials');
  x = await g.post({ action: 'login', username: 'khong-co', password: 'matkhau-123' }); assert.strictEqual(x.body.error, 'credentials', 'tên không tồn tại báo giống sai mật khẩu');
  x = await g.post({ action: 'login', username: 'CO.LAN ', password: 'matkhau-123' }); assert.strictEqual(x.code, 200, 'tên không phân biệt hoa thường');
  x = await g.get('rooms'); assert.strictEqual(x.code, 200);

  // Cookie giả hoặc không có cookie thì không vào được
  const intruder = browser('9.9.9.9');
  intruder.jar.c = 'gia-mao-1234567890'; x = await intruder.get('rooms'); assert.strictEqual(x.code, 401);
  x = await intruder.post({ action: 'practice', lesson: 16, open: true }); assert.strictEqual(x.code, 401);

  // Origin lạ bị chặn (chống giả mạo yêu cầu từ trang khác)
  x = await g.post({ action: 'practice', lesson: 16, open: true }, { origin: 'https://evil.example' }); assert.strictEqual(x.code, 403);
  x = await g.post({ action: 'practice', lesson: 16, open: true }, { origin: 'https://quiz.test' }); assert.strictEqual(x.code, 200);

  // Chặn đoán mật khẩu: sai 5 lần thì khoá 15 phút, kể cả khi sau đó nhập đúng
  const b = browser('2.2.2.2');
  for (let i = 0; i < 5; i++) await b.post({ action: 'login', username: 'co.lan', password: 'doan-' + i });
  x = await b.post({ action: 'login', username: 'co.lan', password: 'matkhau-123' }); assert.strictEqual(x.code, 429, 'bị khoá sau 5 lần sai');
  now += 15 * 60 * 1000; await r.del('lf:u:' + require('crypto').createHash('sha256').update('co.lan').digest('hex'));   // Redis giả không tự hết hạn khoá
  x = await b.post({ action: 'login', username: 'co.lan', password: 'matkhau-123' }); assert.strictEqual(x.code, 200, 'hết khoá thì đăng nhập được');

  // Quản trị tạo tài khoản giáo viên
  x = await g.post({ action: 'createUser', username: 'thay.minh', password: 'minh-12345', role: 'teacher' }); assert.strictEqual(x.code, 200);
  x = await g.post({ action: 'createUser', username: 'thay.minh', password: 'minh-12345', role: 'teacher' }); assert.strictEqual(x.code, 409, 'trùng tên');
  x = await g.post({ action: 'createUser', username: 'x y', password: 'minh-12345', role: 'teacher' }); assert.strictEqual(x.code, 400);
  x = await g.post({ action: 'createUser', username: 'abc', password: 'minh-12345', role: 'god' }); assert.strictEqual(x.code, 400);
  x = await g.get('users'); assert.deepStrictEqual(x.body.users.map(u => u.name + ':' + u.role), ['co.lan:admin', 'thay.minh:teacher']);
  assert.ok(!JSON.stringify(x.body).includes('hash'), 'danh sách tài khoản không lộ bản băm mật khẩu');
  const m = browser('3.3.3.3');
  x = await m.post({ action: 'login', username: 'thay.minh', password: 'minh-12345' }); assert.deepStrictEqual(x.body.user, { name: 'thay.minh', role: 'teacher' });
  x = await m.get('users'); assert.strictEqual(x.code, 403, 'giáo viên không quản lý tài khoản');
  x = await m.post({ action: 'createUser', username: 'hacker', password: 'hack-12345', role: 'admin' }); assert.strictEqual(x.code, 403);
  x = await m.post({ action: 'setup', token: 'doan', username: 'thay.minh', password: 'x-12345678' }); assert.strictEqual(x.code, 401);
  x = await m.post({ action: 'setup', token: T, username: 'thay.minh', password: 'x-12345678' }); assert.strictEqual(x.code, 409, 'setup không biến tài khoản giáo viên thành quản trị');

  // Phòng thi: mỗi giáo viên chỉ thấy và điều khiển phòng của mình
  const limits = [20, 20];
  x = await m.post({ action: 'createRoom', lesson: 16, limits }); assert.strictEqual(x.code, 200);
  const mRoom = x.body.code; assert.strictEqual(x.body.room.owner, 'thay.minh'); assert.deepStrictEqual(x.body.closed, []);
  x = await g.post({ action: 'createRoom', lesson: 17, limits }); const gRoom = x.body.code;
  assert.deepStrictEqual(x.body.closed, [], 'quản trị mở phòng không đóng phòng của giáo viên khác');
  x = await m.get('rooms'); assert.deepStrictEqual(x.body.rooms.map(o => o.code), [mRoom], 'giáo viên chỉ thấy phòng của mình');
  x = await g.get('rooms'); assert.deepStrictEqual(x.body.rooms.map(o => o.code).sort(), [mRoom, gRoom].sort(), 'quản trị thấy mọi phòng');
  x = await m.get('room', '&code=' + gRoom); assert.strictEqual(x.code, 403, 'không xem phòng người khác');
  x = await m.post({ action: 'start', code: gRoom }); assert.strictEqual(x.code, 403, 'không điều khiển phòng người khác');
  x = await m.post({ action: 'closeRoom', code: gRoom }); assert.strictEqual(x.code, 403);
  x = await intruder.post({ action: 'start', code: mRoom }); assert.strictEqual(x.code, 401);

  // Học sinh vào phòng, giáo viên điều khiển
  const join = (code, name, pid) => new Promise(res => R({ method: 'POST', url: '/api/room', headers: {}, body: { action: 'join', code, name, pid } },
    { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { res({ code: this.c, body: o }); } }));
  x = await join(mRoom, 'Lan', 'pid-lan-01'); assert.strictEqual(x.code, 200);
  x = await m.get('room', '&code=' + mRoom); assert.deepStrictEqual(x.body.room.players.map(p => p.name), ['Lan']);
  x = await join(mRoom, 'Ban Ao', 'pid-ao-0001'); assert.strictEqual(x.code, 200);
  x = await m.post({ action: 'kick', code: mRoom, name: 'Ban Ao' }); assert.deepStrictEqual(x.body.room.players.map(p => p.name), ['Lan'], 'giáo viên mời ra được');
  x = await m.post({ action: 'kick', code: mRoom, name: 'Ban Ao' }); assert.strictEqual(x.code, 404);
  x = await join(mRoom, 'Ban Ao', 'pid-ao-0001'); assert.strictEqual(x.body.error, 'kicked');
  x = await m.post({ action: 'start', code: mRoom }); assert.strictEqual(x.body.room.state, 'question');
  x = await m.post({ action: 'start', code: mRoom }); assert.strictEqual(x.code, 409, 'bấm Bắt đầu hai lần');
  x = await m.post({ action: 'reveal', code: mRoom, qi: 0 }); assert.strictEqual(x.body.room.state, 'reveal');
  x = await m.post({ action: 'next', code: mRoom, qi: 0 }); assert.strictEqual(x.body.room.qi, 1);
  x = await g.post({ action: 'reveal', code: mRoom, qi: 1 }); assert.strictEqual(x.code, 200, 'quản trị điều khiển được mọi phòng');

  // Mở phòng mới thì đóng phòng cũ của chính mình
  now += 1000;
  x = await m.post({ action: 'createRoom', lesson: 17, limits }); assert.deepStrictEqual(x.body.closed, [mRoom]);
  const mRoom2 = x.body.code;
  x = await m.get('room', '&code=' + mRoom); assert.strictEqual(x.body.room.state, 'end');
  x = await g.get('rooms'); assert.deepStrictEqual(x.body.rooms.map(o => o.code).sort(), [mRoom2, gRoom].sort(), 'phòng của quản trị vẫn còn');
  x = await m.post({ action: 'closeRoom', code: mRoom2 }); assert.strictEqual(x.body.room.state, 'end');
  x = await m.get('rooms'); assert.deepStrictEqual(x.body.rooms, []);
  x = await m.post({ action: 'createRoom', lesson: 99, limits }); assert.strictEqual(x.code, 400);

  // Phòng cũ không có chủ (tạo trước khi có tài khoản): quản trị mở phòng mới thì đóng luôn
  const legacy = { code: '4321', lesson: 16, limits, state: 'lobby', qi: -1, qStart: 0, qEnd: 0, created: now };
  await r.set('room:4321', JSON.stringify(legacy)); await r.hset('live', { 4321: JSON.stringify({ lesson: 16, exp: now + 1e7 }) });
  x = await m.get('rooms'); assert.ok(!x.body.rooms.some(o => o.code === '4321'), 'giáo viên không thấy phòng không có chủ');
  x = await g.post({ action: 'createRoom', lesson: 16, limits }); assert.ok(x.body.closed.includes('4321') && x.body.closed.includes(gRoom));

  // Tự ôn và xoá bảng: giáo viên nào cũng làm được
  x = await m.post({ action: 'practice', lesson: 17, open: true }); assert.deepStrictEqual(x.body.open, [16, 17]);
  x = await m.post({ action: 'practice', lesson: 17, open: 'yes' }); assert.strictEqual(x.code, 400);
  await r.hset('lb:16', { lan: JSON.stringify({ name: 'Lan', score: 1 }) });
  x = await m.post({ action: 'clearBoard', lesson: 16 }); assert.strictEqual(x.code, 200); assert.strictEqual(await r.hgetall('lb:16'), null);
  x = await m.post({ action: 'clearBoard', lesson: 99 }); assert.strictEqual(x.code, 400);

  // Đổi mật khẩu: phiên khác của tài khoản đó bị đăng xuất, phiên hiện tại vẫn dùng được
  const m2 = browser('4.4.4.4');
  await m2.post({ action: 'login', username: 'thay.minh', password: 'minh-12345' });
  x = await m.post({ action: 'password', old: 'sai', password: 'minh-moi-999' }); assert.strictEqual(x.code, 401);
  x = await m.post({ action: 'password', old: 'minh-12345', password: 'ngan' }); assert.strictEqual(x.code, 400);
  x = await m.post({ action: 'password', old: 'minh-12345', password: 'minh-moi-999' }); assert.strictEqual(x.code, 200);
  x = await m.get('me'); assert.strictEqual(x.code, 200, 'máy vừa đổi mật khẩu vẫn đăng nhập');
  x = await m2.get('me'); assert.strictEqual(x.code, 401, 'máy khác bị đăng xuất');

  // Quản trị đặt lại mật khẩu, xoá tài khoản
  x = await g.post({ action: 'resetPassword', username: 'thay.minh', password: 'dat-lai-777' }); assert.strictEqual(x.code, 200);
  x = await m.get('me'); assert.strictEqual(x.code, 401, 'đặt lại mật khẩu thì đăng xuất mọi máy của tài khoản đó');
  x = await m.post({ action: 'login', username: 'thay.minh', password: 'dat-lai-777' }); assert.strictEqual(x.code, 200);
  x = await g.post({ action: 'deleteUser', username: 'co.lan' }); assert.strictEqual(x.code, 409, 'không tự xoá mình');
  x = await g.post({ action: 'deleteUser', username: 'thay.minh' }); assert.strictEqual(x.code, 200);
  x = await m.get('me'); assert.strictEqual(x.code, 401, 'xoá tài khoản thì phiên hết hiệu lực ngay');
  x = await g.post({ action: 'deleteUser', username: 'khong-co' }); assert.strictEqual(x.code, 404);

  // Quên mật khẩu quản trị: dùng ADMIN_TOKEN đặt lại
  x = await browser('5.5.5.5').post({ action: 'setup', token: T, username: 'co.lan', password: 'quen-roi-888' }); assert.strictEqual(x.body.reset, true);
  x = await g.get('me'); assert.strictEqual(x.code, 401, 'đặt lại mật khẩu quản trị thì đăng xuất các máy cũ');
  x = await g.post({ action: 'login', username: 'co.lan', password: 'quen-roi-888' }); assert.strictEqual(x.code, 200);

  // Đoán ADMIN_TOKEN cũng bị chặn
  const s = browser('6.6.6.6');
  for (let i = 0; i < 5; i++) await s.post({ action: 'setup', token: 'doan' + i, username: 'abc', password: 'x-12345678' });
  x = await s.post({ action: 'setup', token: T, username: 'abc', password: 'x-12345678' }); assert.strictEqual(x.code, 429);

  x = await g.post({ action: 'xyz' }); assert.strictEqual(x.code, 400);
  x = await new Promise(res => A({ method: 'PUT', url: '/api/admin', headers: {} }, { setHeader() {}, status(c) { this.c = c; return this; }, json() { res(this.c); } }));
  assert.strictEqual(x, 405);
  const broken = admin.makeHandler(() => { throw new Error('boom'); });
  x = await new Promise(res => broken({ method: 'GET', url: '/api/admin?a=me', headers: {} }, { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { res([this.c, o]); } }));
  assert.deepStrictEqual(x, [500, { ok: false, error: 'server' }]);

  console.log('Quản trị: tất cả bài test đạt');
})().catch(e => { console.error('Quản trị FAIL:', e.message); process.exit(1); });
