'use strict';
/* Tải lại trang và nút Back/Forward (xem README "Tải lại trang và nút Back").
   Chạy trang thật trong jsdom với địa chỉ http://localhost/ (không phải file://) để history.pushState/replaceState
   và popstate chạy như trình duyệt; các file js/ được trả từ ổ đĩa qua requestInterceptor.
   Bốn trang: cổng "/" (index.html), ôn tập "/on-tap" (on-tap/index.html), phòng "/p/1234" (p/index.html, giả lập rewrite
   của vercel.json), giáo viên "/giao-vien/". jsdom không chuyển được sang tài liệu khác: goPage() ghi vào p.gone
   ({u, r: replace}); Back/history.go lùi quá mục đầu của trang (sang trang trước) ghi {back: n}.
   "Tải lại" = đóng cửa sổ jsdom rồi mở cửa sổ mới cùng địa chỉ (cả #...), cùng history.state,
   cùng sessionStorage/localStorage (Map trong bộ nhớ), cùng cookie và cùng Redis giả.
   "Đóng tab" = mở cửa sổ mới với sessionStorage trống (localStorage vẫn dùng chung).
   Đồng hồ: Date.now() của trang và của máy chủ giả cộng thêm CLK.shift, để giả lập thời gian trôi trong lúc tải lại. */
const path = require('path'), fs = require('fs');
const { JSDOM, VirtualConsole, requestInterceptor } = require('jsdom');
const fakeRedis = require('./fake-redis');

const ROOT = path.join(__dirname, '..');
let failed = 0;
const chk = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || extra === undefined ? '' : ' :: ' + JSON.stringify(extra))); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (cond, ms = 3000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) return false; await sleep(15); } return true; };

const CLK = { shift: 0 };
const now = () => Date.now() + CLK.shift;

/* ---------- Máy chủ giả: các hàm thật trong api/ với Redis giả ---------- */
process.env.ADMIN_TOKEN = 'admin-token-reload-1';
const redis = fakeRedis();
const H = {};
for (const n of ['leaderboard', 'room', 'practice', 'admin']) H[n] = require('../api/' + n).makeHandler(() => redis, now);
const ST = { lbPost: 0, answers: 0, joins: 0, reveals: 0, practiceDelay: 0, calls: [] };
const fetchFor = jar => (url, o = {}) => new Promise(resolve => {
  const u = String(url).replace(/^(\.\.\/)+/, '').replace(/^https?:\/\/localhost\//, ''), name = (u.match(/^api\/(\w+)/) || [])[1];
  const method = o.method || 'GET', headers = {};
  for (const k in (o.headers || {})) headers[k.toLowerCase()] = o.headers[k];
  if (jar.c && !jar.dead) headers.cookie = 'hq_sess=' + jar.c;   // dead: giả lập phiên bị xoá (cookie mất)
  const body = o.body && JSON.parse(o.body);
  ST.calls.push(method + ' ' + u + (body && body.action ? ' ' + body.action : ''));
  if (name === 'leaderboard' && method === 'POST') ST.lbPost++;
  if (name === 'room' && body && body.action === 'answer') ST.answers++;
  if (name === 'room' && body && body.action === 'join') ST.joins++;
  if (name === 'admin' && body && body.action === 'reveal') ST.reveals++;
  const res = { code: 200,
    setHeader(k, v) { if (k.toLowerCase() === 'set-cookie' && !jar.dead) { const m = /hq_sess=([^;]*)/.exec(v); jar.c = m && m[1] && !/Max-Age=0/.test(v) ? m[1] : ''; } },
    status(c) { this.code = c; return this; },
    json(b) { const code = this.code; resolve({ ok: code < 400, status: code, json: async () => JSON.parse(JSON.stringify(b)) }); } };
  if (!H[name]) return resolve({ ok: false, status: 404, json: async () => { throw new Error('not json'); } });
  const go = () => H[name]({ method, url: '/' + u, headers, body }, res);
  if (name === 'practice' && ST.practiceDelay) setTimeout(go, ST.practiceDelay); else go();
});
/* Gọi API từ phía test (giáo viên điều khiển phòng không cần mở trang). */
const api = (jar, name, method, body, q) => fetchFor(jar)('api/' + name + (q ? '?' + new URLSearchParams(q) : ''),
  { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }));

/* ---------- Mở trang ---------- */
const vc = new VirtualConsole();   // không in lỗi tải thư viện QR từ mạng
const interceptor = requestInterceptor(req => {
  const u = new URL(req.url);
  if (u.hostname !== 'localhost') return new Response('', { status: 404 });
  const f = path.join(ROOT, decodeURIComponent(u.pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return new Response('nf', { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { 'Content-Type': 'text/javascript' } });
});
const mkStore = m => ({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear() });
const newTab = () => ({ ls: new Map(), ss: new Map(), jar: {} });
/* page: 'G' cổng, 'O' ôn tập, 'P' phòng (tail = mã phòng), 'T' giáo viên. o: {tab, tail ('#/..', mã phòng, '?room=..'), state, block}. */
const PAGES = { G: ['index.html', ''], O: ['on-tap/index.html', 'on-tap'], P: ['p/index.html', 'p/'], T: ['giao-vien/index.html', 'giao-vien/'] };
async function open(page, o = {}) {
  const tab = o.tab || newTab();
  const file = path.join(ROOT, PAGES[page][0]);
  const url = o.href || ('http://localhost/' + PAGES[page][1] + (o.tail || ''));
  const errs = [];
  const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
    url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, resources: { interceptors: [interceptor] },
    beforeParse(w) {
      w.addEventListener('error', e => errs.push(e.message));
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
      const D = w.Date, realNow = D.now.bind(D); D.now = () => realNow() + CLK.shift;
      w.LIVE_POLL = 40; w.PRACTICE_ON = true;
      w.fetch = fetchFor(tab.jar);
      w.__gone = []; w.GO_PAGE = (u, r) => w.__gone.push({ u, r });
      if (o.block) {   // storage bị chặn: chính getter ném lỗi (iframe sandbox)
        for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(w, k, { configurable: true, get() { throw new Error('SecurityError'); } });
      } else {
        Object.defineProperty(w, 'localStorage', { configurable: true, value: mkStore(tab.ls) });
        Object.defineProperty(w, 'sessionStorage', { configurable: true, value: mkStore(tab.ss) });
      }
      /* Theo dõi các mục lịch sử của tab để khi "tải lại" dựng lại đúng các mục phía trước (trình duyệt thật giữ chúng). */
      const hs = w.history, T = { list: [{ state: null, url }], idx: 0 }; w.__hist = T;
      const oPush = hs.pushState.bind(hs), oRep = hs.replaceState.bind(hs), oGo = hs.go.bind(hs);
      hs.pushState = (st, t, u) => { oPush(st, t, u); T.list = T.list.slice(0, T.idx + 1); T.list.push({ state: st, url: w.location.href }); T.idx++; };
      hs.replaceState = (st, t, u) => { oRep(st, t, u); T.list[T.idx] = { state: st, url: w.location.href }; };
      hs.go = n => { n = +n || 0; if (T.idx + n < 0) { w.__gone.push({ back: n }); return; }   // lùi sang trang trước (tài liệu khác)
        const j = Math.min(T.list.length - 1, T.idx + n); T.idx = j; oGo(n); };
      hs.back = () => hs.go(-1); hs.forward = () => hs.go(1);
      if (o.hist && o.hist.length) {   // tải lại: các mục phía trước còn nguyên, history.state còn nguyên
        try { hs.replaceState(o.hist[0].state, '', o.hist[0].url); for (const e of o.hist.slice(1)) hs.pushState(e.state, '', e.url); } catch (e) {}
      } else if (o.state !== undefined) try { hs.replaceState(o.state, '', url); } catch (e) {}
    }
  });
  const w = dom.window, d = w.document;
  const $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const p = { page, tab, w, d, $, $$, errs, gone: w.__gone, vis: id => !!$('#' + id) && !$('#' + id).classList.contains('hide'),
    url: () => w.location.pathname + w.location.search + w.location.hash, ev: s => w.eval(s),
    shown: () => $$('main>section').filter(x => !x.classList.contains('hide')).map(x => x.id) };
  await until(() => { try { return w.eval('typeof boot') !== 'undefined' || w.eval('typeof goHome') === 'function' || w.eval('typeof liveOpen') === 'function' || w.eval('typeof codeGo') === 'function'; } catch (e) { return false; } }, 3000);
  await sleep(o.wait == null ? 150 : o.wait);
  return p;
}
/* Tải lại: cùng tab, cùng địa chỉ, cùng history.state. */
async function reload(p, o = {}) {
  const href = p.w.location.href; let state = null; try { state = p.w.history.state; } catch (e) {}
  const T = p.w.__hist, hist = T ? T.list.slice(0, T.idx + 1) : null;
  p.w.close();
  const q = await open(p.page, Object.assign({ tab: p.tab, href, state, hist }, o));
  q.errs.push(...p.errs);   // lỗi của cửa sổ cũ vẫn tính
  return q;
}
const back = async (p, ms = 60) => { p.w.history.back(); await sleep(ms); };
const fwd = async (p, ms = 60) => { p.w.history.forward(); await sleep(ms); };

/* Trả lời câu đang hiện (tự làm). right: true đúng, false sai. */
function answer(p, right) {
  const q = p.ev('S.qs[S.i]');
  if (q.t === 'mc') { const k = q.opts.findIndex(x => (right ? x.ok : !x.ok)); p.$$('#body .opt')[k].click(); return k; }
  if (right) for (const tok of q.w) p.$$('#pool .tile').find(x => x.textContent === tok).click();
  else p.$$('#pool .tile').slice().reverse().forEach(x => x.click());
  if (!right && p.ev('S.picked.map(i=>S.qs[S.i].tiles[i].t).join("")') === q.w.join('')) { p.$('#clr').click(); p.$$('#pool .tile')[1].click(); }
  p.$('#chk').click(); return -1;
}
const optsText = p => p.$$('#body .opt,#pool .tile').map(x => x.textContent).join('|');
const width = p => parseFloat(p.$('#tb').style.width);
const ssJ = (p, k) => { const v = p.tab.ss.get(k); return v == null ? null : JSON.parse(v); };
const lsJ = (p, k) => { const v = p.tab.ls.get(k); try { return v == null ? null : JSON.parse(v); } catch (e) { return v; } };
/* Ôn tập: điền tên, bấm thẻ bài, chọn chế độ (mặc định "Cả bài"). */
function startSelf(p, L, name, mode = 'full') {
  p.$('#name').value = name; p.$$('[data-l]').find(b => b.dataset.l == L).click(); p.$('[data-card="' + L + '"] [data-mode="' + mode + '"]').click();
}
/* Cổng → gõ mã → trang phòng (cùng tab). Trả trang phòng. */
async function viaGate(tab, code, o = {}) {
  const g = await open('G', { tab, block: o.block });
  g.$('#code').value = code; g.$('#code').dispatchEvent(new g.w.Event('input', { bubbles: true }));
  const ok = g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/' + code && !g.gone[0].r;
  g.w.close();
  const q = await open('P', Object.assign({ tab, tail: code }, o));
  q.viaOk = ok; return q;
}
/* Trang đã chuyển về cổng: thay mục bằng "/" (replace) hoặc lùi về mục cổng sẵn có (back). */
const toGate = (p, how) => { const x = p.gone[p.gone.length - 1]; return !!x && (how === 'back' ? !!x.back : how === 'replace' ? x.u === 'http://localhost/' && x.r : (x.back || (x.u === 'http://localhost/' && x.r))); };
/* Đi tới câu idx (0-based) bằng cách trả lời đúng (hoặc theo hàm pick). */
function goTo(p, idx, pick = () => true) {
  while (p.ev('S.i') < idx) { answer(p, pick(p.ev('S.i'))); p.$('#next').click(); }
}
const firstIdx = (L, t) => (k => k)(LESSONS_CACHE[L].findIndex(q => q.t === t));
const LESSONS_CACHE = {};

