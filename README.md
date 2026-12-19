# Quiz ngữ pháp 汉语教程 第二册下

Trang quiz chạy trên điện thoại cho lớp tiếng Trung: học sinh quét mã QR, nhập tên, làm 20 câu mỗi bài, có điểm theo tốc độ, sticker thú cưng và bảng xếp hạng.

Hiện có bài 16 (存现句, 越来越 / 越……越……) và bài 17 (把字句).

Trang chạy phía trình duyệt, không cần build. Chỉ bảng xếp hạng chung cần một hàm nhỏ trên Vercel (thư mục `api/`).

## Chạy thử trên máy

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

Chạy bài test tự động (cần Node 18 trở lên):

```bash
npm install
npm test
```

Kiểm tra dữ liệu câu hỏi (số câu, định dạng, chỗ ghi cứng danh sách bài) và chụp màn hình cỡ điện thoại:

```bash
npm run check                 # node scripts/check-lessons.js; thêm --print 17 để in cả bài
npm run shots -- 17           # cần Playwright, ảnh lưu ở shots/
```

Skill cho Claude Code nằm trong `.claude/skills/`: `/project-status`, `/add-lesson`, `/edit-questions`, `/review-lesson`, `/verify`, `/deploy`.

## Cấu trúc thư mục

```
index.html          Khung trang: 4 màn hình (trang đầu, làm bài, kết quả, giáo viên)
css/style.css       Toàn bộ giao diện, có chế độ tối
js/
  config.js         Thời gian mỗi dạng câu, kho câu hỏi LESSONS
  data/
    helpers.js      Hàm tạo câu: mc, cz, fx, od, mix
    lesson16.js     Dữ liệu bài 16
    lesson17.js     Dữ liệu bài 17
  util.js           Hàm tiện ích, chuyển màn hình
  storage.js        Lưu kết quả trên máy người chơi
  leaderboard.js    Bảng xếp hạng, bục top 3, bảng chung (nếu có)
  quiz.js           Luồng làm bài, đồng hồ, chấm điểm
  stickers.js       Sticker thú cưng vẽ bằng SVG
  result.js         Màn hình kết quả
  teacher.js        Chế độ giáo viên: QR, nhập mã kết quả
  main.js           Gắn sự kiện, khởi động
api/leaderboard.js  Hàm Vercel: bảng xếp hạng chung (Upstash Redis)
tests/              smoke.js (chạy trọn trang bằng jsdom), api.test.js, fake-redis.js
docs/               Thang độ khó, tài liệu bàn giao
```

Các file JS là script thường, nạp theo thứ tự trong `index.html`, dùng chung biến toàn cục. Khi thêm file mới, nhớ thêm thẻ `<script>` đúng thứ tự.

## Thêm một bài mới

1. Tạo `js/data/lesson18.js`:

```js
LESSONS[18]={title:'Bài 18 · …',qs:mix([
  [ /* trắc nghiệm */ mc('Câu hỏi?',['A','B','C','D'],0,'Giải thích ngắn.') ],
  [ /* sắp xếp câu */ od('Nghĩa tiếng Việt.',['từ1','từ2','từ3'],'Giải thích.') ],
  [ /* sửa câu sai  */ fx('Câu sai.',['Câu đúng.','…','…','…'],0,'Giải thích.') ],
  [ /* điền từ       */ cz('Câu có ____.',['đúng','…','…','…'],0,'Giải thích.') ]
])};
```

2. Thêm `<script src="js/data/lesson18.js"></script>` vào `index.html`, sau `lesson17.js`.
3. Thêm một nút chọn bài trong `index.html` (copy nút bài 17, đổi `data-l="18"`), và thêm `[16,17]` thành `[16,17,18]` ở `js/leaderboard.js`, `js/teacher.js`.

Quy ước dữ liệu:

- `mc`, `cz`, `fx`: tham số thứ ba là chỉ số đáp án đúng (đầu tiên là 0). Thứ tự đáp án được xáo khi chơi.
- `od`: mảng từ theo thứ tự ĐÚNG. Các ô từ được xáo khi chơi. Dấu câu cuối không đưa vào.
- Mỗi lần gọi `mix([...])` xen kẽ các nhóm theo vòng tròn nên các dạng câu không dồn cục.

## Cách tính điểm

- Đúng: 100 điểm.
- Thưởng tốc độ: tối đa 50, giảm dần theo thời gian đã dùng.
- Thưởng đúng liên tiếp: từ câu đúng thứ hai liên tiếp, mỗi câu thêm 10 điểm, tối đa 50.
- Hết giờ hoặc sai: 0 điểm, chuỗi đứt.
- Giới hạn thời gian: trắc nghiệm 20 giây, điền từ 15 giây, sửa câu sai 25 giây, sắp xếp câu 45 giây.
- Xếp hạng: điểm giảm dần, bằng điểm thì ai tổng thời gian ít hơn xếp trên. Mỗi tên chỉ tính kết quả tốt nhất.

