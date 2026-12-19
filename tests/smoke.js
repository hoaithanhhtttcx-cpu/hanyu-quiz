'use strict';
/* Chạy thử toàn bộ trang bằng jsdom, hai kịch bản: (A) không có máy chủ, (B) có API bảng xếp hạng giả lập. */
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const fakeRedis = require('./fake-redis');
const { makeHandler } = require('../api/leaderboard');

let failed = 0;
const chk = (name, cond) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(extra) {
  const dom = await JSDOM.fromFile(path.join(__dirname, '..', 'index.html'), {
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

  console.log(failed ? `\n${failed} bài test lỗi` : '\nTất cả bài test đạt');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
