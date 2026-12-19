'use strict';
/* Test API phòng thi trực tiếp (api/room.js) bằng Redis giả và đồng hồ giả. */
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const { makeHandler, LEAD } = require('../api/room');

function call(handler, { method = 'GET', url = '/api/room', headers = {}, body } = {}) {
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
  const r = fakeRedis(), h = makeHandler(() => r, () => now);
  const post = (body, headers) => call(h, { method: 'POST', body, headers });
  const get = (code, host) => call(h, { url: '/api/room?code=' + code + (host ? '&host=1' : ''), headers: host ? { 'x-host-key': host } : {} });
  let x;

  // Mở phòng: cần ADMIN_TOKEN
  const limits = [20, 45, 15];
  delete process.env.ADMIN_TOKEN;
  x = await post({ action: 'create', lesson: 17, limits }, { 'x-admin-token': 'a' }); assert.strictEqual(x.code, 403, 'chưa đặt ADMIN_TOKEN thì không mở được phòng');
  process.env.ADMIN_TOKEN = 'gv-123';
  x = await post({ action: 'create', lesson: 17, limits }, { 'x-admin-token': 'sai' }); assert.strictEqual(x.code, 401);
  x = await post({ action: 'create', lesson: 99, limits }, { 'x-admin-token': 'gv-123' }); assert.strictEqual(x.code, 400);
  x = await post({ action: 'create', lesson: 17, limits: [1] }, { 'x-admin-token': 'gv-123' }); assert.strictEqual(x.code, 400, 'giới hạn thời gian vô lý');
  x = await post({ action: 'create', lesson: 17, limits }, { 'x-admin-token': 'gv-123' });
  assert.strictEqual(x.code, 200); assert.ok(/^\d{4}$/.test(x.body.code));
  const code = x.body.code, key = x.body.hostKey;

  x = await get(code); assert.strictEqual(x.body.state, 'lobby'); assert.strictEqual(x.body.lesson, 17); assert.strictEqual(x.body.total, 3);
  assert.ok(/s-maxage=1/.test(x.headers['cache-control']), 'trạng thái công khai được CDN giữ 1 giây');
  assert.ok(!('hostHash' in x.body), 'không lộ khoá giáo viên');
  x = await get('0000'); assert.strictEqual(x.code, 404);
  x = await get('abc'); assert.strictEqual(x.code, 400);
  x = await get(code, 'sai'); assert.strictEqual(x.code, 401, 'sai khoá giáo viên');

  // Học sinh vào phòng
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200); assert.strictEqual(x.body.me.score, 0);
  x = await post({ action: 'join', code, name: 'lan', pid: 'pid-khac-1' }); assert.strictEqual(x.code, 409, 'trùng tên với người khác'); assert.strictEqual(x.body.error, 'name-taken');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200, 'tải lại trang vẫn vào lại được');
  x = await post({ action: 'join', code, name: 'Minh', pid: 'pid-minh-1' }); assert.strictEqual(x.code, 200);
  x = await post({ action: 'join', code, name: ' <> ', pid: 'pid-x-123' }); assert.strictEqual(x.code, 400);
  x = await get(code); assert.strictEqual(x.body.count, 2);
  x = await get(code, key); assert.deepStrictEqual(x.body.players.map(p => p.name).sort(), ['Lan', 'Minh']);

  // Chưa bắt đầu thì chưa trả lời được; học sinh không điều khiển được phòng
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409);
  x = await post({ action: 'start', code }); assert.strictEqual(x.code, 401, 'không có khoá giáo viên thì không bắt đầu được');

  // Giáo viên bắt đầu: câu 0 bắt đầu sau LEAD ms
  x = await post({ action: 'start', code }, { 'x-host-key': key }); assert.strictEqual(x.code, 200);
  x = await get(code); assert.strictEqual(x.body.state, 'question'); assert.strictEqual(x.body.qi, 0);
  assert.strictEqual(x.body.qStart, now + LEAD); assert.strictEqual(x.body.qEnd, now + LEAD + 20000);
  x = await post({ action: 'start', code }, { 'x-host-key': key }); assert.strictEqual(x.code, 409, 'bấm Bắt đầu hai lần không sao');

  now += LEAD + 2000;   // Lan trả lời đúng sau 2 giây
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true });
  assert.strictEqual(x.code, 200); assert.strictEqual(x.body.pts, 100 + Math.round(50 * (1 - 2000 / 20000)));
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409, 'mỗi câu chỉ trả lời một lần');
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 403, 'không trả lời thay người khác');
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 1, ok: true }); assert.strictEqual(x.code, 409, 'không trả lời trước câu khác');
  now += 5000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 0, ok: false }); assert.strictEqual(x.body.pts, 0);
  x = await get(code, key); assert.strictEqual(x.body.answered, 2);

  // Hiện đáp án, rồi câu tiếp
  x = await post({ action: 'reveal', code, qi: 1 }, { 'x-host-key': key }); assert.strictEqual(x.code, 409, 'qi cũ/sai thì bỏ qua (bấm đúp)');
  x = await post({ action: 'reveal', code, qi: 0 }, { 'x-host-key': key }); assert.strictEqual(x.code, 200);
  x = await get(code); assert.strictEqual(x.body.state, 'reveal'); assert.deepStrictEqual(x.body.ranking.map(p => p.name), ['Lan', 'Minh']);
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409, 'đã hiện đáp án thì khoá');
  x = await post({ action: 'next', code, qi: 0 }, { 'x-host-key': key }); assert.strictEqual(x.code, 200);
  x = await post({ action: 'next', code, qi: 0 }, { 'x-host-key': key }); assert.strictEqual(x.code, 409, 'bấm Câu tiếp hai lần không nhảy hai câu');
  x = await get(code); assert.strictEqual(x.body.qi, 1); assert.strictEqual(x.body.limit, 45);

  // Câu 1: Lan đúng (chuỗi 2, thưởng 10); quá giờ + GRACE thì bị từ chối
  now += LEAD;
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 1, ok: true }); assert.strictEqual(x.body.bonus, 10); assert.strictEqual(x.body.streak, 2);
  now += 45000 + 3000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 1, ok: true }); assert.strictEqual(x.code, 409); assert.strictEqual(x.body.error, 'late');

  // Câu 2: Minh không kịp trả lời câu 1 rồi đúng câu 2: chuỗi bắt đầu lại từ 1
  await post({ action: 'reveal', code, qi: 1 }, { 'x-host-key': key });
  await post({ action: 'next', code, qi: 1 }, { 'x-host-key': key });
  now += LEAD + 1000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 2, ok: true }); assert.strictEqual(x.body.streak, 1); assert.strictEqual(x.body.bonus, 0);

  // Hết câu: next ở câu cuối thì kết thúc
  await post({ action: 'reveal', code, qi: 2 }, { 'x-host-key': key });
  x = await post({ action: 'next', code, qi: 2 }, { 'x-host-key': key }); assert.strictEqual(x.body.room.state, 'end');
  x = await get(code); assert.strictEqual(x.body.state, 'end'); assert.strictEqual(x.body.ranking[0].name, 'Lan'); assert.strictEqual(x.body.ranking[0].correct, 2);
  x = await post({ action: 'join', code, name: 'Muộn', pid: 'pid-muon-1' }); assert.strictEqual(x.code, 409, 'phòng đã kết thúc thì không vào được');

  // Danh sách phòng đang mở, đóng phòng, mở phòng mới thì tự đóng phòng cũ
  const adm = { 'x-admin-token': 'gv-123' };
  const list = (headers = adm) => call(h, { url: '/api/room?list=1', headers });
  x = await list({}); assert.strictEqual(x.code, 401, 'xem danh sách phòng cần mật khẩu');
  x = await list(); assert.deepStrictEqual(x.body.rooms, [], 'phòng đã kết thúc không còn trong danh sách');
  const c1 = (await post({ action: 'create', lesson: 16, limits }, adm)).body;
  assert.deepStrictEqual(c1.closed, []);
  await post({ action: 'join', code: c1.code, name: 'Hoa', pid: 'pid-hoa-1' });
  x = await list(); assert.strictEqual(x.body.rooms.length, 1);
  assert.deepStrictEqual(x.body.rooms[0], { code: c1.code, lesson: 16, state: 'lobby', qi: -1, total: 3, count: 1, created: now });
  now += 1000;
  const c2 = (await post({ action: 'create', lesson: 17, limits }, adm)).body;
  assert.deepStrictEqual(c2.closed, [c1.code], 'mở phòng mới thì đóng phòng cũ');
  x = await get(c1.code); assert.strictEqual(x.body.state, 'end', 'phòng cũ đã kết thúc (học sinh trong đó thấy kết quả)');
  x = await list(); assert.deepStrictEqual(x.body.rooms.map(r => r.code), [c2.code]);
  x = await post({ action: 'close', code: c2.code }); assert.strictEqual(x.code, 401, 'đóng phòng cần mật khẩu');
  x = await post({ action: 'close', code: c2.code }, adm); assert.strictEqual(x.code, 200); assert.strictEqual(x.body.room.state, 'end');
  x = await post({ action: 'close', code: c2.code }, adm); assert.strictEqual(x.code, 200, 'đóng hai lần không lỗi');
  x = await post({ action: 'close', code: '0000' }, adm); assert.strictEqual(x.code, 404);
  x = await list(); assert.deepStrictEqual(x.body.rooms, []);
  assert.deepStrictEqual(await r.hgetall('live'), {}, 'không còn phòng nào khoá bài');

  x = await call(h, { method: 'PUT' }); assert.strictEqual(x.code, 405);
  x = await post({ action: 'xyz', code }); assert.strictEqual(x.code, 400);
  const broken = makeHandler(() => { throw new Error('boom'); });
  x = await call(broken, { url: '/api/room?code=1234' }); assert.strictEqual(x.code, 500);

  console.log('Phòng thi: tất cả bài test đạt');
})().catch(e => { console.error('Phòng thi FAIL:', e.message); process.exit(1); });
