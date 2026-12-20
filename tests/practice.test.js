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
  const r = fakeRedis(), P = practice.makeHandler(() => r, () => now), st = room.store(r);
  const get = () => call(P);
  let x;

  // Mặc định mọi bài đều khoá
  x = await get(); assert.strictEqual(x.code, 200); assert.deepStrictEqual(x.body, { ok: true, open: [], live: [] });
  assert.ok(/s-maxage=3/.test(x.headers['cache-control']), 'CDN giữ trạng thái 3 giây');
  x = await call(P, { method: 'POST', body: { lesson: 16, open: true } }); assert.strictEqual(x.code, 405, 'học sinh không mở/khoá bài được (chỉ ở api/admin)');

  // Mở/khoá (giáo viên gọi qua api/admin.js)
  assert.strictEqual(await practice.setOpen(r, 99, true), 'lesson');
  assert.strictEqual(await practice.setOpen(r, 16, 'yes'), 'open');
  assert.strictEqual(await practice.setOpen(r, 16, true), null);
  assert.strictEqual(await practice.setOpen(r, 17, true), null);
  x = await get(); assert.deepStrictEqual(x.body.open, [16, 17]);
  await practice.setOpen(r, 17, false); await practice.setOpen(r, 17, false);
  x = await get(); assert.deepStrictEqual(x.body.open, [16], 'khoá bài đã khoá không lỗi');

  // Mở phòng thi bài 16: bài 16 vào danh sách live (tự khoá), kể cả đã mở cho tự ôn
  const c = (await st.create(16, [20, 20], 'gv', now)).room;
  x = await get(); assert.deepStrictEqual(x.body, { ok: true, open: [16], live: [16] });
  const act = async (a, qi) => st.control(await st.load(c.code), a, qi, now);
  await act('start');
  now += 2 * 60 * 60 * 1000;   // 2 giờ sau vẫn đang thi (mỗi lần giáo viên bấm thì gia hạn)
  await act('reveal', 0);
  now += 2.5 * 60 * 60 * 1000;   // 2,5 giờ sau lần bấm cuối: phòng chưa hết hạn (3 giờ)
  x = await get(); assert.deepStrictEqual(x.body.live, [16], 'phòng được gia hạn khi giáo viên điều khiển');

  // Kết thúc phòng: bài 16 mở lại cho tự ôn
  await act('end');
  x = await get(); assert.deepStrictEqual(x.body, { ok: true, open: [16], live: [] });

  // Phòng bị bỏ dở: hết hạn sau 3 giờ thì tự hết khoá, và được dọn khỏi hash
  await st.create(17, [20], 'gv', now);
  x = await get(); assert.deepStrictEqual(x.body.live, [17]);
  now += 3 * 60 * 60 * 1000 + 1000;
  x = await get(); assert.deepStrictEqual(x.body.live, [], 'phòng quá hạn không còn khoá bài');
  assert.deepStrictEqual(await r.hgetall('live'), {}, 'đã dọn phòng quá hạn');

  const broken = practice.makeHandler(() => { throw new Error('boom'); });
  x = await call(broken); assert.strictEqual(x.code, 500);

  console.log('Khoá tự ôn: tất cả bài test đạt');
})().catch(e => { console.error('Khoá tự ôn FAIL:', e.message); process.exit(1); });
