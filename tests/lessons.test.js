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

  // ---------- Soạn bằng AI: đọc chữ AI trả về, ghép phần sửa, chuyển bài sang chữ ----------
  const P = require('../js/ai-prompt.js');
  const pr = P.buildPrompt({ n: 18, name: '被字句' });
  assert.ok(/Số bài: 18/.test(pr) && /Tên bài: 被字句/.test(pr) && /#CÂU 1 \| Trắc nghiệm/.test(pr), 'tin nhắn mẫu có thông tin bài, khuôn trả lời');
  assert.ok(!/BƯỚC/.test(pr) && /giáo trình tôi gửi/.test(P.buildPrompt({})), 'soạn luôn một lần; không ghi điểm ngữ pháp thì lấy theo giáo trình');
  assert.ok(/• a\n  • b/.test(P.buildPrompt({ points: 'a\n\n- b' })), 'mỗi dòng một điểm ngữ pháp');
  const tail = F.parseAiText('#BÀI 18 | x\n#CÂU 1 | Trắc nghiệm\nĐề: x\nA: 1\nB: 2\nC: 3\nD: 4\nĐáp án: A\nGiải thích: g\nnối tiếp\n\nChúc cô dạy tốt!');
  assert.strictEqual(tail.lesson.qs[0].e, 'g nối tiếp', 'lời chào sau dòng trống không dính vào giải thích');
  const fenced = F.parseAiText('Chào cô\n```\n#BÀI 18 | x\n#CÂU 1 | Trắc nghiệm\nĐề: x\nA: 1\nB: 2\nC: 3\nD: 4\nĐáp án: A\nGiải thích: g\n```\nChúc cô dạy tốt!');
  assert.strictEqual(fenced.lesson.qs[0].e, 'g', 'có khung mã thì bỏ chữ ngoài khung');
  const ai = 'Đây là bài:\n```\n#BÀI 18 | 被字句\n#KHỞI ĐỘNG\n- 被 đứng trước người làm\n#GHI NHỚ\nbei: A + 被 + B + V\n' +
    '**#CÂU 1 | Trắc nghiệm | ghi nhớ: bei | nguồn: GT tr.45**\nĐề: 我的书____他拿走了。\nA: 被  B: 把  C: 在  D: 从\nĐáp án: A\nGiải thích: Bị động dùng 被,\nngười làm đứng sau.\n' +
    '## CÂU 2 | Sắp xếp\nNghĩa: Cái cốc bị em trai làm vỡ.\nMảnh: 杯子 / 被 / 弟弟 / 打破了\nCách khác: không có\nGiải thích: g\n' +
    '#CÂU 3 | Sửa câu sai\nCâu sai: 杯子被打破。\nA. 杯子被打破了。\nB. 杯子把打破了。\nC. 被杯子打破。\nD. 杯子打被破。\nĐáp án: 杯子被打破了。\nGiải thích: thiếu 了\n' +
    '#CÂU 4 | Điền từ\nĐề: 他____老师批评了。\nA: 被\nB: 被\nC: 對\nGiải thích: g\n```\nChúc thầy cô dạy tốt!';
  const ar = F.parseAiText(ai), aerrs = ar.issues.filter(i => i.level === 'err');
  assert.strictEqual(ar.lesson.n, 18); assert.strictEqual(ar.lesson.name, '被字句');
  assert.deepStrictEqual(ar.lesson.tips, ['被 đứng trước người làm']); assert.deepStrictEqual(ar.lesson.forms, { bei: 'A + 被 + B + V' });
  const [a1, a2, a3, a4] = ar.lesson.qs;
  assert.deepStrictEqual(a1.o, ['被', '把', '在', '从'], 'A: B: C: D: trên một dòng');
  assert.strictEqual(a1.k, undefined, 'dạng do AI ghi ở dòng #CÂU quyết định');
  assert.strictEqual(a1.src, 'GT tr.45'); assert.strictEqual(a1.f, 'bei'); assert.strictEqual(a1.e, 'Bị động dùng 被, người làm đứng sau.', 'dòng nối tiếp');
  assert.deepStrictEqual(a2.alts, [], '"Cách khác: không có" bỏ qua'); assert.strictEqual(a2.t, 'order');
  assert.strictEqual(a3.k, 'Sửa câu sai'); assert.strictEqual(a3.s, '杯子被打破。'); assert.strictEqual(a3.a, 0, 'đáp án ghi bằng chữ');
  assert.ok(a4.bad, 'câu 4 có lỗi');
  assert.ok(aerrs.every(i => i.where === 'Câu 4'), 'lỗi ghi theo số câu của AI: ' + JSON.stringify(aerrs));
  assert.ok(aerrs.some(i => /Thiếu lựa chọn D/.test(i.msg)) && aerrs.some(i => /Đáp án/.test(i.msg)));
  assert.ok(ar.issues.some(i => i.level === 'warn' && i.where === 'Câu 4' && /phồn thể/.test(i.msg)));
  assert.ok(/Câu 4: Thiếu lựa chọn D/.test(P.buildFixMsg(aerrs)), 'tin nhắn gửi lại AI');
  assert.ok(/#CÂU 2, #CÂU 4/.test(P.buildReplaceMsg([2, 4], 'dễ')));
  assert.strictEqual(F.parseAiText('xin chào').lesson, null, 'không có #CÂU');
  assert.ok(F.parseAiText('#CÂU 1 | Trắc nghiệm\nĐề: x').issues.some(i => i.where === '#BÀI'), 'thiếu #BÀI');
  // ghép: câu 4 thay, câu 9 thêm vào cuối
  const m = F.mergeAiText(ai, '```\n#CÂU 4 | Điền từ\nĐề: 他____老师批评了。\nA: 被\nB: 把\nC: 对\nD: 在\nĐáp án: A\nGiải thích: g\n#CÂU 9 | Trắc nghiệm\nĐề: 哪个对？\nA: 1\nB: 2\nC: 3\nD: 4\nĐáp án: B\nGiải thích: g\n```');
  assert.deepStrictEqual([m.replaced, m.added], [1, 1]);
  const mr = F.parseAiText(m.text);
  assert.ok(!mr.issues.some(i => i.level === 'err'), 'ghép xong hết lỗi'); assert.deepStrictEqual(mr.lesson.qs.map(q => q.num), [1, 2, 3, 4, 9]);
  // bài có sẵn -> chữ -> đọc lại: giữ nguyên (để "Nhờ AI rà")
  const vm = require('vm'), fs = require('fs'), path = require('path');
  for (const n of [16, 17]) {
    const c = { LESSONS: {} }; c.window = c; vm.createContext(c);
    for (const f of ['js/data/helpers.js', 'js/data/lesson' + n + '.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), c);
    const L = JSON.parse(JSON.stringify(c.LESSONS[n])); L.n = n;
    const back = F.parseAiText(F.lessonToText(L));
    assert.ok(!back.issues.some(i => i.level === 'err'), 'bài ' + n + ' đọc lại không lỗi');
    const norm = q => JSON.stringify({ ...q, alts: q.alts && q.alts.length ? q.alts : undefined, row: undefined, bad: undefined, num: undefined });
    assert.deepStrictEqual(back.lesson.qs.map(norm), L.qs.map(norm), 'bài ' + n + ' giữ nguyên câu hỏi');
    assert.deepStrictEqual(back.lesson.tips, L.tips); assert.deepStrictEqual(back.lesson.forms, L.forms);
  }
  assert.ok(F.parseWorkbook(book([MC], { name: 'x'.repeat(41) })).issues.some(i => /tối đa 40/.test(i.msg)), 'tên bài quá dài');

  console.log('Bài tập từ Excel: tất cả bài test đạt');
})().catch(e => { console.error('Bài tập từ Excel FAIL:', e.message); console.error(e.stack.split('\n').slice(1, 3).join('\n')); process.exit(1); });
