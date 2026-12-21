'use strict';
/* Chạy thử các trang bằng jsdom (cổng index.html, ôn tập on-tap/index.html, phòng thi p/index.html, giáo viên giao-vien/index.html), năm kịch bản:
   (A) không có máy chủ, (B) có API (bảng xếp hạng chung, giáo viên tạo tài khoản quản trị rồi xoá bảng),
   (E) đăng nhập: giữ phiên khi tải lại, đăng xuất, sai mật khẩu, tài khoản giáo viên, phiên hết hạn,
   (C) phòng thi trực tiếp: một giáo viên và hai học sinh,
   (D) khoá tự ôn (bài mới mặc định khoá, giáo viên mở, tự khoá khi có phòng thi), rời phòng rồi vào lại, phòng cũ tự đóng.
   Máy chủ giả: các hàm trong api/ chạy với Redis giả; mỗi "trình duyệt" giữ cookie của mình như trình duyệt thật. */
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeRedis = require('./fake-redis');
const realPerf = require('perf_hooks').performance;

let failed = 0;
const chk = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (cond, ms = 3000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) return false; await sleep(20); } return true; };

/* Máy chủ giả: định tuyến api/<tên> tới các hàm thật trong api/, dùng chung một Redis giả và một đồng hồ. */
function server(redis, clock) {
  const H = {};
  for (const n of ['leaderboard', 'room', 'practice', 'admin']) H[n] = require('../api/' + n).makeHandler(() => redis, clock);
  const stats = { gets: 0 };
  /* jar: cookie của một trình duyệt. */
  const fetchFor = jar => (url, o = {}) => new Promise(resolve => {
    const u = String(url).replace(/^(\.\.\/)+/, ''), name = (u.match(/^api\/(\w+)/) || [])[1];
    const method = o.method || 'GET', headers = {};
    for (const k in (o.headers || {})) headers[k.toLowerCase()] = o.headers[k];
    if (jar.c) headers.cookie = 'hq_sess=' + jar.c;
    if (method === 'GET') stats.gets++;
    const res = { code: 200,
      setHeader(k, v) { if (k.toLowerCase() === 'set-cookie') { const m = /hq_sess=([^;]*)/.exec(v); jar.c = m && m[1] && !/Max-Age=0/.test(v) ? m[1] : ''; } },
      status(c) { this.code = c; return this; },
      json(b) { const code = this.code; resolve({ ok: code < 400, status: code, json: async () => JSON.parse(JSON.stringify(b)) }); } };
    if (!H[name]) return resolve({ ok: false, status: 404, json: async () => { throw new Error('not json'); } });
    H[name]({ method, url: '/' + u, headers, body: o.body && JSON.parse(o.body) }, res);
  });
  return { fetchFor, stats };
}

/* page: 'index.html' (cổng), ONTAP, ROOM hoặc 'giao-vien/index.html' (giáo viên). opt: {fetch, live, mem, store, query}.
   Chuyển sang trang khác (goPage) không chạy trong jsdom: ghi vào p.gone [{u, r (replace)}]. */
