'use strict';
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const { makeHandler } = require('../api/leaderboard');

function call(handler, { method = 'GET', url = '/api/leaderboard?lesson=16', headers = {}, body } = {}) {
  return new Promise(resolve => {
    const res = { headers: {}, code: 200,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.code = c; return this; },
      json(o) { resolve({ code: this.code, body: o, headers: this.headers }); } };
    handler({ method, url, headers, body }, res);
  });
}
const rec = (o = {}) => Object.assign({ id: 'r1abc23', lesson: 16, name: 'Lan', score: 2000, time: 300000, correct: 18 }, o);

(async () => {
  const r = fakeRedis(), h = makeHandler(() => r);
  let x;

  x = await call(h, { url: '/api/leaderboard?lesson=99' }); assert.strictEqual(x.code, 400);
  x = await call(h); assert.deepStrictEqual(x.body.rows, []);
  assert.ok(/s-maxage=5/.test(x.headers['cache-control']), 'GET được CDN giữ vài giây');

  x = await call(h, { method: 'POST', body: rec() }); assert.deepStrictEqual(x.body, { ok: true, saved: true });
  assert.strictEqual(x.headers['cache-control'], 'no-store');
  x = await call(h, { method: 'POST', body: JSON.stringify(rec({ id: 'r2abc23', name: 'minh', score: 2500, correct: 19 })) });
  assert.strictEqual(x.body.saved, true, 'body dạng chuỗi JSON vẫn đọc được');
  x = await call(h);
  assert.deepStrictEqual(x.body.rows.map(a => a.name), ['minh', 'Lan'], 'xếp theo điểm giảm dần');

  x = await call(h, { method: 'POST', body: rec({ id: 'r3abc23', name: 'LAN', score: 1500 }) });
  assert.strictEqual(x.body.saved, false, 'cùng tên (không phân biệt hoa thường), điểm thấp hơn: giữ bản cũ');
  x = await call(h, { method: 'POST', body: rec({ id: 'r4abc23', name: 'LAN', score: 2000, time: 200000 }) });
  assert.strictEqual(x.body.saved, true, 'bằng điểm nhưng nhanh hơn: thay thế');
  x = await call(h); assert.strictEqual(x.body.rows.length, 2); assert.strictEqual(x.body.rows[1].name, 'LAN');

  const bad = [
    ['điểm quá cao', { score: 5000 }], ['đúng 21 câu', { correct: 21 }], ['quá nhanh', { time: 100 }],
    ['tên trống', { name: '  <>| ' }], ['id ngắn', { id: 'a' }], ['bài sai', { lesson: 99 }],
    ['0 đúng nhưng có điểm', { correct: 0, score: 100 }], ['điểm vượt mức cho phép', { correct: 2, score: 1500 }],
    ['không phải số', { score: 'abc' }]
  ];
  for (const [why, o] of bad) { x = await call(h, { method: 'POST', body: rec(o) }); assert.strictEqual(x.code, 400, why); }

  x = await call(h, { method: 'PUT' }); assert.strictEqual(x.code, 405);

  delete process.env.ADMIN_TOKEN;
  x = await call(h, { method: 'DELETE', headers: { 'x-admin-token': 'abc' } }); assert.strictEqual(x.code, 403, 'chưa đặt ADMIN_TOKEN thì không ai xoá được');
  process.env.ADMIN_TOKEN = 'giao-vien-123';
  x = await call(h, { method: 'DELETE', headers: { 'x-admin-token': 'sai' } }); assert.strictEqual(x.code, 401);
  x = await call(h, { method: 'DELETE' }); assert.strictEqual(x.code, 401);
  x = await call(h, { method: 'DELETE', headers: { 'x-admin-token': 'giao-vien-123' } }); assert.strictEqual(x.code, 200);
  x = await call(h); assert.deepStrictEqual(x.body.rows, []);

  const broken = makeHandler(() => { throw new Error('boom'); });
  x = await call(broken); assert.strictEqual(x.code, 500); assert.deepStrictEqual(x.body, { ok: false, error: 'server' });

  console.log('API: tất cả bài test đạt');
})().catch(e => { console.error('API FAIL:', e.message); process.exit(1); });
