'use strict';
/* Test soạn bài bằng Excel: đọc trang tính và báo lỗi theo dòng (js/lesson-format.js), lưu / quay lại / xoá (api/admin.js), phát bài (api/lessons.js). */
const assert = require('assert');
const fakeRedis = require('./fake-redis');
const admin = require('../api/admin');
const lessonsApi = require('../api/lessons');
const roomApi = require('../api/room');
const F = require('../js/lesson-format.js');

/* Trang tính giống file mẫu: dòng 3 là tiêu đề, câu từ dòng 4. */
const HEAD = ['Dạng', 'Đề / câu', 'A', 'B', 'C', 'D', 'Đáp án', 'Mảnh ghép', 'Cách xếp khác', 'Giải thích', 'Ghi nhớ', 'Thời gian (giây)', 'Kiểm tra'];
const book = (qrows, { n = '18', name = '被字句', tips = ['Câu 被: chủ ngữ + 被 + người làm + động từ.'], forms = [['bei', 'A + 被 + B + V + khác']] } = {}) => ({
  '📖 Hướng dẫn': [['x']],
  'ℹ️ Thông tin bài': [[], [, 'Thông tin bài'], [], [, 'Số bài', n], [, 'Tên bài', name]],
  '✏️ Câu hỏi': [['Đang có…'], ['ghi chú'], HEAD, ...qrows],
  '💡 Khởi động': [['ghi chú'], ['STT', 'Mẩu kiến thức'], ...tips.map((t, i) => [String(i + 1), t])],
  '📌 Ghi nhớ': [['ghi chú'], ['Mã', 'Công thức'], ...forms]
});
const MC = ['Trắc nghiệm', 'Câu nào đúng?', '我的书被他拿走了。', '我的书被拿他走了。', '被他我的书拿走了。', '我的书他被拿走了。', 'A', '', '', 'Người làm đứng sau 被.', 'bei', ''];
const OD = ['Sắp xếp', 'Cái cốc bị em trai làm vỡ.', '', '', '', '', '', '杯子 / 被 / 弟弟 / 打破了', '', '被 + người làm + động từ + kết quả.', '', ''];
const FX = ['Sửa câu sai', '我的自行车被偷。', '我的自行车被偷了。', '我的自行车偷了被。', '被我的自行车偷了。', '我的被自行车偷了。', 'A', '', '', 'Động từ sau 被 cần thành phần khác.', '', ''];
const CZ = ['Điền từ', '窗户____风吹开了。', '被', '把', '让', '给他', 'A', '', '', '被 dẫn người/vật gây ra hành động.', '', '30'];

