'use strict';
/*
 * Kiểm tra dữ liệu câu hỏi và các chỗ ghi cứng danh sách bài.
 *
 *   node scripts/check-lessons.js            kiểm tra mọi bài, in lỗi (LỖI) và cảnh báo (CẢNH BÁO)
 *   node scripts/check-lessons.js --print 17 in toàn bộ câu của bài 17 dạng dễ đọc (để duyệt nội dung)
 *   node scripts/check-lessons.js --json     in kết quả dạng JSON (cho agent đọc)
 *
 * Thoát với mã 1 nếu có LỖI. CẢNH BÁO không làm hỏng lệnh.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* Nạp dữ liệu giống trình duyệt: config.js, helpers.js rồi các lesson*.js, chung một phạm vi. */
function loadLessons() {
  const dataDir = path.join(ROOT, 'js', 'data');
  const files = fs.readdirSync(dataDir).filter(f => /^lesson\d+\.js$/.test(f))
    .sort((a, b) => parseInt(a.slice(6), 10) - parseInt(b.slice(6), 10));
  const src = ['js/config.js', 'js/data/helpers.js', ...files.map(f => 'js/data/' + f)]
    .map(f => read(f)).join('\n;\n') + '\n;({LESSONS, LIM});';
  const out = vm.runInNewContext(src, {}, { filename: 'lessons-bundle.js' });
  return { ...out, files: files.map(f => parseInt(f.slice(6), 10)) };
}

const kindOf = q => q.t === 'order' ? 'order' : q.k === 'Điền từ' ? 'cz' : q.k === 'Sửa câu sai' ? 'fx' : 'mc';
const KIND_VI = { mc: 'trắc nghiệm', order: 'sắp xếp', fx: 'sửa câu sai', cz: 'điền từ' };
const WANT = { mc: 6, order: 5, fx: 5, cz: 4 };
const END_PUNCT = /[。！？!?.]$/;
/* Một số chữ phồn thể hay gặp; chỉ là cảnh báo gợi ý, không phải kiểm tra đầy đủ. */
const TRAD = '這們個來說會對時麼還過後發學點書車開問題語漢裡現樣兒門關鑰見聽讀寫話電視買賣東長員場愛處實們邊從進遠運動節練習歡飯館樓雙張輛條幾氣難請讓認識頭風報紙鐘錶腦機鬧舊應該寫錯準備圖畫當幫換給'.split('');
const hasTrad = s => [...String(s)].filter(c => TRAD.includes(c));

