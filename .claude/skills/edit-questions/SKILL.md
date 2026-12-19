---
name: edit-questions
description: Thêm, sửa, thay hoặc xoá câu hỏi trong một bài đã có của hanyu-quiz (js/data/lessonN.js) - sửa đáp án, viết lại giải thích, đổi câu quá dễ/quá khó, sửa theo góp ý của giáo viên. Dùng khi người dùng nói "sửa câu", "câu số X sai", "đổi câu", "thêm câu khó hơn", "giáo viên góp ý", hoặc /edit-questions.
argument-hint: "<số bài> <việc cần làm>"
---

# Soạn / sửa câu hỏi trong bài đã có

## 1. Xác định đúng câu

Số thứ tự câu người dùng nói ("câu 5") thường là thứ tự lúc chơi hoặc trong bản in, không phải dòng trong file, vì `mix()` xen kẽ các nhóm. Cách tìm:
- `node scripts/check-lessons.js --print N` in câu theo thứ tự sau khi mix (chính là thứ tự `LESSONS[N].qs`, cũng là thứ tự học sinh gặp; đáp án trong mỗi câu thì được xáo khi chơi).
- Tìm chữ Hán hoặc cụm từ của câu đó trong `js/data/lessonN.js` để ra dòng thật.
- Nếu người dùng chỉ mô tả ("câu về 把 với 看见"), tìm theo nội dung và đọc lại câu cho họ xác nhận trước khi sửa, khi có nhiều câu giống.

Trong file, câu nằm trong 4 nhóm theo thứ tự: trắc nghiệm `mc`, sắp xếp `od`, sửa câu sai `fx`, điền từ `cz`.

## 2. Sửa

Chữ ký hàm (`js/data/helpers.js`):
- `mc(đề, [4 lựa chọn], chỉ_số_đúng, giải_thích)`
- `cz('câu có ____', [4 lựa chọn], chỉ_số_đúng, giải_thích)` (đề tự thêm "Chọn từ điền vào chỗ trống: ", 15 giây)
- `fx('câu sai', [4 cách sửa], chỉ_số_đúng, giải_thích)` (25 giây)
- `od('nghĩa tiếng Việt', [ô từ theo thứ tự đúng], giải_thích, [chuỗi ghép khác được chấp nhận])` (45 giây)

Quy tắc nội dung giống skill `add-lesson` mục 1: giản thể, đúng 4 lựa chọn không trùng, nhiễu sai chắc chắn, `od` không có dấu câu cuối và đáp án duy nhất hoặc có `alts`, giải thích tiếng Việt nêu được quy tắc.

Giữ khuôn 6/5/5/4: thay câu thì thay cùng dạng. Nếu người dùng muốn đổi tỉ lệ dạng câu, làm theo nhưng báo rằng smoke test chỉ đòi đủ 4 dạng, còn `check-lessons` sẽ cảnh báo lệch khuôn.

Nếu sửa câu có thể làm sai điểm ngữ pháp đã ghi trong giải thích của câu khác cùng bài, đọc cả bài để giữ nhất quán.

Mức độ khó: dùng thang trong `docs/DIFFICULTY.md`. Khi được yêu cầu "khó hơn", nói rõ câu mới thuộc mức nào và vì sao.

## 3. Kiểm tra và báo lại

1. `node scripts/check-lessons.js` (0 lỗi) và `npm test`.
2. Gửi người dùng bảng trước / sau cho mỗi câu đã sửa (in bằng `--print`), kèm lý do. Câu nào bạn không chắc về ngữ pháp thì nói thẳng là cần giáo viên xác nhận.
3. Không commit hay đẩy trừ khi được bảo.
