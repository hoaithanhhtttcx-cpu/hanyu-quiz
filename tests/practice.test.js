'use strict';
/* Test khoá chế độ tự ôn (api/practice.js) cùng với phòng thi (api/room.js), dùng chung Redis giả. */
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const practice = require('../api/practice');
const room = require('../api/room');

function call(handler, { method = 'GET', url = '/api/practice', headers = {}, body } = {}) {
  return new Promise(resolve => {
    const res = { headers: {}, code: 200,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.code = c; return this; },
      json(o) { resolve({ code: this.code, body: o, headers: this.headers }); } };
    handler({ method, url, headers, body }, res);
  });
}

(async () => {
  let now = 1e12;
  const r = fakeRedis(), P = practice.makeHandler(() => r, () => now), R = room.makeHandler(() => r, () => now);
  const get = () => call(P);
  const set = (lesson, open, token = 'gv-123') => call(P, { method: 'POST', body: { lesson, open }, headers: { 'x-admin-token': token } });
  let x;

  // Mặc định mọi bài đều khoá
  x = await get(); assert.strictEqual(x.code, 200); assert.deepStrictEqual(x.body, { ok: true, open: [], live: [] });
  assert.ok(/s-maxage=3/.test(x.headers['cache-control']), 'CDN giữ trạng thái 3 giây');

  // Mở/khoá cần ADMIN_TOKEN
  delete process.env.ADMIN_TOKEN;
  x = await set(16, true); assert.strictEqual(x.code, 403, 'chưa đặt ADMIN_TOKEN');
  process.env.ADMIN_TOKEN = 'gv-123';
  x = await set(16, true, 'sai'); assert.strictEqual(x.code, 401, 'sai mật khẩu');
  x = await call(P, { method: 'POST', body: { lesson: 16, open: true } }); assert.strictEqual(x.code, 401, 'thiếu mật khẩu');
  x = await set(99, true); assert.strictEqual(x.code, 400, 'bài không hợp lệ');
  x = await set(16, 'yes'); assert.strictEqual(x.code, 400, 'open phải là true/false');
  x = await get(); assert.deepStrictEqual(x.body.open, [], 'các lệnh lỗi không đổi gì');

  x = await set(16, true); assert.strictEqual(x.code, 200); assert.deepStrictEqual(x.body.open, [16]);
  x = await set(17, true); assert.deepStrictEqual(x.body.open, [16, 17]);
  x = await set(17, false); assert.deepStrictEqual(x.body.open, [16]);
  x = await set(17, false); assert.strictEqual(x.code, 200, 'khoá bài đã khoá không lỗi');

  // Mở phòng thi bài 16: bài 16 vào danh sách live (tự khoá), kể cả đã mở cho tự ôn
  x = await call(R, { method: 'POST', url: '/api/room', body: { action: 'create', lesson: 16, limits: [20, 20] }, headers: { 'x-admin-token': 'gv-123' } });
  const code = x.body.code, key = x.body.hostKey;
  x = await get(); assert.deepStrictEqual(x.body, { ok: true, open: [16], live: [16] });
  const act = (action, qi) => call(R, { method: 'POST', url: '/api/room', body: { action, code, qi }, headers: { 'x-host-key': key } });
  await act('start');
  now += 4 * 60 * 60 * 1000;   // 4 giờ sau vẫn đang thi (mỗi lần giáo viên bấm thì gia hạn)
  await act('reveal', 0);
  now += 5 * 60 * 60 * 1000;   // 5 giờ sau lần bấm cuối: phòng chưa hết hạn (6 giờ)
  x = await get(); assert.deepStrictEqual(x.body.live, [16], 'phòng được gia hạn khi giáo viên điều khiển');

  // Kết thúc phòng: bài 16 mở lại cho tự ôn
  await act('end');
  x = await get(); assert.deepStrictEqual(x.body, { ok: true, open: [16], live: [] });

  // Phòng bị bỏ dở: hết hạn sau 6 giờ thì tự hết khoá, và được dọn khỏi hash
  x = await call(R, { method: 'POST', url: '/api/room', body: { action: 'create', lesson: 17, limits: [20] }, headers: { 'x-admin-token': 'gv-123' } });
  x = await get(); assert.deepStrictEqual(x.body.live, [17]);
  now += 6 * 60 * 60 * 1000 + 1000;
  x = await get(); assert.deepStrictEqual(x.body.live, [], 'phòng quá hạn không còn khoá bài');
  assert.deepStrictEqual(await r.hgetall('live'), {}, 'đã dọn phòng quá hạn');

  x = await call(P, { method: 'DELETE' }); assert.strictEqual(x.code, 405);
  const broken = practice.makeHandler(() => { throw new Error('boom'); });
  x = await call(broken); assert.strictEqual(x.code, 500);

  console.log('Khoá tự ôn: tất cả bài test đạt');
})().catch(e => { console.error('Khoá tự ôn FAIL:', e.message); process.exit(1); });
