---
name: verify
description: Kiểm thử hanyu-quiz sau khi sửa - chạy kiểm tra dữ liệu, npm test, rồi chạy trang thật trên trình duyệt headless cỡ điện thoại, chụp màn hình sáng/tối và xem lại ảnh. Dùng khi người dùng nói "chạy test", "kiểm tra lại", "xem thử giao diện", "chụp màn hình", trước khi commit/deploy, hoặc /verify.
argument-hint: "[số bài]"
---

# Kiểm thử

Chạy theo thứ tự, dừng và báo nếu một bước lỗi.

## 1. Dữ liệu và test tự động

```bash
npm install          # chỉ khi chưa có node_modules
npm test             # = check-lessons + tests/smoke.js (jsdom, chơi trọn các bài) + tests/api.test.js (Redis giả)
```

Đọc kết quả, không chỉ mã thoát: báo số LỖI/CẢNH BÁO của `check-lessons` và dòng `FAIL` nào (nếu có). Lỗi do bài mới chưa nối vào `tests/smoke.js` thì xem skill `add-lesson` mục 2.

## 2. Chạy trang thật cỡ điện thoại

```bash
node scripts/screenshot.js <bài> <thư mục ảnh>
```

Mặc định bài 16 và thư mục `shots/` (đã có trong `.gitignore`). Trong phiên cloud, nên đặt thư mục ảnh vào scratchpad để không lẫn vào repo. Script mở các trang qua `file://` trên khung iPhone 13, chế độ sáng và tối: cổng (`index.html`), trang ôn tập (`on-tap/index.html`: chọn thẻ bài, chế độ "Cả bài", chơi hết bài, cố ý sai vài câu), chụp câu đầu tiên của mỗi dạng (trước, sau khi xếp, sau phản hồi), kết quả, thẻ bài sau khi làm, trang phòng với mã sai (`p/index.html?room=12`), trang giáo viên (`giao-vien/index.html`, chế độ trên máy); báo lỗi script và chỗ tràn ngang. Phòng chờ, đếm ngược và địa chỉ `/p/1234` cần máy chủ (API giả lập và rewrite như `vercel.json`), script này không chụp.

Script chặn thư viện QR từ cdnjs, nên màn hình giáo viên luôn hiện dòng "Không tạo được mã QR" và hiện đang báo tràn ngang ở chỗ đó (khối `#qr` tràn khi chứa thông báo). Đây là lỗi giao diện thật lúc mất mạng, đã biết; chỉ coi là lỗi mới nếu chỗ tràn xuất hiện ở màn hình khác.

Sau đó MỞ XEM các ảnh (công cụ Read đọc được PNG), ít nhất: câu sắp xếp đã xếp, phản hồi đúng/sai, kết quả, ở cả sáng và tối. Tìm: chữ bị cắt, nút quá nhỏ để chạm, ô từ xuống dòng xấu, tương phản kém ở chế độ tối, sticker không hiện.

Script không có Playwright thì báo lại và chỉ làm bước 1. Trên máy riêng cài bằng `npm i -D playwright && npx playwright install chromium`. Trong môi trường cloud của Claude Code, Playwright đã có sẵn, không cài lại.

## 3. API (khi có thay đổi ở `api/`)

`tests/api.test.js` chỉ chạy với Redis giả. Muốn thử thật cần `vercel dev` với biến môi trường Upstash (xem skill `deploy`). Nói rõ với người dùng phần nào đã kiểm thật, phần nào mới kiểm bằng giả lập.

## 4. Báo cáo

Một đoạn ngắn: những gì đã chạy, đạt/lỗi, ảnh nào đáng xem (gửi ảnh cho người dùng nếu họ muốn xem giao diện), và những gì CHƯA kiểm (điện thoại thật, Upstash thật).
