'use strict';
/* Chạy thử toàn bộ trang bằng jsdom, bốn kịch bản: (A) không có máy chủ, (B) có API bảng xếp hạng giả lập,
   (C) phòng thi trực tiếp: một giáo viên và hai học sinh dùng chung API phòng giả lập,
   (D) khoá tự ôn (bài mới mặc định khoá, giáo viên mở, tự khoá khi có phòng thi) và rời phòng rồi vào lại. */
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeRedis = require('./fake-redis');
const { makeHandler } = require('../api/leaderboard');
const room = require('../api/room');
const practice = require('../api/practice');
const realPerf = require('perf_hooks').performance;

let failed = 0;
const chk = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(extra, query) {
  const file = path.join(__dirname, '..', 'index.html');
  const dom = await JSDOM.fromFile(file, {
    url: 'file://' + file + (query || ''),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),   // không in thông báo khi không tải được thư viện QR từ mạng
    beforeParse(w) { let t = 0; w.performance.now = () => (t += 1500);   // đồng hồ giả: mỗi lần đọc nhích 1,5 giây như người thật đang làm bài
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; if (extra) extra(w); }
  });
  const w = dom.window, d = w.document, errs = [];
  w.addEventListener('error', e => errs.push(e.message));
  await sleep(600);
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  return { w, d, $, $$, errs, vis: id => !$('#' + id).classList.contains('hide') };
}
function play(p, L, name, how) {          // how: 'right' | 'first'
  p.$('#name').value = name; p.$$('[data-l]').find(b => b.dataset.l == L).click(); p.$('#start').click();
  const kinds = new Set(); let n = 0;
  while (p.vis('quiz') && n < 25) {
    const q = p.w.eval('S.qs[S.i]'); kinds.add(p.$('#kind').textContent);
    if (q.t === 'mc') { const k = how === 'right' ? q.opts.findIndex(o => o.ok) : q.opts.findIndex(o => !o.ok); p.$$('#body .opt')[k].click(); }
    else {
      if (how === 'right') for (const tok of q.w) p.$$('#pool .tile').find(x => x.textContent === tok).click();
      else p.$$('#pool .tile')[0].click();
      p.$('#chk').click();
    }
    if (n === 0) chk(`bài ${L}: có phản hồi và sticker`, !p.$('#fb').classList.contains('hide') && !!p.$('#stk svg'));
    p.$('#next').click(); n++;
  }
  return { n, kinds };
}