function checkLesson(L, lesson) {
  const errs = [], warns = [];
  const E = (i, m) => errs.push((i == null ? '' : 'câu ' + (i + 1) + ': ') + m);
  const W = (i, m) => warns.push((i == null ? '' : 'câu ' + (i + 1) + ': ') + m);
  if (!lesson || typeof lesson !== 'object') { E(null, 'LESSONS[' + L + '] không tồn tại'); return { errs, warns, counts: {} }; }
  if (!lesson.title) E(null, 'thiếu title');
  if (lesson.tips !== undefined) {   // mẩu "Khởi động" ở phòng chờ (tuỳ chọn)
    if (!Array.isArray(lesson.tips) || lesson.tips.some(t => typeof t !== 'string' || !t.trim())) E(null, 'tips phải là mảng chuỗi không rỗng');
    else lesson.tips.forEach((t, k) => { if (t.length > 140) W(null, 'tips ' + (k + 1) + ' dài ' + t.length + ' ký tự (nên ngắn cho điện thoại)'); });
  }
  const qs = Array.isArray(lesson.qs) ? lesson.qs : [];
  if (!qs.length) E(null, 'không có câu hỏi');
  else if (qs.length !== 20) W(null, 'có ' + qs.length + ' câu (khuôn chuẩn là 20)');
  const counts = { mc: 0, order: 0, fx: 0, cz: 0 };
  const seen = new Map();
  qs.forEach((q, i) => {
    const k = kindOf(q); counts[k]++;
    if (!q.q) E(i, 'thiếu đề bài');
    if (!q.e || String(q.e).trim().length < 5) W(i, 'giải thích quá ngắn hoặc thiếu');
    const sig = k + '|' + (q.s || '') + '|' + q.q + '|' + JSON.stringify(q.o || q.w);
    if (seen.has(sig)) E(i, 'trùng hệ hệt câu ' + (seen.get(sig) + 1)); else seen.set(sig, i);
    const texts = [q.q, q.s, q.e, ...(q.o || []), ...(q.w || [])].join(' ');
    const tr = hasTrad(texts); if (tr.length) W(i, 'có thể là chữ phồn thể: ' + [...new Set(tr)].join(' '));
    if (q.t === 'order') {
      if (!Array.isArray(q.w) || q.w.length < 3) E(i, 'câu sắp xếp cần ít nhất 3 ô từ');
      else {
        if (q.w.some(x => !String(x).trim())) E(i, 'có ô từ rỗng');
        if (END_PUNCT.test(q.w[q.w.length - 1])) E(i, 'ô cuối có dấu câu; dấu câu cuối không đưa vào (trang tự thêm 。)');
        const dup = q.w.filter((x, j) => q.w.indexOf(x) !== j);
        if (dup.length) W(i, 'có ô từ lặp (' + [...new Set(dup)].join(', ') + '): kiểm tra đáp án vẫn duy nhất hoặc liệt kê trong alts');
        if (q.w.length > 12) W(i, 'câu sắp xếp ' + q.w.length + ' ô, dài cho điện thoại');
      }
      if (!Array.isArray(q.alts)) E(i, 'alts phải là mảng');
    } else {
      if (!Array.isArray(q.o) || q.o.length !== 4) E(i, 'cần đúng 4 lựa chọn (đang có ' + (q.o ? q.o.length : 0) + ')');
      if (!(Number.isInteger(q.a) && q.a >= 0 && q.a < (q.o || []).length)) E(i, 'chỉ số đáp án a=' + q.a + ' nằm ngoài các lựa chọn');
      if (q.o && new Set(q.o.map(x => String(x).trim())).size !== q.o.length) E(i, 'có lựa chọn trùng nhau');
      if (q.o && q.o.some(x => !String(x).trim())) E(i, 'có lựa chọn rỗng');
      if (k === 'cz' && !/_{2,}|（\s*）|\(\s*\)/.test(q.q)) W(i, 'câu điền từ không thấy chỗ trống ____');
      if (k === 'fx') {
        if (!q.s) E(i, 'câu sửa lỗi thiếu câu sai (s)');
        else if (q.o && q.o[q.a] === q.s) E(i, 'đáp án đúng giống hệt câu sai');
      }
    }
  });
  Object.keys(WANT).forEach(k => { if (qs.length && counts[k] !== WANT[k]) W(null, 'có ' + counts[k] + ' câu ' + KIND_VI[k] + ' (khuôn chuẩn ' + WANT[k] + ')'); });
  if (qs.length && counts.order + counts.mc + counts.fx + counts.cz && Object.values(counts).filter(Boolean).length < 4) W(null, 'thiếu dạng câu: smoke test yêu cầu đủ 4 dạng');
  return { errs, warns, counts };
}

/* Các chỗ đang ghi cứng danh sách bài: phải khớp với các file lesson*.js. */
function checkWiring(lessonNums) {
  const errs = [];
  const gate = read('index.html'), room = read('p/index.html'), ontap = read('on-tap/index.html'), gv = read('giao-vien/index.html');
  const lb = read('js/leaderboard.js'), sm = read('tests/smoke.js');
  const nums = (re, src) => [...new Set([...src.matchAll(re)].map(m => +m[1]))];
  const listIn = (src, re) => { const m = src.match(re); return m ? m[1].split(',').map(x => parseInt(x, 10)).filter(Number.isFinite) : null; };
  const SCRIPT = /js\/data\/lesson(\d+)\.js/g;
  /* Mọi trang cần dữ liệu bài phải nạp đủ các bài: phòng thi (p/), ôn tập (on-tap/), giáo viên (giao-vien/). */
  const places = {
    'p/index.html <script src="../js/data/lessonN.js">': nums(SCRIPT, room),
    'on-tap/index.html <script src="../js/data/lessonN.js">': nums(SCRIPT, ontap),
    'on-tap/index.html nút chọn bài data-l': nums(/data-l="(\d+)"/g, ontap),
    'giao-vien/index.html <script src="../js/data/lessonN.js">': nums(SCRIPT, gv),
    'js/leaderboard.js DBROWS': (lb.match(/DBROWS=\{([^}]*)\}/) || [, ''])[1].split(',').map(x => parseInt(x, 10)).filter(Number.isFinite),
    'js/leaderboard.js initDB [..].forEach': listIn(lb, /\[([\d,\s]+)\]\.forEach/),
    'tests/smoke.js for (const L of [..])': listIn(sm, /for \(const L of \[([\d,\s]+)\]\)/)
  };
  const want = [...lessonNums].sort((a, b) => a - b).join(',');
  for (const [where, got] of Object.entries(places)) {
    const g = (got || []).slice().sort((a, b) => a - b).join(',');
    if (g !== want) errs.push(where + ': đang có [' + g + '], cần [' + want + ']');
  }
  /* Cổng (index.html) không cần dữ liệu bài; nếu sau này nạp thì phải nạp đủ. */
  const g = nums(SCRIPT, gate);
  if (g.length && g.slice().sort((a, b) => a - b).join(',') !== want) errs.push('index.html (cổng) nạp một phần bài [' + g.join(',') + ']: nạp đủ [' + want + '] hoặc không nạp bài nào');
  let vj = null; try { vj = JSON.parse(read('vercel.json')); } catch (e) {}
  if (!vj || !Array.isArray(vj.rewrites) || !vj.rewrites.some(r => /^\/p\/:/.test(r.source) && r.destination === '/p/index.html'))
    errs.push('vercel.json: thiếu rewrite "/p/:code" → "/p/index.html" (địa chỉ phòng /p/1234)');
  const api = read('api/leaderboard.js');
  const lo = +(api.match(/MIN_LESSON\s*=\s*(\d+)/) || [])[1], hi = +(api.match(/MAX_LESSON\s*=\s*(\d+)/) || [])[1];
  lessonNums.forEach(L => { if (!(L >= lo && L <= hi)) errs.push('api/leaderboard.js: bài ' + L + ' ngoài khoảng MIN_LESSON..MAX_LESSON (' + lo + '..' + hi + ')'); });
  return errs;
}

