'use strict';
/*
 * Chạy thử trang trên trình duyệt headless cỡ điện thoại và chụp màn hình từng bước.
 *
 *   node scripts/screenshot.js [bài] [thư mục ảnh]     mặc định: bài 16, thư mục shots/
 *
 * Cần Playwright và Chromium (đã có sẵn trong môi trường cloud của Claude Code;
 * trên máy riêng: npm i -D playwright && npx playwright install chromium).
 * Trang mở qua file://, nên không có API: bảng xếp hạng chạy ở chế độ "trên máy".
 * Chụp: cổng (index.html), trang ôn tập (on-tap/: danh sách thẻ bài, câu đầu tiên của mỗi dạng trước và sau khi
 * trả lời, kết quả, thẻ bài có nút "Chỉ ôn câu sai"), trang phòng khi mã sai (p/index.html?room=…),
 * trang giáo viên (giao-vien/), cả chế độ sáng và tối. In ra lỗi script và chỗ bị tràn ngang (nếu có).
 */
const path = require('path');
const fs = require('fs');
const { chromium, devices } = require('playwright');

const L = parseInt(process.argv[2] || '16', 10);
const OUT = path.resolve(process.argv[3] || path.join(__dirname, '..', 'shots'));
const ROOT = 'file://' + path.join(__dirname, '..') + '/';
const URL = ROOT + 'index.html';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push('[' + scheme + '] lỗi script: ' + e.message));
    await page.route(/cdnjs\.cloudflare\.com/, r => r.abort());   // không cần thư viện QR khi chụp
    await page.goto(URL);
    const shot = async name => {
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 1) problems.push('[' + scheme + '] ' + name + ': tràn ngang ' + over + 'px');
      await page.screenshot({ path: path.join(OUT, scheme + '-' + name + '.png'), fullPage: true });
    };
    await shot('01-cong');
    await page.goto(ROOT + 'on-tap/index.html');
    await page.waitForTimeout(300);
    await shot('01-on-tap');
    if (!(await page.evaluate(n => !!LESSONS[n], L))) { problems.push('Không có bài ' + L); break; }
    await page.fill('#name', 'Thử ' + L);
    await page.click('[data-l="' + L + '"]');   // mở thẻ bài, rồi chọn chế độ "Cả bài"
    await page.click('[data-card="' + L + '"] [data-mode="full"]');
    const done = new Set();
    for (let n = 0; n < 25 && await page.isVisible('#quiz'); n++) {
      const q = await page.evaluate(() => { const q = S.qs[S.i]; return { t: q.t, k: q.k || (q.t === 'mc' ? 'mc' : 'order'), ok: q.t === 'mc' ? q.opts.findIndex(o => o.ok) : -1, w: q.w || [] }; });
      const tag = { mc: 'mc', order: 'order', 'Điền từ': 'cz', 'Sửa câu sai': 'fx' }[q.k] || 'mc';
      const first = !done.has(tag); done.add(tag);
      if (first) await shot('02-' + tag + '-hoi');
      if (q.t === 'mc') await page.locator('#body .opt').nth(n % 3 === 2 ? (q.ok + 1) % 4 : q.ok).click();   // cố ý sai vài câu
      else { for (const w of q.w) await page.locator('#pool .tile', { hasText: w }).first().click(); if (first) await shot('02-' + tag + '-da-xep'); await page.click('#chk'); }
      if (first) await shot('03-' + tag + '-phan-hoi');
      await page.click('#next');
    }
    await page.waitForTimeout(300);
    await shot('04-ket-qua');
    await page.click('#home2');
    await page.click('[data-l="' + L + '"]');
    await page.waitForTimeout(200);
    await shot('04-the-bai');   // thẻ bài sau khi làm: điểm cao nhất, số lần, nút ôn câu sai
    await page.goto(ROOT + 'p/index.html?room=12');   // mã sai: trang phòng báo lỗi, không gọi API
    await page.waitForTimeout(300);
    await shot('04-phong-ma-sai');
    await page.goto(URL.replace(/index\.html$/, 'giao-vien/index.html'));   // trang giáo viên: qua file:// thì chạy chế độ "trên máy", không cần đăng nhập
    await page.waitForTimeout(300);
    await shot('05-giao-vien');
    await ctx.close();
  }
  await browser.close();
  console.log('Ảnh đã lưu ở ' + OUT);
  console.log(problems.length ? 'Vấn đề:\n  ' + problems.join('\n  ') : 'Không thấy lỗi script hay tràn ngang.');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
