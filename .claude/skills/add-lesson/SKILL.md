---
name: add-lesson
description: Thêm một bài mới (ví dụ bài 18) vào quiz hanyu-quiz - soạn 20 câu theo khuôn 6 trắc nghiệm, 5 sắp xếp, 5 sửa câu sai, 4 điền từ, tạo js/data/lessonN.js và nối bài vào mọi chỗ đang ghi cứng danh sách bài. Dùng khi người dùng nói "thêm bài", "làm bài 18", "soạn bài mới", hoặc /add-lesson N.
argument-hint: "<số bài> [chủ điểm ngữ pháp]"
---

# Thêm bài mới

Đầu vào: số bài N (13 đến 25, giới hạn của API) và điểm ngữ pháp của bài. Nếu người dùng chưa nói điểm ngữ pháp của bài N trong 汉语教程 第二册下 (bản 3), HỎI, không tự đoán theo trí nhớ: giáo trình có nhiều bản, đánh số bài khác nhau. Hỏi luôn mức độ khó mong muốn (xem `docs/DIFFICULTY.md`; giáo viên từng muốn khoảng HSK 4, mức trung bình đến khá).

Không bao giờ đưa nội dung giáo trình (câu trong sách, ảnh, PDF) vào repo. Câu hỏi tự soạn dựa trên điểm ngữ pháp.

## 1. Soạn câu: `js/data/lessonN.js`

Theo khuôn của `js/data/lesson17.js` (đọc file đó trước để bắt giọng văn và độ dài giải thích):

```js
"use strict";
/* Bài N · <tên điểm ngữ pháp>  (20 câu: 6 trắc nghiệm, 5 sắp xếp, 5 sửa câu sai, 4 điền từ) */
LESSONS[N]={title:'Bài N · <tên ngắn bằng chữ Hán>',tips:[
 'Mẹo ngắn 1 về điểm ngữ pháp. VD: 例句。',   // tuỳ chọn: 4–8 mẹo cho khung "Khởi động" ở phòng chờ
],qs:mix([
 [ /* 6 câu */ mc('Đề?',['đúng','nhiễu','nhiễu','nhiễu'],0,'Giải thích.') ],
 [ /* 5 câu */ od('Nghĩa tiếng Việt.',['从','左','到','右'],'Giải thích.') ],
 [ /* 5 câu */ fx('Câu sai。',['Câu đúng。','…','…','…'],0,'Giải thích.') ],
 [ /* 4 câu */ cz('Câu có ____。',['đúng','…','…','…'],0,'Giải thích.') ]
])};
```

Quy tắc soạn (vi phạm là học sinh bị chấm sai oan):
- Chữ Hán giản thể. Đề, lựa chọn tiếng Việt và giải thích bằng tiếng Việt, giải thích 1–2 câu, nêu quy tắc chứ không chỉ nói "vì đúng".
- `mc`, `cz`, `fx`: đúng 4 lựa chọn, không trùng nhau; tham số thứ ba là chỉ số đáp án đúng (từ 0). Đặt đáp án ở vị trí nào cũng được, trang tự xáo. Ba đáp án nhiễu phải SAI chắc chắn, và nên là lỗi người Việt hay mắc (sai trật tự, thêm 很, sai vị trí 没/了...).
- `fx`: tham số đầu là câu sai thật, có đúng một lỗi; đáp án đúng khác câu sai.
- `cz`: đề có chỗ trống `____`; chỉ một lựa chọn điền vào là đúng.
- `od`: mảng từ theo thứ tự ĐÚNG, không có dấu câu cuối (trang tự thêm 。). Thử mọi cách xếp hợp lý khác: nếu còn cách đúng ngữ pháp, hoặc gộp từ để khoá trật tự, hoặc liệt kê chuỗi ghép được chấp nhận trong tham số thứ tư `alts` (chuỗi các ô nối liền, không dấu câu). Ô từ lặp lại (như 越 … 越) là chỗ hay sinh nhiều đáp án.
- `tips` (tuỳ chọn): mỗi mẹo một câu ngắn (dưới ~90 ký tự), ví dụ KHÔNG lấy từ câu hỏi của bài (không lộ đáp án trước giờ thi). Không có `tips` thì phòng chờ ẩn khung "Khởi động".
- Không lặp câu giữa các bài; chủ đề câu gần gũi sinh viên (lớp học, ký túc xá, đi chơi, mua sắm).

## 2. Nối bài vào trang

1. Thêm `<script src="../js/data/lessonN.js"></script>` sau script bài lớn nhất đang có, trước `../js/util.js`, vào CẢ BA trang `p/index.html` (phòng thi), `on-tap/index.html` (ôn tập) và `giao-vien/index.html`. KHÔNG thêm vào `index.html` (cổng không nạp dữ liệu bài).
2. `on-tap/index.html`, trong `#cards`: thêm nút `<button class="lesson" data-l="N" aria-pressed="false"><b>Bài N · …</b><span>mô tả ngắn</span></button>` theo thứ tự số bài (trang tự bọc thành thẻ bài có trạng thái và nút chế độ).
3. (Trang giáo viên tự tạo nút bảng xếp hạng, ô chọn bài phòng thi và danh sách "Mở cho ôn tập" từ `LESSONS`, không cần sửa.)
4. `index.html` `<title>`: cập nhật khoảng bài (ví dụ "Bài 16–18").
5. `js/leaderboard.js`: thêm `N:[]` vào `DBROWS` và N vào mảng `[...].forEach` trong `initDB`.
6. `tests/smoke.js`: thêm N vào `for (const L of [...])`.
7. Khung "Ghi nhớ": khai báo `forms:{khoá:'công thức…'}` trong `LESSONS[N]` (sau `tips`) và bọc từng câu bằng `F('khoá', mc(...))`, như bài 16, 17. Câu không bọc thì không có khung.
8. Phông Khải thư tự lưu chỉ chứa các chữ Hán đang dùng: chạy `python3 scripts/build-fonts.py` (cần `pip install fonttools brotli` và mạng lần đầu) để thêm chữ mới của bài N vào `fonts/kai-*.woff2`, rồi commit cả thư mục `fonts/`. Quên bước này trang vẫn chạy, chỉ là chữ mới hiện bằng phông dự phòng.

(Nếu người dùng đồng ý, có thể gom danh sách bài về một chỗ như `Object.keys(LESSONS)` để lần sau khỏi sửa nhiều nơi; làm thì làm riêng, hỏi trước.)

Cập nhật luôn `README.md` dòng "Hiện có bài …" và cây thư mục, và `docs/HANDOVER.md` mục "Bài đang có".

## 3. Kiểm tra

1. `node scripts/check-lessons.js`: phải 0 lỗi. Mục "Danh sách bài ở các file chưa khớp" chỉ ra chỗ nào còn quên nối. Đọc kỹ từng cảnh báo.
2. `npm test`: smoke test sẽ chơi trọn bài N.
3. `node scripts/check-lessons.js --print N` rồi tự đọc lại toàn bộ như một giáo viên khó tính (hoặc chạy skill `review-lesson N`).
4. Nếu có Playwright: `node scripts/screenshot.js N` và xem ảnh câu sắp xếp dài nhất trên khung điện thoại.

## 4. Bàn giao

Báo cho người dùng: điểm ngữ pháp đã phủ, mức độ khó đã nhắm, câu nào bạn không chắc (ghi rõ để giáo viên duyệt), kết quả kiểm tra. Nhắc rằng nội dung CHƯA được giáo viên duyệt. Không commit hay đẩy lên GitHub trừ khi người dùng bảo.
