'use strict';
/* Ba cửa (cổng "/", phòng "/p/1234", ôn tập "/on-tap"): kiểm theo bảng tiêu chí T1–T39 của bước tách 3 cửa.
   Dùng cùng khung chạy trang với tests/reload.test.js (jsdom ở http://localhost/, history thật, goPage() ghi vào p.gone,
   Redis giả, đồng hồ CLK.shift). Thêm: ST.raw (đường dẫn thật của mọi fetch, đã tính tương đối theo trang),
   ST.failRoom (n lần GET /api/room tiếp theo lỗi mạng), ST.practice500 (GET /api/practice trả 500), o.before(w) chạy trước script trang. */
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
for (const n of ['leaderboard', 'room', 'practice', 'admin', 'lessons']) H[n] = require('../api/' + n).makeHandler(() => redis, now);
const ST = { lbPost: 0, answers: 0, joins: 0, reveals: 0, practiceDelay: 0, calls: [], raw: [], failRoom: 0, practice500: 0 };
const fetchFor = jar => (url, o = {}) => new Promise((resolve, reject) => {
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
  if (name === 'room' && method === 'GET' && ST.failRoom > 0) { ST.failRoom--; return reject(new TypeError('Failed to fetch')); }
  if (name === 'practice' && ST.practice500) return resolve({ ok: false, status: 500, json: async () => ({ ok: false, error: 'server' }) });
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
      w.fetch = (u, opt) => { try { ST.raw.push(new URL(String(u), w.location.href).pathname); } catch (e) {} return fetchFor(tab.jar)(u, opt); };
      if (o.before) o.before(w);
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
const LIVE = (code, extra) => JSON.stringify(Object.assign({ code, name: 'Lan', pid: 'pLan12345678', v: 1, at: now() }, extra || {}));
const typeIn = (g, v) => { g.$('#code').value = v; g.$('#code').dispatchEvent(new g.w.Event('input', { bubbles: true })); };
const noOverflowNames = n => Array.from({ length: n }, (_, i) => 'Hocsinhtenrataidai' + String(i).padStart(2, '0'));

(async () => {
  const errsAll = [];
  const collect = p => { errsAll.push(...p.errs.map(e => p.page + ': ' + e)); };
  const TJ = {};
  let r = await api(TJ, 'admin', 'POST', { action: 'setup', token: process.env.ADMIN_TOKEN, username: 'co.lan', password: 'matkhau-123' });
  chk('chuẩn bị: tài khoản giáo viên', r.status === 200, r);
  await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 16, open: true });
  await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: false });
  let LIMS = {}, TIPS = {}, QS16 = [];
  { const q = await open('O', { wait: 50 }); for (const L of [16, 17]) { LIMS[L] = q.ev('LESSONS[' + L + '].qs.map(q=>q.lim||LIM[q.t])'); TIPS[L] = q.ev('LESSONS[' + L + '].tips||null'); }
    QS16 = q.ev('LESSONS[16].qs.map(x=>x.q)'); LESSONS_CACHE[16] = q.ev('LESSONS[16].qs.map(q=>({t:q.t}))'); q.w.close(); }
  const mkRoom = async L => (await api(TJ, 'admin', 'POST', { action: 'createRoom', lesson: L, limits: LIMS[L] })).body.code;
  const ctl = async (code, action) => { const g = await api(TJ, 'admin', 'GET', null, { a: 'room', code }); return api(TJ, 'admin', 'POST', { action, code, qi: g.body.room.qi }); };
  const hostPlayers = async code => (await api(TJ, 'admin', 'GET', null, { a: 'room', code })).body.room.players.map(x => x.name);
  async function joinP(code, name, o = {}) {
    const q = await open('P', Object.assign({ tail: code, wait: 250 }, o));
    q.$('#jName').value = name; q.$('#jGo').click();
    await until(() => /^Chào /.test(q.$('#jHello').textContent), 2000);
    return q;
  }
  const chips = q => q.$$('#jChips .chip').map(c => c.firstChild.textContent);

  console.log('== Cổng "/" ==');
  { // T1
    const g = await open('G');
    const cards = g.$$('.gate-card');
    chk('T1: đúng 2 thẻ lớn "Vào lớp" (ô mã + nút "Vào") và "Ôn tập ở nhà"', cards.length === 2 && /Vào lớp/.test(cards[0].textContent) && !!cards[0].querySelector('#code') && g.$('#codeGo').textContent.trim() === 'Vào' && /Ôn tập ở nhà/.test(cards[1].textContent), cards.map(c => c.textContent.trim().slice(0, 40)));
    chk('T1: không ô tên, không danh sách bài, không "Quay lại phòng", không dòng làm dở', !g.$('#name') && !g.$('[data-l]') && !g.vis('back2room') && !g.vis('draftNote'));
    chk('T1: trang đầu không có lối vào phần giáo viên', !g.$('#gvLink') && !g.d.querySelector('a[href*="giao-vien"]'));
    chk('T1: không có tên trường', !/trường|THPT|THCS|Đại học/i.test(g.d.body.textContent + g.d.title), g.d.title);
    chk('T1: địa chỉ vẫn "/", history.state {s:"gate"}, không chuyển trang, không lỗi', g.url() === '/' && g.ev('history.state.s') === 'gate' && g.gone.length === 0 && g.errs.length === 0, [g.url(), g.errs]);
    chk('T1/T38: cổng không nạp dữ liệu bài, quiz.js, live.js, leaderboard.js', g.ev('typeof LESSONS') === 'undefined' && g.ev('typeof startQuiz') === 'undefined' && g.ev('typeof liveOpen') === 'undefined' && g.ev('typeof drawBoard') === 'undefined');
    collect(g); g.w.close();
  }
  { // T2
    const g = await open('G'), i = g.$('#code');
    chk('T2: inputmode="numeric", pattern="[0-9]*", autocomplete="off", maxlength=4', i.getAttribute('inputmode') === 'numeric' && i.getAttribute('pattern') === '[0-9]*' && i.getAttribute('autocomplete') === 'off' && i.maxLength === 4);
    const seq = []; for (const v of ['a', '1', '12', '12 ', '12 3']) { typeIn(g, v); seq.push(i.value); }
    chk('T2: gõ a,1,2,␠,3: ký tự không phải số bị loại ngay, chưa chuyển trang', seq.join(',') === ',1,12,12,123' && g.gone.length === 0, seq);
    i.value = '';
    const ev = new g.w.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', { value: { getData: () => '12ab34567' } });
    i.dispatchEvent(ev);
    chk('T2: dán "12ab34567": giữ "1234", sang /p/1234 (một lần, không replace)', i.value === '1234' && g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/1234' && !g.gone[0].r, [i.value, g.gone]);
    collect(g); g.w.close();
    const g2 = await open('G');
    typeIn(g2, '12ab34567');
    chk('T2: dán không qua clipboardData (giá trị dài lẫn chữ): vẫn "1234" và chuyển', g2.$('#code').value === '1234' && g2.gone.length === 1, g2.gone);
    collect(g2); g2.w.close();
    const g3 = await open('G'); typeIn(g3, '１２３４');
    chk('T2: số toàn chiều rộng "１２３４" → "1234", chuyển', g3.$('#code').value === '1234' && g3.gone.length === 1 && g3.gone[0].u === 'http://localhost/p/1234');
    collect(g3); g3.w.close();
  }
  { // T3
    const tab = newTab(), g = await open('G', { tab });
    for (const v of ['1', '12', '123']) typeIn(g, v);
    chk('T3: 3 số chưa chuyển', g.gone.length === 0);
    typeIn(g, '1234');
    const once = g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/1234' && !g.gone[0].r;
    typeIn(g, '1234'); g.$('#codeGo').click(); g.$('#code').dispatchEvent(new g.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    chk('T3: đủ 4 số: sang /p/1234 thêm mục lịch sử (assign), không chuyển hai lần dù gõ/bấm thêm', once && g.gone.length === 1, g.gone);
    chk('T3: cổng đặt quiz_from_v1 cho trang phòng (Rời phòng lùi về cổng)', !!ssJ(g, 'quiz_from_v1'));
    collect(g); g.w.close();
    const g2 = await open('G'); g2.$('#code').value = '1234'; g2.$('#codeGo').click();
    chk('T3: nút "Vào" với 4 số: giống hệt', g2.gone.length === 1 && g2.gone[0].u === 'http://localhost/p/1234' && !g2.gone[0].r);
    collect(g2); g2.w.close();
    const g3 = await open('G'); g3.$('#code').value = '1234'; g3.$('#code').dispatchEvent(new g3.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    chk('T3: Enter trong ô: giống hệt', g3.gone.length === 1 && g3.gone[0].u === 'http://localhost/p/1234' && !g3.gone[0].r);
    collect(g3); g3.w.close();
  }
  { // T4
    const g = await open('G');
    typeIn(g, '12'); g.$('#codeGo').click();
    const m1 = g.$('#codeMsg').textContent, f1 = g.d.activeElement === g.$('#code');
    typeIn(g, ''); g.$('#code').blur(); g.$('#codeGo').click();
    chk('T4: "12" + Vào: ở lại, địa chỉ không đổi, "Mã phòng gồm 4 chữ số.", ô được focus', m1 === 'Mã phòng gồm 4 chữ số.' && f1 && g.url() === '/' && g.gone.length === 0, [m1, f1]);
    chk('T4: ô trống + Vào: cùng thông báo, ô được focus', g.$('#codeMsg').textContent === 'Mã phòng gồm 4 chữ số.' && g.d.activeElement === g.$('#code') && g.gone.length === 0);
    chk('T4: dòng báo có aria-live và nối với ô (aria-describedby)', g.$('#codeMsg').getAttribute('aria-live') === 'polite' && g.$('#code').getAttribute('aria-describedby') === 'codeMsg');
    typeIn(g, '5');
    chk('T4: gõ tiếp thì dòng báo biến mất', g.$('#codeMsg').textContent === '');
    collect(g); g.w.close();
  }
  { // T5: trang cổng trả lại từ bfcache với ô còn "1234"
    const g = await open('G'); typeIn(g, '1234');
    const n0 = g.gone.length;
    const ps = new g.w.Event('pageshow'); Object.defineProperty(ps, 'persisted', { value: true }); g.w.dispatchEvent(ps);
    await sleep(30);
    chk('T5: pageshow (persisted) với ô "1234": đứng yên ở cổng, không tự chuyển lại', g.gone.length === n0 && n0 === 1 && g.url() === '/', g.gone);
    typeIn(g, '123'); typeIn(g, '1235');
    chk('T5: sửa mã sau khi Back: chuyển sang phòng mới (đúng 1 lần)', g.gone.length === 2 && g.gone[1].u === 'http://localhost/p/1235');
    chk('T5: cổng chỉ có 1 mục lịch sử (replaceState, không thêm mục thừa)', g.w.__hist.list.length === 1);
    collect(g); g.w.close();
  }
  { // T6
    const cases = [['bình thường', LIVE('1234'), true], ['left', LIVE('1234', { left: true }), false], ['ended', LIVE('1234', { ended: true }), false],
      ['cũ hơn 3 giờ', LIVE('1234', { at: now() - 3 * 3600 * 1000 - 5000 }), false], ['JSON hỏng', '{hỏng', false], ['mã không phải 4 số', LIVE('12a4'), false], ['thiếu pid', JSON.stringify({ code: '1234', name: 'Lan', v: 1, at: now() }), false]];
    for (const [nm, v, show] of cases) {
      const tab = newTab(); tab.ls.set('quiz_live_v1', v);
      const g = await open('G', { tab });
      const ok = show ? g.vis('back2room') && g.$('#back2room').textContent === 'Quay lại phòng 1234' : !g.vis('back2room');
      chk('T6: LIVE_KEY ' + nm + ': ' + (show ? 'có' : 'không') + ' nút "Quay lại phòng", không lỗi', ok && g.errs.length === 0, [g.$('#back2room').textContent, g.errs]);
      if (show) {
        g.$('#back2room').click();
        chk('T6: bấm "Quay lại phòng 1234" → /p/1234 (thêm mục)', g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/1234' && !g.gone[0].r, g.gone);
      }
      collect(g); g.w.close();
    }
    const gb = await open('G', { block: true });
    chk('T6: localStorage bị chặn: không nút, không lỗi', !gb.vis('back2room') && gb.errs.length === 0, gb.errs);
    collect(gb); gb.w.close();
    // Quay lại phòng thật: tự vào lại với tên Lan (không hỏi tên)
    const code = await mkRoom(16), tab = newTab();
    let q = await joinP(code, 'Lan', { tab });
    collect(q); q.w.close();   // về cổng bằng thanh địa chỉ
    const g = await open('G', { tab });
    chk('T6: vào phòng thật rồi mở "/": có "Quay lại phòng ' + code + '"', g.vis('back2room') && g.$('#back2room').textContent === 'Quay lại phòng ' + code);
    g.$('#back2room').click(); collect(g); g.w.close();
    const j0 = ST.joins;
    q = await open('P', { tab, tail: code, wait: 300 });
    await until(() => /Chào Lan/.test(q.$('#jHello').textContent));
    chk('T6: trang phòng tự vào lại với tên Lan, không hiện ô tên', /Chào Lan!/.test(q.$('#jHello').textContent) && !q.vis('jForm') && ST.joins === j0 + 1 && q.ev('LV.on') === true, [q.$('#jHello').textContent]);
    chk('T6: vẫn chỉ 1 người trong phòng', (await hostPlayers(code)).join() === 'Lan');
    collect(q); q.w.close();
    await ctl(code, 'closeRoom');   // bài 16 hết "đang thi trên lớp"
  }
  { // T7, T8
    const tab = newTab();
    let o = await open('O', { tab });
    startSelf(o, 16, 'Lan'); goTo(o, 6);
    chk('T7: chuẩn bị: đang ở câu 7/20', o.$('#qno').textContent === 'Câu 7/20');
    chk('T7: link "← Trang đầu" trên /on-tap trỏ về cổng "/"', o.$('[data-gate]').href === 'http://localhost/');
    collect(o); o.w.close();
    let g = await open('G', { tab });
    chk('T7: cùng tab: thẻ "Ôn tập ở nhà" ghi "Đang làm dở bài 16, câu 7/20"', g.vis('draftNote') && g.$('#draftNote').textContent === 'Đang làm dở bài 16, câu 7/20' && g.$('#toPractice').contains(g.$('#draftNote')), g.$('#draftNote').textContent);
    chk('T8: thẻ "Ôn tập ở nhà" là link tới /on-tap', g.$('#toPractice').tagName === 'A' && g.$('#toPractice').href === 'http://localhost/on-tap');
    collect(g); g.w.close();
    o = await open('O', { tab });
    chk('T7: bấm thẻ → /on-tap thấy nút "Làm tiếp câu 7/20"', o.vis('resume') && o.$('#resumeGo').textContent === 'Làm tiếp câu 7/20');
    collect(o); o.w.close();
    const t2 = { ls: tab.ls, ss: new Map(), jar: {} };
    g = await open('G', { tab: t2 });
    chk('T7: tab mới: không có dòng làm dở', !g.vis('draftNote'));
    collect(g); g.w.close();
    CLK.shift += 3 * 3600 * 1000 + 60000;
    g = await open('G', { tab });
    chk('T7: bản lưu quá 3 giờ: không có dòng làm dở', !g.vis('draftNote'));
    collect(g); g.w.close();
    CLK.shift = 0; tab.ss.set('quiz_self_v1', '{hỏng');
    g = await open('G', { tab });
    chk('T7: bản lưu hỏng: không có dòng, không lỗi', !g.vis('draftNote') && g.errs.length === 0);
    collect(g); g.w.close();
  }

  console.log('== Phòng "/p/CODE" ==');
  await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: false });
  { // T9
    const code = await mkRoom(17), tab = newTab(); tab.ls.set('quiz_name_v1', '"Lan"');
    ST.raw.length = 0;
    const q = await open('P', { tab, tail: code, wait: 300 });
    chk('T9: mở thẳng /p/' + code + ': "Phòng ' + code + '", "Bài 17 · 把字句", tên điền sẵn "Lan", nút "Vào phòng"', q.$('h1').textContent === 'Phòng ' + code && q.$('#jLesson').textContent === 'Bài 17 · 把字句' && q.$('#jName').value === 'Lan' && q.$('#jGo').textContent === 'Vào phòng' && !q.$('#jGo').disabled && q.vis('jForm'), [q.$('h1').textContent, q.$('#jLesson').textContent, q.$('#jName').value]);
    chk('T9: không có ô mã phòng, không tự vào (chưa có bản lưu phòng)', !q.$('#code') && q.ev('LV.on') === false);
    chk('T9: API gọi /api/room (không phải /p/api/room)', ST.raw.includes('/api/room') && !ST.raw.some(x => /^\/p\//.test(x)), ST.raw);
    chk('T9: địa chỉ giữ "/p/' + code + '", history.state {s:"join"} không có gate (mở thẳng)', q.url() === '/p/' + code && q.ev('hstate().s') === 'join' && !q.ev('hstate().gate'));
    const srcs = q.$$('script[src]').map(s => new URL(s.getAttribute('src'), 'http://localhost/p/' + code).pathname), css = q.$$('link[rel=stylesheet]').map(s => new URL(s.getAttribute('href'), 'http://localhost/p/' + code).pathname);
    chk('T9/T28: script/css của /p/CODE tính ra /js/... và /css/style.css (file có thật)', srcs.every(s => /^\/js\//.test(s) && fs.existsSync(path.join(ROOT, s))) && css.join() === '/css/style.css', [srcs, css]);
    const srcs2 = q.$$('script[src]').map(s => new URL(s.getAttribute('src'), 'http://localhost/p/' + code + '/').pathname);
    chk('T9 (rủi ro): ở /p/CODE/ (có "/" cuối) đường dẫn tương đối hỏng → phải có redirect trong vercel.json + script đầu trang', srcs2.every(s => /^\/p\/js\//.test(s)) && fs.readFileSync(path.join(ROOT, 'p/index.html'), 'utf8').includes('\\/p\\/[^/]+\\/$') && JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).redirects.some(x => x.source === '/p/:code/'));
    collect(q); q.w.close();
    await ctl(code, 'closeRoom');
  }
  { // T10
    let q = await open('P', { tail: '9999', wait: 300 });
    chk('T10: /p/9999: "Không tìm thấy phòng 9999", ẩn ô tên, nút "Về trang đầu"', q.$('#jHello').textContent === 'Không tìm thấy phòng 9999' && !q.vis('jForm') && q.$('#jHome').textContent === 'Về trang đầu');
    q.$('#jHome').click(); await sleep(30);
    chk('T10: "Về trang đầu" → cổng "/" (replace)', toGate(q, 'replace'), q.gone);
    collect(q); q.w.close();
    let code = await mkRoom(17); await ctl(code, 'closeRoom');
    q = await open('P', { tail: code, wait: 300 });
    chk('T10: phòng đóng khi chưa bắt đầu: "Giáo viên đã đóng phòng", ẩn ô tên, "Về trang đầu"', q.$('#jHello').textContent === 'Giáo viên đã đóng phòng' && !q.vis('jForm') && q.$('#jHome').textContent === 'Về trang đầu', q.$('#jHello').textContent);
    collect(q); q.w.close();
    code = await mkRoom(17); await ctl(code, 'start'); await ctl(code, 'end');
    q = await open('P', { tail: code, wait: 300 });
    chk('T10: phòng đã chơi và kết thúc, máy này không có bản lưu: "Phòng ' + code + ' đã kết thúc", ẩn ô tên', q.$('#jHello').textContent === 'Phòng ' + code + ' đã kết thúc' && !q.vis('jForm') && q.$('#jHome').textContent === 'Về trang đầu', q.$('#jHello').textContent);
    collect(q); q.w.close();
    for (const tail of ['', '12345', 'abcd']) {
      const roomCalls = () => ST.calls.filter(c => !/api\/lessons/.test(c)).length, n0 = roomCalls();
      q = await open('P', { tail, wait: 150 });
      chk('T10: "/p/' + tail + '": "Mã phòng gồm 4 chữ số." + nút về cổng, không gọi API, không chuyển trang', /Mã phòng gồm 4 chữ số/.test(q.$('#jStatus').textContent) && !q.vis('jForm') && roomCalls() === n0 && q.gone.length === 0, [q.$('#jStatus').textContent, q.gone]);
      collect(q); q.w.close();
    }
  }
  { // T11, T12, T13, T14
    const code = await mkRoom(17);
    const wl = { req: 0, rel: 0 };
    const stubWake = w => { Object.defineProperty(w.navigator, 'wakeLock', { configurable: true, value: { request: t => { wl.req++; wl.type = t; return Promise.resolve({ release() { wl.rel++; return Promise.resolve(); }, addEventListener() {} }); } } }); };
    const tabA = newTab();
    const A = await joinP(code, 'Lan', { tab: tabA, before: w => { w.WARM_MS = 120; stubWake(w); } });
    await sleep(50);
    chk('T14: vào phòng: gọi wakeLock.request("screen")', wl.req === 1 && wl.type === 'screen', wl);
    const B = await joinP(code, 'Minh', { before: w => { delete w.navigator.wakeLock; Object.defineProperty(w.navigator, 'wakeLock', { configurable: true, value: undefined }); } });
    const C = await joinP(code, 'Hoa', { before: w => { Object.defineProperty(w.navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) } }); } });
    await sleep(100);
    chk('T14: wakeLock không có / bị từ chối: không lỗi, không thông báo', B.errs.length === 0 && C.errs.length === 0 && B.ev('LV.on') && C.ev('LV.on') && !/khoá màn hình|wake/i.test(B.$('#join').textContent + C.$('#join').textContent), [B.errs, C.errs]);
    await until(() => chips(A).length === 3, 1500);
    chk('T11: màn của Lan: lời chào, chip "Lan","Minh","Hoa" theo thứ tự vào', /Chào Lan!/.test(A.$('#jHello').textContent) && chips(A).join() === 'Lan,Minh,Hoa', chips(A));
    const me = A.$$('#jChips .chip.me');
    chk('T11: chỉ chip "Lan" tô nổi (lớp .me, kèm "(bạn)")', me.length === 1 && me[0].firstChild.textContent === 'Lan' && /\(bạn\)/.test(me[0].textContent));
    chk('T11: dòng "3 bạn đã vào phòng"', A.$('#jCount').textContent === '3 bạn đã vào phòng', A.$('#jCount').textContent);
    chk('T11: màn của Minh tô chip Minh', B.$$('#jChips .chip.me').map(c => c.firstChild.textContent).join() === 'Minh');
    const X = await joinP(code, '<img src=x onerror=alert(1)>');
    await until(() => chips(A).length === 4, 1500);
    chk('T11: tự cập nhật khi có người mới; tên "<img…>" đã lọc (bỏ <>, cắt 20 ký tự), hiện dạng chữ, không tạo thẻ img', chips(A).length === 4 && !A.$('#jChips img') && chips(A)[3] === 'img src=x onerror=al' && A.$('#jCount').textContent === '4 bạn đã vào phòng', chips(A));
    collect(X); X.w.close();
    await redis.hdel('room:' + code + ':p', 'img src=x onerror=al');
    await until(() => chips(A).length === 3, 1500);
    // T12
    chk('T12: khung "Khởi động" có mẩu kiến thức từ LESSONS[17].tips', A.vis('jWarm') && /Khởi động/.test(A.$('#jWarm').textContent) && Array.isArray(TIPS[17]) && TIPS[17].includes(A.$('#jTip').textContent), A.$('#jTip').textContent);
    const seen = []; for (let k = 0; k < 6; k++) { seen.push(A.$('#jTip').textContent); await sleep(125); }
    chk('T12: đổi mẩu theo chu kỳ (WARM_MS), không lặp ngay mẩu vừa hiện', new Set(seen).size >= 3 && seen.every((x, k) => k === 0 || x !== seen[k - 1] || TIPS[17].length < 2), seen);
    chk('T12: mặc định đổi mỗi 6 giây', /WARM_MS\|\|6000/.test(fs.readFileSync(path.join(ROOT, 'js/live.js'), 'utf8')));
    chk('T12: tips không chứa nguyên văn đáp án đúng của câu nào', (() => { const qs = A.ev('LESSONS[17].qs.map(q=>q.t==="mc"?q.o[q.a]:q.w.join(""))'); return TIPS[17].every(t => !qs.some(a => a.length >= 6 && t.includes(a))); })());
    chk('T12: prefers-reduced-motion tắt hiệu ứng đổi chữ', /prefers-reduced-motion:reduce\)\{\*[^}]*animation:none!important/.test(fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8')));
    // T13
    const pidA = lsJ(A, 'quiz_live_v1').pid;
    A.$('#jRenB').click();
    chk('T13: bấm "Đổi tên": ô tên mới điền sẵn tên hiện tại, focus', A.vis('jRen') && A.$('#jNew').value === 'Lan' && A.d.activeElement === A.$('#jNew'));
    A.$('#jNew').value = 'Lan 12A'; A.$('#jRenGo').click();
    await until(() => /Lan 12A/.test(A.$('#jHello').textContent), 1500); await sleep(100);
    chk('T13: đổi thành công: lời chào và chip đổi sang "Lan 12A", chip "Lan" biến mất, vẫn 3 người', A.$('#jHello').textContent === 'Chào Lan 12A!' && chips(A).join() === 'Lan 12A,Minh,Hoa' && A.$('#jCount').textContent === '3 bạn đã vào phòng' && !A.vis('jRen'), [A.$('#jHello').textContent, chips(A)]);
    chk('T13: LIVE_KEY.name = "Lan 12A", cùng pid; quiz_name_v1 = "Lan 12A"', lsJ(A, 'quiz_live_v1').name === 'Lan 12A' && lsJ(A, 'quiz_live_v1').pid === pidA && lsJ(A, 'quiz_name_v1') === 'Lan 12A');
    await until(() => chips(B).includes('Lan 12A'), 1500);
    chk('T13: máy khác và giáo viên thấy tên mới, không còn "Lan"', chips(B).join() === 'Lan 12A,Minh,Hoa' && (await hostPlayers(code)).sort().join() === 'Hoa,Lan 12A,Minh', chips(B));
    A.$('#jRenB').click(); A.$('#jNew').value = 'minh'; A.$('#jRenGo').click(); await sleep(120);
    chk('T13: đổi trùng "minh": báo "Tên này đã có bạn khác dùng…", giữ tên cũ', /^Tên này đã có bạn khác dùng/.test(A.$('#jRenMsg').textContent) && A.ev('LV.name') === 'Lan 12A' && lsJ(A, 'quiz_live_v1').name === 'Lan 12A', A.$('#jRenMsg').textContent);
    const nRen = ST.calls.filter(x => / rename$/.test(x)).length;
    A.$('#jNew').value = '<>'; A.$('#jRenGo').click(); await sleep(60);
    const m1 = A.$('#jRenMsg').textContent;
    A.$('#jNew').value = '   '; A.$('#jRenGo').click(); await sleep(60);
    chk('T13: tên rỗng/chỉ "<>": báo "Nhập tên mới.", không gửi', m1 === 'Nhập tên mới.' && A.$('#jRenMsg').textContent === 'Nhập tên mới.' && ST.calls.filter(x => / rename$/.test(x)).length === nRen, [m1, A.$('#jRenMsg').textContent]);
    A.$('#jNew').dispatchEvent(new A.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    chk('T13: Esc đóng ô đổi tên, hiện lại nút "Đổi tên"', !A.vis('jRen') && A.vis('jRenB'));
    A.$('#jRenB').click(); A.$('#jNew').value = 'LAN 12A'; A.$('#jRenGo').click();
    await until(() => A.$('#jHello').textContent === 'Chào LAN 12A!', 1500);
    chk('T13: chỉ đổi hoa thường: được', A.$('#jHello').textContent === 'Chào LAN 12A!' && lsJ(A, 'quiz_live_v1').name === 'LAN 12A' && (await hostPlayers(code)).length === 3);
    const j0 = ST.joins;
    let A2 = await reload(A, { before: w => { w.WARM_MS = 120; stubWake(w); } });
    await until(() => /Chào/.test(A2.$('#jHello').textContent), 1500);
    chk('T13: tải lại: tự vào lại với tên mới, cùng pid, không lỗi trùng tên, không thành 2 người', A2.$('#jHello').textContent === 'Chào LAN 12A!' && !A2.vis('jForm') && ST.joins === j0 + 1 && lsJ(A2, 'quiz_live_v1').pid === pidA && (await hostPlayers(code)).length === 3, [A2.$('#jHello').textContent, A2.$('#jMsg').textContent]);
    chk('T13: nút "Đổi tên" hiện ở phòng chờ', A2.vis('jLobby') && A2.vis('jRenB'));
    // T14: ẩn/hiện tab
    const rq = wl.req;
    Object.defineProperty(A2.d, 'hidden', { configurable: true, get: () => true }); A2.d.dispatchEvent(new A2.w.Event('visibilitychange'));
    Object.defineProperty(A2.d, 'hidden', { configurable: true, get: () => false }); A2.d.dispatchEvent(new A2.w.Event('visibilitychange'));
    await sleep(30);
    chk('T14: tab hiện lại: xin lại wake lock', wl.req === rq + 1, wl);
    // T12/T13: giáo viên bắt đầu → khung khởi động và nút đổi tên ẩn, interval dừng
    await ctl(code, 'start');
    await until(() => A2.$('#jHello').textContent.startsWith('Câu 1/'), 1500);
    chk('T12: sang câu 1: khung "Khởi động" ẩn, bộ xoay dừng (LV.warm null)', !A2.vis('jWarm') && A2.ev('LV.warm') === null);
    chk('T13: đã bắt đầu: nút "Đổi tên" ẩn (khung phòng chờ chứa nút bị ẩn)', !A2.vis('jLobby') && A2.$('#jLobby').contains(A2.$('#jRenB')));
    const tipNow = A2.$('#jTip').textContent; await sleep(300);
    chk('T12: không còn đổi chữ sau khi bắt đầu', A2.$('#jTip').textContent === tipNow);
    // T16: đếm ngược (A2 có vibrate ghi lại, B không có, C ném lỗi) — trang đã mở; gán ngay
    collect(B); collect(C); collect(A2);
    A2.w.close(); B.w.close(); C.w.close();
    await ctl(code, 'closeRoom');
  }
  { // T16 đếm ngược + T14 release khi kết thúc
    const code = await mkRoom(17), vib = [], wl = { req: 0, rel: 0 };
    const A = await joinP(code, 'Lan', { before: w => {
      Object.defineProperty(w.navigator, 'vibrate', { configurable: true, value: ms => { vib.push(ms); return true; } });
      Object.defineProperty(w.navigator, 'wakeLock', { configurable: true, value: { request: () => { wl.req++; return Promise.resolve({ release() { wl.rel++; }, addEventListener() {} }); } } });
    } });
    const B = await joinP(code, 'Minh', { before: w => { Object.defineProperty(w.navigator, 'vibrate', { configurable: true, value: undefined }); } });
    const C = await joinP(code, 'Hoa', { before: w => { Object.defineProperty(w.navigator, 'vibrate', { configurable: true, value: () => { throw new Error('nope'); } }); } });
    await ctl(code, 'start');
    const nums = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 3600 && !A.vis('quiz')) { const t = A.$('#jBig').textContent; if (t && nums[nums.length - 1] !== t) nums.push(t); await sleep(30); }
    chk('T16: đếm ngược 3 → 2 → 1 rồi vào câu 1', nums.join(',') === '3,2,1' && A.vis('quiz') && A.$('#qno').textContent === 'Câu 1/20', [nums, A.shown()]);
    chk('T16: số đếm có lớp chữ rất to (.count.cd)', A.$('#jBig').classList.contains('count') && /\.count\.cd\{font-size:clamp\(9\d|1\d\dpx/.test(fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8')));
    chk('T16: mỗi số rung nhẹ một lần (vibrate ngắn)', vib.length === 3 && vib.every(x => x > 0 && x <= 100), vib);
    await until(() => B.vis('quiz') && C.vis('quiz'), 1000);
    chk('T16: không có vibrate / vibrate ném lỗi: vẫn vào câu 1, không lỗi', B.vis('quiz') && C.vis('quiz') && B.errs.length === 0 && C.errs.length === 0, [B.errs, C.errs]);
    chk('T14: trong phòng đã giữ màn hình sáng', wl.req >= 1 && wl.rel === 0);
    // T15 mất kết nối giữa câu
    ST.failRoom = 1; await sleep(200);
    chk('T15: một lần lỗi lẻ: không hiện "Mất kết nối"', !A.vis('jConn') || ST.failRoom > 0);
    ST.failRoom = 0; await sleep(100);
    chk('T15: (sau lỗi lẻ) dòng mất kết nối vẫn ẩn', !A.vis('jConn'));
    ST.failRoom = 12; await until(() => A.vis('jConn'), 1500);
    const conn = A.$('#jConn');
    chk('T15: lỗi liên tiếp: hiện "Mất kết nối, đang thử lại…" (aria-live), màn câu hỏi giữ nguyên', A.vis('jConn') && conn.textContent === 'Mất kết nối, đang thử lại…' && conn.getAttribute('aria-live') === 'polite' && A.vis('quiz') && A.$('#qno').textContent === 'Câu 1/20');
    await ctl(code, 'reveal');
    await until(() => ST.failRoom === 0, 2000);
    await until(() => !A.vis('jConn'), 1500); await sleep(150);
    chk('T15: kết nối lại: dòng biến mất, nhảy đúng trạng thái (xem đáp án câu 1)', !A.vis('jConn') && A.vis('fb') && /Chờ giáo viên chuyển câu/.test(A.$('#fbR').textContent), [A.$('#fbT').textContent, A.$('#fbR').textContent]);
    // T17 trường hợp B (bài 17 khoá) với C; trường hợp A với A
    await ctl(code, 'end');
    await until(() => A.vis('result') && B.vis('result') && C.vis('result'), 2000);
    await sleep(50);
    chk('T14: phòng kết thúc: nhả wake lock', wl.rel >= 1, wl);
    chk('T17: màn kết quả phòng có điểm, hạng, bảng + nút "Ôn lại bài này ở nhà"', A.vis('result') && A.$('#rScore').textContent !== '' && /^#\d/.test(A.$('#rRank').textContent) && !!A.$('#rBoard table') && A.vis('rPractice') && A.$('#rPractice').textContent === 'Ôn lại bài này ở nhà');
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: true });
    A.$('#rPractice').click(); await until(() => A.gone.length > 0, 1000);
    chk('T17A: bài 17 đang mở: sang /on-tap#/bai/17, quên LIVE_KEY, đặt quiz_start_v1', A.gone.length === 1 && A.gone[0].u === 'http://localhost/on-tap#/bai/17' && !A.tab.ls.has('quiz_live_v1') && ssJ(A, 'quiz_start_v1') && ssJ(A, 'quiz_start_v1').lesson === 17, A.gone);
    const g = await open('G', { tab: A.tab });
    chk('T17: cổng không còn "Quay lại phòng"', !g.vis('back2room'));
    collect(g); g.w.close();
    let o = await open('O', { tab: A.tab, tail: '#/bai/17', wait: 300 });
    chk('T17A: /on-tap#/bai/17: bài mới câu 1/20, tên điền sẵn "Lan"', o.vis('quiz') && o.$('#qno').textContent === 'Câu 1/20' && o.ev('S.lesson') === 17 && o.ev('S.name') === 'Lan' && o.ev('S.mode') === 'full');
    collect(o); o.w.close();
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: false });
    C.$('#rPractice').click(); await until(() => C.gone.length > 0, 1000);
    chk('T17B: bài 17 khoá: sang /on-tap (danh sách), không quiz_start_v1', C.gone.length === 1 && C.gone[0].u === 'http://localhost/on-tap' && !C.tab.ss.has('quiz_start_v1') && !C.tab.ls.has('quiz_live_v1'), C.gone);
    o = await open('O', { tab: C.tab, wait: 300 });
    chk('T17B: thẻ bài 17 ghi "Chờ cô mở"', o.vis('home') && o.$('[data-card="17"] .lk').textContent === 'Chờ cô mở', o.$('[data-card="17"] .lk').textContent);
    chk('T20: tên điền sẵn từ phòng ("Hoa")', o.$('#name').value === 'Hoa');
    collect(o); o.w.close();
    // T19c: kết quả → Về trang đầu (mở thẳng, không có cổng phía trước)
    B.$('#home2').click(); await sleep(30);
    chk('T19c: kết quả → "Về trang đầu": về cổng (replace), xoá LIVE_KEY', toGate(B, 'replace') && !B.tab.ls.has('quiz_live_v1'), B.gone);
    for (const q of [A, B, C]) { collect(q); q.w.close(); }
  }
  { // T15: 404 khi đang chờ = phòng đã đóng (không phải mất kết nối); lỗi khi đang chờ
    const code = await mkRoom(16);
    const A = await joinP(code, 'Lan');
    ST.failRoom = 5; await until(() => A.vis('jConn'), 1500);
    chk('T15: phòng chờ: lỗi liên tiếp hiện "Mất kết nối", vẫn ở phòng chờ', A.vis('jConn') && A.vis('jWait') && /Chào Lan/.test(A.$('#jHello').textContent));
    ST.failRoom = 0; await until(() => !A.vis('jConn'), 1500);
    chk('T15: phòng chờ: kết nối lại thì ẩn', !A.vis('jConn'));
    await redis.del('room:' + code);
    await until(() => /Phòng đã đóng/.test(A.$('#jHello').textContent), 1500);
    chk('T15: 404 → "Phòng đã đóng", không hiện "Mất kết nối", dừng hỏi', A.$('#jHello').textContent === 'Phòng đã đóng' && !A.vis('jConn') && A.ev('LV.on') === false);
    collect(A); A.w.close();
  }
  { // T19a, T19b
    let code = await mkRoom(16);
    let q = await joinP(code, 'Lan');
    q.$('#jHome').click(); q.$('#jHome').click(); await sleep(30);
    chk('T19a: mở thẳng → vào phòng → Rời phòng (2 lần bấm): thay mục bằng cổng "/" (replace), LIVE_KEY left:true', toGate(q, 'replace') && lsJ(q, 'quiz_live_v1').left === true, [q.gone, lsJ(q, 'quiz_live_v1')]);
    collect(q); q.w.close();
    const tab = newTab();
    q = await viaGate(tab, code);
    q.$('#jName').value = 'Minh'; q.$('#jGo').click(); await until(() => /Chào Minh/.test(q.$('#jHello').textContent));
    q.$('#jHome').click(); q.$('#jHome').click(); await sleep(30);
    chk('T19b: từ cổng → vào phòng → Rời phòng: lùi 2 mục về cổng sẵn có (không replace)', q.gone.length === 1 && q.gone[0].back === -2, q.gone);
    collect(q); q.w.close();
    await ctl(code, 'closeRoom');
  }

  console.log('== Ôn tập "/on-tap" ==');
  await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 16, open: true });
  await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: false });
  { // T20
    const tab = newTab(); tab.ls.set('quiz_name_v1', '"Lan"');
    ST.practiceDelay = 400;
    let o = await open('O', { tab, wait: 60 });
    chk('T20: đang tải: "Đang kiểm tra…", nút chế độ tắt', o.$('[data-card="16"] .lk').textContent === 'Đang kiểm tra…' && o.$$('[data-mode]').every(b => b.disabled));
    await until(() => o.$('[data-card="16"] .lk').textContent !== 'Đang kiểm tra…', 2000);
    ST.practiceDelay = 0;
    chk('T20: ô tên điền sẵn "Lan"; thẻ 16 "Được ôn", 17 "Chờ cô mở"', o.$('#name').value === 'Lan' && o.$('[data-card="16"] .lk').textContent === 'Được ôn' && o.$('[data-card="17"] .lk').textContent === 'Chờ cô mở');
    chk('T20: mỗi bài là một thẻ có tên bài', o.$$('[data-card]').length === 2 && /Bài 16/.test(o.$('[data-card="16"]').textContent) && /Bài 17/.test(o.$('[data-card="17"]').textContent));
    chk('T20: địa chỉ "/on-tap", history.state {s:"home"}', o.url() === '/on-tap' && o.ev('hstate().s') === 'home');
    collect(o); o.w.close();
    const code = await mkRoom(17);
    o = await open('O', { tab, wait: 250 });
    chk('T20: bài 17 đang có phòng thi: "Đang thi trên lớp"', o.$('[data-card="17"] .lk').textContent === 'Đang thi trên lớp');
    o.$$('[data-l]').find(b => b.dataset.l === '17').click(); await sleep(100);
    chk('T25: bấm thẻ bài đang thi: popup "Bài này đang thi trên lớp"', o.vis('gateDlg') && o.$('#gateDlgT').textContent === 'Bài này đang thi trên lớp');
    collect(o); o.w.close();
    await ctl(code, 'closeRoom');
    ST.practice500 = 1;
    o = await open('O', { tab, wait: 250 });
    chk('T20: API 5xx: báo nhẹ "Chưa kiểm tra được", không lỗi', o.$('[data-card="16"] .lk').textContent === 'Chưa kiểm tra được' && o.errs.length === 0, o.$('[data-card="16"] .lk').textContent);
    ST.practice500 = 0;
    o.$$('[data-l]').find(b => b.dataset.l === '16').click(); await sleep(150);
    chk('T20: API 5xx rồi máy chủ trở lại: bấm thẻ hỏi lại, mở được (không khoá cứng)', o.$('[data-card="16"] .lk').textContent === 'Được ôn' && !o.$('[data-card="16"] .lmodes').classList.contains('hide') && !o.vis('gateDlg'));
    collect(o); o.w.close();
    // file://: mọi bài "Được ôn"
    const file = path.join(ROOT, 'on-tap/index.html');
    const dom = await JSDOM.fromFile(file, { url: 'file://' + file, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
      beforeParse(w) { w.__e = []; w.addEventListener('error', e => w.__e.push(e.message)); w.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
        const m = new Map(), mk = () => ({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) });
        Object.defineProperty(w, 'localStorage', { configurable: true, value: mk() }); Object.defineProperty(w, 'sessionStorage', { configurable: true, value: mk() }); } });
    await sleep(400);
    const fd = dom.window.document;
    chk('T20/T35: file:// /on-tap: mọi bài "Được ôn", không lỗi', [...fd.querySelectorAll('[data-card] .lk')].every(x => x.textContent === 'Được ôn') && dom.window.__e.length === 0, [[...fd.querySelectorAll('[data-card] .lk')].map(x => x.textContent), dom.window.__e]);
    dom.window.close();
  }
  { // T21, T23, T24, T26
    const tab = newTab();
    tab.ls.set('quiz_local_v1', JSON.stringify([{ id: 'ra1', lesson: 16, name: 'Lan', score: 1500, time: 90000, correct: 15 }, { id: 'ra2', lesson: 16, name: 'Lan', score: 2100, time: 80000, correct: 19 }, { id: 'm1', lesson: 16, name: 'GV nhập', score: 9999, time: 1, correct: 20 }]));
    let o = await open('O', { tab, wait: 250 });
    chk('T21: thẻ 16 "Cao nhất 2100 · 2 lần" (bỏ mã giáo viên nhập), 17 "Chưa làm"', o.$('[data-card="16"] .st').textContent === 'Cao nhất 2100 · 2 lần' && o.$('[data-card="17"] .st').textContent === 'Chưa làm', o.$('[data-card="16"] .st').textContent);
    o.$$('[data-l]').find(b => b.dataset.l === '16').click(); await sleep(30);
    chk('T24: chưa có câu sai: không có nút "Chỉ ôn câu sai"', o.$('[data-card="16"] [data-mode="wrong"]').classList.contains('hide'));
    // T23: tên trống
    o.$('#name').value = ''; o.$('[data-card="16"] [data-mode="full"]').click();
    chk('T23: tên trống: focus ô tên, không bắt đầu, có lời nhắc', o.vis('home') && o.d.activeElement === o.$('#name') && /Nhập tên/.test(o.$('#startMsg').textContent) && o.url() === '/on-tap');
    // T26: top 5
    for (let k = 0; k < 7; k++) await api({}, 'leaderboard', 'POST', { lesson: 16, name: 'Ban' + k, score: 100 * k, time: 50000, correct: 10, id: 'rb' + k });
    o.$('[data-card="16"] .lmodes .link').click(); await sleep(250);
    const rows = o.$$('[data-card="16"] .ltop tr').length - 1;
    chk('T26: "Xem top 5": bảng gọn tối đa 5 dòng, không bục', !o.$('[data-card="16"] .ltop').classList.contains('hide') && rows >= 1 && rows <= 5 && !o.$('[data-card="16"] .ltop .podium'), [rows, o.$('[data-card="16"] .ltop').textContent.slice(0, 80)]);
    collect(o); o.w.close();
    // T24: câu sai lần trước 3, 8, 15 (chỉ số gốc 2, 7, 14)
    tab.ls.set('quiz_wrong_v1', JSON.stringify({ 16: [2, 7, 14] }));
    const lb0 = ST.lbPost, loc0 = tab.ls.get('quiz_local_v1');
    o = await open('O', { tab, wait: 250 });
    o.$('#name').value = 'Lan'; o.$$('[data-l]').find(b => b.dataset.l === '16').click(); await sleep(30);
    const wb = o.$('[data-card="16"] [data-mode="wrong"]');
    chk('T24: nút "Chỉ ôn câu sai lần trước (3 câu)"', !wb.classList.contains('hide') && wb.textContent === 'Chỉ ôn câu sai lần trước (3 câu)', wb.textContent);
    wb.click();
    chk('T24: chỉ 3 câu đó: "Câu 1/3" là câu 3 gốc, địa chỉ /on-tap#/bai/16', o.$('#qno').textContent === 'Câu 1/3' && o.$('#prompt').textContent === QS16[2] && o.url() === '/on-tap#/bai/16' && o.ev('S.mode') === 'wrong', [o.$('#qno').textContent]);
    answer(o, true); o.$('#next').click();
    o = await reload(o);
    chk('T24: tải lại giữa chừng: vẫn chế độ câu sai, "Câu 2/3" là câu 8 gốc', o.$('#qno').textContent === 'Câu 2/3' && o.$('#prompt').textContent === QS16[7] && o.ev('S.mode') === 'wrong' && o.ev('S.qs.length') === 3, o.$('#qno').textContent);
    const g = await open('G', { tab });
    chk('T7: cổng ghi "Đang ôn câu sai bài 16, câu 2/3"', g.$('#draftNote').textContent === 'Đang ôn câu sai bài 16, câu 2/3', g.$('#draftNote').textContent);
    collect(g); g.w.close();
    answer(o, false); o.$('#next').click(); answer(o, true); o.$('#next').click(); await sleep(150);
    chk('T24: kết quả ghi "Ôn câu sai — không tính lên bảng", ẩn mã kết quả', o.vis('result') && /Ôn câu sai — không tính lên bảng/.test(o.$('#rSave').textContent) && !o.vis('rCodeWrap') && o.url() === '/on-tap#/ket-qua', o.$('#rSave').textContent);
    chk('T24: không POST /api/leaderboard, không thêm vào quiz_local_v1', ST.lbPost === lb0 && tab.ls.get('quiz_local_v1') === loc0);
    chk('T24: danh sách câu sai cập nhật: chỉ còn câu 8 gốc', JSON.stringify(lsJ(o, 'quiz_wrong_v1')['16']) === '[7]', lsJ(o, 'quiz_wrong_v1'));
    o = await reload(o); await sleep(150);
    chk('T24: tải lại màn kết quả: vẫn không nộp, vẫn ghi "không tính lên bảng"', o.vis('result') && ST.lbPost === lb0 && /không tính lên bảng/.test(o.$('#rSave').textContent));
    await back(o, 80);
    chk('T27: Back từ kết quả về /on-tap', o.vis('home') && o.url() === '/on-tap');
    chk('T21: sau lần ôn câu sai: số lần/điểm cao nhất không đổi', o.$('[data-card="16"] .st').textContent === 'Cao nhất 2100 · 2 lần', o.$('[data-card="16"] .st').textContent);
    // T23: cả bài, nộp 1 lần
    startSelf(o, 16, 'Lan');
    chk('T23: "Cả bài": /on-tap#/bai/16, 20 câu', o.url() === '/on-tap#/bai/16' && o.$('#qno').textContent === 'Câu 1/20');
    goTo(o, 19, i => i !== 4); answer(o, true); o.$('#next').click();
    await until(() => /Đã lưu/.test(o.$('#rSave').textContent), 1500);
    chk('T23: kết quả /on-tap#/ket-qua, nộp đúng 1 lần, lưu quiz_local_v1 (3 bản ghi bài 16 + mã GV)', o.url() === '/on-tap#/ket-qua' && ST.lbPost === lb0 + 1 && lsJ(o, 'quiz_local_v1').length === 4);
    chk('T24: sau cả bài: danh sách câu sai = câu 5 gốc', JSON.stringify(lsJ(o, 'quiz_wrong_v1')['16']) === '[4]');
    chk('T26: màn kết quả có bục top 3 và tô dòng của mình', !!o.$('#rBoard .podium') && !!o.$('#rBoard tr.me'));
    collect(o); o.w.close();
    // T21: storage bị chặn
    o = await open('O', { block: true, wait: 250 });
    chk('T21: localStorage bị chặn: thẻ "Chưa làm", không lỗi', o.$('[data-card="16"] .st').textContent === 'Chưa làm' && o.errs.length === 0, o.errs);
    collect(o); o.w.close();
  }
  { // T22: bỏ bài dở (2 lần bấm)
    const tab = newTab(); let o = await open('O', { tab });
    startSelf(o, 16, 'Lan'); goTo(o, 6); await back(o, 80);
    chk('T22: Back: thẻ 16 có "Làm tiếp câu 7/20" (chỉ thẻ 16)', o.vis('resume') && o.$('[data-card="16"] #resumeGo') && !o.$('[data-card="17"] #resume'));
    o.$('#resumeX').click();
    chk('T22: bấm "Bỏ bài này" lần 1: chưa bỏ, hỏi lại', o.vis('resume') && o.$('#resumeX').textContent === 'Bấm lần nữa để bỏ');
    o.$('#resumeX').click();
    chk('T22: bấm lần 2: bỏ bài dở', !o.vis('resume') && !tab.ss.has('quiz_self_v1'));
    collect(o); o.w.close();
  }
  { // T25
    const tab = newTab(); tab.ls.set('quiz_name_v1', '"Lan"');
    let o = await open('O', { tab, wait: 250 });
    const b17 = o.$$('[data-l]').find(b => b.dataset.l === '17');
    b17.click(); await sleep(120);
    chk('T25: bấm thẻ 17 "Chờ cô mở": popup "Bài này chưa được mở"', o.vis('gateDlg') && o.$('#gateDlgT').textContent === 'Bài này chưa được mở' && o.d.activeElement === o.$('#gateDlgGo'));
    o.d.dispatchEvent(new o.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    chk('T25: Esc đóng popup, focus trở lại thẻ bài 17', !o.vis('gateDlg') && o.d.activeElement === b17);
    b17.click(); await sleep(120);
    o.$('#gateDlg').dispatchEvent(new o.w.MouseEvent('click', { bubbles: true }));
    chk('T25: bấm nền đóng popup', !o.vis('gateDlg'));
    b17.click(); await sleep(120);
    o.$('#gateDlgGo').click();
    chk('T25: "Nhập mã phòng" → cổng "/#ma"', o.gone.length === 1 && o.gone[0].u === 'http://localhost/#ma', o.gone);
    collect(o); o.w.close();
    const g = await open('G', { tail: '#ma' });
    chk('T25: cổng "/#ma": ô mã được focus, địa chỉ bỏ "#ma"', g.d.activeElement === g.$('#code') && g.url() === '/');
    collect(g); g.w.close();
    o = await open('O', { tab, wait: 250 });
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: true });
    o.$$('[data-l]').find(b => b.dataset.l === '17').click(); await sleep(150);
    chk('T25: giáo viên vừa mở: bấm thẻ hỏi lại máy chủ, mở chế độ luôn (không popup)', !o.vis('gateDlg') && !o.$('[data-card="17"] .lmodes').classList.contains('hide') && o.$('[data-card="17"] .lk').textContent === 'Được ôn');
    collect(o); o.w.close();
    await api(TJ, 'admin', 'POST', { action: 'practice', lesson: 17, open: false });
  }
  { // T27: gõ thẳng /on-tap#/bai/16 không bài dở
    const o = await open('O', { tail: '#/bai/16', wait: 250 });
    chk('T27: /on-tap#/bai/16 không có bài dở → /on-tap danh sách', o.vis('home') && o.url() === '/on-tap');
    collect(o); o.w.close();
    const o2 = await open('O', { tail: '#/ket-qua', wait: 250 });
    chk('T27: /on-tap#/ket-qua không có kết quả → /on-tap', o2.vis('home') && o2.url() === '/on-tap');
    collect(o2); o2.w.close();
  }
  { // T28: đường dẫn tương đối ở /on-tap, /on-tap/, /on-tap/index.html
    const html = fs.readFileSync(path.join(ROOT, 'on-tap/index.html'), 'utf8');
    const refs = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(x => !/^https?:/.test(x));
    for (const base of ['http://localhost/on-tap', 'http://localhost/on-tap/', 'http://localhost/on-tap/index.html']) {
      const ps = refs.map(x => new URL(x, base).pathname);
      chk('T28: ' + base.replace('http://localhost', '') + ': mọi css/js tính ra /css, /js có thật', ps.every(p => /^\/(css|js)\//.test(p) && fs.existsSync(path.join(ROOT, p))), ps.filter(p => !/^\/(css|js)\//.test(p)));
      chk('T28: ' + base.replace('http://localhost', '') + ': API → /api/practice', new URL('../api/practice', base).pathname === '/api/practice');
    }
  }

  console.log('== Địa chỉ cũ ==');
  { // T29, T30
    let g = await open('G', { href: 'http://localhost/index.html?room=1234' });
    chk('T29: "/index.html?room=1234" → "/p/1234" bằng replace, không vẽ cổng (không đổi history)', g.gone.length === 1 && g.gone[0].u === 'http://localhost/p/1234' && g.gone[0].r && g.ev('history.state') === null, g.gone);
    collect(g); g.w.close();
    const tab = newTab(); let o = await open('O', { tab });
    startSelf(o, 16, 'Lan'); goTo(o, 4); collect(o); o.w.close();
    g = await open('G', { tab, tail: '#/bai/16' });
    chk('T30: "/#/bai/16" → "/on-tap#/bai/16" bằng replace', g.gone.length === 1 && g.gone[0].u === 'http://localhost/on-tap#/bai/16' && g.gone[0].r, g.gone);
    collect(g); g.w.close();
    o = await open('O', { tab, tail: '#/bai/16', wait: 250 });
    chk('T30: /on-tap#/bai/16 làm tiếp câu 5', o.vis('quiz') && o.$('#qno').textContent === 'Câu 5/20');
    collect(o); o.w.close();
    g = await open('G', { tail: '#/ket-qua' });
    chk('T30: "/#/ket-qua" → "/on-tap#/ket-qua" bằng replace', g.gone.length === 1 && g.gone[0].u === 'http://localhost/on-tap#/ket-qua' && g.gone[0].r, g.gone);
    collect(g); g.w.close();
    g = await open('G', { tail: '#/bai/99x' });
    chk('T30: hash lạ "#/bai/99x": ở cổng, không chuyển', g.gone.length === 0 && g.vis('gate'));
    collect(g); g.w.close();
  }

  console.log('== Giáo viên ==');
  { // T31, T32
    const tab = { ls: new Map(), ss: new Map(), jar: TJ }, qr = [];
    const t = await open('T', { tab, wait: 400, before: w => { w.QRCode = function (box, o) { qr.push(o.text); }; w.QRCode.CorrectLevel = { M: 0 }; } });
    chk('T31: khung "Mã QR cho học sinh" mặc định trỏ cổng "http://localhost/"', t.$('#qrlink').value === 'http://localhost/', t.$('#qrlink').value);
    t.ev('hostOpen("4321",null)'); await sleep(50);
    chk('T31: dòng link "http://localhost/p/4321", QR mã hoá đúng địa chỉ đó (không ?room=)', t.$('#hLink').textContent === 'http://localhost/p/4321' && qr[qr.length - 1] === 'http://localhost/p/4321', [t.$('#hLink').textContent, qr]);
    t.ev('hostStop()');
    const txt = t.d.body.textContent;
    chk('T32: chữ "Mở cho ôn tập", không còn "tự ôn" trên trang giáo viên', /Mở cho ôn tập/.test(txt) && !/tự ôn/i.test(t.d.body.innerHTML) && !/tự ôn/i.test(fs.readFileSync(path.join(ROOT, 'js/giaovien.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
    collect(t); t.w.close();
    const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
    chk('T31: .hlink chữ to, xuống dòng được', /\.hlink\{[^}]*font-size:[^;}]*(2\dpx|clamp|[2-9]rem)/.test(css) && /\.hlink\{[^}]*(overflow-wrap|word-break)/.test(css), (css.match(/\.hlink\{[^}]*\}/) || [])[0]);
  }

  console.log('== Script từng trang, tài liệu ==');
  { // T38
    const scripts = f => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<script src="([^"]+)"/g)].map(m => m[1].replace(/^(\.\.\/)+/, ''));
    const G = scripts('index.html'), P = scripts('p/index.html'), O = scripts('on-tap/index.html'), T = scripts('giao-vien/index.html');
    chk('T38: cổng chỉ nạp theme, util, router, gate', G.join() === 'js/theme.js,js/util.js,js/router.js,js/gate.js', G);
    chk('T38: phòng không nạp practice/ontap/result/leaderboard', !P.some(s => /practice|ontap|result|leaderboard|gate/.test(s)), P);
    chk('T38: ôn tập không nạp live/room/host/gate', !O.some(s => /live|room|host|gate|teacher/.test(s)), O);
    const fnOf = f => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/^(?:async\s+)?function\s+(\w+)|^const\s+(\w+)\s*=/gm)].map(m => m[1] || m[2]);
    const dup = [];
    for (const [nm, list] of [['G', G], ['P', P], ['O', O], ['T', T]]) {
      const seen = {}; for (const s of list.filter(s => /^js\//.test(s))) for (const fn of fnOf(s)) { if (seen[fn] && seen[fn] !== s) dup.push(nm + ':' + fn + '(' + seen[fn] + ',' + s + ')'); seen[fn] = s; }
    }
    chk('T38: không có hàm/hằng toàn cục trùng tên giữa các file trên cùng trang', dup.length === 0, dup);
    const lessons = fs.readdirSync(path.join(ROOT, 'js/data')).filter(f => /^lesson\d+\.js$/.test(f));
    for (const f of ['p/index.html', 'on-tap/index.html', 'giao-vien/index.html']) chk('T38: ' + f + ' nạp mọi bài (' + lessons.join(',') + ')', lessons.every(l => scripts(f).includes('js/data/' + l)));
    const ck = fs.readFileSync(path.join(ROOT, 'scripts/check-lessons.js'), 'utf8');
    chk('T38: check-lessons kiểm p/, on-tap/, giao-vien/ và vercel.json', /p\/index\.html/.test(ck) && /on-tap\/index\.html/.test(ck) && /giao-vien\/index\.html/.test(ck) && /vercel\.json/.test(ck));
    const cnt = s => (s.match(/\bchk\(/g) || []).length;
    let before = 175; try { before = cnt(require('child_process').execSync('git show 00894ef:tests/reload.test.js', { cwd: ROOT }).toString()); } catch (e) {}
    chk('T38: reload.test.js không bớt kiểm tra (số chk ≥ bản 00894ef)', cnt(fs.readFileSync(path.join(ROOT, 'tests/reload.test.js'), 'utf8')) >= before, before);
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    chk('T38: package.json chạy test ba cửa', /doors\.test\.js/.test(pkg.scripts.test));
  }
  { // T39
    const R = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'), Hd = fs.readFileSync(path.join(ROOT, 'docs/HANDOVER.md'), 'utf8'), Sk = fs.readFileSync(path.join(ROOT, '.claude/skills/add-lesson/SKILL.md'), 'utf8');
    const need = ['/p/1234', '/on-tap', '/giao-vien', '?room=', 'rename', 'names', 'quiz_name_v1', 'quiz_wrong_v1', 'quiz_start_v1', 'quiz_from_v1', 'vercel.json'];
    chk('T39: README có bảng địa chỉ, API names/rename, khoá storage mới, vercel.json', need.every(k => R.includes(k)), need.filter(k => !R.includes(k)));
    chk('T39: HANDOVER nhắc 3 cửa, vercel.json, kiểm /p/1234/ sau deploy', /on-tap/.test(Hd) && /vercel\.json/.test(Hd) && /\/p\/1234\//.test(Hd));
    chk('T39: skill add-lesson: thêm script bài vào p/, on-tap/, giao-vien/', /p\/index\.html/.test(Sk) && /on-tap\/index\.html/.test(Sk) && /giao-vien\/index\.html/.test(Sk));
  }

  chk('không lỗi script trong mọi lần mở trang', errsAll.length === 0, errsAll.slice(0, 5));
  console.log(failed ? '\nBa cửa: ' + failed + ' kiểm tra FAIL' : '\nBa cửa: tất cả bài test đạt');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Ba cửa FAIL:', e && e.stack); process.exit(1); });
