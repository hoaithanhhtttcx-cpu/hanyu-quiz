---
name: project-status
description: Báo cáo tiến độ dự án hanyu-quiz cho giáo viên - bài nào đã có, đã đủ khuôn 20 câu chưa, việc nào trong HANDOVER/README còn dang dở, test có đạt không, code đã đẩy lên GitHub chưa. Dùng khi người dùng hỏi "tiến độ", "đang tới đâu", "còn việc gì", "tổng kết", hoặc gõ /project-status.
---

# Kiểm tra tiến độ dự án

Mục tiêu: một bản tóm tắt ngắn, bằng tiếng Việt, đúng sự thật đang có trong repo, để giáo viên biết dự án đang ở đâu và nên làm gì tiếp. Không đoán: mọi con số phải lấy từ lệnh hoặc file.

## Thu thập (chạy song song được)

1. Dữ liệu bài: `node scripts/check-lessons.js` (số câu, số câu từng dạng, lỗi, cảnh báo, các chỗ ghi cứng danh sách bài có khớp không).
2. Test: `npm test` (nếu chưa có `node_modules` thì `npm install` trước). Ghi rõ đạt hay lỗi, kèm dòng lỗi.
3. Việc còn lại: đọc mục "Việc chưa làm" trong `docs/HANDOVER.md` và "Việc còn lại" trong `README.md`. Đối chiếu với code để biết việc nào thật ra đã xong, ví dụ:
   - Thang độ khó: tìm trường `lv` trong `js/data/*.js` và `S.level` trong `js/quiz.js`.
   - Form góp ý: tìm `feedback` / `góp ý` trong `index.html`, `js/`.
   - Bài mới: so danh sách `js/data/lesson*.js` với mục tiêu bài 13 đến 25.
4. Git: `git status --short`, `git log --oneline -10`, và `git fetch --depth=20 origin` rồi `git status -sb` để biết có commit nào chưa đẩy hay chưa kéo về. Nếu fetch bị chặn, ghi là không kiểm tra được.
5. Nếu người dùng nhắc tới bản đang chạy trên Vercel: hỏi đường dẫn, không tự đoán.

## Báo cáo

Theo mẫu, mỗi ý một dòng, bỏ mục không có gì để nói:

```
Tiến độ hanyu-quiz (ngày …)

Bài đã có: 16 (20 câu, đủ 4 dạng), 17 (…). Chưa có: 13–15, 18–25.
Chất lượng dữ liệu: N lỗi, M cảnh báo (nêu 1–3 cái quan trọng nhất).
Test: đạt / lỗi ở …
Việc dang dở (theo HANDOVER):
  - Thang độ khó: chưa cài / đã cài một phần (…)
  - Form góp ý: …
  - Giáo viên duyệt nội dung: chưa có ghi nhận đã duyệt bài nào
  - Bảng xếp hạng thật: code API có, chưa chạy với Upstash thật (…)
Git: nhánh …, X thay đổi chưa commit, Y commit chưa đẩy.
Gợi ý bước tiếp: 1–3 việc, việc nào có lợi nhất cho buổi học tới đứng đầu.
```

Ghi chú cách nói: người đọc là giáo viên, không phải lập trình viên. Nói "bài 17 có 20 câu" thay vì "LESSONS[17].qs.length = 20". Đường dẫn file chỉ ghi khi cần cho bước tiếp theo.

Nếu thấy `docs/HANDOVER.md` đã lỗi thời (ví dụ ghi "chưa làm" mà code đã có), nói ra và hỏi có muốn cập nhật tài liệu không; không tự sửa.
