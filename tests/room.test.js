'use strict';
/* Test API phòng thi trực tiếp (api/room.js) bằng Redis giả và đồng hồ giả. */
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const { makeHandler, store, LEAD, MAX_PLAYERS } = require('../api/room');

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
  const get = code => call(h, { url: '/api/room?code=' + code });
  const st = store(r);
  /* Phần giáo viên (mở, điều khiển phòng) chạy qua api/admin.js; ở đây gọi thẳng store(). */
  const host = async (action, qi) => { const room = await st.load(code); return st.control(room, action, qi, now); };
  const hostView = async () => st.hostView(await st.load(code), now);
  let x;

  // Mở phòng (giáo viên): kiểm tra bài và giới hạn thời gian
  const limits = [20, 45, 15];
  assert.strictEqual((await st.create(99, limits, 'gv', now)).error, 'lesson');
  assert.strictEqual((await st.create(17, [1], 'gv', now)).error, 'limits', 'giới hạn thời gian vô lý');
  const created = await st.create(17, limits, 'gv', now);
  assert.ok(/^\d{4}$/.test(created.room.code));
  const code = created.room.code;

  x = await get(code); assert.strictEqual(x.body.state, 'lobby'); assert.strictEqual(x.body.lesson, 17); assert.strictEqual(x.body.total, 3);
  assert.ok(/s-maxage=1/.test(x.headers['cache-control']), 'trạng thái công khai được CDN giữ 1 giây');
  assert.ok(!('owner' in x.body), 'không lộ tài khoản giáo viên');
  x = await get('0000'); assert.strictEqual(x.code, 404);
  x = await get('abc'); assert.strictEqual(x.code, 400);

  // Học sinh vào phòng
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200); assert.strictEqual(x.body.me.score, 0);
  x = await post({ action: 'join', code, name: 'lan', pid: 'pid-khac-1' }); assert.strictEqual(x.code, 409, 'trùng tên với người khác'); assert.strictEqual(x.body.error, 'name-taken');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200, 'tải lại trang vẫn vào lại được');
  x = await post({ action: 'join', code, name: 'Minh', pid: 'pid-minh-1' }); assert.strictEqual(x.code, 200);
  x = await post({ action: 'join', code, name: ' <> ', pid: 'pid-x-123' }); assert.strictEqual(x.code, 400);
  x = await get(code); assert.strictEqual(x.body.count, 2);
  x = await hostView(); assert.deepStrictEqual(x.players.map(p => p.name).sort(), ['Lan', 'Minh']);

  // Phòng chờ: GET công khai có danh sách tên (theo thứ tự vào), không có dữ liệu riêng
  now += 10; x = await post({ action: 'join', code, name: 'Hoa', pid: 'pid-hoa-1' }); assert.deepStrictEqual(x.body.room.names, ['Lan', 'Minh', 'Hoa'], 'join trả luôn danh sách tên');
  x = await get(code);
  assert.deepStrictEqual(x.body.names, ['Lan', 'Minh', 'Hoa'], 'lobby: names theo thứ tự vào phòng'); assert.strictEqual(x.body.count, 3);
  assert.ok(/s-maxage=1/.test(x.headers['cache-control']));
  for (const k of ['pid', 'score', 'streak', 'ans', 'owner', 'limits', 'ranking']) assert.ok(!JSON.stringify(x.body).includes('"' + k + '"'), 'GET lobby không có ' + k);
  assert.ok(!JSON.stringify(x.body).includes('pid-'), 'GET lobby không lộ pid');

  // Đổi tên trong phòng chờ
  const ren = (name, pid, newName) => post({ action: 'rename', code, name, pid, newName });
  x = await ren('Lan', 'pid-lan-1', 'Lan 12A'); assert.strictEqual(x.code, 200); assert.deepStrictEqual(x.body.me, { name: 'Lan 12A' });
  assert.ok(x.body.room.names.includes('Lan 12A') && !x.body.room.names.includes('Lan'), 'rename trả danh sách tên mới');
  let ph = await r.hgetall('room:' + code + ':p');
  assert.ok(!('lan' in ph) && ph['lan 12a'].pid === 'pid-lan-1', 'hash: xoá trường cũ, trường mới cùng pid'); assert.strictEqual(Object.keys(ph).length, 3, 'số người không đổi');
  x = await get(code); assert.deepStrictEqual(x.body.names, ['Lan 12A', 'Minh', 'Hoa'], 'GET có tên mới, giữ thứ tự vào phòng');
  x = await hostView(); assert.deepStrictEqual(x.players.map(p => p.name).sort(), ['Hoa', 'Lan 12A', 'Minh'], 'giáo viên thấy tên mới');
  x = await ren('Lan 12A', 'pid-sai-99', 'Lan B'); assert.strictEqual(x.code, 403, 'pid sai');
  x = await ren('Lan', 'pid-lan-1', 'Lan C'); assert.strictEqual(x.code, 403, 'tên cũ không còn');
  x = await ren('Lan 12A', 'pid-lan-1', 'minh'); assert.strictEqual(x.code, 409); assert.strictEqual(x.body.error, 'name-taken', 'trùng tên (không phân biệt hoa thường)');
  ph = await r.hgetall('room:' + code + ':p'); assert.strictEqual(ph.minh.pid, 'pid-minh-1', 'trùng tên: bản ghi người kia không đổi'); assert.ok(ph['lan 12a'], 'trùng tên: giữ tên cũ');
  x = await ren('Lan 12A', 'pid-lan-1', ''); assert.strictEqual(x.code, 400); assert.strictEqual(x.body.error, 'name');
  x = await ren('Lan 12A', 'pid-lan-1', '<>|'); assert.strictEqual(x.code, 400); assert.strictEqual(x.body.error, 'name');
  x = await ren('Lan 12A', 'pid-lan-1', 'LAN 12A'); assert.strictEqual(x.code, 200, 'đổi hoa thường của chính mình'); assert.strictEqual(x.body.me.name, 'LAN 12A');
  ph = await r.hgetall('room:' + code + ':p'); assert.strictEqual(ph['lan 12a'].name, 'LAN 12A'); assert.strictEqual(Object.keys(ph).length, 3);
  x = await ren('LAN 12A', 'pid-lan-1', 'Lan 12A'); assert.strictEqual(x.code, 200);
  x = await post({ action: 'rename', code: '0000', name: 'Lan 12A', pid: 'pid-lan-1', newName: 'X' }); assert.strictEqual(x.code, 404, 'không có phòng');
  x = await call(h, { method: 'POST', body: '{hỏng' }); assert.strictEqual(x.code, 400, 'body hỏng');
  x = await post({ action: 'join', code, name: 'Lan 12A', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200, 'sau đổi tên: join tên mới + pid cũ được');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-new' }); assert.strictEqual(x.code, 200, 'tên cũ đã trống, người khác dùng được');
  x = await ren('Lan', 'pid-lan-new', 'Bé Lan'); assert.strictEqual(x.code, 200);
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.code, 200);   // trả lại tên Lan cho test bên dưới
  await r.hdel('room:' + code + ':p', 'lan 12a', 'bé lan', 'hoa');
  x = await get(code); assert.deepStrictEqual(x.body.names.slice().sort(), ['Lan', 'Minh']);

  // Chưa bắt đầu thì chưa trả lời được; học sinh không điều khiển được phòng
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409);
  x = await post({ action: 'start', code }); assert.strictEqual(x.code, 400, 'học sinh không điều khiển được phòng qua api/room');

  // Giáo viên bắt đầu: câu 0 bắt đầu sau LEAD ms
  assert.strictEqual(await host('start'), null);
  x = await get(code); assert.strictEqual(x.body.state, 'question'); assert.strictEqual(x.body.qi, 0);
  assert.ok(!('names' in x.body), 'đang làm câu: không trả danh sách tên'); assert.strictEqual(x.body.count, 2);
  assert.strictEqual(x.body.qStart, now + LEAD); assert.strictEqual(x.body.qEnd, now + LEAD + 20000);
  x = await post({ action: 'rename', code, name: 'Lan', pid: 'pid-lan-1', newName: 'Lan B' }); assert.strictEqual(x.code, 409); assert.strictEqual(x.body.error, 'state', 'đã bắt đầu thì không đổi tên');
  assert.strictEqual(await host('start'), 'state', 'bấm Bắt đầu hai lần không sao');

  now += LEAD + 2000;   // Lan trả lời đúng sau 2 giây
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true });
  assert.strictEqual(x.code, 200); assert.strictEqual(x.body.pts, 100 + Math.round(50 * (1 - 2000 / 20000)));
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409, 'mỗi câu chỉ trả lời một lần');
  // Tải lại trang (join lại): máy chủ báo lại câu đang làm đã trả lời, đúng/sai và điểm; chưa trả lời thì không có
  const lanPts = 100 + Math.round(50 * (1 - 2000 / 20000));
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' });
  assert.deepStrictEqual(x.body.me.ans, { qi: 0, ok: true, pts: lanPts, bonus: 0 }, 'join lại nhận lại câu trả lời của câu hiện tại');
  assert.strictEqual(x.body.me.score, lanPts, 'join lại không cộng điểm lần hai');
  x = await post({ action: 'join', code, name: 'Minh', pid: 'pid-minh-1' }); assert.strictEqual(x.code, 200); assert.ok(!('ans' in x.body.me), 'chưa trả lời thì không có ans');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-khac-9' }); assert.strictEqual(x.code, 409, 'pid khác vẫn bị báo trùng tên'); assert.ok(!x.body.me);
  x = await get(code); assert.ok(!('ans' in x.body) && !JSON.stringify(x.body).includes('pid-lan'), 'GET công khai không chứa dữ liệu riêng của người chơi');
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-lan-1', qi: 0, ok: true }); assert.strictEqual(x.code, 403, 'không trả lời thay người khác');
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 1, ok: true }); assert.strictEqual(x.code, 409, 'không trả lời trước câu khác');
  now += 5000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 0, ok: false }); assert.strictEqual(x.body.pts, 0);
  x = await hostView(); assert.strictEqual(x.answered, 2);
  x = await post({ action: 'join', code, name: 'minh', pid: 'pid-minh-1' }); assert.deepStrictEqual(x.body.me.ans, { qi: 0, ok: false, pts: 0, bonus: 0 }, 'join lại sau khi trả lời sai');

  // Hiện đáp án, rồi câu tiếp
  assert.strictEqual(await host('reveal', 1), 'state', 'qi cũ/sai thì bỏ qua (bấm đúp)');
  assert.strictEqual(await host('reveal', 0), null);
  x = await get(code); assert.strictEqual(x.body.state, 'reveal'); assert.deepStrictEqual(x.body.ranking.map(p => p.name), ['Lan', 'Minh']);
  assert.ok(x.body.ranking.every(p => !('pid' in p) && !('ans' in p)), 'bảng xếp hạng công khai không có pid/ans');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.body.me.ans.ok, true, 'join lại lúc đang hiện đáp án vẫn nhận lại câu trả lời');
  x = await hostView(); assert.strictEqual(x.answered, 2, 'join lại không làm tăng số bạn đã trả lời');
  x = await post({ action: 'join', code, name: 'Hoa', pid: 'pid-hoa-1' }); assert.strictEqual(x.code, 409, 'đã bắt đầu thì không nhận tên mới'); assert.strictEqual(x.body.error, 'started');
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-khac-9' }); assert.strictEqual(x.body.error, 'name-taken', 'tên cũ từ trình duyệt khác vẫn bị chặn');
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 0, ok: true }); assert.strictEqual(x.code, 409, 'đã hiện đáp án thì khoá');
  assert.strictEqual(await host('next', 0), null);
  assert.strictEqual(await host('next', 0), 'state', 'bấm Câu tiếp hai lần không nhảy hai câu');
  x = await get(code); assert.strictEqual(x.body.qi, 1); assert.strictEqual(x.body.limit, 45);

  // Câu 1: Lan đúng (chuỗi 2, thưởng 10); quá giờ + GRACE thì bị từ chối
  now += LEAD;
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.ok(!('ans' in x.body.me), 'sang câu mới thì chưa có ans');
  x = await post({ action: 'answer', code, name: 'Lan', pid: 'pid-lan-1', qi: 1, ok: true }); assert.strictEqual(x.body.bonus, 10); assert.strictEqual(x.body.streak, 2);
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.strictEqual(x.body.me.ans.bonus, 10, 'ans có thưởng chuỗi'); assert.strictEqual(x.body.me.ans.qi, 1);
  now += 45000 + 3000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 1, ok: true }); assert.strictEqual(x.code, 409); assert.strictEqual(x.body.error, 'late');

  // Câu 2: Minh không kịp trả lời câu 1 rồi đúng câu 2: chuỗi bắt đầu lại từ 1
  await host('reveal', 1); await host('next', 1);
  now += LEAD + 1000;
  x = await post({ action: 'answer', code, name: 'Minh', pid: 'pid-minh-1', qi: 2, ok: true }); assert.strictEqual(x.body.streak, 1); assert.strictEqual(x.body.bonus, 0);

  // Bản cũ chỉ lưu "1" trong hash câu trả lời: join lại báo answered
  await r.hset('room:' + code + ':a2', { lan: '1' });
  x = await post({ action: 'join', code, name: 'Lan', pid: 'pid-lan-1' }); assert.deepStrictEqual(x.body.me.ans, { qi: 2, answered: true });

  // Hết câu: next ở câu cuối thì kết thúc
  await host('reveal', 2); await host('next', 2);
  x = await get(code); assert.strictEqual(x.body.state, 'end');
  x = await get(code); assert.strictEqual(x.body.state, 'end'); assert.strictEqual(x.body.ranking[0].name, 'Lan'); assert.strictEqual(x.body.ranking[0].correct, 2);
  x = await post({ action: 'join', code, name: 'Muộn', pid: 'pid-muon-1' }); assert.strictEqual(x.code, 409, 'phòng đã kết thúc thì không vào được');
  x = await get(code); assert.ok(!('names' in x.body) && Array.isArray(x.body.ranking), 'kết thúc: bảng xếp hạng như cũ, không có names');
  x = await post({ action: 'rename', code, name: 'Lan', pid: 'pid-lan-1', newName: 'Lan B' }); assert.strictEqual(x.code, 409, 'phòng kết thúc thì không đổi tên');


  // Hash "live": phòng đã kết thúc không còn khoá bài; openRooms dọn mục cũ
  assert.deepStrictEqual(await st.openRooms(now), []);
  assert.deepStrictEqual(await r.hgetall('live'), {}, 'phòng đã kết thúc không còn trong danh sách phòng đang mở');

  // Phòng đông: tối đa MAX_PLAYERS người, names không vượt quá
  const big = (await st.create(16, limits, 'gv', now)).room.code;
  for (let i = 0; i < MAX_PLAYERS + 50; i++) await post({ action: 'join', code: big, name: 'Ban so ' + i, pid: 'pid-big-' + i }, { 'x-forwarded-for': '10.0.' + (i >> 4) + '.' + i });
  x = await get(big); assert.strictEqual(x.body.names.length, MAX_PLAYERS); assert.strictEqual(x.body.count, MAX_PLAYERS); assert.strictEqual(x.body.names[0], 'Ban so 0');

  // Lọc tên tục, mời ra, giới hạn tốc độ vào phòng
  const { badName } = require('../api/room');
  for (const n of ['đm', 'Địt mẹ', 'vcl', 'Lồn', 'dit me may', 'fuck you', '傻逼']) assert.ok(badName(n), 'tên tục: ' + n);
  for (const n of ['Lan', 'Đỗ Đức Cường', 'Buổi', 'Các', 'Lon', 'Đều', 'Du', 'Nguyễn Thị Vân Linh', 'Cúc']) assert.ok(!badName(n), 'tên thường: ' + n);
  const kr = (await st.create(16, limits, 'gv', now)).room.code;
  x = await post({ action: 'join', code: kr, name: 'Đm', pid: 'pid-bad-01' }); assert.strictEqual(x.body.error, 'badname');
  await post({ action: 'join', code: kr, name: 'Lan', pid: 'pid-lan-k1' });
  await post({ action: 'join', code: kr, name: 'Lan 2', pid: 'pid-lan-k2' });
  x = await post({ action: 'rename', code: kr, name: 'Lan', pid: 'pid-lan-k1', newName: 'vcl' }); assert.strictEqual(x.body.error, 'badname');
  const kroom = await st.load(kr);
  assert.strictEqual(await st.kick(kroom, 'Lan 2'), null);
  assert.strictEqual(await st.kick(kroom, 'Không có'), 'player');
  x = await get(kr); assert.deepStrictEqual(x.body.names, ['Lan']); assert.deepStrictEqual(x.body.kicked, ['lan 2'], 'GET báo tên bị mời ra');
  x = await post({ action: 'join', code: kr, name: 'LAN 2', pid: 'pid-lan-k2' }); assert.strictEqual(x.body.error, 'kicked', 'bị mời ra thì không vào lại bằng tên đó');
  x = await post({ action: 'rename', code: kr, name: 'Lan', pid: 'pid-lan-k1', newName: 'Lan 2' }); assert.strictEqual(x.body.error, 'kicked');
  const rr = (await st.create(16, limits, 'gv', now)).room.code;
  for (let i = 0; i < 20; i++) { x = await post({ action: 'join', code: rr, name: 'Spam ' + i, pid: 'pid-spam-' + i }, { 'x-forwarded-for': '9.9.9.9' }); assert.ok(x.body.ok); }
  x = await post({ action: 'join', code: rr, name: 'Spam 20', pid: 'pid-spam-20' }, { 'x-forwarded-for': '9.9.9.9' }); assert.strictEqual(x.code, 429, 'quá 20 tên mới / 10 giây từ một mạng');
  x = await post({ action: 'join', code: rr, name: 'Spam 0', pid: 'pid-spam-0' }, { 'x-forwarded-for': '9.9.9.9' }); assert.ok(x.body.ok, 'người đã vào thì vào lại không bị tính');
  x = await post({ action: 'join', code: rr, name: 'Khác', pid: 'pid-khac-01' }, { 'x-forwarded-for': '8.8.8.8' }); assert.ok(x.body.ok, 'mạng khác không bị ảnh hưởng');

  x = await call(h, { method: 'PUT' }); assert.strictEqual(x.code, 405);
  x = await post({ action: 'xyz', code }); assert.strictEqual(x.code, 400);
  const broken = makeHandler(() => { throw new Error('boom'); });
  x = await call(broken, { url: '/api/room?code=1234' }); assert.strictEqual(x.code, 500);

  console.log('Phòng thi: tất cả bài test đạt');
})().catch(e => { console.error('Phòng thi FAIL:', e.message, (e.stack.match(/room.test.js:\d+/)||[])[0]); process.exit(1); });
