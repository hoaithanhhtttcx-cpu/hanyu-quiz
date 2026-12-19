# Thang độ khó câu hỏi

Thang này đã được giáo viên đồng ý, dùng để khi yêu cầu "làm bài mức khá" thì mọi người hiểu cùng một nghĩa. Thang bám theo HSK và theo giáo trình 汉语教程 quyển 2.

| Mức | Tương đương | Đặc điểm |
|---|---|---|
| Dễ | HSK 3 | Chỉ kiểm tra nhận biết, dùng từ trong bài, câu ngắn dưới 10 chữ. Mỗi câu có một chỗ trống hoặc một lỗi, đáp án gần như hiển nhiên nếu đã nghe giảng. Sắp xếp câu 4 đến 5 từ. |
| Trung bình | HSK 4 (đầu) | Bám sát bài tập trong sách. Câu dài khoảng 10 đến 15 chữ, một điểm ngữ pháp trọng tâm, đáp án nhiễu là lỗi người học hay mắc. Sắp xếp câu 6 đến 7 từ. |
| Khá | HSK 4 (đầy đủ) | Một câu có thể kết hợp hai điểm ngữ pháp (ví dụ 把 với bổ ngữ xu hướng). Có từ vựng ngoài bài nhưng quen thuộc. Các đáp án gần giống nhau, phải hiểu quy tắc chứ không đoán được. Sắp xếp câu 8 đến 9 từ. |
| Khó | HSK 5 | Câu dài, nhiều mệnh đề, phải phân biệt sắc thái giữa các cấu trúc gần nghĩa, có tình huống ngữ cảnh. Câu sai có lỗi tinh tế, không nằm ở chỗ dễ thấy. Sắp xếp câu từ 10 từ trở lên. |

Độ khó cũng đi kèm thời gian: mức dễ có nhiều thời gian hơn, mức khó ít hơn một chút. Chưa chốt con số cụ thể.

## Hiện trạng trong code

Chưa có. Các câu hiện tại chưa gắn nhãn mức, và nhìn chung nằm quanh mức dễ đến trung bình. Giáo viên từng nói muốn nâng lên khoảng HSK 4, tức mức trung bình đến khá.

## Gợi ý cách làm

1. Thêm trường `lv` (1 đến 4) cho mỗi câu. Cách gọn nhất: thêm tham số cuối cho `mc`, `cz`, `fx`, `od` trong `js/data/helpers.js`, hoặc nhóm câu theo mức trong từng file bài.
2. Thêm bộ chọn mức ở trang đầu (`index.html`), lưu vào `S.level` trong `js/quiz.js`.
3. Khi bắt đầu bài (`startQuiz` trong `js/quiz.js`), chỉ bốc các câu đúng mức, hoặc bốc theo tỉ lệ mức.
4. Nếu muốn bảng xếp hạng công bằng, tách bảng theo mức (đổi tên nhóm dữ liệu thành `lb16-lv2`…) hoặc nhân điểm theo mức.
5. Cần soạn thêm câu cho đủ 20 câu mỗi mức mỗi bài. Soạn xong phải để giáo viên duyệt.
