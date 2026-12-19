---
name: review-lesson
description: Rà soát nội dung một bài quiz hanyu-quiz như một giáo viên tiếng Trung khó tính - tìm đáp án sai, đáp án nhiễu cũng đúng, câu sắp xếp ghép được nhiều cách, lỗi chữ phồn thể, giải thích sai hoặc mơ hồ, độ khó lệch - và xuất báo cáo cho giáo viên duyệt. Chỉ đọc, không sửa. Dùng khi người dùng nói "kiểm tra nội dung", "duyệt bài", "rà câu hỏi", "check bài 17", hoặc /review-lesson N.
argument-hint: "<số bài | all>"
---

# Kiểm tra nội dung bài

Skill này CHỈ đọc và báo cáo. Không sửa file câu hỏi; muốn sửa thì sau khi giáo viên xem báo cáo, dùng skill `edit-questions`.

## 1. Kiểm tra máy móc

`node scripts/check-lessons.js` (lỗi định dạng, số câu, chữ có thể phồn thể, ô từ lặp, chỗ ghi cứng danh sách bài). Ghi lại mọi LỖI và CẢNH BÁO của bài đang xét.

## 2. Đọc từng câu

`node scripts/check-lessons.js --print N` rồi xét từng câu theo các câu hỏi sau. Xét THẬT, mỗi câu một lượt, không đọc lướt:

1. **Đáp án đúng có thật sự đúng?** Ngữ pháp, từ vựng, lượng từ, vị trí 了/着/过, bổ ngữ.
2. **Có đáp án nhiễu nào cũng chấp nhận được không?** Đây là lỗi hay gặp nhất. Ví dụ câu chữ 把 vẫn đúng khi bỏ 了 trong câu mệnh lệnh; lượng từ khác vẫn dùng được trong khẩu ngữ.
3. **Câu sắp xếp**: thử các cách xếp khác (đổi vị trí trạng ngữ thời gian/nơi chốn, chủ ngữ, 也/都...). Cách nào đúng ngữ pháp mà không nằm trong `alts` là lỗi chấm oan.
4. **Câu sửa sai**: câu gốc có thật là sai không? Có đúng một lỗi không? Đáp án sửa có sửa đúng lỗi đó không (không phải đổi sang câu khác nghĩa)?
5. **Giải thích**: đúng quy tắc chưa, có nói quá tuyệt đối không ("luôn luôn", "không bao giờ" khi thực tế có ngoại lệ), tiếng Việt tự nhiên chưa.
6. **Nghĩa tiếng Việt** ở câu sắp xếp có khớp câu tiếng Trung không.
7. **Độ khó** theo `docs/DIFFICULTY.md`: ước lượng mức 1–4 cho từng câu.
8. **Chữ**: giản thể, dấu câu Trung (。，？) trong câu Trung.

Những quy tắc HANDOVER đã đánh dấu cần đối chiếu (ví dụ bài 17: 没 và 应该 đứng trước 把; động từ cảm nhận không dùng với 把): xét kỹ và nêu ngoại lệ nếu có (ví dụ 把 … 忘了, 把 … 看成).

Nói rõ mức chắc chắn của mỗi nhận xét. Đừng biến sở thích văn phong thành lỗi. Khi không chắc, ghi "cần giáo viên xác nhận" thay vì khẳng định.

## 3. Báo cáo

Viết báo cáo tiếng Việt, ưu tiên những gì ảnh hưởng tới học sinh:

```
Rà soát Bài N · … (ngày …)
Tóm tắt: X lỗi chắc chắn, Y chỗ cần giáo viên xác nhận, Z góp ý nhỏ. Độ khó ước lượng: … (phân bố mức 1–4).

Lỗi chắc chắn (học sinh sẽ bị chấm sai):
  Câu k (dạng): <trích câu> — vấn đề — đề xuất sửa
Cần giáo viên xác nhận:
  …
Góp ý nhỏ (giải thích, văn phong):
  …
Kiểm tra tự động: …
```

Số câu dùng theo thứ tự `--print` (thứ tự học sinh gặp). Kèm một đoạn trích chữ Hán để giáo viên nhận ra câu.

Nếu báo cáo dài hoặc người dùng muốn gửi cho giáo viên khác, đề nghị đưa thành một trang/tài liệu để chia sẻ; câu hỏi có đáp án không nên đưa vào nơi công khai trước buổi học. Không lưu báo cáo vào repo công khai nếu người dùng không yêu cầu.