function printLesson(L, lesson, LIM) {
  const lines = ['# ' + lesson.title + ' (' + lesson.qs.length + ' câu, theo thứ tự trong file sau khi mix)', ''];
  lesson.qs.forEach((q, i) => {
    const k = kindOf(q);
    lines.push('## Câu ' + (i + 1) + ' · ' + KIND_VI[k] + ' · ' + (q.lim || LIM[q.t]) + 's');
    if (q.s) lines.push('Câu sai: ' + q.s);
    lines.push('Đề: ' + q.q);
    if (k === 'order') {
      lines.push('Ô từ (thứ tự đúng): ' + q.w.join(' | '));
      lines.push('Đáp án: ' + q.w.join('') + '。' + (q.alts && q.alts.length ? '   Cách ghép khác được chấp nhận: ' + q.alts.join(' ; ') : ''));
    } else q.o.forEach((o, j) => lines.push((j === q.a ? '  [x] ' : '  [ ] ') + o));
    lines.push('Giải thích: ' + q.e, '');
  });
  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const { LESSONS, LIM, files } = loadLessons();
  const pi = args.indexOf('--print');
  if (pi >= 0) {
    const L = parseInt(args[pi + 1], 10);
    if (!LESSONS[L]) { console.error('Không có bài ' + args[pi + 1] + '. Đang có: ' + Object.keys(LESSONS).join(', ')); process.exit(1); }
    console.log(printLesson(L, LESSONS[L], LIM)); return;
  }
  const nums = Object.keys(LESSONS).map(Number);
  const report = { lessons: {}, wiring: [] };
  files.forEach(f => { if (!LESSONS[f]) report.wiring.push('js/data/lesson' + f + '.js không gán LESSONS[' + f + ']'); });
  nums.forEach(L => { report.lessons[L] = checkLesson(L, LESSONS[L]); });
  report.wiring.push(...checkWiring(nums));
  const nErr = report.wiring.length + Object.values(report.lessons).reduce((s, r) => s + r.errs.length, 0);
  const nWarn = Object.values(report.lessons).reduce((s, r) => s + r.warns.length, 0);
  if (args.includes('--json')) { console.log(JSON.stringify({ ...report, nErr, nWarn }, null, 2)); process.exit(nErr ? 1 : 0); }
  nums.forEach(L => {
    const r = report.lessons[L], c = r.counts;
    console.log((LESSONS[L].title || ('Bài ' + L)) + ': ' + (LESSONS[L].qs || []).length + ' câu (' +
      Object.keys(WANT).map(k => (c[k] || 0) + ' ' + KIND_VI[k]).join(', ') + ')');
    r.errs.forEach(m => console.log('  LỖI      ' + m));
    r.warns.forEach(m => console.log('  CẢNH BÁO ' + m));
  });
  if (report.wiring.length) { console.log('Danh sách bài ở các file chưa khớp:'); report.wiring.forEach(m => console.log('  LỖI      ' + m)); }
  console.log('\n' + nErr + ' lỗi, ' + nWarn + ' cảnh báo.');
  process.exit(nErr ? 1 : 0);
}

main();