(async () => {
  // ---------- Đọc trang tính ----------
  let p = F.parseWorkbook(book([MC, OD, FX, CZ]));
  assert.deepStrictEqual(p.issues.filter(i => i.level === 'err'), [], 'file đúng: không lỗi');
  assert.ok(p.issues.some(i => /khuôn/.test(i.msg)), 'lệch khuôn 6-5-5-4 chỉ là lưu ý');
  assert.strictEqual(p.lesson.title, 'Bài 18 · 被字句');
  assert.deepStrictEqual(p.stats.count, { 'Trắc nghiệm': 1, 'Sắp xếp': 1, 'Sửa câu sai': 1, 'Điền từ': 1 });
  const [q1, q2, q3, q4] = p.lesson.qs;
  assert.deepStrictEqual([q1.t, q1.a, q1.f, q1.row], ['mc', 0, 'bei', 4]);
  assert.deepStrictEqual(q2.w, ['杯子', '被', '弟弟', '打破了']); assert.ok(q2.q.includes('Cái cốc'));
  assert.deepStrictEqual([q3.k, q3.s, q3.lim], ['Sửa câu sai', '我的自行车被偷。', 25]);
  assert.deepStrictEqual([q4.k, q4.lim], ['Điền từ', 30]); assert.ok(q4.q.endsWith('窗户____风吹开了。'));

  const errs = rows => F.parseWorkbook(book(rows)).issues.filter(i => i.level === 'err');
  const one = (row, re, msg) => { const e = errs([row]); assert.ok(e.some(x => x.row === 4 && re.test(x.msg)) && e.every(x => x.row === 4 || x.row === ""), msg + ': ' + JSON.stringify(e)); };
  one(OD.map((v, i) => i === 7 ? '杯子被弟弟打破了' : v), /1 mảnh/, 'sắp xếp thiếu dấu /');
  one(CZ.map((v, i) => i === 1 ? '窗户风吹开了。' : v), /chỗ trống/, 'điền từ thiếu ____');
  one(MC.map((v, i) => i === 6 ? '' : v), /Chưa chọn Đáp án/, 'thiếu đáp án');
  one(MC.map((v, i) => i === 5 ? '' : v), /Thiếu lựa chọn D/, 'thiếu lựa chọn');
  one(MC.map((v, i) => i === 4 ? v.replace('被他我的书拿走了。', '我的书被他拿走了。') : v), /giống nhau/, 'lựa chọn trùng');
  one(MC.map((v, i) => i === 0 ? 'Trac nghiem' : v), /không có/, 'dạng sai');
  one(['', 'Có đề mà không chọn dạng'], /Chưa chọn Dạng/, 'thiếu dạng');
  one(MC.map((v, i) => i === 11 ? '500' : v), /5 đến 120/, 'thời gian sai');
  let w = F.parseWorkbook(book([MC.map((v, i) => i === 1 ? '這本書被誰拿走了？' : v)])).issues;
  assert.ok(w.some(i => i.level === 'warn' && /這 → 这/.test(i.msg) && i.row === 4), 'cảnh báo phồn thể');
  w = F.parseWorkbook(book([MC.map((v, i) => i === 10 ? 'khong_co' : v)])).issues;
  assert.ok(w.some(i => i.level === 'warn' && /Ghi nhớ/.test(i.msg)), 'mã ghi nhớ không có');
  assert.ok(F.parseWorkbook(book([MC, ['', '', '', '', '', '', '', '', '', '', '', ''], OD])).issues.every(i => i.level !== 'err'), 'dòng trống bị bỏ qua');
  assert.ok(F.parseWorkbook(book([MC], { n: '30' })).issues.some(i => i.level === 'err' && /Số bài/.test(i.msg)), 'số bài ngoài 13–25');
  assert.ok(F.parseWorkbook({ 'Sheet1': [] }).issues.some(i => /Câu hỏi/.test(i.msg)), 'không phải file mẫu');
  assert.strictEqual(F.toSimp('這本書'), '这本书');

  // ---------- cleanLesson: máy chủ chỉ giữ trường đã biết ----------
  assert.ok(F.cleanLesson(p.lesson).lesson);
  assert.ok(!('row' in F.cleanLesson(p.lesson).lesson.qs[0]), 'bỏ trường row/bad của trình duyệt');
  assert.strictEqual(F.cleanLesson({ ...p.lesson, n: 9 }).error, 'lesson');
  assert.strictEqual(F.cleanLesson({ ...p.lesson, qs: [{ t: 'mc', q: 'x', o: ['a', 'a', 'b', 'c'], a: 0 }] }).error, 'q', 'lựa chọn trùng');
  assert.strictEqual(F.cleanLesson({ ...p.lesson, qs: [{ t: 'mc', q: 'x', o: ['a', 'b', 'c', 'd'], a: 0, f: 'khong' }] }).error, 'q', 'mã ghi nhớ lạ');
  assert.strictEqual(F.cleanLesson({ ...p.lesson, qs: [{ t: 'order', q: 'x', w: ['a', 'b'], alts: [['a', 'c']] }] }).error, 'q', 'cách xếp khác sai mảnh');
  assert.strictEqual(F.cleanLesson({ ...p.lesson, qs: [{ t: 'script', q: 'x' }] }).error, 'q');

  // ---------- Máy chủ: xuất bản, phát bài, quay lại, xoá ----------
  let now = 1e12;
  const r = fakeRedis(), A = admin.makeHandler(() => r, () => now), G = lessonsApi.makeHandler(() => r), R = roomApi.makeHandler(() => r, () => now);
  const call = (H, method, url, body, cookie) => new Promise(res => H({ method, url, body, headers: { host: 'quiz.test', 'x-forwarded-for': '1.1.1.1', ...(cookie ? { cookie } : {}) } },
    { headers: {}, code: 200, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; }, json(o) { res({ code: this.code, body: o, headers: this.headers }); } }));
  const login = async (u, pw) => { const x = await call(A, 'POST', '/api/admin', { action: 'login', username: u, password: pw }); return 'hq_sess=' + /hq_sess=([^;]*)/.exec(x.headers['set-cookie'])[1]; };
  process.env.ADMIN_TOKEN = 'admin-token-very-long-123';
  let x = await call(A, 'POST', '/api/admin', { action: 'setup', token: process.env.ADMIN_TOKEN, username: 'co.lan', password: 'matkhau-123' });
  const lan = 'hq_sess=' + /hq_sess=([^;]*)/.exec(x.headers['set-cookie'])[1];
  await call(A, 'POST', '/api/admin', { action: 'createUser', username: 'thay.minh', password: 'minh-12345', role: 'teacher' }, lan);
  const minh = await login('thay.minh', 'minh-12345');
  const post = (body, ck = minh) => call(A, 'POST', '/api/admin', body, ck);
  const get = (q, ck = minh) => call(A, 'GET', '/api/admin?a=' + q, null, ck);

  x = await call(G, 'GET', '/api/lessons'); assert.deepStrictEqual(x.body, { ok: true, lessons: {}, deleted: [] });
  x = await post({ action: 'publishLesson', lesson: p.lesson }, ''); assert.strictEqual(x.code, 401, 'cần đăng nhập');
  x = await post({ action: 'publishLesson', lesson: { ...p.lesson, qs: [] } }); assert.strictEqual(x.code, 400);
  x = await post({ action: 'publishLesson', lesson: p.lesson, file: 'không phải base64!' }); assert.strictEqual(x.code, 400, 'file lạ');
  x = await post({ action: 'publishLesson', lesson: p.lesson, file: 'QUJD' }); assert.strictEqual(x.code, 200, 'giáo viên thường xuất bản được');
  assert.strictEqual(x.body.lesson.by, 'thay.minh');
  x = await call(G, 'GET', '/api/lessons');
  assert.deepStrictEqual(Object.keys(x.body.lessons), ['18']); assert.strictEqual(x.body.lessons[18].qs.length, 4);
  assert.ok(!('file' in x.body.lessons[18]), 'không lộ file trong bản công khai'); assert.ok(/s-maxage=5/.test(x.headers['cache-control']));
  x = await get('lessonFile&n=18'); assert.strictEqual(x.body.file, 'QUJD', 'tải lại file Excel gốc');

  // Bản 2 (cô Lan sửa), bản 3 (không kèm file)
  now += 1000; x = await post({ action: 'publishLesson', lesson: { ...p.lesson, name: '被字句 (sửa)' }, file: 'REVG' }, lan);
  now += 1000; x = await post({ action: 'publishLesson', lesson: { ...p.lesson, qs: p.lesson.qs.slice(0, 2) } });
  x = await get('lessons'); assert.deepStrictEqual(x.body.lessons.map(l => [l.n, l.count, l.by, l.hist, l.file]), [[18, 2, 'thay.minh', 2, false]]);
  x = await get('lessonFile&n=18'); assert.strictEqual(x.code, 404, 'bản không kèm file');
  x = await post({ action: 'revertLesson', n: 18 }); assert.strictEqual(x.code, 200);
  x = await call(G, 'GET', '/api/lessons'); assert.strictEqual(x.body.lessons[18].title, 'Bài 18 · 被字句 (sửa)', 'quay lại bản của cô Lan');
  x = await get('lessonFile&n=18'); assert.strictEqual(x.body.file, 'REVG', 'file đi theo bản');
  await post({ action: 'revertLesson', n: 18 }); await post({ action: 'revertLesson', n: 18 });
  x = await call(G, 'GET', '/api/lessons'); assert.deepStrictEqual(x.body.lessons, {}, 'hết lịch sử: dùng lại bài trong mã nguồn (nếu có)');
  x = await post({ action: 'revertLesson', n: 18 }); assert.strictEqual(x.code, 404);

  // Chỉ giữ 5 bản cũ
  for (let i = 0; i < 8; i++) { now += 1000; await post({ action: 'publishLesson', lesson: p.lesson, file: 'QUJD' }); }
  x = await get('lessons'); assert.strictEqual(x.body.lessons[0].hist, 5);
  assert.ok(Object.keys(await r.hgetall('lessonfiles')).length <= 6, 'file của bản quá cũ bị xoá');

  // Xoá: chỉ quản trị; bài bị xoá nằm trong deleted
  x = await post({ action: 'deleteLesson', n: 16 }); assert.strictEqual(x.code, 403, 'giáo viên thường không xoá được');
  x = await post({ action: 'deleteLesson', n: 16 }, lan); assert.strictEqual(x.code, 200);
  x = await call(G, 'GET', '/api/lessons'); assert.deepStrictEqual(x.body.deleted, [16]);
  x = await post({ action: 'revertLesson', n: 16 }); assert.strictEqual(x.code, 200, 'xoá nhầm thì quay lại được');
  x = await call(G, 'GET', '/api/lessons'); assert.deepStrictEqual(x.body.deleted, []);

  // Bài đang có phòng thi: không cho xuất bản / quay lại / xoá
  x = await post({ action: 'createRoom', lesson: 18, limits: [20, 20] }); assert.strictEqual(x.code, 200);
  x = await post({ action: 'publishLesson', lesson: p.lesson }); assert.strictEqual(x.code, 409); assert.strictEqual(x.body.error, 'live');
  x = await post({ action: 'revertLesson', n: 18 }); assert.strictEqual(x.code, 409);
  await post({ action: 'closeRoom', code: x && (await get('rooms')).body.rooms[0].code });
  x = await post({ action: 'publishLesson', lesson: p.lesson }); assert.strictEqual(x.code, 200, 'kết thúc phòng thì xuất bản được');
  x = await call(G, 'POST', '/api/lessons'); assert.strictEqual(x.code, 405);

  console.log('Bài tập từ Excel: tất cả bài test đạt');
})().catch(e => { console.error('Bài tập từ Excel FAIL:', e.message); console.error(e.stack.split('\n').slice(1, 3).join('\n')); process.exit(1); });
