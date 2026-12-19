# Quiz ngữ pháp 汉语教程 第二册下

Trang quiz chạy trên điện thoại cho lớp tiếng Trung: học sinh quét mã QR, nhập tên, làm 20 câu mỗi bài, có điểm theo tốc độ, sticker thú cưng và bảng xếp hạng.

Hiện có bài 16 (存现句, 越来越 / 越……越……) và bài 17 (把字句).

Hai cách chơi:

- **Phòng thi trực tiếp** (trên lớp, kiểu Kahoot): giáo viên chọn bài, mở phòng và chiếu mã QR; học sinh quét mã, nhập tên rồi chờ. Giáo viên bấm Bắt đầu và chuyển từng câu, cả lớp làm cùng một câu một lúc, xem đáp án và thứ hạng sau mỗi câu. Xem mục [Phòng thi trực tiếp](#phòng-thi-trực-tiếp-giáo-viên-chuyển-từng-câu).
- **Tự làm** (ôn ở nhà): học sinh mở trang, tự chọn bài, làm theo tốc độ riêng, kết quả lên bảng xếp hạng chung.

Trang chạy phía trình duyệt, không cần build. Bảng xếp hạng chung và phòng thi cần hai hàm nhỏ trên Vercel (thư mục `api/`) cùng Upstash Redis.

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
index.html          Khung trang: 6 màn hình (trang đầu, làm bài, kết quả, giáo viên, vào phòng thi, điều khiển phòng thi)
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
  live.js           Phòng thi trực tiếp: học sinh vào phòng, giáo viên điều khiển từng câu
  practice.js       Khoá tự ôn: bài nào học sinh được tự làm ở trang đầu
  main.js           Gắn sự kiện, khởi động
api/leaderboard.js  Hàm Vercel: bảng xếp hạng chung (Upstash Redis)
api/room.js         Hàm Vercel: phòng thi trực tiếp (Upstash Redis)
api/practice.js     Hàm Vercel: khoá/mở bài cho tự ôn (Upstash Redis)
tests/              smoke.js (chạy trọn trang bằng jsdom, cả phòng thi và khoá tự ôn), api.test.js, room.test.js, practice.test.js, fake-redis.js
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
3. Thêm một nút chọn bài trong `index.html` (copy nút bài 17, đổi `data-l="18"`) và nút `data-tl="18"` ở bảng xếp hạng của chế độ giáo viên; đổi `[16,17]` thành `[16,17,18]` ở `js/leaderboard.js`, `js/teacher.js`, `tests/smoke.js`.
4. Chạy `npm run check`: mục "Danh sách bài ở các file chưa khớp" chỉ ra chỗ nào còn quên. Ô chọn bài của phòng thi và danh sách "Cho học sinh tự ôn" tự lấy mọi bài đã nạp, không cần sửa.
5. Trên bản Vercel, bài mới mặc định khoá tự ôn: học sinh chỉ làm được trong phòng thi cho tới khi giáo viên mở bài trong chế độ giáo viên.

Với Claude Code, skill `/add-lesson 18` làm các bước trên (soạn câu, nối bài, kiểm tra).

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
- Trong phòng thi: cùng cách tính, nhưng thời gian đo bằng đồng hồ máy chủ, tính từ lúc câu bắt đầu (sau 3 giây chuẩn bị). Không kịp trả lời thì 0 điểm và đứt chuỗi. Bằng điểm thì xét tổng thời gian của các câu trả lời đúng.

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

## Phòng thi trực tiếp (giáo viên chuyển từng câu)

Chơi cả lớp cùng lúc kiểu Kahoot. Cần bản đã deploy lên Vercel có Upstash và `ADMIN_TOKEN`.

1. Giáo viên vào **Chế độ giáo viên**, mục **Phòng thi trực tiếp**: chọn bài, nhập mật khẩu (`ADMIN_TOKEN`), bấm **Mở phòng**.
2. Màn hình hiện mã phòng 4 số và mã QR (đường dẫn `…/?room=1234`). Chiếu lên slide.
3. Học sinh quét QR (hoặc mở trang, nhập mã phòng ở trang đầu), nhập tên, rồi chờ. Học sinh vào phòng chỉ thấy bài giáo viên chọn. Tên trùng với bạn khác thì phải đổi.
4. Giáo viên thấy danh sách tên, bấm **Bắt đầu**. Mỗi câu có 3 giây chuẩn bị để cả lớp bắt đầu cùng lúc; thời gian tính bằng đồng hồ máy chủ.
5. Học sinh trả lời xong thì chờ. Khi hết giờ hoặc mọi bạn đã trả lời, đáp án tự hiện (hoặc giáo viên bấm **Hiện đáp án** sớm): máy học sinh hiện đúng/sai, giải thích và thứ hạng; màn hình giáo viên hiện đáp án và top 5.
6. Giáo viên bấm **Câu tiếp**. Hết câu cuối là bảng kết quả cả phòng có bục top 3; học sinh xem điểm, hạng và các câu cần ôn.

Học sinh tải lại trang vẫn vào lại được phòng với tên cũ; giáo viên tải lại trang thì vào Chế độ giáo viên, bấm "Quay lại phòng đang mở". Phòng tự hết hạn sau 6 giờ.

Mở phòng mới thì mọi phòng cũ còn mở tự đóng (học sinh còn trong phòng cũ thấy màn hình kết quả). Nút **Xem các phòng đang mở** (cần mật khẩu) liệt kê các phòng chưa kết thúc: **Quay lại** phòng mở từ máy này, hoặc **Đóng** phòng (bấm hai lần). Cách tự làm cũ (chọn bài, làm theo tốc độ riêng) vẫn giữ để ôn ở nhà, nhưng bị khoá theo mục "Khoá tự ôn" bên dưới.

Nút rời phòng: ở bước nhập tên ghi "Nhầm phòng? Về trang đầu" (cho bạn quét nhầm mã). Đã vào phòng thì ghi "Rời phòng" và phải bấm hai lần mới rời, tránh chạm nhầm. Rời phòng xong, tải lại trang không tự vào lại; mở lại đúng phòng với cùng tên thì vẫn giữ điểm.

## Khoá tự ôn

Để học sinh không xem trước câu hỏi trước giờ thi, chế độ tự làm ở trang đầu bị khoá theo ba quy tắc:

1. Bài mới mặc định **khoá**: học sinh chỉ làm được trong phòng thi giáo viên mở.
   Học sinh bấm **Bắt đầu** vào bài đang khoá thì hiện popup giải thích (bài chưa được mở, hoặc đang thi trên lớp) kèm nút **Nhập mã phòng**.
2. Giáo viên vào **Chế độ giáo viên**, mục **Cho học sinh tự ôn**, nhập mật khẩu (`ADMIN_TOKEN`) và bấm **Mở cho tự ôn** / **Khoá lại** cho từng bài. Máy học sinh cập nhật sau khoảng 15 giây, hoặc ngay khi bấm Bắt đầu.
3. Bài đang có phòng thi thì **tự khoá** tới khi phòng kết thúc (hoặc hết hạn 6 giờ), kể cả khi đã mở cho tự ôn. Phòng kết thúc thì bài trở lại trạng thái giáo viên đã chọn.

Không có máy chủ (mở file trên máy, artifact trên claude.ai) thì không khoá gì, học sinh tự làm được mọi bài.

Giới hạn: câu hỏi và đáp án vẫn nằm trong file JS công khai (`js/data/lessonN.js`), nên khoá này chỉ chặn ở giao diện. Người biết mở mã nguồn trang vẫn đọc được. Muốn chặn hẳn thì máy chủ phải giữ câu hỏi và gửi từng câu khi giáo viên chuyển câu.

### API `/api/practice`

| Lệnh | Việc làm |
| --- | --- |
| `GET` | Trả `{ok, open:[16], live:[17]}`: bài giáo viên đã mở, bài đang có phòng thi. Bài được tự ôn khi có trong `open` và không có trong `live`. CDN giữ 3 giây. |
| `POST` | Body `{lesson, open:true\|false}`, header `x-admin-token`. Trả trạng thái mới. |

Dữ liệu: hash Redis `practice` (bài đã mở) và hash `live` (mã phòng đang mở → bài, giờ hết hạn), do `api/room.js` ghi khi mở, điều khiển và kết thúc phòng.

### API `/api/room`

| Lệnh | Việc làm |
| --- | --- |
| `GET ?code=1234` | Trạng thái công khai (bài, câu đang làm, giờ bắt đầu/hết giờ, số người; khi hiện đáp án thì kèm bảng xếp hạng). CDN giữ 1 giây, nên cả lớp hỏi mỗi 1,5 giây cũng chỉ tốn khoảng một lần gọi Redis mỗi giây. |
| `GET ?code=1234&host=1` | Cho giáo viên: danh sách tên, số bạn đã trả lời. Header `x-host-key`. |
| `GET ?list=1` | Các phòng đang mở (mã, bài, trạng thái, số người). Header `x-admin-token`. |
| `POST {action:'create'}` | Mở phòng; cần `x-admin-token`. Trả mã phòng, khoá điều khiển (lưu trên máy giáo viên) và `closed`: các phòng cũ vừa được tự đóng. |
| `POST {action:'close', code}` | Đóng (kết thúc) một phòng; cần `x-admin-token`, không cần khoá điều khiển. |
| `POST {action:'join'}` / `{action:'answer'}` | Học sinh vào phòng / trả lời (mỗi câu một lần, trong giờ). |
| `POST {action:'start'│'reveal'│'next'│'end'}` | Giáo viên điều khiển; header `x-host-key`. |

Giới hạn: đúng/sai do máy học sinh chấm rồi gửi lên (như bảng xếp hạng). Tối đa 200 người một phòng.

## Triển khai lên Vercel

1. Đẩy repo lên GitHub.
2. Vào Vercel, chọn Add New, Project, import repo. Không cần chọn framework (để "Other"), không cần lệnh build.
3. Trong dự án, vào tab Storage, chọn Marketplace, thêm **Upstash for Redis**, nối vào dự án. Vercel tự đặt `KV_REST_API_URL` và `KV_REST_API_TOKEN`; `api/leaderboard.js` đọc được cả hai tên này và `UPSTASH_REDIS_REST_*`.
4. Vào Settings, Environment Variables, thêm `ADMIN_TOKEN` là một mật khẩu giáo viên tự đặt (dùng để mở phòng thi, khoá/mở tự ôn và cho nút "Xoá bảng").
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
- Chạy thử phòng thi trên Vercel + Upstash thật với cả lớp (mới kiểm bằng máy chủ giả lập).