(async () => {
  const errsAll = [];
  const collect = p => { errsAll.push(...p.errs.map(e => p.page + ': ' + e)); };
  /* Tài khoản giáo viên, mở bài 16 và 17 cho tự ôn. */
  const TJ = {};
  let r = await api(TJ, 'admin', 'POST', { action: 'setup', token: process.env.ADMIN_TOKEN, username: 'co.lan', password: 'matkhau-123' });
  chk('chuẩn bị: tạo tài khoản quản trị', r.status === 200, r);
  for (const L of [16, 17]) await api(TJ, 'admin', 'POST', { action: 'practice', lesson: L, open: true });

  console.log('== Tự làm bài ==');
  let p = await open('O');
  LESSONS_CACHE[16] = p.ev('LESSONS[16].qs.map(q=>({t:q.t}))'); LESSONS_CACHE[17] = p.ev('LESSONS[17].qs.map(q=>({t:q.t}))');
  chk('danh sách: địa chỉ "/on-tap"', p.url() === '/on-tap' && p.vis('home') && !p.vis('resume'), p.url());
  const h0 = p.w.history.length;
  startSelf(p, 16, 'Lan');
  chk('Bắt đầu: địa chỉ "/on-tap#/bai/16", thêm đúng 1 mục lịch sử', p.url() === '/on-tap#/bai/16' && p.w.history.length === h0 + 1, [p.url(), p.w.history.length, h0]);
  goTo(p, 6);
  chk('R38: chuyển 6 câu không thêm mục lịch sử', p.w.history.length === h0 + 1 && p.url() === '/on-tap#/bai/16');
  const b7 = { qno: p.$('#qno').textContent, sc: p.$('#sc').textContent, opts: optsText(p), prompt: p.$('#prompt').textContent, streak: p.ev('S.streak'), tm: p.ev('S.totalMs') };
  CLK.shift += 5000;
  p = await reload(p);
  const lim7 = p.ev('S.limit'), w7 = width(p), exp7 = 100 * (1 - 5 / lim7);
  chk('R1: tải lại vẫn "/on-tap#/bai/16", vào thẳng màn làm bài, không hộp hỏi', p.url() === '/on-tap#/bai/16' && p.shown().join() === 'quiz' && !p.vis('gateDlg'), [p.url(), p.shown()]);
  chk('R1: cùng Câu 7/20, cùng nội dung, cùng thứ tự đáp án/mảnh, cùng điểm', p.$('#qno').textContent === 'Câu 7/20' && p.$('#qno').textContent === b7.qno && p.$('#prompt').textContent === b7.prompt && optsText(p) === b7.opts && p.$('#sc').textContent === b7.sc, { b7, a: [p.$('#qno').textContent, optsText(p), p.$('#sc').textContent] });
  chk('R1: thanh thời gian còn khoảng phần còn lại (đã trôi 5 giây), không đầy lại', w7 < exp7 + 2 && w7 > exp7 - 6, { w7, exp7 });
  chk('R1: chuỗi đúng và totalMs giữ nguyên', p.ev('S.streak') === 6 && p.ev('S.totalMs') === b7.tm);
  goTo(p, 19); answer(p, true); p.$('#next').click(); await sleep(80);
  chk('R1: làm tiếp tới hết: kết quả đúng tên Lan, 20/20, chuỗi dài nhất 20 (cộng dồn trước và sau tải lại)', p.vis('result') && /^Lan · /.test(p.$('#rName').textContent) && p.$('#rOk').textContent === '20/20' && /chuỗi đúng dài nhất: 20$/.test(p.$('#rName').textContent), p.$('#rName').textContent);
  const rec1 = ssJ(p, 'quiz_result_v1').rec;
  chk('R1: totalMs của kết quả gồm cả câu 7 (có ít nhất 5 giây đã trôi)', rec1.time >= b7.tm + 5000, [rec1.time, b7.tm]);
  await until(() => /Đã lưu/.test(p.$('#rSave').textContent));
  chk('R8: địa chỉ "/on-tap#/ket-qua", đã lưu lên bảng chung (1 lần nộp)', p.url() === '/on-tap#/ket-qua' && /Đã lưu lên bảng xếp hạng chung/.test(p.$('#rSave').textContent) && ST.lbPost === 1, [p.url(), ST.lbPost]);
  const snap = q => [q.$('#rName').textContent, q.$('#rScore').textContent, q.$('#rOk').textContent, q.$('#rTime').textContent, q.$('#rCode').textContent, q.$('#miss').textContent, q.$('#rRank').textContent].join('#');
  const res0 = snap(p);
  p = await reload(p); await sleep(100);
  p = await reload(p); await sleep(150);
  chk('R8: tải lại 2 lần vẫn màn kết quả giống hệt', p.shown().join() === 'result' && snap(p) === res0, [snap(p), res0]);
  chk('R8: không nộp thêm (1 lần POST), localStorage quiz_local_v1 chỉ 1 bản ghi, không "Đang lưu"', ST.lbPost === 1 && lsJ(p, 'quiz_local_v1').length === 1 && !/Đang lưu/.test(p.$('#rSave').textContent), [ST.lbPost, lsJ(p, 'quiz_local_v1').length, p.$('#rSave').textContent]);
  chk('R8: bảng xếp hạng tô dòng của mình', !!p.$('#rBoard .me'), p.$('#rBoard').innerHTML.slice(0, 200));
  r = await api({}, 'leaderboard', 'GET', null, { lesson: 16 });
  const lbRows = JSON.stringify(r.body).split('"Lan"').length - 1;
  chk('R8: trên Redis chỉ 1 bản ghi của Lan', lbRows === 1, r.body);
  // R10: Back từ kết quả (sau 2 lần tải lại lịch sử jsdom mất mục trước; làm lại trong 1 cửa sổ ở dưới)
  p.$('#again').click(); await sleep(50);
  chk('R9: Làm lại sau tải lại: bài mới câu 1, cùng tên, "/on-tap#/bai/16"', p.vis('quiz') && p.$('#qno').textContent === 'Câu 1/20' && p.ev('S.name') === 'Lan' && p.$('#name').value === 'Lan' && p.url() === '/on-tap#/bai/16' && p.ev('S.score') === 0, [p.url(), p.ev('S.name')]);
  chk('R9: Làm lại xoá bản kết quả cũ? (bài dở mới có trong sessionStorage)', ssJ(p, 'quiz_self_v1') && ssJ(p, 'quiz_self_v1').i === 0);
  collect(p); p.w.close();

  { // R9 Về trang đầu + R10 Back từ kết quả, trong cùng một cửa sổ
    let q = await open('O');
    const hl = q.w.history.length;
    startSelf(q, 16, 'Minh'); goTo(q, 19, i => i !== 2); answer(q, true); q.$('#next').click(); await sleep(60);
    chk('R38: cả bài chỉ thêm 1 mục lịch sử (kết quả thay mục bài)', q.w.history.length === hl + 1 && q.url() === '/on-tap#/ket-qua', [q.w.history.length, hl]);
    await back(q);
    chk('R10: Back từ kết quả về danh sách "/on-tap", không quay lại câu 20, không khung làm dở', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.vis('resume'), [q.shown(), q.url()]);
    chk('R10: đang ở mục đầu tiên của lịch sử (Back nữa thì rời trang, không vòng lặp)', q.w.history.length === hl + 1);
    await fwd(q, 80);
    chk('Forward về lại kết quả (vẽ lại, không nộp thêm)', q.vis('result') && ST.lbPost === 2, [q.shown(), ST.lbPost]);
    const lbF = ST.lbPost;
    q.$('#again').click(); await sleep(50);
    chk('R38: Làm lại từ kết quả: thay mục lịch sử, không thêm', q.vis('quiz') && q.url() === '/on-tap#/bai/16' && q.w.history.length === hl + 1);
    goTo(q, 3); await back(q);
    chk('R38: Back sau Làm lại: về trang đầu, ở mục đầu tiên (Back nữa thì rời trang)', q.shown().join() === 'home' && q.url() === '/on-tap' && q.w.__hist.idx === 0, [q.shown(), q.url(), q.w.__hist.idx]);
    await fwd(q, 100); goTo(q, 19); answer(q, true); q.$('#next').click(); await sleep(60);
    q.$('#home2').click(); await sleep(60);
    chk('R9: Về danh sách: "/on-tap", trang đầu', q.shown().join() === 'home' && q.url() === '/on-tap');
    q = await reload(q);
    chk('R9: tải lại trang đầu vẫn trang đầu, không khung làm dở', q.shown().join() === 'home' && !q.vis('resume') && q.url() === '/on-tap');
    chk('R9: Về trang đầu lùi về mục trang đầu (Back nữa thì rời trang)', q.w.__hist.idx === 0 && ST.lbPost === lbF + 1, [q.w.__hist.idx, ST.lbPost - lbF]);
    collect(q); q.w.close();
  }

  { // R2: câu sắp xếp đang ghép dở
    let q = await open('O');
    startSelf(q, 16, 'Tú'); const oi = LESSONS_CACHE[16].findIndex(x => x.t === 'order'); goTo(q, oi);
    const pool0 = optsText(q); q.$$('#pool .tile')[0].click(); q.$$('#pool .tile')[0].click();
    CLK.shift += 3000;
    q = await reload(q);
    chk('R2: cùng câu sắp xếp, pool giữ đúng thứ tự đã xáo', q.$('#qno').textContent === 'Câu ' + (oi + 1) + '/20' && q.$$('#pool .tile').map(x => x.textContent).join('|') === pool0, [optsText(q), pool0]);
    chk('R2: không giữ mảnh dở thì ô trả lời trống, nút Kiểm tra tắt', q.$$('#slot .tile').length === 0 && q.$('#chk').disabled);
    chk('R2: đồng hồ tính tiếp (thanh < 100%)', width(q) < 100 - 100 * 3 / q.ev('S.limit') + 2, width(q));
    collect(q); q.w.close();
  }

  { // R3: đang xem đáp án (sai rồi đúng)
    let q = await open('O');
    startSelf(q, 16, 'Hà');
    const mcIdx = LESSONS_CACHE[16].map((x, i) => (x.t === 'mc' ? i : -1)).filter(i => i >= 0);
    goTo(q, mcIdx[1]);
    const sc0 = q.$('#sc').textContent, k = answer(q, false), okK = q.ev('S.qs[S.i].opts.findIndex(o=>o.ok)');
    chk('R3: trước khi tải lại: Chưa đúng', /Chưa đúng/.test(q.$('#fbT').textContent));
    q = await reload(q);
    const bs = q.$$('#body .opt');
    chk('R3: tải lại hiện lại khung phản hồi Chưa đúng, cùng câu', q.vis('fb') && /Chưa đúng/.test(q.$('#fbT').textContent) && q.$('#qno').textContent === 'Câu ' + (mcIdx[1] + 1) + '/20');
    chk('R3: đáp án đúng xanh, đáp án đã chọn đỏ, nhãn A-D', bs[okK].classList.contains('ok') && bs[k].classList.contains('no') && q.$$('#body .opt.ok').length === 1 && q.$$('#body .opt.no').length === 1 && bs.map(b => b.querySelector('.l').textContent).join('') === 'ABCD');
    chk('R3: có nhãn dán, "Đáp án: …", lời giải thích, nút "Câu tiếp"', !!q.$('#stk svg') && /^Đáp án: /.test(q.$('#fbA').textContent) && q.$('#fbE').textContent.length > 5 && q.$('#next').textContent === 'Câu tiếp');
    const other = [0, 1, 2, 3].find(j => j !== k && j !== okK); bs[other].click();
    chk('R3: bấm đáp án khác không đổi gì, điểm không đổi', q.$('#sc').textContent === sc0 && !bs[other].classList.contains('no') && q.ev('S.log.length') === mcIdx[1] + 1);
    q.$('#next').click();
    chk('R3: Câu tiếp sang câu sau', q.$('#qno').textContent === 'Câu ' + (mcIdx[1] + 2) + '/20' && !q.vis('fb'));
    goTo(q, mcIdx[2]);
    answer(q, true); const t1 = q.$('#fbT').textContent, s1 = q.$('#sc').textContent;
    q = await reload(q);
    chk('R3: trả lời đúng rồi tải lại: cùng "Đúng rồi! +N", điểm tổng không cộng lần hai', q.$('#fbT').textContent === t1 && /^Đúng rồi! \+\d+ điểm/.test(t1) && q.$('#sc').textContent === s1 && q.ev('S.score') === +s1, [t1, q.$('#fbT').textContent, s1, q.$('#sc').textContent]);
    goTo(q, mcIdx[4]); answer(q, true); const t3 = q.$('#fbT').textContent;
    q = await reload(q);
    chk('R3: thưởng chuỗi được hiện lại (chuỗi ≥ 2)', q.ev('S.streak') >= 2 && /chuỗi \d+ câu đúng: thưởng \+\d+/.test(q.$('#fbT').textContent) && q.$('#fbT').textContent === t3, [t3, q.$('#fbT').textContent, q.ev('S.streak')]);
    collect(q); q.w.close();
  }

  { // R4 + R7
    let q = await open('O');
    startSelf(q, 16, 'Vy');
    goTo(q, 2); answer(q, false); const wrongPrompt = q.$('#prompt').textContent;
    q = await reload(q);
    const lg = q.ev('JSON.stringify(S.log)'), sc = q.ev('S.score');
    q.$$('#body .opt,#pool .tile').forEach(x => x.click()); if (q.$('#chk')) q.$('#chk').click();
    await back(q); await fwd(q, 80);
    chk('R7: sau tải lại, Back rồi Forward vẫn khoá câu 3, không trả lời lại được', q.vis('quiz') && q.$('#qno').textContent === 'Câu 3/20' && q.ev('S.locked') && q.ev('JSON.stringify(S.log)') === lg && q.ev('S.score') === sc && /Chưa đúng/.test(q.$('#fbT').textContent));
    goTo(q, 19); const before = ST.lbPost; answer(q, true);
    q = await reload(q);
    chk('R4: tải lại ở câu 20 đang xem đáp án, nút "Xem kết quả"', q.$('#qno').textContent === 'Câu 20/20' && q.vis('fb') && q.$('#next').textContent === 'Xem kết quả');
    q.$('#next').click(); await until(() => /Đã lưu|Chưa lưu/.test(q.$('#rSave').textContent));
    chk('R4: Xem kết quả: sang kết quả, nộp đúng MỘT lần', q.vis('result') && ST.lbPost === before + 1, [ST.lbPost, before]);
    chk('R7: câu 3 vẫn trong danh sách câu sai', q.$('#miss').textContent.includes(wrongPrompt));
    collect(q); q.w.close();
  }

  { // R5: hết giờ trong lúc tải lại
    let q = await open('O');
    startSelf(q, 16, 'Khoa');
    const mcIdx = LESSONS_CACHE[16].map((x, i) => (x.t === 'mc' ? i : -1)).filter(i => i >= 3);
    goTo(q, mcIdx[0]);
    chk('R5: chuẩn bị: có chuỗi đúng ≥ 3', q.ev('S.streak') >= 3);
    const sc = q.ev('S.score'), tm = q.ev('S.totalMs'), lim = q.ev('S.limit') * 1000;
    CLK.shift += 15000;   // đã chờ 15 giây
    q.w.close(); CLK.shift += 10000;   // màn hình trắng thêm 10 giây
    q = await reload(q);
    chk('R5: hiện "Hết giờ", 0 điểm, chuỗi về 0, đáp án đúng xanh, nút Câu tiếp', /Hết giờ/.test(q.$('#fbT').textContent) && q.ev('S.score') === sc && q.ev('S.streak') === 0 && q.$$('#body .opt.ok').length === 1 && q.$('#next').textContent === 'Câu tiếp' && /^Đáp án: /.test(q.$('#fbA').textContent));
    chk('R5: totalMs cộng đúng giới hạn câu', q.ev('S.totalMs') === tm + lim, [q.ev('S.totalMs'), tm, lim]);
    const n = q.ev('S.log.length');
    q = await reload(q);
    chk('R5: tải lại lần nữa vẫn "Hết giờ", không chấm hai lần', /Hết giờ/.test(q.$('#fbT').textContent) && q.ev('S.totalMs') === tm + lim && q.ev('S.log.length') === n);
    CLK.shift += 2 * 3600 * 1000;   // đi vắng 2 giờ (dưới 3 giờ)
    q = await reload(q);
    chk('R5: đi vắng 2 giờ khi đang xem đáp án: vẫn hiện như cũ', /Hết giờ/.test(q.$('#fbT').textContent) && q.ev('S.log.length') === n);
    q.$('#next').click(); await sleep(150);
    chk('R5: câu sau không bị tính hết giờ', !q.ev('S.locked') && !q.vis('fb') && width(q) > 95, [q.ev('S.locked'), width(q)]);
    // R6: tải lại 5 lần, mỗi lần cách 2 giây
    const ws = [], os = [];
    for (let i = 0; i < 5; i++) { CLK.shift += 2000; q = await reload(q, { wait: 50 }); ws.push(width(q)); os.push(optsText(q)); }
    chk('R6: thời gian còn lại giảm dần qua 5 lần tải lại', ws.every((x, i) => i === 0 || x < ws[i - 1]) && ws[4] < 100 - 100 * 10 / q.ev('S.limit') + 2, ws);
    chk('R6: thứ tự đáp án không đổi', os.every(x => x === os[0]));
    collect(q); q.w.close();
  }

  { // R11, R12, R13, R14, R15, R16
    let q = await open('O');
    startSelf(q, 16, 'Lan'); goTo(q, 6);
    const o7 = optsText(q), sc7 = q.$('#sc').textContent;
    await back(q);
    chk('R11: Back khi đang làm bài: về danh sách "/on-tap"', q.shown().join() === 'home' && q.url() === '/on-tap', [q.shown(), q.url()]);
    chk('R11/T22: thẻ bài 16 có khung "Bạn đang làm dở bài 16, câu 7/20" với "Làm tiếp câu 7/20"/Bỏ (trong thẻ bài 16)', q.$('[data-card="16"] #resume') && q.vis('resume') && q.$('#resumeT').textContent === 'Bạn đang làm dở bài 16, câu 7/20' && q.$('#resumeGo').textContent === 'Làm tiếp câu 7/20' && q.$('#resumeX').textContent === 'Bỏ bài này' && /Đồng hồ/.test(q.$('#resume').textContent));
    chk('R11: đồng hồ của câu không chạy ngầm (không có timer)', q.ev('S.timer') === null);
    await fwd(q, 100);
    chk('R15: Forward vào lại câu 7 như Làm tiếp, cùng thứ tự đáp án, không tạo bài mới', q.vis('quiz') && q.$('#qno').textContent === 'Câu 7/20' && optsText(q) === o7 && q.$('#sc').textContent === sc7);
    await back(q);
    q = await reload(q);
    chk('R11: tải lại trang đầu thì khung làm dở vẫn còn', q.shown().join() === 'home' && q.vis('resume') && /câu 7\/20/.test(q.$('#resumeT').textContent));
    CLK.shift += 3000;
    const hl = q.w.history.length;
    q.$('#resumeGo').click(); await sleep(100);
    const lim = q.ev('S.limit');
    chk('R12: Làm tiếp: câu 7, cùng thứ tự đáp án, cùng điểm, "/on-tap#/bai/16"', q.vis('quiz') && q.$('#qno').textContent === 'Câu 7/20' && optsText(q) === o7 && q.$('#sc').textContent === sc7 && q.url() === '/on-tap#/bai/16' && q.w.history.length === hl + 1);
    chk('R12: đồng hồ đã chạy tiếp trong lúc ở trang đầu', width(q) < 100 - 100 * 3 / lim + 1, width(q));
    await back(q);
    CLK.shift += (lim + 5) * 1000;
    q.$('#resumeGo').click(); await sleep(100);
    chk('R12: quá giờ rồi mới bấm Làm tiếp: câu 7 "Hết giờ", 0 điểm', /Hết giờ/.test(q.$('#fbT').textContent) && q.$('#sc').textContent === sc7);
    await back(q);
    chk('R12: Back khi đang xem đáp án, khung làm dở vẫn câu 7', /câu 7\/20/.test(q.$('#resumeT').textContent));
    q.$('#resumeGo').click(); await sleep(60);
    chk('R12: Làm tiếp hiện lại đúng đáp án đó', /Hết giờ/.test(q.$('#fbT').textContent) && q.vis('fb') && q.ev('S.locked'));
    q.$('#next').click(); goTo(q, 9);
    await back(q);
    const lb0 = ST.lbPost;
    q.$('#resumeX').click();
    chk('R13: bấm Bỏ lần đầu chỉ hỏi lại, chưa xoá', q.vis('resume') && q.tab.ss.has('quiz_self_v1') && /Bấm lần nữa/.test(q.$('#resumeX').textContent));
    q.$('#resumeX').click();
    chk('R13: Bỏ: khung biến mất, bài dở bị xoá khỏi sessionStorage', !q.vis('resume') && !q.tab.ss.has('quiz_self_v1'));
    q = await reload(q);
    chk('R13: tải lại không hiện lại khung', q.shown().join() === 'home' && !q.vis('resume'));
    q.w.history.pushState({ s: 'quiz', back: 1 }, '', '/on-tap#/bai/16'); q.w.history.back(); await sleep(50); await fwd(q, 100);
    chk('R13: Forward tới "#/bai/16" không khôi phục bài cũ, về trang đầu', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.vis('resume'), [q.shown(), q.url()]);
    chk('R13: bài bỏ dở không được nộp', ST.lbPost === lb0);
    // R14: có bài dở 16, chọn bài 17 rồi Bắt đầu
    startSelf(q, 16, 'Lan'); goTo(q, 4); await back(q);
    chk('R14: chuẩn bị: khung làm dở bài 16 câu 5', /bài 16, câu 5\/20/.test(q.$('#resumeT').textContent));
    startSelf(q, 17, 'Lan');
    const dr = ssJ(q, 'quiz_self_v1');
    chk('R14: Bắt đầu bài 17 từ câu 1, bài dở 16 bị thay', q.vis('quiz') && q.$('#qno').textContent === 'Câu 1/20' && q.ev('S.lesson') === 17 && q.ev('S.score') === 0 && dr.lesson === 17 && dr.i === 0 && dr.log.length === 0 && q.url() === '/on-tap#/bai/17');
    chk('R14: câu hỏi là của bài 17', q.$('#prompt').textContent === q.ev('LESSONS[17].qs[S.qs[0].id!=null?0:0].q') || q.ev('LESSONS[17].qs.some(x=>x.q===S.qs[0].q)'));
    await back(q);
    chk('R14: khung làm dở giờ là bài 17', /bài 17, câu 1\/20/.test(q.$('#resumeT').textContent));
    // R16: đóng tab rồi mở tab mới (sessionStorage mới, localStorage chung)
    const tab2 = { ls: q.tab.ls, ss: new Map(), jar: {} };
    collect(q); q.w.close();
    q = await open('O', { tab: tab2 });
    chk('R16: tab mới: trang đầu, không khung làm dở, không tự vào bài', q.shown().join() === 'home' && !q.vis('resume'));
    collect(q); q.w.close();
    q = await open('O', { tab: tab2, tail: '#/bai/16' });
    chk('R16: gõ thẳng "/on-tap#/bai/16" không có dữ liệu: về trang đầu, địa chỉ "/on-tap"', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.vis('gateDlg'), [q.shown(), q.url()]);
    collect(q); q.w.close();
    q = await open('O', { tab: tab2, tail: '#/ket-qua' });
    chk('R16: gõ thẳng "/on-tap#/ket-qua" không có dữ liệu: về danh sách, "/on-tap"', q.shown().join() === 'home' && q.url() === '/on-tap');
    collect(q); q.w.close();
  }

  { // R17: trả lại từ bfcache (pageshow persisted)
    let q = await open('O');
    startSelf(q, 16, 'Bảo'); goTo(q, LESSONS_CACHE[16].findIndex(x => x.t === 'mc'));
    const lim = q.ev('S.limit'), w0 = width(q);
    CLK.shift += 6000;
    const ev = new q.w.Event('pageshow'); Object.defineProperty(ev, 'persisted', { value: true }); q.w.dispatchEvent(ev);
    await sleep(250);
    chk('R17: bfcache: đồng hồ khớp giờ thật (đã trôi 6 giây)', width(q) < w0 - 100 * 6 / lim + 3, [w0, width(q)]);
    chk('R17: chỉ một đồng hồ, địa chỉ khớp màn hình', q.ev('S.timer') !== null && q.url() === '/on-tap#/bai/16' && q.shown().join() === 'quiz');
    CLK.shift += lim * 1000;
    const ev2 = new q.w.Event('pageshow'); Object.defineProperty(ev2, 'persisted', { value: true }); q.w.dispatchEvent(ev2);
    await sleep(300);
    chk('R17: bfcache sau khi quá giờ: "Hết giờ"', /Hết giờ/.test(q.$('#fbT').textContent) && q.ev('S.log.length') === q.ev('S.i') + 1);
    // trình duyệt bỏ tab rồi tải lại sau 60 giây
    goTo(q, q.ev('S.i') + 1); CLK.shift += 60000;
    q = await reload(q);
    chk('R17: quay lại tab sau 60 giây (tải lại): câu đó đã hết giờ', /Hết giờ/.test(q.$('#fbT').textContent));
    collect(q); q.w.close();
  }

  { // R18, R19: bản lưu cũ / hỏng
    const T3 = 3 * 3600 * 1000 + 1000;
    let q = await open('O');
    startSelf(q, 16, 'Lan'); goTo(q, 3);
    const d = ssJ(q, 'quiz_self_v1'); d.at -= T3; q.tab.ss.set('quiz_self_v1', JSON.stringify(d));
    q = await reload(q);
    chk('R18: bài dở cũ hơn 3 giờ: về danh sách "/on-tap", không khung, bản lưu bị xoá', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.vis('resume') && !q.tab.ss.has('quiz_self_v1') && !q.vis('gateDlg'));
    startSelf(q, 16, 'Lan'); goTo(q, 19); answer(q, true); q.$('#next').click(); await sleep(60);
    const rr = ssJ(q, 'quiz_result_v1'); rr.at -= T3; q.tab.ss.set('quiz_result_v1', JSON.stringify(rr));
    q = await reload(q);
    chk('R18: bản kết quả cũ hơn 3 giờ: về danh sách "/on-tap", bản lưu bị xoá', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.tab.ss.has('quiz_result_v1'));
    startSelf(q, 16, 'Lan'); goTo(q, 2);
    const good = q.tab.ss.get('quiz_self_v1');
    const bads = {
      'không phải JSON': '{xx',
      'thiếu trường': JSON.stringify((({ perm, ...x }) => x)(JSON.parse(good))),
      'chỉ số câu vượt số câu': JSON.stringify(Object.assign(JSON.parse(good), { i: 20 })),
      'chỉ số câu âm': JSON.stringify(Object.assign(JSON.parse(good), { i: -1 })),
      'bài không có trong LESSONS': JSON.stringify(Object.assign(JSON.parse(good), { lesson: 99 })),
      'phiên bản khác': JSON.stringify(Object.assign(JSON.parse(good), { v: 2 })),
      'hoán vị sai': JSON.stringify(Object.assign(JSON.parse(good), { perm: JSON.parse(good).perm.map(x => x.map(() => 0)) })),
      'tên rỗng': JSON.stringify(Object.assign(JSON.parse(good), { name: '' })),
      'điểm là chuỗi': JSON.stringify(Object.assign(JSON.parse(good), { score: '100' })),
      'log hỏng': JSON.stringify(Object.assign(JSON.parse(good), { log: [[99, 1, 100]] })),
      'null': 'null', 'số': '5', 'mảng': '[]'
    };
    for (const [k, v] of Object.entries(bads)) {
      q.tab.ss.set('quiz_self_v1', v); q.w.history.replaceState({ s: 'quiz', back: 1 }, '', '/on-tap#/bai/16');
      q = await reload(q, { wait: 100 });
      const ok = q.shown().join() === 'home' && q.url() === '/on-tap' && !q.vis('resume') && (!q.tab.ss.has('quiz_self_v1') || q.tab.ss.get('quiz_self_v1') === 'null') && !q.vis('gateDlg') && q.errs.length === 0;
      chk('R19: bản lưu bài dở ' + k + ': về trang đầu, bị xoá, không lỗi', ok, [q.shown(), q.url(), q.tab.ss.get('quiz_self_v1'), q.errs]);
    }
    for (const [k, v] of Object.entries({ 'không phải JSON': '{', 'thiếu rec': JSON.stringify({ v: 1, at: Date.now() + CLK.shift, wrong: [] }), 'câu sai ngoài khoảng': JSON.stringify(Object.assign(JSON.parse(JSON.stringify(rr)), { at: Date.now() + CLK.shift, wrong: [55] })) })) {
      q.tab.ss.set('quiz_result_v1', v); q.w.history.replaceState({ s: 'result' }, '', '/on-tap#/ket-qua');
      q = await reload(q, { wait: 100 });
      chk('R19: bản kết quả ' + k + ': về trang đầu, bị xoá, không lỗi', q.shown().join() === 'home' && q.url() === '/on-tap' && !q.tab.ss.has('quiz_result_v1') && q.errs.length === 0, [q.shown(), q.errs]);
    }
    startSelf(q, 16, 'Lan');
    chk('R19: sau đó trang vẫn dùng bình thường', q.vis('quiz') && q.$('#qno').textContent === 'Câu 1/20');
    collect(q); q.w.close();
  }

  { // R20: bài bị khoá khi tải lại
    let q = await open('O');
    startSelf(q, 16, 'Lan'); goTo(q, 6);
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 16, open: false });
    ST.practiceDelay = 300;
    q.w.close();
    const href = 'http://localhost/on-tap#/bai/16';
    q = await open('O', { tab: q.tab, href, state: { s: 'quiz', back: 1 }, wait: 60 });
    chk('R20: đang hỏi máy chủ bài nào được mở thì chưa hiện câu hỏi', !q.vis('quiz'), q.shown());
    await sleep(450); ST.practiceDelay = 0;
    chk('R20: bài bị khoá: về danh sách "/on-tap", hộp "Bài này chưa được mở", bài dở bị xoá', q.shown().join() === 'home' && q.url() === '/on-tap' && q.vis('gateDlg') && /chưa được mở/.test(q.$('#gateDlgT').textContent) && !q.tab.ss.has('quiz_self_v1') && !q.vis('resume'), [q.shown(), q.url(), q.$('#gateDlgT').textContent]);
    q.$('#gateDlgX').click();
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 16, open: true });
    q = await reload(q);
    startSelf(q, 16, 'Lan'); goTo(q, 2);
    r = await api(TJ, 'admin', 'POST', { action: 'createRoom', lesson: 16, limits: q.ev('LESSONS[16].qs.map(q=>q.lim||LIM[q.t])') });
    const lockCode = r.body.code;
    q = await reload(q, { wait: 300 });
    chk('R20: bài đang có phòng thi: về trang đầu, hộp "Bài này đang thi trên lớp"', q.shown().join() === 'home' && q.url() === '/on-tap' && q.vis('gateDlg') && /đang thi trên lớp/.test(q.$('#gateDlgT').textContent), [q.shown(), q.$('#gateDlgT').textContent]);
    await api(TJ, 'admin', 'POST', { action: 'closeRoom', code: lockCode });
    q = await reload(q, { wait: 300 });
    startSelf(q, 16, 'Lan'); goTo(q, 2);
    q = await reload(q, { wait: 300 });
    chk('R20: bài vẫn mở thì làm tiếp như R1', q.vis('quiz') && q.$('#qno').textContent === 'Câu 3/20');
    collect(q); q.w.close();
  }

  { // T7, T21, T24, T30, T17: cổng thấy bài dở, điểm trên thẻ, chế độ ôn câu sai, địa chỉ cũ, "Ôn lại bài này ở nhà"
    let q = await open('O');
    const lb0 = ST.lbPost;
    startSelf(q, 16, 'Lan'); goTo(q, 19, i => ![2, 7, 14].includes(i)); answer(q, true); q.$('#next').click(); await until(() => /Đã lưu|Chưa lưu/.test(q.$('#rSave').textContent));
    chk('T24: làm cả bài sai câu 3, 8, 15: lưu danh sách câu sai theo bài', JSON.stringify(lsJ(q, 'quiz_wrong_v1')['16']) === '[2,7,14]', lsJ(q, 'quiz_wrong_v1'));
    const loc0 = lsJ(q, 'quiz_local_v1').length;
    q.$('#home2').click(); await sleep(50);
    const n16 = lsJ(q, 'quiz_local_v1').filter(r => r.lesson === 16), best = Math.max(...n16.map(r => r.score));
    chk('T21: thẻ bài 16 ghi điểm cao nhất và số lần trên máy này', q.$('[data-card="16"] .st').textContent === 'Cao nhất ' + best + ' · ' + n16.length + ' lần', q.$('[data-card="16"] .st').textContent);
    q.$('[data-l="16"]').click();
    const wb = q.$('[data-card="16"] [data-mode="wrong"]');
    chk('T24: nút "Chỉ ôn câu sai lần trước (3 câu)" hiện; bài 17 chưa làm thì không có', !wb.classList.contains('hide') && /\(3 câu\)/.test(wb.textContent) && q.$('[data-card="17"] [data-mode="wrong"]').classList.contains('hide'));
    wb.click();
    chk('T24: chế độ ôn câu sai: "Câu 1/3", đúng câu 3 của bài', q.vis('quiz') && q.$('#qno').textContent === 'Câu 1/3' && q.$('#prompt').textContent === q.ev('LESSONS[16].qs[2].q') && q.url() === '/on-tap#/bai/16');
    answer(q, true); q.$('#next').click();
    q = await reload(q);
    chk('T24: tải lại giữa chừng vẫn chế độ ôn câu sai, đúng câu (Câu 2/3)', q.$('#qno').textContent === 'Câu 2/3' && q.ev('S.mode') === 'wrong' && q.$('#prompt').textContent === q.ev('LESSONS[16].qs[7].q'));
    answer(q, false); q.$('#next').click(); answer(q, true); q.$('#next').click(); await sleep(100);
    chk('T24: kết quả ghi "Ôn câu sai — không tính lên bảng", không nộp, không thêm vào bảng trên máy, không mã kết quả', q.vis('result') && /Ôn câu sai — không tính lên bảng/.test(q.$('#rSave').textContent) && ST.lbPost === lb0 + 1 && lsJ(q, 'quiz_local_v1').length === loc0 && q.$('#rCodeWrap').classList.contains('hide') && q.url() === '/on-tap#/ket-qua', [ST.lbPost - lb0, q.$('#rSave').textContent]);
    chk('T24: danh sách câu sai còn câu chưa đúng (câu 8)', JSON.stringify(lsJ(q, 'quiz_wrong_v1')['16']) === '[7]');
    q = await reload(q);
    chk('T24: tải lại màn kết quả vẫn không nộp, vẫn ghi không tính lên bảng', q.vis('result') && ST.lbPost === lb0 + 1 && /không tính lên bảng/.test(q.$('#rSave').textContent));
    q.$('#home2').click(); await sleep(50);
    startSelf(q, 16, 'Lan'); goTo(q, 6); await back(q);
    let g = await open('G', { tab: q.tab });
    chk('T7: cổng cùng tab: "Đang làm dở bài 16, câu 7/20"', g.$('#draftNote').textContent === 'Đang làm dở bài 16, câu 7/20' && !g.$('#draftNote').classList.contains('hide'));
    collect(g); g.w.close();
    g = await open('G', { tab: { ls: q.tab.ls, ss: new Map(), jar: {} } });
    chk('T7: cổng ở tab mới: không có dòng làm dở', g.$('#draftNote').classList.contains('hide'));
    collect(g); g.w.close();
    g = await open('G', { tab: q.tab, tail: '#/bai/16' });
    chk('T30: "/#/bai/16" (địa chỉ cũ) → "/on-tap#/bai/16" bằng replace', g.gone.length === 1 && g.gone[0].u === 'http://localhost/on-tap#/bai/16' && g.gone[0].r, g.gone);
    collect(g); g.w.close();
    collect(q); q.w.close();
    q = await open('O', { tab: q.tab, tail: '#/bai/16' });
    chk('T30: sang trang ôn tập: làm tiếp câu 7', q.vis('quiz') && q.$('#qno').textContent === 'Câu 7/20');
    collect(q); q.w.close();
    const t17 = newTab(); t17.ss.set('quiz_start_v1', JSON.stringify({ v: 1, at: now(), lesson: 17, name: 'Lan' }));
    q = await open('O', { tab: t17, tail: '#/bai/17', wait: 300 });
    chk('T17: "Ôn lại bài này ở nhà" (bài đang mở): bắt đầu bài 17 câu 1/20, tên của phòng; Back về danh sách', q.vis('quiz') && q.ev('S.lesson') === 17 && q.$('#qno').textContent === 'Câu 1/20' && q.ev('S.name') === 'Lan' && q.url() === '/on-tap#/bai/17' && q.ev('hstate().back') === 1 && !t17.ss.has('quiz_start_v1'));
    collect(q); q.w.close();
  }

  console.log('== Phòng thi (học sinh) ==');
  const limits16 = (() => { const t = JSON.parse(JSON.stringify(LESSONS_CACHE[16])); return null; })();
  async function mkRoom(L, jar = TJ) {
    const q = await open('O', { wait: 50 }); const lim = q.ev('LESSONS[' + L + '].qs.map(q=>q.lim||LIM[q.t])'); q.w.close();
    const r2 = await api(jar, 'admin', 'POST', { action: 'createRoom', lesson: L, limits: lim });
    return r2.body.code;
  }
  const ctl = async (code, action) => { const g = await api(TJ, 'admin', 'GET', null, { a: 'room', code }); const x = await api(TJ, 'admin', 'POST', { action, code, qi: g.body.room.qi }); return x; };
  const roomOf = async code => (await api(TJ, 'admin', 'GET', null, { a: 'room', code })).body.room;
  let code = await mkRoom(16);
  { // R21 (T3, T5, T10, T18): cổng → phòng; Back ở màn nhập tên rời trang về cổng, không hỏi
    const tab = newTab();
    let q = await viaGate(tab, code);
    chk('R21: gõ đủ 4 số ở cổng: sang "/p/' + code + '" (thêm mục lịch sử), màn nhập tên', q.viaOk && q.url() === '/p/' + code && q.vis('join') && q.vis('jForm') && q.$('#jCode').textContent === code);
    chk('R21: trang phòng biết mục trước là cổng (gate)', q.ev('hstate().gate') === 1 && q.ev('hstate().s') === 'join');
    const hl = q.w.history.length;
    await back(q, 100);
    chk('R21: Back ở màn nhập tên (chưa vào): rời trang về cổng, không hỏi Rời phòng, không thêm mục', toGate(q, 'back') && !q.vis('leaveDlg') && q.w.history.length === hl, [q.gone, q.shown()]);
    collect(q); q.w.close();
    q = await open('P', { tab, tail: code, hist: [{ state: { s: 'join', gate: 1 }, url: 'http://localhost/p/' + code }] });
    chk('R21: Forward vào lại màn nhập tên', q.vis('jForm') && q.url() === '/p/' + code);
    q = await reload(q);
    chk('R21: tải lại ở màn nhập tên vẫn màn nhập tên phòng', q.vis('join') && q.vis('jForm') && q.$('#jCode').textContent === code && q.url() === '/p/' + code);
    await back(q, 100);
    chk('R21: Back ở màn nhập tên sau khi tải lại: về cổng, không hỏi Rời phòng', toGate(q, 'back') && !q.vis('leaveDlg'), [q.gone]);
    collect(q); q.w.close();
    let g = await open('G', { tab });
    g.$('#code').value = '12a'; g.$('#codeGo').click(); await sleep(80);
    chk('R21: mã sai định dạng: ở lại cổng, báo "4 chữ số", không đổi địa chỉ', g.url() === '/' && g.gone.length === 0 && /4 chữ số/.test(g.$('#codeMsg').textContent));
    collect(g); g.w.close();
    q = await viaGate(tab, '0000', { wait: 300 });
    chk('R21: không có phòng: báo không tìm thấy, ẩn ô nhập tên', /Không tìm thấy phòng 0000/.test(q.$('#jWait').textContent) && !q.vis('jForm'));
    await back(q, 80);
    chk('R21: không có phòng: Back về cổng', toGate(q, 'back'));
    collect(q); q.w.close();
    q = await open('P', { tail: '12a4', wait: 200 });
    chk('T10: "/p/12a4": báo "Mã phòng gồm 4 chữ số.", ẩn ô tên, không gọi API, nút về cổng', /Mã phòng gồm 4 chữ số/.test(q.$('#jWait').textContent) && !q.vis('jForm') && !ST.calls.some(x => /12a4/.test(x)) && /Về trang đầu/.test(q.$('#jHome').textContent));
    q.$('#jHome').click(); await sleep(50);
    chk('T10/T19a: mở thẳng (không qua cổng) rồi Về trang đầu: thay mục bằng cổng "/" (replace)', toGate(q, 'replace'), q.gone);
    collect(q); q.w.close();
    // T29, T30: địa chỉ cũ ở cổng
    g = await open('G', { tail: '?room=' + code });
    chk('T29: "/?room=' + code + '" → "/p/' + code + '" bằng replace', g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/' + code && g.gone[0].r && !g.$('#code').matches(':focus'), g.gone);
    collect(g); g.w.close();
    g = await open('G', { tail: '?room=12' });
    chk('T29: "/?room=12" → "/p/12" (trang phòng tự báo mã sai), không vòng lặp', g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/12' && g.gone[0].r);
    collect(g); g.w.close();
    g = await open('G');
    chk('T1: cổng "/": hai thẻ, không ô tên, không nút Quay lại phòng, không dòng làm dở, history.state hợp lệ', g.url() === '/' && !g.$('#name') && !g.vis('back2room') && g.$('#draftNote').classList.contains('hide') && g.ev('hstate().s') === 'gate' && g.gone.length === 0);
    collect(g); g.w.close();
  }
  let A = await open('P', { tail: code });
  { // R22, R23, R24, R25, R26
    A.$('#jName').value = 'Lan'; A.$('#jGo').click(); await until(() => /Chào Lan/.test(A.$('#jHello').textContent));
    await until(() => /1 bạn/.test(A.$('#jCount').textContent), 1000);
    A = await reload(A);
    await until(() => /Chào Lan/.test(A.$('#jHello').textContent));
    chk('R22: tải lại ở phòng chờ: tự vào lại, "Chào Lan!", có số bạn', /Chào Lan!/.test(A.$('#jHello').textContent) && /1 bạn/.test(A.$('#jCount').textContent) && A.vis('jWait'));
    const room = await roomOf(code);
    chk('R22: giáo viên không thấy người trùng tên, vẫn 1 bạn', room.players.length === 1, room.players);
    // T11, T13: chip tên, đổi tên trong phòng chờ
    await until(() => !!A.$('#jChips .chip.me'), 1000);
    chk('T11: phòng chờ có chip tên của mình (tô nổi, "(bạn)")', A.$$('#jChips .chip').length === 1 && A.$('#jChips .chip.me').textContent === 'Lan (bạn)' && A.vis('jLobby') && A.vis('jRenB'));
    A.$('#jRenB').click(); A.$('#jNew').value = 'Lan 12A'; A.$('#jRenGo').click();
    await until(() => /Chào Lan 12A/.test(A.$('#jHello').textContent), 1000);
    chk('T13: đổi tên: lời chào, chip, LIVE_KEY đổi; giáo viên thấy tên mới, vẫn 1 bạn', /Chào Lan 12A!/.test(A.$('#jHello').textContent) && /^Lan 12A/.test(A.$('#jChips .chip.me').textContent) && lsJ(A, 'quiz_live_v1').name === 'Lan 12A' && (await roomOf(code)).players.map(x => x.name).join() === 'Lan 12A');
    A = await reload(A); await until(() => /Chào Lan 12A/.test(A.$('#jHello').textContent));
    chk('T13: tải lại: tự vào lại với tên mới, không lỗi trùng tên, vẫn 1 bạn', /Chào Lan 12A!/.test(A.$('#jHello').textContent) && (await roomOf(code)).players.length === 1);
    A.$('#jRenB').click(); A.$('#jNew').value = 'Lan'; A.$('#jRenGo').click(); await until(() => /Chào Lan!/.test(A.$('#jHello').textContent), 1000);
    await ctl(code, 'start');
    await until(() => /Chuẩn bị/.test(A.$('#jStatus').textContent), 1000);
    A = await reload(A, { wait: 60 });
    await until(() => /Chuẩn bị/.test(A.$('#jStatus').textContent) || A.vis('quiz'), 1500);
    chk('R23: tải lại trong 3 giây chuẩn bị: hiện số đếm ngược còn lại', /Chuẩn bị/.test(A.$('#jStatus').textContent) && +A.$('#jBig').textContent >= 1 && +A.$('#jBig').textContent <= 3, [A.$('#jStatus').textContent, A.$('#jBig').textContent, A.shown()]);
    A.w.close(); CLK.shift += 3500 + 8000;   // qua 3 giây chuẩn bị và 8 giây của câu
    A = await reload(A, { wait: 60 });
    await until(() => A.vis('quiz'), 2000);
    const w1 = width(A), lim1 = A.ev('S.limit');
    chk('R23/R24: vào thẳng câu 1, thanh thời gian theo đồng hồ máy chủ (không đầy lại)', A.vis('quiz') && A.$('#qno').textContent === 'Câu 1/20' && w1 < 100 - 100 * 7 / lim1 && w1 > 100 - 100 * 10 / lim1, [w1, lim1, A.shown()]);
    const order1 = optsText(A);
    A = await reload(A); await until(() => A.vis('quiz'), 1500);
    chk('R24: tải lại giữa câu chưa trả lời: giữ thứ tự đáp án', optsText(A) === order1 && !A.ev('S.locked'));
    const q1 = A.ev('S.qs[S.i]'); const wrongK = q1.t === 'mc' ? q1.opts.findIndex(o => !o.ok) : -1;
    const ans0 = ST.answers;
    answer(A, false); await until(() => ST.answers === ans0 + 1 && /Đã gửi/.test(A.$('#fbT').textContent));
    await sleep(80);
    const scoreSrv0 = (await roomOf(code)).players[0].score;
    A = await reload(A); await until(() => /Đã trả lời/.test(A.$('#fbT').textContent), 1500);
    chk('R25: tải lại sau khi trả lời: "Đã trả lời, chờ đáp án", khoá nút', /Đã trả lời, chờ đáp án/.test(A.$('#fbT').textContent) && A.ev('S.locked') && optsText(A) === order1);
    if (wrongK >= 0) chk('R25: đáp án đã chọn đánh dấu đúng vị trí cũ', A.$$('#body .opt')[wrongK].classList.contains('sel') && A.$$('#body .opt.sel').length === 1);
    A.$$('#body .opt,#pool .tile').forEach(x => x.click()); await sleep(100);
    chk('R25: không gửi câu trả lời lần hai, điểm máy chủ không đổi', ST.answers === ans0 + 1 && (await roomOf(code)).players[0].score === scoreSrv0);
    await ctl(code, 'reveal');
    await until(() => /Chưa đúng/.test(A.$('#fbT').textContent), 1500);
    chk('R25: giáo viên hiện đáp án: "Chưa đúng", đúng xanh, B đỏ', /Chưa đúng/.test(A.$('#fbT').textContent) && (wrongK < 0 || (A.$$('#body .opt')[wrongK].classList.contains('no') && A.$$('#body .opt.ok').length === 1)), A.$('#fbT').textContent);
    A = await reload(A); await until(() => /hạng/.test(A.$('#fbR').textContent), 1500);
    chk('R26: tải lại ở màn đáp án: vẫn "Chưa đúng", hạng 1/1, chờ chuyển câu', /Chưa đúng/.test(A.$('#fbT').textContent) && /Bạn đang hạng 1\/1/.test(A.$('#fbR').textContent) && /Chờ giáo viên chuyển câu/.test(A.$('#fbR').textContent), [A.$('#fbT').textContent, A.$('#fbR').textContent]);
    if (wrongK >= 0) chk('R26: đáp án đã chọn đỏ sau tải lại', A.$$('#body .opt')[wrongK].classList.contains('no'));
    // câu 2: trả lời đúng, hiện đáp án, tải lại: không được thành "Không kịp trả lời"
    await ctl(code, 'next'); CLK.shift += 3500;
    await until(() => A.vis('quiz') && A.$('#qno').textContent === 'Câu 2/20' && !A.ev('S.locked'), 2000);
    answer(A, true); await until(() => /Đã gửi/.test(A.$('#fbT').textContent)); await sleep(100);
    await ctl(code, 'reveal'); await until(() => /Đúng rồi/.test(A.$('#fbT').textContent), 1500);
    const t2 = A.$('#fbT').textContent;
    A = await reload(A); await until(() => /Đúng rồi|Không kịp/.test(A.$('#fbT').textContent) && /hạng/.test(A.$('#fbR').textContent), 1500);
    chk('R26: trả lời đúng rồi tải lại ở màn đáp án: cùng "Đúng rồi! +N", không thành "Không kịp"', A.$('#fbT').textContent === t2 && /Đúng rồi! \+\d+/.test(t2), [t2, A.$('#fbT').textContent]);
    chk('R26: điểm tổng đúng', A.$('#sc').textContent === String((await roomOf(code)).players[0].score));
    // R24: hết giờ khi vào lại mà giáo viên chưa hiện đáp án
    await ctl(code, 'next'); CLK.shift += 3500;
    await until(() => A.$('#qno').textContent === 'Câu 3/20' && !A.ev('S.locked'), 2000);
    A.w.close(); CLK.shift += 50 * 1000;
    A = await reload(A, { wait: 400 });
    chk('R24: vào lại khi đã hết giờ câu 3, chưa hiện đáp án: "Hết giờ", chờ giáo viên, không cho trả lời', /Hết giờ/.test(A.$('#fbT').textContent) && /Chờ giáo viên hiện đáp án/.test(A.$('#fbE').textContent) && A.ev('S.locked'), [A.$('#fbT').textContent, A.shown()]);
    // R28: Back trong phòng
    const urlRoom = A.url(); const hl = A.w.history.length;
    await back(A, 100);
    chk('R28: Back trong phòng: không rời, vẫn màn hiện tại, địa chỉ "/p/' + code + '", hỏi "Rời phòng?"', A.ev('LV.on') && A.vis('quiz') && A.url() === urlRoom && urlRoom === '/p/' + code && A.vis('leaveDlg') && /Bấm lần nữa/.test(A.$('#jHome').textContent), [A.ev('LV.on'), A.url(), A.vis('leaveDlg')]);
    A.$('#leaveDlgX').click();
    chk('R28: bấm "Ở lại" thì đóng hộp, vẫn trong phòng', !A.vis('leaveDlg') && A.ev('LV.on'));
    await back(A, 100);
    chk('R28: Back lần nữa (sau khi Ở lại) chỉ hỏi lại, không rời', A.ev('LV.on') && A.vis('leaveDlg'));
    await sleep(12200);
    chk('R28: không xác nhận thì sau 12 giây trở lại bình thường, vẫn trong phòng, vẫn hỏi máy chủ', !A.vis('leaveDlg') && A.ev('LV.on') && A.ev('LV.poll') !== null && A.$('#jHome').textContent === 'Rời phòng');
    chk('R38: lịch sử không phình ra sau nhiều lần Back trong phòng', A.w.history.length <= hl + 1, [A.w.history.length, hl]);
    await ctl(code, 'reveal'); await ctl(code, 'next'); CLK.shift += 3500;
    await until(() => A.$('#qno').textContent === 'Câu 4/20' && !A.ev('S.locked'), 2000);
    await back(A, 100);
    chk('R28: Back khi đang làm câu: vẫn đồng hồ câu chạy, không mất câu', A.ev('S.timer') !== null && !A.ev('S.locked') && A.$('#qno').textContent === 'Câu 4/20');
    A.$('#leaveDlgX').click();
  }
  { // R32: hai tab cùng máy (cùng localStorage, khác sessionStorage)
    const B = await open('P', { tab: { ls: A.tab.ls, ss: new Map(), jar: {} }, tail: code, wait: 300 });
    await until(() => B.vis('quiz'), 1500);
    chk('R32: tab B tự vào cùng tên, không lỗi trùng tên', B.vis('quiz') && !/đã có bạn khác/.test(B.$('#jMsg').textContent) && B.$('#qno').textContent === 'Câu 4/20', [B.shown(), B.$('#jMsg').textContent]);
    const k = answer(A, true); await until(() => /Đã gửi/.test(A.$('#fbT').textContent)); await sleep(80);
    const sc = (await roomOf(code)).players[0].score;
    let B2 = await reload(B); await until(() => /Đã trả lời/.test(B2.$('#fbT').textContent), 1500);
    chk('R32: tải lại tab B: "Đã trả lời, chờ đáp án" cho câu đã trả lời ở tab A', /Đã trả lời/.test(B2.$('#fbT').textContent) && B2.ev('S.locked'));
    if (k >= 0) chk('R32: tab B đánh dấu đúng đáp án đã chọn ở tab A', B2.$$('#body .opt')[k] && B2.$$('#body .opt')[k].classList.contains('sel'));
    B2.$$('#body .opt,#pool .tile').forEach(x => x.click()); await sleep(100);
    const rm = await roomOf(code);
    chk('R32: điểm không bị tính hai lần, vẫn 1 người chơi', rm.players.length === 1 && rm.players[0].score === sc);
    collect(B2); B2.w.close();
  }
  { // R27: hết bài, R29: rời phòng
    await ctl(code, 'reveal'); await ctl(code, 'end');
    await until(() => A.vis('result'), 1500);
    const miss = A.$('#miss').textContent, nm = A.$('#rName').textContent;
    chk('R27: học sinh thấy kết quả phòng, có câu sai', A.vis('result') && /phòng/.test(nm) && miss.length > 0);
    const lb = ST.lbPost;
    A = await reload(A, { wait: 300 });
    chk('R27: tải lại vẫn màn kết quả phòng: tên, điểm, hạng, bảng, câu sai', A.shown().join() === 'result' && A.$('#rName').textContent === nm && A.$('#miss').textContent === miss && A.$('#rRank').textContent === '#1' && !!A.$('#rBoard .me'), [A.shown(), A.$('#jMsg').textContent]);
    chk('R27: không hiện màn nhập tên "Phòng này đã kết thúc.", không nộp bảng tự ôn', !A.vis('join') && ST.lbPost === lb);
    A.$('#home2').click(); await sleep(80);
    chk('R27/T19c: Về trang đầu: thay mục bằng cổng "/", quên phòng (xoá LIVE_KEY)', toGate(A, 'replace') && !A.tab.ls.has('quiz_live_v1'), A.gone);
    collect(A); A.w.close(); A = await open('G', { tab: A.tab });
    chk('R27: mở cổng sau đó: không có "Quay lại phòng"', A.url() === '/' && !A.vis('back2room'));
    collect(A); A.w.close();
    // Back từ kết quả phòng
    const c2 = await mkRoom(17);
    A = await viaGate(A.tab, c2); await until(() => !A.$('#jGo').disabled);
    A.$('#jName').value = 'Lan'; A.$('#jGo').click(); await until(() => /Chào Lan/.test(A.$('#jHello').textContent));
    await ctl(c2, 'end'); await until(() => /đã đóng phòng/.test(A.$('#jHello').textContent), 1500);
    chk('R30b: giáo viên đóng phòng khi chưa bắt đầu câu nào: báo "Giáo viên đã đóng phòng", không hiện kết quả 0/20', A.vis('join') && !A.vis('result') && /đã đóng phòng/.test(A.$('#jHello').textContent));
    await back(A, 100);
    chk('R27: Back ở màn phòng đã đóng: về cổng (lùi về mục cổng)', toGate(A, 'back') && !A.ev('LV.on'), [A.gone, A.shown()]);
    collect(A); A.w.close(); A = await open('G', { tab: A.tab });
    chk('R27: cổng sau Back: không có "Quay lại phòng"', A.url() === '/' && !A.vis('back2room'));
    // R31: mở ?room= của phòng đã kết thúc khi đã quên phòng
    A.w.close();
    let F = await open('P', { tail: c2, wait: 300 });
    chk('R31: phòng kết thúc, máy chưa từng vào: báo "đã kết thúc", ẩn ô nhập tên, nút ghi Về trang đầu', /đã kết thúc|đã đóng phòng/.test(F.$('#jWait').textContent) && !F.vis('jForm') && /Về trang đầu/.test(F.$('#jHome').textContent));
    collect(F); F.w.close();
    // R29
    const c3 = await mkRoom(17);
    A = await viaGate(A.tab, c3); await until(() => !A.$('#jGo').disabled);
    A.$('#jName').value = 'Lan'; A.$('#jGo').click(); await until(() => /Chào Lan/.test(A.$('#jHello').textContent));
    await ctl(c3, 'start'); CLK.shift += 3500; await until(() => A.vis('quiz') && !A.ev('S.locked'), 2000);
    answer(A, true); await until(() => /Đã gửi/.test(A.$('#fbT').textContent)); await sleep(80);
    const scBefore = (await roomOf(c3)).players[0].score;
    A.$('#jHome').click();
    chk('R29: bấm Rời phòng lần một chưa rời', A.ev('LV.on'));
    A.$('#jHome').click(); await sleep(100);
    chk('R29/T19b: bấm lần hai: lùi 2 mục về cổng sẵn có (Back sau đó không vào lại phòng), bản lưu left', !A.ev('LV.on') && A.gone.length === 1 && A.gone[0].back === -2 && lsJ(A, 'quiz_live_v1').left === true, A.gone);
    collect(A); A.w.close(); A = await open('G', { tab: A.tab });
    chk('R29: cổng sau khi rời: không có "Quay lại phòng", không tự vào lại', A.url() === '/' && !A.vis('back2room') && A.gone.length === 0);
    A.w.close();
    A = await open('P', { tab: A.tab, tail: c3, wait: 300 });
    chk('R29: quét lại QR: màn nhập tên với tên cũ, không tự vào', A.vis('jForm') && A.$('#jName').value === 'Lan' && !A.ev('LV.on'));
    A.$('#jGo').click(); await until(() => A.ev('LV.on'), 1000); await sleep(100);
    const rm3 = await roomOf(c3);
    chk('R29: vào lại giữ điểm cũ (cùng pid), không trùng tên', rm3.players.length === 1 && rm3.players[0].score === scBefore && A.ev('LV.score') === scBefore);
    // R28: Back hai lần trong 4 giây thì rời phòng như nút Rời phòng
    await until(() => /Chào Lan/.test(A.$('#jHello').textContent) || A.vis('quiz'));
    await back(A, 100);
    chk('R28: Back lần một: hỏi Rời phòng (hộp xác nhận)', A.ev('LV.on') && A.vis('leaveDlg'));
    await back(A, 150);
    chk('R28: Back lần hai trong 4 giây: rời phòng, về cổng (mở thẳng: replace), bản lưu left', !A.ev('LV.on') && toGate(A, 'replace') && lsJ(A, 'quiz_live_v1').left === true, [A.gone, A.shown()]);
    await fwd(A, 300);
    chk('R28: Forward sau khi rời: không tự vào lại phòng', !A.ev('LV.on'), [A.shown(), A.url()]);
    collect(A); A.w.close();
    A = await open('P', { tab: A.tab, tail: c3, wait: 300 });
    A.$('#jGo').click(); await until(() => A.ev('LV.on'), 1000);
    // R30: phòng hết hạn (404) rồi tải lại
    A.ev('liveStop()'); await redis.del('room:' + c3);   // phòng hết hạn trong lúc màn hình tắt
    A = await reload(A, { wait: 300 });
    chk('R30: phòng không còn: báo "Không tìm thấy phòng", không tự vào, bản lưu bị xoá', /Không tìm thấy phòng/.test(A.$('#jWait').textContent) && !A.ev('LV.on') && !A.tab.ls.has('quiz_live_v1'), [A.$('#jWait').textContent, A.tab.ls.get('quiz_live_v1')]);
    const calls = ST.calls.length; await sleep(300);
    chk('R30: không lặp hỏi máy chủ mãi', ST.calls.slice(calls).filter(x => /room/.test(x)).length === 0, ST.calls.slice(calls));
    A.$('#jHome').click(); await sleep(80);
    chk('R30: bấm về trang đầu: về cổng', toGate(A), A.gone);
    collect(A); A.w.close();
    // R30 khi đang trong phòng: phòng bị xoá trong lúc hỏi máy chủ
    const c4 = await mkRoom(17);
    A = await viaGate(A.tab, c4); await until(() => !A.$('#jGo').disabled);
    A.$('#jName').value = 'Lan'; A.$('#jGo').click(); await until(() => A.ev('LV.on'));
    await redis.del('room:' + c4); await until(() => /Phòng đã đóng/.test(A.$('#jHello').textContent), 1000);
    chk('R30: đang trong phòng thì phòng hết hạn: "Phòng đã đóng", xoá bản lưu', /Phòng đã đóng/.test(A.$('#jHello').textContent) && !A.tab.ls.has('quiz_live_v1'));
    A.$('#jHome').click(); await sleep(80);
    chk('R30: nút về trang đầu: về cổng (lùi về mục cổng)', toGate(A, 'back'), A.gone);
    collect(A); A.w.close();
  }
  { // R40: dữ liệu phòng hỏng hoặc cũ
    const c5 = await mkRoom(17);
    const cases = {
      'không phải JSON': '{bad',
      'thiếu trường pid': JSON.stringify({ code: c5, name: 'Lan' }),
      'pid sai kiểu': JSON.stringify({ code: c5, name: 'Lan', pid: { x: 1 } }),
      'name là số': JSON.stringify({ code: c5, name: 5, pid: 'pabcdef123' })
    };
    for (const [k, v] of Object.entries(cases)) {
      const tab = newTab(); tab.ls.set('quiz_live_v1', v);
      const q = await open('P', { tab, tail: c5, wait: 300 });
      chk('R40: LIVE_KEY ' + k + ': màn nhập tên, không tự vào, không lỗi', q.vis('jForm') && !q.ev('LV.on') && q.errs.length === 0, [q.shown(), q.errs]);
      collect(q); q.w.close();
    }
    // bản lưu cũ hơn 3 giờ (hoặc mã phòng khác) không dùng để khôi phục thứ tự câu hay câu sai
    const tab = newTab();
    let q = await open('P', { tab, tail: c5, wait: 300 });
    q.$('#jName').value = 'Lan'; q.$('#jGo').click(); await until(() => q.ev('LV.on'));
    const sv = lsJ(q, 'quiz_live_v1');
    const ident = sv.perm.map(x => x.map((_, i) => i));
    q.w.close();
    tab.ls.set('quiz_live_v1', JSON.stringify(Object.assign({}, sv, { perm: ident, at: sv.at - 3 * 3600 * 1000 - 5000, log: [[0, 0], [1, 0]] })));
    q = await open('P', { tab, tail: c5, wait: 400 });
    chk('R40: bản lưu cũ hơn 3 giờ: không dùng lại thứ tự đáp án/câu sai cũ', q.ev('LV.on') && JSON.stringify(q.ev('permOf(S.qs)')) !== JSON.stringify(ident) && Object.keys(q.ev('LV.log')).length === 0, [q.ev('LV.on'), Object.keys(q.ev('LV.log'))]);
    q.w.close();
    const sv2 = lsJ(q, 'quiz_live_v1');
    tab.ls.set('quiz_live_v1', JSON.stringify(Object.assign({}, sv2, { code: '9999', perm: ident, log: [[0, 0]] })));
    q = await open('P', { tab, tail: c5, wait: 400 });
    chk('R40: bản lưu của mã phòng khác: không tự vào, không dùng thứ tự cũ', !q.ev('LV.on') && q.vis('jForm'));
    q.$('#jName').value = 'Lan'; q.$('#jGo').click(); await until(() => q.ev('LV.on') || /trùng|đã có/.test(q.$('#jMsg').textContent));
    chk('R40: vào bằng tay với mã phòng khác: thứ tự đáp án xáo mới', JSON.stringify(q.ev('permOf(S.qs)')) !== JSON.stringify(ident), q.$('#jMsg').textContent);
    collect(q); q.w.close();
  }

  console.log('== Giáo viên ==');
  {
    /* Giáo viên thứ hai (vai trò giáo viên) có phòng riêng: mở phòng mới chỉ đóng phòng cũ của chính mình. */
    await api(TJ, 'admin', 'POST', { action: 'createUser', username: 'thay.binh', password: 'matkhau-456', role: 'teacher' });
    const tab2 = newTab();
    await api(tab2.jar, 'admin', 'POST', { action: 'login', username: 'thay.binh', password: 'matkhau-456' });
    const tcB = await mkRoom(17, tab2.jar);
    const tab = newTab(); tab.jar = TJ;
    let T = await open('T', { tab, wait: 300 });
    chk('trang giáo viên: đã đăng nhập, địa chỉ /giao-vien/', T.vis('teacher') && T.url() === '/giao-vien/');
    T.$('#rlesson').value = '16'; T.$('#mkroom').click(); await until(() => T.vis('host'));
    const tc = T.$('#hCode').textContent;
    chk('R33: mở phòng: địa chỉ "/giao-vien/#/phong/' + tc + '"', T.url() === '/giao-vien/#/phong/' + tc, T.url());
    const S1 = await open('P', { tail: tc, wait: 200 }); S1.$('#jName').value = 'Nam'; S1.$('#jGo').click(); await until(() => S1.ev('LV.on'));
    T = await reload(T, { wait: 300 });
    chk('R33: tải lại ở màn chờ: vào thẳng màn điều khiển, mã, đường dẫn, danh sách tên', T.vis('host') && T.$('#hCode').textContent === tc && T.vis('hLobby') && T.$('#hLink').textContent === 'http://localhost/p/' + tc && /Nam/.test(T.$('#hNames').textContent));
    T.$('#hStart').click(); await until(() => T.vis('hQ'), 1000);
    CLK.shift += 3500 + 5000; await sleep(200);
    const st0 = await roomOf(tc);
    T = await reload(T, { wait: 300 });
    const st1 = await roomOf(tc);
    chk('R33: tải lại khi đang làm câu: thấy câu 1, thời gian theo máy chủ, số bạn đã trả lời; phòng không bắt đầu lại', T.vis('hQ') && T.$('#hQno').textContent === 'Câu 1/20' && /^\d+s$/.test(T.$('#hTime').textContent) && +T.$('#hTime').textContent.replace('s', '') <= Math.ceil((st0.qEnd - now()) / 1000) + 1 && /0\/1 bạn đã trả lời/.test(T.$('#hAnswered').textContent) && st1.qi === 0 && st1.state === 'question' && st1.qStart === st0.qStart, [T.$('#hTime').textContent, T.$('#hAnswered').textContent, st1.state]);
    const rv0 = ST.reveals;
    CLK.shift += 30 * 1000; await until(() => T.vis('hAns'), 1500); await sleep(300);
    chk('R33: hết giờ: tự hiện đáp án, chỉ gửi MỘT lệnh', T.vis('hAns') && ST.reveals === rv0 + 1, [ST.reveals - rv0]);
    T = await reload(T, { wait: 300 });
    chk('R33: tải lại ở màn đáp án: đáp án và top 5', T.vis('hAns') && T.vis('hTopCard') && /^Đáp án: /.test(T.$('#hAnsT').textContent) && (await roomOf(tc)).state === 'reveal');
    collect(S1); S1.w.close();
    // R34: Back
    T.w.close(); T = await open('T', { tab, wait: 300 });
    T.$$('[data-host]').find(b => b.dataset.host === tc).click(); await until(() => T.vis('host'));
    chk('R34: bấm Điều khiển: "#/phong/' + tc + '"', T.url() === '/giao-vien/#/phong/' + tc);
    await back(T, 150);
    chk('R34: Back về trang giáo viên, địa chỉ không còn "#/phong/", phòng vẫn trong danh sách', T.vis('teacher') && T.url() === '/giao-vien/' && !!T.$('[data-host="' + tc + '"]') && (await roomOf(tc)).state === 'reveal', [T.shown(), T.url()]);
    await fwd(T, 200);
    chk('R34: Forward vào lại màn điều khiển', T.vis('host') && T.$('#hCode').textContent === tc);
    T.$('#hBack').click(); await sleep(150);
    chk('R34: nút "Về trang giáo viên": về danh sách, không còn hash', T.vis('teacher') && T.url() === '/giao-vien/');
    T = await reload(T, { wait: 300 });
    chk('R34: tải lại khi đang ở trang giáo viên: vẫn ở đó, không tự mở phòng', T.vis('teacher') && !T.vis('host'));
    // R38 giáo viên: danh sách → A → Back → B → Back → Back
    const tc2 = tcB;
    await until(() => !!T.$('[data-host="' + tc2 + '"]') && !!T.$('[data-host="' + tc + '"]'));
    const hl = T.w.history.length;
    T.$('[data-host="' + tc + '"]').click(); await sleep(100); await back(T, 150);
    T.$('[data-host="' + tc2 + '"]').click(); await sleep(100);
    chk('R38: giáo viên: A → Back → B: đang điều khiển B', T.vis('host') && T.$('#hCode').textContent === tc2 && T.url() === '/giao-vien/#/phong/' + tc2);
    await back(T, 150);
    chk('R38: Back từ B về danh sách, lịch sử không phình', T.vis('teacher') && T.url() === '/giao-vien/' && T.w.history.length === hl + 1, [T.w.history.length, hl]);
    // R35: phiên hết hạn
    T.$('[data-host="' + tc + '"]').click(); await until(() => T.vis('host'));
    tab.jar.dead = true;
    T = await reload(T, { wait: 300 });
    chk('R35: phiên hết hạn khi tải lại: màn đăng nhập, địa chỉ vẫn "#/phong/' + tc + '"', T.vis('login') && T.url() === '/giao-vien/#/phong/' + tc, [T.shown(), T.url()]);
    tab.jar.dead = false;
    T.$('#lUser').value = 'co.lan'; T.$('#lPass').value = 'matkhau-123'; T.$('#lGo').click(); await until(() => T.vis('host'), 1500);
    chk('R35: đăng nhập xong vào thẳng màn điều khiển phòng ' + tc, T.vis('host') && T.$('#hCode').textContent === tc);
    tab.jar.dead = true; await until(() => T.vis('login'), 1000);
    chk('R35: phiên hết hạn lúc hỏi máy chủ (401): màn đăng nhập, có dòng "Phiên đăng nhập đã hết hạn", giữ hash', T.vis('login') && /hết hạn/.test(T.$('#lMsg').textContent) && T.url() === '/giao-vien/#/phong/' + tc, [T.shown(), T.$('#lMsg').textContent, T.url()]);
    tab.jar.dead = false;
    T.$('#lUser').value = 'co.lan'; T.$('#lPass').value = 'matkhau-123'; T.$('#lGo').click(); await until(() => T.vis('host'), 1500);
    chk('R35: đăng nhập lại vào thẳng phòng', T.vis('host') && T.$('#hCode').textContent === tc);
    // R36
    await ctl(tc, 'end');
    T = await reload(T, { wait: 300 });
    chk('R36a: tải lại phòng đã kết thúc: về danh sách, bỏ hash, "Phòng ' + tc + ' đã kết thúc."', T.vis('teacher') && T.url() === '/giao-vien/' && T.$('#roomMsg').textContent === 'Phòng ' + tc + ' đã kết thúc.', [T.shown(), T.url(), T.$('#roomMsg').textContent]);
    T.w.history.replaceState(null, '', '/giao-vien/#/phong/0001');
    T = await reload(T, { wait: 300 });
    const c0 = ST.calls.length; await sleep(250);
    chk('R36b: phòng không còn (404): về danh sách, bỏ hash, báo "không còn"', T.vis('teacher') && T.url() === '/giao-vien/' && /Phòng 0001 không còn/.test(T.$('#roomMsg').textContent), [T.shown(), T.$('#roomMsg').textContent]);
    chk('R36b: không lặp hỏi máy chủ về phòng đó', ST.calls.slice(c0).filter(x => /code=0001/.test(x)).length === 0);
    // (c) phòng của giáo viên khác
    let T2 = await open('T', { tab: tab2, tail: '#/phong/' + tc, wait: 400 });
    chk('R36c: phòng của giáo viên khác (403): về danh sách, "Phòng này không phải của bạn."', T2.vis('teacher') && T2.url() === '/giao-vien/' && T2.$('#roomMsg').textContent === 'Phòng này không phải của bạn.', [T2.shown(), T2.url(), T2.$('#roomMsg').textContent]);
    // mã phòng xấu trong hash
    T2.w.history.replaceState(null, '', '/giao-vien/#/phong/12ab<x>');
    T2 = await reload(T2, { wait: 300 });
    chk('R36: hash "#/phong/" không đúng 4 số thì không gọi API, ở danh sách', T2.vis('teacher') && !ST.calls.some(x => /12ab/.test(x)));
    collect(T2); T2.w.close();
    collect(T); T.w.close();
  }

  console.log('== Storage bị chặn, file:// ==');
  { // R39
    let q = await open('O', { block: true });
    startSelf(q, 16, 'Bi');
    chk('R39: storage bị chặn: vẫn vào bài', q.vis('quiz') && q.url() === '/on-tap#/bai/16');
    goTo(q, 3);
    q = await reload(q, { block: true });
    chk('R39: tải lại: về trang đầu, không khung làm dở giả, không lỗi', q.shown().join() === 'home' && !q.vis('resume') && q.url() === '/on-tap' && q.errs.length === 0, [q.shown(), q.errs]);
    startSelf(q, 16, 'Bi'); goTo(q, 2); await back(q);
    chk('R39: Back khi làm bài: về trang đầu, không khung làm dở giả', q.shown().join() === 'home' && !q.vis('resume'));
    startSelf(q, 16, 'Bi'); goTo(q, 19); answer(q, true); q.$('#next').click(); await sleep(100);
    chk('R39: chấm điểm, hiện kết quả', q.vis('result') && /20\/20/.test(q.$('#rOk').textContent));
    q = await reload(q, { block: true });
    chk('R39: tải lại kết quả: về trang đầu', q.shown().join() === 'home');
    const c6 = await mkRoom(17);
    q.w.close(); q = await viaGate(q.tab, c6, { block: true }); await until(() => !q.$('#jGo').disabled);
    q.$('#jName').value = 'Bi'; q.$('#jGo').click(); await until(() => q.ev('LV.on'));
    chk('R39: vào phòng thi bình thường', /Chào Bi/.test(q.$('#jHello').textContent));
    q = await reload(q, { block: true, wait: 300 });
    chk('R39: tải lại trong phòng: màn nhập tên (không khôi phục được), không lỗi', q.vis('jForm') && q.url() === '/p/' + c6 && q.errs.length === 0, [q.shown(), q.errs]);
    collect(q); q.w.close();
  }
  { // R37, R41: file://
    const fileOpen = async (page, hash, store) => {
      const file = path.join(ROOT, page);
      const errs = [];
      const dom = await JSDOM.fromFile(file, { url: 'file://' + file + (hash || ''), runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
        beforeParse(w) { w.PRACTICE_ON = true; w.addEventListener('error', e => errs.push(e.message)); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
          if (store) { Object.defineProperty(w, 'localStorage', { configurable: true, value: mkStore(store.ls) }); Object.defineProperty(w, 'sessionStorage', { configurable: true, value: mkStore(store.ss) }); } } });
      await sleep(500);
      const w = dom.window; return { w, $: s => w.document.querySelector(s), $$: s => [...w.document.querySelectorAll(s)], errs, ev: s => w.eval(s), vis: id => !w.document.querySelector('#' + id).classList.contains('hide') };
    };
    let t = await fileOpen('giao-vien/index.html', '#/phong/1234');
    chk('R37: giáo viên file:// có "#/phong/1234": ngoại tuyến, không lỗi, không mở phòng', t.vis('teacher') && t.vis('offNote') && !t.vis('host') && t.errs.length === 0, t.errs);
    t.w.close();
    const store = { ls: new Map(), ss: new Map() };
    let s = await fileOpen('on-tap/index.html', '', store);
    startSelf(s, 16, 'Lan'); answer(Object.assign(s, { ev: s.ev }), true); s.$('#next').click();
    s.w.history.back(); await sleep(100);
    s.$('#next') && s.$$('#body .opt,#pool .tile').length;
    goTo(s, 19); answer(s, true); s.$('#next').click(); await sleep(100);
    s.$('#home2').click(); await sleep(50);
    chk('R41: học sinh file://: làm bài, Back, kết quả, về trang đầu không lỗi', s.vis('home') && s.errs.length === 0, s.errs);
    s.w.close();
    s = await fileOpen('on-tap/index.html', '#/ket-qua', store);
    chk('R41: file:// mở "#/ket-qua": không lỗi', s.errs.length === 0 && (s.vis('home') || s.vis('result')), s.errs);
    s.w.close();
    for (const tail of ['?room=1234', '#1234']) {   // T35: phòng mở từ file, không có máy chủ
      s = await fileOpen('p/index.html', tail);
      chk('T35: file:// p/index.html' + tail + ': "Phòng 1234", báo không kết nối được máy chủ, không lỗi', s.$('#jCode').textContent === '1234' && /Không kết nối được máy chủ/.test(s.$('#jMsg').textContent) && s.errs.length === 0, [s.$('#jMsg').textContent, s.errs]);
      s.w.close();
    }
    s = await fileOpen('index.html', '');
    const goneF = []; s.w.GO_PAGE = (u, r) => goneF.push(u);
    s.$('#code').value = '1234'; s.$('#codeGo').click();
    chk('T35: cổng file://: gõ mã → mở p/index.html?room=1234, không lỗi', goneF.length === 1 && /\/p\/index\.html\?room=1234$/.test(goneF[0]) && s.errs.length === 0, [goneF, s.errs]);
    s.w.close();
  }

  const allErrs = errsAll.filter((x, i, a) => a.indexOf(x) === i);
  chk('không lỗi script trong mọi lần mở trang', allErrs.length === 0, allErrs);
  console.log(failed ? `\n${failed} bài test KHÔNG đạt` : '\nTải lại trang: tất cả bài test đạt');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