(async () => {
  console.log('== A. Không có máy chủ ==');
  let p = await open();
  for (const L of [16, 17]) {
    const r = play(p, L, 'Giỏi ' + L, 'right');
    chk(`bài ${L}: đủ 20 câu, 4 dạng`, r.n === 20 && r.kinds.size === 4);
    chk(`bài ${L}: đúng 20/20, điểm 3000 đến 3850`, p.$('#rOk').textContent === '20/20' && +p.$('#rScore').textContent >= 3000 && +p.$('#rScore').textContent <= 3850);
    chk(`bài ${L}: hạng #1, có bục top 3, sticker, mã kết quả`, p.$('#rRank').textContent === '#1' && !!p.$('#rBoard .podium') && !!p.$('#rStk svg') && p.$('#rCode').textContent.startsWith(L + '|'));
    p.$('#home2').click();
  }
  const bad = play(p, 16, 'Sai hết', 'first');
  chk('chơi sai vẫn kết thúc, thấy câu cần ôn', bad.n === 20 && p.vis('result') && !p.$('#missCard').classList.contains('hide'));
  p.$('#home2').click();
  p.$('#toTeacher').click();
  p.$('#codein').value = '16|Lan|2140|312.4|18'; p.$('#addcode').click();
  chk('giáo viên nhập mã kết quả', p.$('#tBoard').textContent.includes('Lan'));
  chk('không có API thì ẩn ô xoá bảng', p.$('#adminRow').classList.contains('hide'));
  chk('không lỗi script', p.errs.length === 0);

  console.log('== B. Có API bảng xếp hạng (giả lập Vercel + Upstash) ==');
  process.env.ADMIN_TOKEN = 'giao-vien-123';
  const redis = fakeRedis(), handler = makeHandler(() => redis); let gets = 0;
  const fetchMock = (url, o = {}) => new Promise(resolve => {
    const method = o.method || 'GET', headers = {};
    for (const k in (o.headers || {})) headers[k.toLowerCase()] = o.headers[k];
    if (method === 'GET') gets++;
    const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; },
      json(b) { const code = this.code; if (process.env.DBG && method !== 'GET') console.log('RES', code, JSON.stringify(b)); resolve({ ok: code < 400, status: code, json: async () => JSON.parse(JSON.stringify(b)) }); } };
    if (process.env.DBG && method !== 'GET') console.log('REQ', o.body);
    handler({ method, url: '/' + url, headers, body: o.body && JSON.parse(o.body) }, res);
  });
  p = await open(w => { w.fetch = fetchMock; });
  chk('nhận ra API', p.w.eval('boardMode') === 'api');
  play(p, 16, 'Lan', 'right');
  await sleep(300);
  chk('kết quả được lưu lên bảng chung', /Đã lưu lên bảng xếp hạng chung/.test(p.$('#rSave').textContent));
  p.$('#home2').click();
  play(p, 16, 'Minh', 'first'); await sleep(300); p.$('#home2').click();
  const after = gets;
  chk('bảng chung có 2 tên, Lan đứng đầu', await (async () => {
    const r = await fetchMock('api/leaderboard?lesson=16'); const j = await r.json();
    return j.rows.length === 2 && j.rows[0].name === 'Lan';
  })());
  // một máy khác (học sinh khác) thấy bảng của cả lớp
  const p2 = await open(w => { w.fetch = fetchMock; });
  play(p2, 16, 'Hoa', 'right'); await sleep(300);
  chk('máy khác thấy cả Lan, Minh và mình trong bảng', ['Lan', 'Minh', 'Hoa'].every(n => p2.$('#rBoard').textContent.includes(n)));
  p2.$('#toTeacher').click(); await sleep(200);
  chk('giáo viên thấy ô xoá bảng khi có API', !p2.$('#adminRow').classList.contains('hide'));
  p2.$('#admintoken').value = 'sai'; p2.$('#clearboard').click(); await sleep(200);
  chk('sai mật khẩu thì báo lỗi, bảng còn', /chưa đúng/.test(p2.$('#boardMsg').textContent) && p2.$('#tBoard').textContent.includes('Lan'));
  p2.$('#admintoken').value = 'giao-vien-123'; p2.$('#clearboard').click(); await sleep(300);
  chk('đúng mật khẩu thì xoá được bảng', /Đã xoá/.test(p2.$('#boardMsg').textContent) && !p2.$('#tBoard').textContent.includes('Lan'));
  chk('số lần gọi GET ít (không tự gọi liên tục)', gets - after < 8);
  chk('không lỗi script (API)', p.errs.length === 0 && p2.errs.length === 0);

  console.log('== C. Phòng thi trực tiếp (giáo viên chuyển từng câu) ==');
  /* Đồng hồ máy chủ giả: shift nhảy qua 3 giây chuẩn bị của mỗi câu cho test chạy nhanh. Các máy tự đồng bộ theo giờ máy chủ. */
  let shift = 0;
  const lbH = makeHandler(() => redis), roomH = room.makeHandler(() => redis, () => Date.now() + shift);
  const mock2 = (url, o = {}) => new Promise(resolve => {
    const method = o.method || 'GET', headers = {};
    for (const k in (o.headers || {})) headers[k.toLowerCase()] = o.headers[k];
    const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; },
      json(b) { const code = this.code; resolve({ ok: code < 400, status: code, json: async () => JSON.parse(JSON.stringify(b)) }); } };
    (String(url).startsWith('api/room') ? roomH : lbH)({ method, url: '/' + url, headers, body: o.body && JSON.parse(o.body) }, res);
  });
  const liveWin = w => { w.fetch = mock2; w.LIVE_POLL = 40; w.performance.now = () => realPerf.now(); };
  const until = async (cond, ms = 3000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) return false; await sleep(20); } return true; };
  const T = await open(liveWin);
  T.$('#toTeacher').click(); await sleep(100);
  chk('phòng: có chọn bài và nút Mở phòng', T.$('#rlesson').options.length === 2 && !T.$('#mkroom').disabled);
  T.$('#rlesson').value = '17'; T.$('#rtoken').value = 'sai'; T.$('#mkroom').click(); await sleep(150);
  chk('phòng: sai mật khẩu thì không mở', /chưa đúng/.test(T.$('#roomMsg').textContent) && T.vis('teacher'));
  T.$('#rtoken').value = 'giao-vien-123'; T.$('#mkroom').click();
  await until(() => T.vis('host') && /^\d{4}$/.test(T.$('#hCode').textContent));
  const code = T.$('#hCode').textContent;
  chk('phòng: giáo viên thấy mã phòng và đường dẫn ?room=', /^\d{4}$/.test(code) && T.$('#hLink').textContent.endsWith('?room=' + code) && T.$('#hStart').disabled);
  // Học sinh 1 quét QR (mở đường dẫn ?room=), học sinh 2 nhập mã ở trang đầu
  const A = await open(liveWin, '?room=' + code), B = await open(liveWin);
  await until(() => !A.$('#jGo').disabled);
  chk('phòng: quét QR vào thẳng phòng, thấy đúng bài, không thấy trang chọn bài', A.vis('join') && /把字句/.test(A.$('#jLesson').textContent));
  A.$('#jName').value = 'Lan'; A.$('#jGo').click();
  B.$('#roomin').value = code; B.$('#roomgo').click(); await until(() => !B.$('#jGo').disabled);
  B.$('#jName').value = 'lan'; B.$('#jGo').click(); await until(() => /đã có bạn khác/.test(B.$('#jMsg').textContent));
  chk('phòng: trùng tên thì báo đổi tên', /đã có bạn khác/.test(B.$('#jMsg').textContent));
  B.$('#jName').value = 'Minh'; B.$('#jGo').click();
  await until(() => T.$('#hCount').textContent === '2');
  chk('phòng: học sinh chờ, giáo viên thấy 2 tên và nút Bắt đầu', /Chờ giáo viên bắt đầu/.test(A.$('#jStatus').textContent) && T.$('#hNames').textContent.includes('Minh') && !T.$('#hStart').disabled);
  chk('phòng: chưa bắt đầu thì học sinh chưa thấy câu hỏi', !A.vis('quiz') && !B.vis('quiz'));
  T.$('#hStart').click(); await sleep(150);
  chk('phòng: sau khi bấm Bắt đầu có 3 giây chuẩn bị', /Chuẩn bị/.test(A.$('#jStatus').textContent) && !A.vis('quiz'));
  const qs = T.w.eval('LESSONS[17].qs'); let okA = true, sync = true;
  for (let i = 0; i < qs.length; i++) {
    shift += 3000;   // bỏ qua 3 giây chuẩn bị
    if (!await until(() => A.vis('quiz') && B.vis('quiz') && A.w.eval('S.i') === i && B.w.eval('S.i') === i && !A.w.eval('S.locked') && !B.w.eval('S.locked'))) { sync = false; break; }
    // Lan trả lời đúng hết; Minh sai các câu chẵn
    for (const [p, right] of [[A, true], [B, i % 2 === 1]]) {
      const q = p.w.eval('S.qs[S.i]');
      if (q.t === 'mc') p.$$('#body .opt')[q.opts.findIndex(o => right ? o.ok : !o.ok)].click();
      else { if (right) for (const tok of q.w) p.$$('#pool .tile').find(x => x.textContent === tok).click(); else p.$$('#pool .tile')[0].click(); p.$('#chk').click(); }
    }
    if (i === 0) chk('phòng: trả lời xong thì chờ, chưa hiện đáp án', /Chờ giáo viên/.test(A.$('#fbE').textContent) && A.$('#fbA').textContent === '');
    // mọi bạn đã trả lời: giáo viên tự hiện đáp án
    if (!await until(() => !T.$('#hNext').classList.contains('hide') && /hạng/.test(A.$('#fbR').textContent) && /hạng/.test(B.$('#fbR').textContent))) { sync = false; break; }
    if (i === 0) {
      chk('phòng: hiện đáp án trên máy học sinh và màn hình giáo viên', /Đúng rồi/.test(A.$('#fbT').textContent) && /Chưa đúng/.test(B.$('#fbT').textContent) && /Đáp án/.test(T.$('#hAnsT').textContent));
      chk('phòng: học sinh không tự sang câu tiếp được', A.$('#next').classList.contains('hide') && /Chờ giáo viên chuyển câu/.test(A.$('#fbR').textContent));
    }
    okA = okA && /Đúng rồi/.test(A.$('#fbT').textContent);
    T.$('#hNext').click();
  }
  chk('phòng: cả 20 câu, hai máy luôn cùng một câu', sync);
  await until(() => A.vis('result') && B.vis('result') && !T.$('#hEnd').classList.contains('hide'));
  chk('phòng: kết thúc, Lan đúng 20/20 hạng #1, Minh hạng #2', okA && A.$('#rOk').textContent === '20/20' && A.$('#rRank').textContent === '#1' && B.$('#rRank').textContent === '#2' && B.$('#rOk').textContent === '10/20');
  chk('phòng: giáo viên thấy bục top 3 của cả phòng', !!T.$('#hBoard .podium') && T.$('#hBoard').textContent.includes('Lan'));
  chk('phòng: Minh thấy câu cần ôn, không có mã kết quả', !B.$('#missCard').classList.contains('hide') && B.$('#rCodeWrap').classList.contains('hide'));
  chk('phòng: không lỗi script', T.errs.length === 0 && A.errs.length === 0 && B.errs.length === 0);
  [T, A, B].forEach(p => p.w.close());

  console.log('== D. Khoá tự ôn và rời phòng ==');
  const r3 = fakeRedis(), lb3 = makeHandler(() => r3), room3 = room.makeHandler(() => r3, () => Date.now() + shift), gate3 = practice.makeHandler(() => r3);
  const mock3 = (url, o = {}) => new Promise(resolve => {
    const method = o.method || 'GET', headers = {};
    for (const k in (o.headers || {})) headers[k.toLowerCase()] = o.headers[k];
    const res = { code: 200, setHeader() {}, status(c) { this.code = c; return this; },
      json(b) { const code = this.code; resolve({ ok: code < 400, status: code, json: async () => JSON.parse(JSON.stringify(b)) }); } };
    const u = String(url), h = u.startsWith('api/room') ? room3 : u.startsWith('api/practice') ? gate3 : lb3;
    h({ method, url: '/' + u, headers, body: o.body && JSON.parse(o.body) }, res);
  });
  /* jsdom không cho trang file:// dùng localStorage, nên thay bằng bản trong bộ nhớ (mỗi máy một bản). */
  const memLS = w => { const m = new Map(); Object.defineProperty(w, 'localStorage', { configurable: true,
    value: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }); };
  const win3 = w => { w.fetch = mock3; w.LIVE_POLL = 40; w.performance.now = () => realPerf.now(); memLS(w); };
  const refresh = p => p.w.eval('gateLoad()');
  const S1 = await open(win3);
  chk('khoá: bài mới mặc định khoá, ghi rõ trên nút bài', S1.$$('[data-l] .lk').every(x => /Đang khoá/.test(x.textContent)));
  S1.$('#name').value = 'Hoa'; S1.$('#start').click(); await sleep(100);
  chk('khoá: bấm Bắt đầu không vào bài, chỉ cách vào phòng thi', S1.vis('home') && /chưa mở bài nào/.test(S1.$('#startMsg').textContent));
  chk('khoá: hiện popup "chưa được mở", có nút Nhập mã phòng', S1.vis('gateDlg') && /chưa được mở/.test(S1.$('#gateDlgT').textContent) && /Bài 16/.test(S1.$('#gateDlgP').textContent) && !S1.$('#gateDlgGo').classList.contains('hide'));
  S1.$('#gateDlgGo').click();
  chk('khoá: bấm Nhập mã phòng thì đóng popup, con trỏ vào ô mã phòng', !S1.vis('gateDlg') && S1.d.activeElement === S1.$('#roomin'));
  const T3 = await open(win3);
  T3.$('#toTeacher').click(); await sleep(100);
  const gbtn = L => T3.$('#gateRows [data-gl="' + L + '"]');
  chk('khoá: giáo viên thấy danh sách bài, đều đang khoá', !!gbtn(16) && !!gbtn(17) && /Mở cho tự ôn/.test(gbtn(16).textContent));
  gbtn(16).click(); await sleep(50);
  chk('khoá: chưa nhập mật khẩu thì không mở', /Nhập mật khẩu/.test(T3.$('#gateMsg').textContent));
  T3.$('#ptoken').value = 'sai'; gbtn(16).click(); await sleep(100);
  chk('khoá: sai mật khẩu thì báo lỗi', /chưa đúng/.test(T3.$('#gateMsg').textContent));
  T3.$('#rtoken').value = 'giao-vien-123'; T3.$('#rtoken').dispatchEvent(new T3.w.Event('input'));
  chk('khoá: ba ô mật khẩu giáo viên dùng chung giá trị', T3.$('#ptoken').value === 'giao-vien-123' && T3.$('#admintoken').value === 'giao-vien-123');
  gbtn(16).click(); await sleep(100);
  chk('khoá: giáo viên mở Bài 16 cho tự ôn', /Đã mở/.test(T3.$('#gateMsg').textContent) && /Khoá lại/.test(gbtn(16).textContent));
  S1.$('#start').click(); await sleep(150);
  chk('khoá: học sinh bấm Bắt đầu lại thì vào được Bài 16 (hỏi lại máy chủ)', S1.vis('quiz'));
  S1.w.eval('stopTimer()'); S1.$('#home2').click();
  chk('khoá: Bài 17 vẫn khoá', /Đang khoá/.test(S1.$('[data-l="17"] .lk').textContent) && !S1.$('[data-l="16"] .lk').textContent);
  S1.$$('[data-l]').find(b => b.dataset.l === '17').click(); S1.$('#start').click(); await sleep(100);
  chk('khoá: chọn Bài 17 thì không vào được', S1.vis('home') && /Bài này đang khoá/.test(S1.$('#startMsg').textContent) && S1.vis('gateDlg'));
  S1.d.dispatchEvent(new S1.w.KeyboardEvent('keydown', { key: 'Escape' }));
  chk('khoá: phím Esc đóng popup', !S1.vis('gateDlg'));
  // Giáo viên mở phòng thi Bài 16: Bài 16 tự khoá
  T3.$('#rlesson').value = '16'; T3.$('#mkroom').click();
  await until(() => T3.vis('host') && /^\d{4}$/.test(T3.$('#hCode').textContent));
  const code3 = T3.$('#hCode').textContent;
  await refresh(S1);
  S1.$$('[data-l]').find(b => b.dataset.l === '16').click(); S1.$('#start').click(); await sleep(100);
  chk('khoá: đang có phòng thi Bài 16 thì Bài 16 tự khoá', S1.vis('home') && /Đang thi trên lớp/.test(S1.$('[data-l="16"] .lk').textContent));
  chk('khoá: popup ghi "đang thi trên lớp"', S1.vis('gateDlg') && /đang thi trên lớp/.test(S1.$('#gateDlgT').textContent));
  S1.$('#gateDlgX').click();
  chk('khoá: bấm Đóng thì tắt popup', !S1.vis('gateDlg'));
  // Rời phòng: phải bấm hai lần; vào lại cùng tên vẫn được (không bị báo trùng tên)
  const A3 = await open(win3, '?room=' + code3);
  await until(() => !A3.$('#jGo').disabled);
  chk('rời phòng: ở bước nhập tên ghi "Nhầm phòng?"', /Nhầm phòng/.test(A3.$('#jHome').textContent));
  A3.$('#jName').value = 'An'; A3.$('#jGo').click();
  await until(() => /Chờ giáo viên bắt đầu/.test(A3.$('#jStatus').textContent));
  chk('rời phòng: đã vào phòng thì nút ghi "Rời phòng"', A3.$('#jHome').textContent === 'Rời phòng');
  A3.$('#jHome').click(); await sleep(100);
  chk('rời phòng: bấm một lần chưa rời, hỏi lại', A3.vis('join') && /Bấm lần nữa/.test(A3.$('#jHome').textContent));
  A3.$('#jHome').click(); await sleep(50);
  chk('rời phòng: bấm lần hai thì về trang đầu, tải lại trang không tự vào lại phòng', A3.vis('home') && A3.w.eval("lsGet(LIVE_KEY).left") === true);
  A3.$('#roomin').value = code3; A3.$('#roomgo').click(); await until(() => !A3.$('#jGo').disabled);
  chk('rời phòng: mở lại phòng thì điền sẵn tên, không tự vào', A3.$('#jName').value === 'An' && !A3.$('#jForm').classList.contains('hide'));
  A3.$('#jStatus').textContent = '';
  A3.$('#jGo').click(); await until(() => /Chờ giáo viên bắt đầu/.test(A3.$('#jStatus').textContent) || /đã có bạn khác/.test(A3.$('#jMsg').textContent));
  chk('rời phòng: vào lại cùng tên được, không bị báo trùng tên', !A3.$('#jWait').classList.contains('hide') && /Chờ giáo viên bắt đầu/.test(A3.$('#jStatus').textContent) && !/đã có bạn khác/.test(A3.$('#jMsg').textContent) && T3.$('#hCount').textContent === '1');
  // Giáo viên kết thúc phòng: Bài 16 mở lại cho tự ôn
  T3.$('#hEndBtn').click(); T3.$('#hEndBtn').click(); await sleep(150);
  await refresh(S1);
  chk('khoá: kết thúc phòng thì Bài 16 mở lại cho tự ôn', !S1.$('[data-l="16"] .lk').textContent);
  // Mở phòng mới thì phòng cũ tự đóng; giáo viên xem và đóng được các phòng đang mở
  const openRoom = async L => { T3.$('#hBack').click(); T3.$('#rlesson').value = String(L); const old = T3.$('#hCode').textContent;
    T3.$('#mkroom').click(); await until(() => T3.vis('host') && T3.$('#hCode').textContent !== old); return T3.$('#hCode').textContent; };
  const rA = await openRoom(17), rB = await openRoom(16);
  chk('phòng cũ: mở phòng mới thì báo đã đóng phòng cũ', T3.$('#hMsg').textContent.includes('Đã đóng phòng cũ: ' + rA));
  await refresh(S1);
  chk('phòng cũ: Bài 17 hết khoá vì phòng cũ đã đóng, Bài 16 đang thi', /Đang khoá/.test(S1.$('[data-l="17"] .lk').textContent) && /Đang thi/.test(S1.$('[data-l="16"] .lk').textContent));
  T3.$('#hBack').click(); T3.$('#listrooms').click(); await until(() => T3.$$('#roomList .grow').length > 0);
  const rows = T3.$$('#roomList .grow');
  chk('phòng cũ: danh sách chỉ còn phòng mới, có nút Quay lại và Đóng', rows.length === 1 && rows[0].textContent.includes('Phòng ' + rB) && /Quay lại/.test(rows[0].textContent));
  const closeBtn = T3.$('#roomList [data-close="' + rB + '"]');
  closeBtn.click(); await sleep(50);
  chk('phòng cũ: bấm Đóng một lần thì hỏi lại', /Bấm lần nữa/.test(closeBtn.textContent) && T3.$$('#roomList .grow').length === 1);
  closeBtn.click(); await until(() => /Đã đóng phòng/.test(T3.$('#roomMsg').textContent));
  chk('phòng cũ: đóng xong danh sách trống', /Đã đóng phòng .*Không có phòng nào đang mở/.test(T3.$('#roomMsg').textContent) && T3.$$('#roomList .grow').length === 0 && T3.$('#resumeroom').classList.contains('hide'));
  await refresh(S1);
  chk('phòng cũ: đóng phòng thì Bài 16 hết khoá "đang thi"', !S1.$('[data-l="16"] .lk').textContent);
  chk('khoá: không lỗi script', S1.errs.length === 0 && T3.errs.length === 0 && A3.errs.length === 0);
  [S1, T3, A3].forEach(p => p.w.close());

  console.log(failed ? `\n${failed} bài test lỗi` : '\nTất cả bài test đạt');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