## Bảng xếp hạng: các lớp dữ liệu

1. **Trên máy người chơi** (`localStorage`): luôn có. Nếu trình duyệt chặn thì giữ tạm trong bộ nhớ trang.
2. **Mã kết quả**: cuối bài mỗi học sinh có một mã dạng `16|Lan|2140|312.4|18` (bài, tên, điểm, giây, số câu đúng). Giáo viên dán vào chế độ giáo viên để lên bảng. Dùng khi không có bảng chung.
3. **Bảng chung trên Vercel** (khuyên dùng): hàm `api/leaderboard.js` lưu điểm vào Upstash Redis. Trang tự phát hiện API; nếu không có thì rơi về lớp 1 và 2 (hoặc về `db` của artifact khi chạy trên claude.ai).

### API `/api/leaderboard`

| Lệnh | Việc làm |
| --- | --- |
| `GET ?lesson=16` | Trả `{ok, lesson, rows}`, tối đa 100 dòng, đã xếp hạng. CDN giữ kết quả 5 giây. |
| `POST` | Body `{id, lesson, name, score, time, correct}`. Mỗi tên chỉ giữ kết quả tốt nhất. |
| `DELETE ?lesson=16` | Xoá bảng của một bài. Cần header `x-admin-token` trùng biến môi trường `ADMIN_TOKEN`. |

Dữ liệu: mỗi bài một hash Redis `lb:<bài>`, trường là tên viết thường, tự hết hạn sau 30 ngày không có ai ghi.

## Triển khai lên Vercel

1. Đẩy repo lên GitHub.
2. Vào Vercel, chọn Add New, Project, import repo. Không cần chọn framework (để "Other"), không cần lệnh build.
3. Trong dự án, vào tab Storage, chọn Marketplace, thêm **Upstash for Redis**, nối vào dự án. Vercel tự đặt `KV_REST_API_URL` và `KV_REST_API_TOKEN`; `api/leaderboard.js` đọc được cả hai tên này và `UPSTASH_REDIS_REST_*`.
4. Vào Settings, Environment Variables, thêm `ADMIN_TOKEN` là một mật khẩu giáo viên tự đặt (dùng cho nút "Xoá bảng").
5. Deploy lại để các biến có hiệu lực.
6. Mở địa chỉ của dự án, vào chế độ giáo viên, thấy dòng "Bảng chung của cả lớp" là đã nối được. Dán địa chỉ vào ô "Đường dẫn quiz", bấm "Tạo mã QR".

Chạy thử cả API trên máy: `npm i -g vercel`, `vercel link`, `vercel env pull`, rồi `vercel dev`.

### Chi phí và hiệu năng

- Phần nặng (vẽ giao diện, chấm điểm, đồng hồ, xếp hạng, vẽ sticker) chạy hết trên máy học sinh; trang là HTML, CSS, JS thuần, không framework, không build.
- Máy chủ chỉ làm hai việc rất nhẹ: ghi một dòng khi học sinh nộp bài, và đọc bảng. Đọc bảng được CDN của Vercel giữ 5 giây, nên cả lớp cùng xem cũng chỉ tốn khoảng một lần gọi Redis mỗi 5 giây mỗi bài. Học sinh chỉ tải bảng một lần sau khi nộp; chỉ màn hình giáo viên tự làm mới.
- Hạn mức miễn phí của Vercel và Upstash chưa được kiểm tra ở bản này; xem trang giá hiện hành trước khi dùng cho lớp đông.

### Giới hạn cần biết

- Điểm do trình duyệt tính rồi gửi lên, nên học sinh biết kỹ thuật có thể gửi điểm giả. API chỉ chặn giá trị bất khả thi (điểm vượt mức tối đa, nhanh hơn 5 giây, tên trống). Với lớp học thì đủ; muốn chặt hơn phải chấm điểm ở máy chủ.
- Chưa có giới hạn số lần gọi theo người dùng.
- Khuyên học sinh dùng biệt danh, vì tên hiện công khai trên bảng.

## Nội dung và bản quyền

Mọi câu hỏi do người soạn tự viết dựa trên điểm ngữ pháp của giáo trình, không sao chép câu của sách, và repo không chứa file giáo trình. Các câu hỏi chưa được giáo viên duyệt đầy đủ, nên cần xem lại trước khi dùng thật, nhất là các quy tắc về 把 ở bài 17.

## Việc còn lại

- Gắn nhãn mức độ khó cho từng câu và cho chọn mức khi chơi (xem `docs/DIFFICULTY.md`).
- Dựng form góp ý (ô viết tự do cho giáo viên, và một phần cho sinh viên).
- Làm tiếp các bài khác (13–15 và 18–25) theo cùng khuôn.
# hanyu-quiz
T