async function open(page, opt = {}) {
  const file = path.join(__dirname, '..', page);
  const dom = await JSDOM.fromFile(file, {
    url: 'file://' + file + (opt.query || ''),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),   // không in thông báo khi không tải được thư viện QR từ mạng
    beforeParse(w) {
      w.PRACTICE_ON = true;
      let t = 0; w.performance.now = opt.live ? () => realPerf.now() : () => (t += 1500);   // đồng hồ giả: mỗi lần đọc nhích 1,5 giây như người thật đang làm bài
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
      w.__gone = []; w.GO_PAGE = (u, r) => w.__gone.push({ u, r });
      if (opt.fetch) w.fetch = opt.fetch;
      if (opt.live) w.LIVE_POLL = 40;
      if (opt.mem) {   // jsdom không cho trang file:// dùng localStorage/sessionStorage, nên thay bằng bản trong bộ nhớ
        /* opt.store {ls, ss}: dùng chung Map giữa hai lần open() để giả lập tải lại trang cùng tab */
        const mk = m => ({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) });
        const st = opt.store || {};
        Object.defineProperty(w, 'localStorage', { configurable: true, value: mk(st.ls || new Map()) });
        Object.defineProperty(w, 'sessionStorage', { configurable: true, value: mk(st.ss || new Map()) });
      }
    }
  });
  const w = dom.window, d = w.document, errs = [], gone = w.__gone;
  w.addEventListener('error', e => errs.push(e.message));
  await sleep(opt.wait || 600);
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  return { w, d, $, $$, errs, gone, vis: id => !$('#' + id).classList.contains('hide') };
}
const ONTAP = 'on-tap/index.html', ROOM = 'p/index.html';
/* Bắt đầu một bài ở trang ôn tập: điền tên, bấm thẻ bài, chọn chế độ. */
function startL(p, L, name, mode = 'full') {
  if (name != null) p.$('#name').value = name;
  p.$$('[data-l]').find(b => b.dataset.l == L).click();
  p.$('[data-card="' + L + '"] [data-mode="' + mode + '"]').click();
}
function play(p, L, name, how) {          // how: 'right' | 'first'
  startL(p, L, name);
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
const TEACHER = 'giao-vien/index.html';
const fill = (p, sel, v) => { p.$(sel).value = v; };

(async () => {
  console.log('== A. Không có máy chủ ==');
  let G = await open('index.html');
  chk('cổng: hai thẻ Vào lớp / Ôn tập, không ô tên, không danh sách bài, không nạp dữ liệu bài', !!G.$('#code') && !!G.$('#toPractice') && !G.$('#name') && !G.$('[data-l]') && !G.d.querySelector('script[src*="lesson"]') && G.errs.length === 0);
  fill(G, '#code', '12'); G.$('#codeGo').click();
  chk('cổng: mã chưa đủ 4 số thì báo, không chuyển trang', /4 chữ số/.test(G.$('#codeMsg').textContent) && G.gone.length === 0);
  fill(G, '#code', '1a2b34'); G.$('#code').dispatchEvent(new G.w.Event('input', { bubbles: true }));
  chk('cổng: gõ đủ 4 số thì sang p/index.html?room=1234 (mở file)', G.$('#code').value === '1234' && G.gone.length === 1 && /p\/index\.html\?room=1234$/.test(G.gone[0].u) && !G.gone[0].r, G.gone);
  G.w.close();
  let p = await open(ONTAP);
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
  chk('trang ôn tập không có phần giáo viên', !p.$('#gvLink') && !p.$('#teacher') && !p.$('#host') && !p.d.querySelector('script[src*="teacher"]'));
  chk('không lỗi script (học sinh)', p.errs.length === 0);
  {   // Tải lại giữa bài tự làm: cùng tab (cùng sessionStorage) thì làm tiếp đúng câu, cùng thứ tự đáp án
    const store = { ls: new Map(), ss: new Map() };
    const R1 = await open(ONTAP, { mem: true, store });
    startL(R1, 16, 'Lan');
    const q0 = R1.w.eval('S.qs[0]'); if (q0.t === 'mc') R1.$$('#body .opt')[q0.opts.findIndex(o => o.ok)].click();
    R1.$('#next').click();
    const before = R1.$$('#body .opt,#pool .tile').map(x => x.textContent).join('|'), sc = R1.$('#sc').textContent;
    R1.w.close();
    const R2 = await open(ONTAP, { mem: true, store, query: '#/bai/16' });
    chk('tải lại (file://): làm tiếp câu 2, cùng điểm, cùng thứ tự đáp án', R2.vis('quiz') && R2.$('#qno').textContent === 'Câu 2/20' && R2.$('#sc').textContent === sc && R2.$$('#body .opt,#pool .tile').map(x => x.textContent).join('|') === before);
    chk('tải lại: không lỗi script', R2.errs.length === 0);
    R2.w.close();
  }
  let T = await open(TEACHER);
  chk('trang giáo viên không có máy chủ: chế độ ngoại tuyến, ẩn phòng thi/tự ôn/tài khoản', T.vis('teacher') && T.vis('offNote') && !T.vis('roomCard') && !T.vis('gateCard') && !T.vis('acctCard'));
  chk('trang giáo viên: tự tạo nút chọn bài cho bảng xếp hạng', T.$$('#tLessons [data-tl]').map(b => b.dataset.tl).join() === T.w.eval('Object.keys(LESSONS).join()'));
  fill(T, '#codein', '16|Lan|2140|312.4|18'); T.$('#addcode').click();
  chk('giáo viên nhập mã kết quả', T.$('#tBoard').textContent.includes('Lan'));
  fill(T, '#codein', '99|Lan|2140|312.4|18'); T.$('#addcode').click();
  chk('mã kết quả của bài không có thì báo sai định dạng', /chưa đúng định dạng/.test(T.$('#codeMsg').textContent));
  chk('không có máy chủ thì ẩn nút xoá bảng', T.$('#adminRow').classList.contains('hide'));
  chk('đường dẫn QR mặc định là cổng của học sinh', /\/index\.html$/.test(T.$('#qrlink').value) && !T.$('#qrlink').value.includes('giao-vien'));
  chk('không lỗi script (giáo viên ngoại tuyến)', T.errs.length === 0);

  console.log('== B. Có API: bảng xếp hạng chung, tạo tài khoản quản trị, xoá bảng ==');
  process.env.ADMIN_TOKEN = 'admin-token-123456';
  let shift = 0;
  const redis = fakeRedis(), srv = server(redis, () => Date.now() + shift);
  const stu = () => srv.fetchFor({});
  // Giáo viên tạo tài khoản quản trị rồi mở cả hai bài cho tự ôn (bài mới mặc định khoá); học sinh mở trang sau đó
  const tJar = {};
  T = await open(TEACHER, { fetch: srv.fetchFor(tJar) });
  chk('chưa có tài khoản: hiện mẫu tạo tài khoản quản trị đầu tiên', T.vis('login') && T.vis('setupCard') && !T.vis('loginCard') && /đầu tiên/.test(T.$('#sTitle').textContent) && T.$('#toLogin').classList.contains('hide'));
  fill(T, '#sToken', 'sai-token'); fill(T, '#sUser', 'co.lan'); fill(T, '#sPass', 'matkhau-123'); fill(T, '#sPass2', 'matkhau-124'); T.$('#sGo').click(); await sleep(50);
  chk('tạo tài khoản: hai lần nhập mật khẩu khác nhau thì báo', /chưa giống nhau/.test(T.$('#sMsg').textContent));
  fill(T, '#sPass2', 'matkhau-123'); T.$('#sGo').click(); await until(() => /ADMIN_TOKEN chưa đúng/.test(T.$('#sMsg').textContent));
  chk('tạo tài khoản: sai ADMIN_TOKEN thì báo', /ADMIN_TOKEN chưa đúng/.test(T.$('#sMsg').textContent));
  fill(T, '#sToken', 'admin-token-123456'); T.$('#sGo').click(); await until(() => T.vis('teacher'));
  chk('tạo tài khoản quản trị xong thì vào trang giáo viên, thấy tên và vai trò', T.vis('teacher') && /co\.lan \(quản trị\)/.test(T.$('#whoami').textContent) && T.vis('roomCard') && T.vis('usersCard'));
  chk('ô mật khẩu được xoá sau khi lưu', T.$('#sPass').value === '' && T.$('#sToken').value === '');
  T.$$('#gateRows [data-gl]').forEach(b => b.click()); await sleep(100);
  p = await open(ONTAP, { fetch: stu() });
  chk('nhận ra API', p.w.eval('boardMode') === 'api');
  play(p, 16, 'Lan', 'right');
  await sleep(300);
  chk('kết quả được lưu lên bảng chung', /Đã lưu lên bảng xếp hạng chung/.test(p.$('#rSave').textContent));
  p.$('#home2').click();
  play(p, 16, 'Minh', 'first'); await sleep(300); p.$('#home2').click();
  const after = srv.stats.gets;
  chk('bảng chung có 2 tên, Lan đứng đầu', await (async () => {
    const r = await stu()('api/leaderboard?lesson=16'); const j = await r.json();
    return j.rows.length === 2 && j.rows[0].name === 'Lan';
  })());
  const p2 = await open(ONTAP, { fetch: stu() });
  play(p2, 16, 'Hoa', 'right'); await sleep(300);
  chk('máy khác thấy cả Lan, Minh và mình trong bảng', ['Lan', 'Minh', 'Hoa'].every(n => p2.$('#rBoard').textContent.includes(n)));
  await T.w.eval('pollAPI(16)'); await sleep(50);
  chk('giáo viên thấy bảng chung và nút xoá bảng', T.$('#tBoard').textContent.includes('Hoa') && !T.$('#adminRow').classList.contains('hide'));
  T.$('#clearboard').click(); await sleep(50);
  chk('xoá bảng: bấm một lần thì hỏi lại, chưa xoá', /Bấm lần nữa/.test(T.$('#clearboard').textContent) && T.$('#tBoard').textContent.includes('Lan'));
  T.$('#clearboard').click(); await until(() => /Đã xoá/.test(T.$('#boardMsg').textContent));
  chk('xoá bảng: bấm lần hai thì xoá', /Đã xoá/.test(T.$('#boardMsg').textContent) && !T.$('#tBoard').textContent.includes('Lan'));
  chk('xoá bảng qua API công khai không còn được', (await stu()('api/leaderboard?lesson=16', { method: 'DELETE' })).status === 405);
  chk('số lần gọi GET ít (không tự gọi liên tục)', srv.stats.gets - after < 20);
  chk('không lỗi script (API)', p.errs.length === 0 && p2.errs.length === 0 && T.errs.length === 0);
  [p, p2].forEach(x => x.w.close());

  console.log('== E. Đăng nhập, phiên, tài khoản giáo viên ==');
  T.w.close();
  T = await open(TEACHER, { fetch: srv.fetchFor(tJar) });
  chk('tải lại trang giáo viên vẫn đăng nhập (cookie phiên)', T.vis('teacher') && /co\.lan/.test(T.$('#whoami').textContent));
  T.$('#logout').click(); await until(() => T.vis('login'));
  chk('đăng xuất thì về màn hình đăng nhập, cookie bị xoá', T.vis('loginCard') && /Đã đăng xuất/.test(T.$('#lMsg').textContent) && !tJar.c);
  T.w.close(); T = await open(TEACHER, { fetch: srv.fetchFor(tJar) });
  chk('đã đăng xuất thì tải lại vẫn ở màn hình đăng nhập', T.vis('login') && T.vis('loginCard'));
  fill(T, '#lUser', 'co.lan'); fill(T, '#lPass', 'sai-mat-khau'); T.$('#lGo').click(); await until(() => /chưa đúng/.test(T.$('#lMsg').textContent));
  chk('sai mật khẩu thì báo, vẫn ở màn hình đăng nhập', T.vis('login') && /chưa đúng/.test(T.$('#lMsg').textContent));
  fill(T, '#lPass', 'matkhau-123'); T.$('#lPass').dispatchEvent(new T.w.KeyboardEvent('keydown', { key: 'Enter' })); await until(() => T.vis('teacher'));
  chk('nhấn Enter để đăng nhập', T.vis('teacher') && T.$('#lPass').value === '');
  await until(() => T.$$('#usersBox .grow').length === 1);
  fill(T, '#uName', 'Thay.Minh'); fill(T, '#uPass', 'minh-12345'); T.$('#uAdd').click(); await until(() => /Đã tạo/.test(T.$('#uMsg').textContent));
  await until(() => T.$$('#usersBox .grow').length === 2);
  chk('quản trị tạo tài khoản giáo viên, danh sách có 2 tài khoản', /Đã tạo tài khoản thay\.minh/.test(T.$('#uMsg').textContent) && T.$('#usersBox').textContent.includes('thay.minh'));
  chk('không có nút xoá chính mình', !T.$('[data-deluser="co.lan"]') && !!T.$('[data-deluser="thay.minh"]'));
  const mJar = {};
  let M = await open(TEACHER, { fetch: srv.fetchFor(mJar) });
  fill(M, '#lUser', 'thay.minh'); fill(M, '#lPass', 'minh-12345'); M.$('#lGo').click(); await until(() => M.vis('teacher'));
  chk('giáo viên đăng nhập: thấy phòng thi, tự ôn, đổi mật khẩu; không thấy quản lý tài khoản', /thay\.minh \(giáo viên\)/.test(M.$('#whoami').textContent) && M.vis('roomCard') && M.vis('acctCard') && !M.vis('usersCard'));
  fill(M, '#pOld', 'minh-12345'); fill(M, '#pNew', 'minh-moi-999'); fill(M, '#pNew2', 'minh-moi-999'); M.$('#pGo').click(); await until(() => /Đã đổi/.test(M.$('#pMsg').textContent));
  chk('giáo viên đổi mật khẩu', /Đã đổi mật khẩu/.test(M.$('#pMsg').textContent));
  // Phiên hết hạn (xoá phiên trong Redis): bấm thao tác tiếp theo thì về màn hình đăng nhập kèm lời nhắc
  await (async () => { const crypto = require('crypto'); await redis.del('sess:' + crypto.createHash('sha256').update(mJar.c).digest('hex')); })();
  M.$('#listrooms').click(); await until(() => M.vis('login'));
  chk('phiên hết hạn thì về màn hình đăng nhập, báo rõ', M.vis('login') && /hết hạn/.test(M.$('#lMsg').textContent));
  T.$('[data-deluser="thay.minh"]').click(); T.$('[data-deluser="thay.minh"]').click(); await until(() => /Đã xoá tài khoản/.test(T.$('#uMsg').textContent));
  chk('quản trị xoá tài khoản (bấm hai lần)', /Đã xoá tài khoản thay\.minh/.test(T.$('#uMsg').textContent));
  chk('không lỗi script (đăng nhập)', T.errs.length === 0 && M.errs.length === 0);
  M.w.close();

  console.log('== C. Phòng thi trực tiếp (giáo viên chuyển từng câu) ==');
  /* Đồng hồ máy chủ giả: shift nhảy qua 3 giây chuẩn bị của mỗi câu cho test chạy nhanh. Các máy tự đồng bộ theo giờ máy chủ. */
  T.w.close();
  T = await open(TEACHER, { fetch: srv.fetchFor(tJar), live: true });
  chk('phòng: có chọn bài và nút Mở phòng', T.$('#rlesson').options.length === 2 && !T.$('#mkroom').disabled);
  T.$('#rlesson').value = '17'; T.$('#mkroom').click();
  await until(() => T.vis('host') && /^\d{4}$/.test(T.$('#hCode').textContent));
  const code = T.$('#hCode').textContent;
  chk('phòng: giáo viên thấy mã phòng và đường dẫn tới trang phòng p/', /^\d{4}$/.test(code) && T.$('#hLink').textContent.endsWith('p/index.html?room=' + code) && !T.$('#hLink').textContent.includes('giao-vien') && T.$('#hStart').disabled);
  const A = await open(ROOM, { fetch: stu(), live: true, query: '?room=' + code }), B = await open(ROOM, { fetch: stu(), live: true, query: '?room=' + code });
  await until(() => !A.$('#jGo').disabled);
  chk('phòng: quét QR vào thẳng phòng, thấy đúng bài, không thấy trang chọn bài', A.vis('join') && /把字句/.test(A.$('#jLesson').textContent));
  fill(A, '#jName', 'Lan'); A.$('#jGo').click(); await until(() => A.w.eval('LV.on'));
  await until(() => !B.$('#jGo').disabled);
  fill(B, '#jName', 'lan'); B.$('#jGo').click(); await until(() => /đã có bạn khác/.test(B.$('#jMsg').textContent));
  chk('phòng: trùng tên thì báo đổi tên', /đã có bạn khác/.test(B.$('#jMsg').textContent));
  fill(B, '#jName', 'Minh'); B.$('#jGo').click();
  await until(() => T.$('#hCount').textContent === '2');
  chk('phòng: học sinh chờ, giáo viên thấy 2 tên và nút Bắt đầu', /Chờ giáo viên bắt đầu/.test(A.$('#jStatus').textContent) && T.$('#hNames').textContent.includes('Minh') && !T.$('#hStart').disabled);
  chk('phòng: chưa bắt đầu thì học sinh chưa thấy câu hỏi', !A.vis('quiz') && !B.vis('quiz'));
  T.$('#hStart').click(); await sleep(150);
  chk('phòng: sau khi bấm Bắt đầu có 3 giây chuẩn bị', /Chuẩn bị/.test(A.$('#jStatus').textContent) && !A.vis('quiz'));
  const qs = T.w.eval('LESSONS[17].qs'); let okA = true, sync = true;
  for (let i = 0; i < qs.length; i++) {
    shift += 3000;   // bỏ qua 3 giây chuẩn bị
    if (!await until(() => A.vis('quiz') && B.vis('quiz') && A.w.eval('S.i') === i && B.w.eval('S.i') === i && !A.w.eval('S.locked') && !B.w.eval('S.locked'))) { sync = false; break; }
    for (const [x, right] of [[A, true], [B, i % 2 === 1]]) {   // Lan trả lời đúng hết; Minh sai các câu chẵn
      const q = x.w.eval('S.qs[S.i]');
      if (q.t === 'mc') x.$$('#body .opt')[q.opts.findIndex(o => right ? o.ok : !o.ok)].click();
      else { if (right) for (const tok of q.w) x.$$('#pool .tile').find(y => y.textContent === tok).click(); else x.$$('#pool .tile')[0].click(); x.$('#chk').click(); }
    }
    if (i === 0) chk('phòng: trả lời xong thì chờ, chưa hiện đáp án', /Chờ giáo viên/.test(A.$('#fbE').textContent) && A.$('#fbA').textContent === '');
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
  chk('phòng: Minh thấy câu cần ôn, không có mã kết quả', B.vis('missCard') && B.$('#rCodeWrap').classList.contains('hide'));
  chk('phòng: không lỗi script', T.errs.length === 0 && A.errs.length === 0 && B.errs.length === 0);
  [A, B].forEach(x => x.w.close());

  console.log('== D. Khoá tự ôn, rời phòng, phòng cũ ==');
  T.$('#hBack').click(); await sleep(50);
  T.$$('#gateRows [data-gl]').forEach(b => { if (b.getAttribute('aria-checked') === 'true') b.click(); }); await sleep(100);
  const S1 = await open(ONTAP, { fetch: stu(), live: true, mem: true });
  const refresh = x => x.w.eval('gateLoad()');
  chk('khoá: bài mới mặc định khoá, ghi rõ "Chờ cô mở" trên thẻ bài', S1.$$('[data-l] .lk').every(x => /Chờ cô mở/.test(x.textContent)));
  fill(S1, '#name', 'Hoa'); S1.$('[data-l="16"]').click(); await sleep(100);
  chk('khoá: bấm thẻ bài khoá không vào bài, chỉ cách vào phòng thi', S1.vis('home') && /chưa mở bài nào/.test(S1.$('#startMsg').textContent) && S1.$('[data-card="16"] .lmodes').classList.contains('hide'));
  chk('khoá: hiện popup "chưa được mở", có nút Nhập mã phòng', S1.vis('gateDlg') && /chưa được mở/.test(S1.$('#gateDlgT').textContent) && /Bài 16/.test(S1.$('#gateDlgP').textContent) && !S1.$('#gateDlgGo').classList.contains('hide'));
  S1.$('#gateDlgGo').click();
  chk('khoá: bấm Nhập mã phòng thì đóng popup, sang cổng (ô mã được focus: #ma)', !S1.vis('gateDlg') && S1.gone.length === 1 && /\/index\.html#ma$/.test(S1.gone[0].u), S1.gone);
  const gbtn = L => T.$('#gateRows [data-gl="' + L + '"]');
  chk('khoá: giáo viên thấy danh sách bài, đều đang khoá', !!gbtn(16) && !!gbtn(17) && gbtn(16).getAttribute('aria-checked') === 'false' && gbtn(17).getAttribute('aria-checked') === 'false');
  gbtn(16).click(); await until(() => /Đã mở/.test(T.$('#gateMsg').textContent));
  chk('khoá: giáo viên mở Bài 16 cho tự ôn (không cần nhập lại mật khẩu)', /Đã mở/.test(T.$('#gateMsg').textContent) && gbtn(16).getAttribute('aria-checked') === 'true');
  S1.$('[data-l="16"]').click(); await sleep(150);
  chk('khoá: học sinh bấm thẻ Bài 16 lại thì mở chọn chế độ (hỏi lại máy chủ)', !S1.$('[data-card="16"] .lmodes').classList.contains('hide'));
  S1.$('[data-card="16"] [data-mode="full"]').click(); await sleep(50);
  chk('khoá: chọn "Cả bài" thì vào Bài 16', S1.vis('quiz'));
  S1.w.eval('stopTimer()'); S1.$('#home2').click();
  chk('khoá: Bài 17 vẫn khoá, Bài 16 "Được ôn"', /Chờ cô mở/.test(S1.$('[data-l="17"] .lk').textContent) && S1.$('[data-l="16"] .lk').textContent === 'Được ôn');
  S1.$$('[data-l]').find(b => b.dataset.l === '17').click(); await sleep(100);
  chk('khoá: chọn Bài 17 thì không vào được, có popup', S1.vis('home') && /Bài này chưa được mở/.test(S1.$('#startMsg').textContent) && S1.vis('gateDlg'));
  S1.d.dispatchEvent(new S1.w.KeyboardEvent('keydown', { key: 'Escape' }));
  chk('khoá: phím Esc đóng popup', !S1.vis('gateDlg'));
  T.$('#rlesson').value = '16'; T.$('#mkroom').click();
  await until(() => T.vis('host') && /^\d{4}$/.test(T.$('#hCode').textContent) && T.$('#hCode').textContent !== code);
  const code3 = T.$('#hCode').textContent;
  await refresh(S1);
  S1.$$('[data-l]').find(b => b.dataset.l === '16').click(); await sleep(100);
  chk('khoá: đang có phòng thi Bài 16 thì Bài 16 tự khoá', S1.vis('home') && /Đang thi trên lớp/.test(S1.$('[data-l="16"] .lk').textContent));
  chk('khoá: popup ghi "đang thi trên lớp"', S1.vis('gateDlg') && /đang thi trên lớp/.test(S1.$('#gateDlgT').textContent));
  S1.$('#gateDlgX').click();
  chk('khoá: bấm Đóng thì tắt popup', !S1.vis('gateDlg'));
  // Rời phòng: phải bấm hai lần; vào lại cùng tên vẫn được (không bị báo trùng tên)
  const st3 = { ls: new Map(), ss: new Map() };
  let A3 = await open(ROOM, { fetch: stu(), live: true, mem: true, store: st3, query: '?room=' + code3 });
  await until(() => !A3.$('#jGo').disabled);
  chk('rời phòng: ở bước nhập tên ghi "Nhầm phòng?"', /Nhầm phòng/.test(A3.$('#jHome').textContent));
  fill(A3, '#jName', 'An'); A3.$('#jGo').click();
  await until(() => /Chờ giáo viên bắt đầu/.test(A3.$('#jStatus').textContent));
  chk('rời phòng: đã vào phòng thì nút ghi "Rời phòng"', A3.$('#jHome').textContent === 'Rời phòng');
  A3.$('#jHome').click(); await sleep(100);
  chk('rời phòng: bấm một lần chưa rời, hỏi lại', A3.vis('join') && /Bấm lần nữa/.test(A3.$('#jHome').textContent));
  A3.$('#jHome').click(); await sleep(50);
  chk('rời phòng: bấm lần hai thì về cổng (thay mục lịch sử), tải lại trang không tự vào lại phòng', A3.gone.length === 1 && A3.gone[0].r && /\/index\.html$/.test(A3.gone[0].u) && A3.w.eval('lsGet(LIVE_KEY).left') === true, A3.gone);
  A3.w.close(); A3 = await open(ROOM, { fetch: stu(), live: true, mem: true, store: st3, query: '?room=' + code3 });
  await until(() => !A3.$('#jGo').disabled);
  chk('rời phòng: mở lại phòng thì điền sẵn tên, không tự vào', A3.$('#jName').value === 'An' && !A3.$('#jForm').classList.contains('hide'));
  A3.$('#jStatus').textContent = '';
  A3.$('#jGo').click(); await until(() => /Chờ giáo viên bắt đầu/.test(A3.$('#jStatus').textContent) || /đã có bạn khác/.test(A3.$('#jMsg').textContent));
  chk('rời phòng: vào lại cùng tên được, không bị báo trùng tên', !A3.$('#jWait').classList.contains('hide') && !/đã có bạn khác/.test(A3.$('#jMsg').textContent));
  await until(() => T.$('#hCount').textContent === '1');
  chk('rời phòng: giáo viên vẫn thấy 1 bạn', T.$('#hCount').textContent === '1');
  // Mở phòng mới thì phòng cũ tự đóng; giáo viên xem và đóng được các phòng đang mở
  T.$('#hBack').click(); T.$('#rlesson').value = '17'; T.$('#mkroom').click();
  await until(() => T.vis('host') && T.$('#hCode').textContent !== code3);
  const code4 = T.$('#hCode').textContent;
  chk('phòng cũ: mở phòng mới thì báo đã đóng phòng cũ', T.$('#hMsg').textContent.includes('Đã đóng phòng cũ: ' + code3));
  await until(() => /Phòng đã đóng|kết thúc/.test(A3.$('#jHello').textContent + A3.$('#jStatus').textContent) || A3.vis('result'));
  chk('phòng cũ: học sinh trong phòng cũ thấy phòng đã kết thúc', A3.vis('result') || /đóng|kết thúc/.test(A3.$('#jStatus').textContent));
  await refresh(S1);
  chk('phòng cũ: Bài 16 hết khoá "đang thi", Bài 17 đang thi', S1.$('[data-l="16"] .lk').textContent === 'Được ôn' && /Đang thi/.test(S1.$('[data-l="17"] .lk').textContent));
  T.$('#hBack').click(); await until(() => T.$$('#roomList .grow').length > 0);
  const rows = T.$$('#roomList .grow');
  chk('phòng cũ: danh sách chỉ còn phòng mới, có nút Điều khiển và Đóng', rows.length === 1 && rows[0].textContent.includes('Phòng ' + code4) && !!T.$('[data-host="' + code4 + '"]'));
  T.$('[data-host="' + code4 + '"]').click(); await until(() => T.vis('host') && T.$('#hCode').textContent === code4);
  chk('phòng cũ: bấm Điều khiển thì mở lại màn hình điều khiển phòng', T.vis('host') && !T.$('#hLobby').classList.contains('hide'));
  T.$('#hBack').click(); await until(() => !!T.$('[data-close="' + code4 + '"]'));
  const closeBtn = T.$('[data-close="' + code4 + '"]');
  closeBtn.click(); await sleep(50);
  chk('phòng cũ: bấm Đóng một lần thì hỏi lại', /Bấm lần nữa/.test(closeBtn.textContent) && T.$$('#roomList .grow').length === 1);
  closeBtn.click(); await until(() => /Đã đóng phòng/.test(T.$('#roomMsg').textContent));
  chk('phòng cũ: đóng xong danh sách trống', T.$$('#roomList .grow').length === 0 && /Không có phòng nào/.test(T.$('#roomList').textContent));
  await refresh(S1);
  chk('phòng cũ: đóng phòng thì hết khoá "đang thi"', !/Đang thi/.test(S1.$$('[data-l] .lk').map(x => x.textContent).join()));
  chk('khoá: không lỗi script', S1.errs.length === 0 && T.errs.length === 0 && A3.errs.length === 0);
  [S1, T, A3].forEach(x => x.w.close());

  console.log(failed ? `\n${failed} bài test lỗi` : '\nTất cả bài test đạt');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
