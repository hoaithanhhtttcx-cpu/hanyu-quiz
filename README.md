# Quiz ngữ pháp 汉语教程 第二册下

Trang quiz chạy trên điện thoại cho lớp tiếng Trung: học sinh quét mã QR, nhập tên, làm 20 câu mỗi bài, có điểm theo tốc độ, sticker thú cưng và bảng xếp hạng.

Hiện có bài 16 (存现句, 越来越 / 越……越……) và bài 17 (把字句).

Học sinh có ba trang ("ba cửa"), giáo viên có một:

| Địa chỉ | Trang | File |
| --- | --- | --- |
| `/` | **Cổng**: hai thẻ "Vào lớp" (ô mã phòng 4 số, gõ đủ 4 số là tự sang phòng) và "Ôn tập ở nhà" | `index.html` |
| `/p/1234` | **Phòng thi trực tiếp** (trên lớp, kiểu Kahoot): QR dẫn thẳng tới đây. Nhập tên, chờ trong phòng (thấy tên các bạn đã vào, mẹo "Khởi động", đổi tên được), giáo viên chuyển từng câu, cả lớp làm cùng một câu, xem đáp án và thứ hạng sau mỗi câu. Xem mục [Phòng thi trực tiếp](#phòng-thi-trực-tiếp-giáo-viên-chuyển-từng-câu). | `p/index.html` |
| `/on-tap` | **Ôn tập ở nhà**: thẻ từng bài có trạng thái ("Được ôn" / "Chờ cô mở" / "Đang thi trên lớp"), điểm cao nhất, số lần làm, "Làm tiếp" bài dở; hai chế độ "Cả bài" và "Chỉ ôn câu sai lần trước" | `on-tap/index.html` |
| `/giao-vien` | Trang giáo viên | `giao-vien/index.html` |

Địa chỉ cũ vẫn chạy: `/?room=1234` chuyển sang `/p/1234`; `/#/bai/16` và `/#/ket-qua` chuyển sang `/on-tap#/bai/16`, `/on-tap#/ket-qua` (thay mục lịch sử, Back không quay về địa chỉ cũ). `/p/1234/` (có `/` cuối) chuyển về `/p/1234`.

Trang chạy phía trình duyệt, không cần build. Bảng xếp hạng chung và phòng thi cần hai hàm nhỏ trên Vercel (thư mục `api/`) cùng Upstash Redis.

## Chạy thử trên máy

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

`python3 -m http.server` không đọc `vercel.json`, nên `/p/1234` báo 404 trên máy; mở `http://localhost:8000/p/?room=1234` thay thế (trang phòng đọc mã từ `/p/<mã>`, `?room=` hoặc `#1234`). Mở file trực tiếp (`file://`) thì các trang dẫn nhau bằng `p/index.html?room=…`, `on-tap/index.html`.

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
index.html          Cổng (/): ô mã phòng, lối vào ôn tập, chuyển địa chỉ cũ. Không nạp dữ liệu bài.
p/index.html        Phòng thi (/p/1234): nhập tên, phòng chờ, làm từng câu, kết quả phòng
on-tap/index.html   Ôn tập ở nhà (/on-tap): thẻ bài, làm bài, kết quả, bảng xếp hạng
giao-vien/index.html  Trang giáo viên (/giao-vien): đăng nhập, phòng thi, mở cho ôn tập, bảng xếp hạng, QR, tài khoản
vercel.json         Rewrite /p/<mã> → p/index.html, bỏ / cuối của /p/<mã>/
css/style.css       Toàn bộ giao diện, có chế độ tối
js/
  config.js         Thời gian mỗi dạng câu, kho câu hỏi LESSONS
  data/
    helpers.js      Hàm tạo câu: mc, cz, fx, od, mix
    lesson16.js     Dữ liệu bài 16
    lesson17.js     Dữ liệu bài 17
  util.js           Hàm tiện ích, chuyển màn hình
  router.js         Địa chỉ từng màn hình, nút Back, bản lưu (tải lại trang vẫn ở đúng màn hình), địa chỉ các trang (pageUrl, goPage)
  storage.js        Lưu kết quả trên máy người chơi
  board.js          Vẽ bục top 3 và các dòng xếp hạng (dùng chung cho ôn tập, phòng thi, giáo viên)
  leaderboard.js    Bảng xếp hạng của trang ôn tập, bảng chung (nếu có)
  quiz.js           Luồng làm bài, đồng hồ, chấm điểm
  stickers.js       Sticker thú cưng vẽ bằng SVG
  result.js         Màn hình kết quả
  live.js           Phòng thi trực tiếp, phía học sinh: vào phòng, phòng chờ (tên, khởi động, đổi tên), giữ màn hình sáng, mất kết nối, đếm ngược, trả lời, kết quả
  room.js           Trang phòng: gắn sự kiện, Back, khởi động
  gate.js           Trang cổng: ô mã phòng, "Quay lại phòng", chuyển địa chỉ cũ
  practice.js       Mở cho ôn tập, phía học sinh: trạng thái từng bài, popup khi bài chưa mở
  ontap.js          Trang ôn tập: thẻ bài, chế độ, làm tiếp, Back, khởi động
  teacher.js        Trang giáo viên: QR, bảng xếp hạng, nhập mã kết quả
  host.js           Trang giáo viên: mở phòng, danh sách phòng đang mở, điều khiển từng câu
  giaovien.js       Trang giáo viên: đăng nhập, tạo tài khoản đầu tiên, mở cho ôn tập, tài khoản, khởi động
api/leaderboard.js  Hàm Vercel: bảng xếp hạng chung (Upstash Redis)
api/room.js         Hàm Vercel: phòng thi trực tiếp (Upstash Redis)
api/practice.js     Hàm Vercel: bài nào được ôn tập, cho học sinh (chỉ đọc)
api/admin.js        Hàm Vercel: mọi việc của giáo viên, cần đăng nhập (tài khoản, phòng thi, mở cho ôn tập, xoá bảng)
tests/              smoke.js (chạy trọn các trang bằng jsdom: cổng, ôn tập, phòng thi, giáo viên, đăng nhập, mở cho ôn tập), reload.test.js (tải lại trang, Back, chuyển giữa các trang), api.test.js, room.test.js, practice.test.js, admin.test.js, fake-redis.js
docs/               Thang độ khó, tài liệu bàn giao
```

Các file JS là script thường, nạp theo thứ tự trong từng trang, dùng chung biến toàn cục:

- `index.html`: `util.js`, `router.js`, `gate.js`.
- `p/index.html`: `config.js`, `data/helpers.js`, các bài, `util.js`, `router.js`, `board.js`, `stickers.js`, `quiz.js`, `live.js`, `room.js`.
- `on-tap/index.html`: `config.js`, `data/helpers.js`, các bài, `util.js`, `router.js`, `storage.js`, `board.js`, `leaderboard.js`, `quiz.js`, `stickers.js`, `result.js`, `practice.js`, `ontap.js`.
- `giao-vien/index.html`: như trước, thêm `board.js`.

Ba trang trong thư mục con dùng đường dẫn `../` và đặt `window.API_BASE='../'` để gọi đúng `/api/`. Khi thêm file mới, nhớ thêm thẻ `<script>` đúng thứ tự.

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

2. Thêm `<script src="../js/data/lesson18.js"></script>` sau `lesson17.js` vào cả ba trang `p/index.html`, `on-tap/index.html`, `giao-vien/index.html`. Cổng `index.html` không nạp bài nào.
3. Thêm một nút chọn bài trong `on-tap/index.html` (copy nút bài 17, đổi `data-l="18"`; trang tự bọc nút thành thẻ bài); đổi `[16,17]` thành `[16,17,18]` ở `js/leaderboard.js` và `tests/smoke.js`.
4. Chạy `npm run check`: mục "Danh sách bài ở các file chưa khớp" chỉ ra chỗ nào còn quên. Trên trang giáo viên, ô chọn bài của phòng thi, danh sách "Mở cho ôn tập" và nút chọn bài của bảng xếp hạng tự lấy mọi bài đã nạp, không cần sửa.
5. Trên bản Vercel, bài mới mặc định chưa mở cho ôn tập: học sinh chỉ làm được trong phòng thi cho tới khi giáo viên mở bài ở trang giáo viên.
6. Tuỳ chọn: thêm `tips:['…','…']` vào `LESSONS[18]` (mỗi mẹo một câu ngắn, ví dụ không lấy từ câu hỏi). Phòng chờ xoay vòng các mẹo này mỗi 6 giây ở khung "Khởi động"; không có `tips` thì khung ẩn.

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
2. **Mã kết quả**: cuối bài mỗi học sinh có một mã dạng `16|Lan|2140|312.4|18` (bài, tên, điểm, giây, số câu đúng). Giáo viên dán vào trang giáo viên để lên bảng. Dùng khi không có bảng chung.
3. **Bảng chung trên Vercel** (khuyên dùng): hàm `api/leaderboard.js` lưu điểm vào Upstash Redis. Trang tự phát hiện API; nếu không có thì rơi về lớp 1 và 2 (hoặc về `db` của artifact khi chạy trên claude.ai).

### API `/api/leaderboard`

| Lệnh | Việc làm |
| --- | --- |
| `GET ?lesson=16` | Trả `{ok, lesson, rows}`, tối đa 100 dòng, đã xếp hạng. CDN giữ kết quả 5 giây. |
| `POST` | Body `{id, lesson, name, score, time, correct}`. Mỗi tên chỉ giữ kết quả tốt nhất. |

Xoá bảng của một bài: trên trang giáo viên (lệnh `clearBoard` của `/api/admin`, cần đăng nhập). `DELETE` không còn dùng (trả 405).

Dữ liệu: mỗi bài một hash Redis `lb:<bài>`, trường là tên viết thường, tự hết hạn sau 30 ngày không có ai ghi.

## Phòng thi trực tiếp (giáo viên chuyển từng câu)

Chơi cả lớp cùng lúc kiểu Kahoot. Cần bản đã deploy lên Vercel có Upstash, và tài khoản giáo viên (mục "Trang giáo viên và tài khoản").

1. Giáo viên đăng nhập ở trang **/giao-vien**, mục **Phòng thi trực tiếp**: chọn bài, bấm **Mở phòng**.
2. Màn hình hiện mã phòng 4 số, mã QR và đường dẫn chữ to (`<tên miền>/p/1234`). Chiếu lên slide.
3. Học sinh quét QR (hoặc mở trang, gõ mã phòng ở thẻ "Vào lớp" của cổng), nhập tên, rồi chờ. Học sinh vào phòng chỉ thấy bài giáo viên chọn. Tên trùng với bạn khác thì phải đổi.
   Trong phòng chờ: thấy tên các bạn đã vào (tên mình tô nổi, kèm "(bạn)"), khung "Khởi động" xoay vòng mẹo ngữ pháp của bài, nút **Đổi tên** (chỉ khi chưa bắt đầu). Màn hình được giữ sáng (Wake Lock, nếu trình duyệt hỗ trợ). Mất kết nối hai lần liên tiếp thì hiện dòng "Mất kết nối…" ở đầu trang, có lại thì tự ẩn.
4. Giáo viên thấy danh sách tên, bấm **Bắt đầu**. Mỗi câu có 3 giây chuẩn bị (số 3-2-1 to giữa màn hình, máy rung nhẹ mỗi số nếu hỗ trợ) để cả lớp bắt đầu cùng lúc; thời gian tính bằng đồng hồ máy chủ.
5. Học sinh trả lời xong thì chờ. Khi hết giờ hoặc mọi bạn đã trả lời, đáp án tự hiện (hoặc giáo viên bấm **Hiện đáp án** sớm): máy học sinh hiện đúng/sai, giải thích và thứ hạng; màn hình giáo viên hiện đáp án và top 5.
6. Giáo viên bấm **Câu tiếp**. Hết câu cuối là bảng kết quả cả phòng có bục top 3; học sinh xem điểm, hạng và các câu cần ôn, kèm nút **Ôn lại bài này ở nhà** (bài đã mở cho ôn tập thì vào thẳng bài đó ở `/on-tap`, chưa mở thì về danh sách bài).

Học sinh tải lại trang vẫn vào lại được phòng với tên cũ; giáo viên tải lại trang thì vẫn đăng nhập, bấm **Điều khiển** ở danh sách **Phòng đang mở** để quay lại phòng (từ máy nào cũng được, miễn đăng nhập đúng tài khoản). Phòng tự hết hạn sau 3 giờ không có thao tác của giáo viên. Mỗi phòng tối đa 55 học sinh.

Mỗi phòng thuộc về tài khoản đã mở nó. Mở phòng mới thì các phòng cũ còn mở **của mình** tự đóng (học sinh còn trong phòng cũ thấy màn hình kết quả); phòng của giáo viên khác không bị đụng tới. Danh sách **Phòng đang mở** hiện phòng của mình (tài khoản quản trị thấy mọi phòng): **Điều khiển**, hoặc **Đóng** (bấm hai lần). Ôn tập ở nhà (`/on-tap`) chỉ làm được bài giáo viên đã mở, theo mục "Mở cho ôn tập" bên dưới.

Nút rời phòng: ở bước nhập tên ghi "Nhầm phòng? Về trang đầu" (cho bạn quét nhầm mã). Đã vào phòng thì ghi "Rời phòng" và phải bấm hai lần mới rời, tránh chạm nhầm. Rời phòng xong thì về cổng; tải lại trang không tự vào lại; mở lại đúng phòng với cùng tên thì vẫn giữ điểm. Còn phòng đang dở (chưa rời, chưa hết, lưu chưa quá 3 giờ) thì cổng hiện nút **Quay lại phòng 1234**.

## Mở cho ôn tập

Để học sinh không xem trước câu hỏi trước giờ thi, trang ôn tập (`/on-tap`) chỉ cho làm bài theo ba quy tắc. Thẻ mỗi bài ghi trạng thái: **Được ôn**, **Chờ cô mở**, **Đang thi trên lớp**.

1. Bài mới mặc định **chưa mở**: học sinh chỉ làm được trong phòng thi giáo viên mở.
   Học sinh chọn chế độ của bài chưa mở thì hiện popup giải thích (bài chưa được mở, hoặc đang thi trên lớp) kèm nút **Nhập mã phòng** (về cổng, con trỏ ở ô mã).
2. Giáo viên đăng nhập ở trang **/giao-vien**, mục **Mở cho ôn tập**, bấm **Mở cho ôn tập** / **Khoá lại** cho từng bài. Máy học sinh cập nhật sau khoảng 15 giây, hoặc ngay khi chọn chế độ.
3. Bài đang có phòng thi thì **tự khoá** tới khi phòng kết thúc (hoặc hết hạn 3 giờ), kể cả khi đã mở cho ôn tập. Phòng kết thúc thì bài trở lại trạng thái giáo viên đã chọn.

Hai chế độ: **Cả bài** (20 câu, lên bảng xếp hạng, lưu điểm trên máy) và **Chỉ ôn câu sai lần trước** (chỉ các câu sai ở lần làm gần nhất của bài đó; không lên bảng xếp hạng, không lưu điểm cao nhất; làm đúng câu nào thì câu đó ra khỏi danh sách). Nút ôn câu sai chỉ hiện khi còn câu sai.

Không có máy chủ (mở file trên máy, artifact trên claude.ai) thì không khoá gì, học sinh tự làm được mọi bài.

Giới hạn: câu hỏi và đáp án vẫn nằm trong file JS công khai (`js/data/lessonN.js`), nên khoá này chỉ chặn ở giao diện. Người biết mở mã nguồn trang vẫn đọc được. Muốn chặn hẳn thì máy chủ phải giữ câu hỏi và gửi từng câu khi giáo viên chuyển câu.

### API `/api/practice`

| Lệnh | Việc làm |
| --- | --- |
| `GET` | Trả `{ok, open:[16], live:[17]}`: bài giáo viên đã mở, bài đang có phòng thi. Bài được ôn tập khi có trong `open` và không có trong `live`. CDN giữ 3 giây. |

Chỉ có `GET`. Mở/khoá bài: lệnh `practice` của `/api/admin` (cần đăng nhập).

Dữ liệu: hash Redis `practice` (bài đã mở) và hash `live` (mã phòng đang mở → bài, giờ hết hạn, tài khoản chủ phòng), do `api/room.js` ghi khi mở, điều khiển và kết thúc phòng.

### API `/api/room`

| Lệnh | Việc làm |
| --- | --- |
| `GET ?code=1234` | Trạng thái công khai (bài, câu đang làm, giờ bắt đầu/hết giờ, số người; khi còn chờ thì kèm `names`: tên đã vào theo thứ tự vào phòng, tối đa 200; khi hiện đáp án thì kèm bảng xếp hạng). `join` cũng trả `room` kèm `names` khi còn chờ. CDN giữ 1 giây, nên cả lớp hỏi mỗi 1,5 giây cũng chỉ tốn khoảng một lần gọi Redis mỗi giây. |
| `POST {action:'rename', code, name, pid, newName}` | Đổi tên khi phòng còn đang chờ. Lỗi: `400 pid`/`name`, `409 state` (đã bắt đầu hoặc đã hết), `403 player` (không phải tên của mình), `409 name-taken`. Trả `{ok, me:{name}, room}`. |
| `POST {action:'join'}` / `{action:'answer'}` | Học sinh vào phòng / trả lời (mỗi câu một lần, trong giờ). Vào lại (tải lại trang, cùng `pid`) thì `join` trả thêm `me.ans = {qi, ok, pts, bonus}` nếu đã trả lời câu đang làm (bản ghi cũ chỉ có `"1"` thì trả `{qi, answered:true}`). `GET` không bao giờ có dữ liệu riêng của học sinh vì bị CDN giữ chung. |

API này chỉ còn phần của học sinh. Mở phòng, xem danh sách tên, điều khiển và đóng phòng nằm ở `/api/admin` (bảng bên dưới).

Giới hạn: đúng/sai do máy học sinh chấm rồi gửi lên (như bảng xếp hạng). Tối đa 200 người một phòng.

## Trang giáo viên và tài khoản

Trang học sinh (`/`) không còn lối vào phần giáo viên. Giáo viên vào **`/giao-vien`** (ví dụ `https://<dự-án>.vercel.app/giao-vien`) và đăng nhập bằng tài khoản riêng.

- **Lần đầu**: chưa có tài khoản nào thì trang hiện **Tạo tài khoản quản trị đầu tiên**. Nhập mã `ADMIN_TOKEN` (biến môi trường trên Vercel), tên đăng nhập và mật khẩu (ít nhất 8 ký tự).
- **Vai trò**: *quản trị* tạo, xoá tài khoản giáo viên và đặt lại mật khẩu cho họ (mục **Tài khoản giáo viên**); *giáo viên* làm mọi việc dạy học (phòng thi, mở cho ôn tập, xoá bảng, QR) nhưng không quản lý tài khoản. Ai cũng tự đổi được mật khẩu của mình.
- **Phiên đăng nhập** giữ 12 giờ kể từ lần dùng cuối, tải lại trang không phải đăng nhập lại. Đổi mật khẩu thì các máy khác đang đăng nhập tài khoản đó bị đăng xuất.
- **Quên mật khẩu**: giáo viên nhờ quản trị đặt lại. Quản trị quên mật khẩu thì bấm **Quên mật khẩu tài khoản quản trị?** ở màn đăng nhập, nhập `ADMIN_TOKEN` và mật khẩu mới.
- **Chặn đoán mật khẩu**: sai 5 lần với một tài khoản (hoặc 30 lần từ một máy) thì khoá 15 phút.
- `ADMIN_TOKEN` giờ chỉ dùng để tạo tài khoản quản trị đầu tiên và khôi phục mật khẩu quản trị. Nên đặt là chuỗi dài, ngẫu nhiên, và không dùng làm mật khẩu tài khoản.

Mở `giao-vien/index.html` trực tiếp trên máy (không có máy chủ) thì trang chạy chế độ "trên máy": không cần đăng nhập, chỉ có QR, bảng xếp hạng trên máy và nhập mã kết quả.

### API `/api/admin`

Mọi lệnh trừ `setup`, `login`, `logout` cần cookie phiên (`hq_sess`: HttpOnly, Secure, SameSite=Strict, chỉ gửi tới `/api/admin`). Thiếu phiên thì trả 401 `{error:'login', needSetup}`. Lệnh POST có header `Origin` khác tên miền trang thì bị từ chối.

| Lệnh | Việc làm |
| --- | --- |
| `POST {action:'setup', token, username, password}` | Tạo tài khoản quản trị đầu tiên, hoặc đặt lại mật khẩu quản trị; cần `ADMIN_TOKEN`. Đăng nhập luôn. |
| `POST {action:'login', username, password}` / `{action:'logout'}` | Đăng nhập / đăng xuất. |
| `GET ?a=me` | Tài khoản đang đăng nhập `{name, role}`. |
| `GET ?a=rooms` | Phòng đang mở của mình (quản trị: mọi phòng). |
| `GET ?a=room&code=1234` | Trạng thái phòng cho giáo viên: danh sách tên, số bạn đã trả lời. |
| `POST {action:'createRoom', lesson}` | Mở phòng; tự đóng các phòng cũ còn mở của mình. Trả `code`, `closed`, `room`. |
| `POST {action:'start'│'reveal'│'next'│'end'│'closeRoom', code, qi}` | Điều khiển / đóng phòng của mình (quản trị: mọi phòng). Phòng của người khác trả 403. |
| `POST {action:'practice', lesson, open}` | Mở/khoá bài cho ôn tập. |
| `POST {action:'clearBoard', lesson}` | Xoá bảng xếp hạng của một bài. |
| `POST {action:'password', old, password}` | Đổi mật khẩu của mình. |
| `GET ?a=users`, `POST {action:'createUser'│'deleteUser'│'resetPassword', …}` | Chỉ quản trị: quản lý tài khoản. Không xoá được chính mình. |

Dữ liệu: hash Redis `accounts` (tên đăng nhập → vai trò, muối, mật khẩu băm bằng scrypt), khoá `sess:<sha256 của cookie>` cho mỗi phiên (hết hạn 12 giờ), khoá `lf:*` đếm lần đăng nhập sai (hết hạn 15 phút). Không lưu mật khẩu gốc.

## Giao diện và phông chữ

Phối màu theo slide bài giảng: nền giấy ngà, tiêu đề son đỏ (#8A1C1C), chữ Việt mực xanh (#1C2E4A), đúng xanh lá (#0B5D2A), sai đỏ (#A30F0F), khung nâu (#6B4A3A). Chế độ tối "giấy đêm" theo cài đặt máy; nút tròn ở góc trên (trừ màn làm câu) đổi lần lượt Tự động → Sáng → Tối và nhớ lựa chọn trên máy (`js/theme.js`). Biến màu ở đầu `css/style.css`; mọi cặp màu chữ/nền đạt tương phản WCAG AA.

Trang trí hoa mai và trúc (`img/*.svg`, vẽ đơn giản, có bản cho chế độ tối) nằm trong dải riêng ở đầu trang, không đè chữ, và ẩn ở màn làm câu cho học sinh tập trung. Màn chiếu của giáo viên dùng chữ to, đáp án xếp 2×2.

Phản hồi theo kiểu trang 注释 của slide: khi sai hiện "✗ Bạn chọn: …" và "✓ Đáp án: …"; mọi câu có khung "Ghi nhớ" (công thức ngữ pháp). Công thức khai báo một lần trong `forms` của bài và gắn vào câu bằng `F('khoá', câu)` (xem `js/data/lesson16.js`).

Phông tự lưu trong `fonts/` (không gọi Google Fonts khi học sinh mở trang), giấy phép SIL OFL 1.1 kèm theo:
- **LXGW WenKai** (Khải thư, bản giản thể) cho chữ Hán từ 16px trở lên. Chỉ chứa các chữ đang dùng (~40 KB). Chữ Hán nhỏ hơn 16px dùng phông không chân cho dễ đọc. Dấu câu Trung lấy từ phông máy.
- **Be Vietnam Pro** cho tiếng Việt.

Một dòng lẫn Việt–Hán tự dùng đúng phông cho từng chữ (phông Khải chỉ nhận chữ Hán qua `unicode-range`), không cần đánh dấu gì trong dữ liệu bài.

Thêm bài hoặc thêm chữ Hán mới vào giao diện thì chạy lại: `pip install fonttools brotli` rồi `python3 scripts/build-fonts.py`, commit thư mục `fonts/`. Lần đầu script tải bản phông đầy đủ vào `.font-cache/` (không đưa lên git).

## Tải lại trang và nút Back

Tải lại trang (F5, kéo xuống trên điện thoại, trình duyệt tự tải lại khi quay về tab) thì vẫn ở đúng màn hình trước đó; nút Back của điện thoại lùi đúng một màn hình. Chuyển giữa các trang học sinh (cổng, phòng, ôn tập) là chuyển trang thật; quay về cổng bằng nút trên trang thì lùi lịch sử nếu mục trước là cổng (không chồng thêm mục), không thì thay mục hiện tại. Code ở `js/router.js` (router nhỏ tự viết: `pushState`/`replaceState` + `popstate`, không thư viện), `js/gate.js`, `js/room.js`, `js/ontap.js` (khởi động, Back ở từng trang), `js/quiz.js`, `js/result.js`, `js/live.js`, `js/host.js`, `js/giaovien.js`.

| Địa chỉ | Màn hình | Tải lại thì | Back thì |
| --- | --- | --- | --- |
| `/` | Cổng | Cổng; có phòng dở thì nút **Quay lại phòng 1234**; có bài ôn dở trong tab thì ghi chú dưới thẻ "Ôn tập ở nhà". Không tự chuyển sang phòng (kể cả khi Back về từ phòng, trang lấy từ bfcache) | Rời trang |
| `/on-tap` | Danh sách bài ôn tập | Danh sách; có bài dở trong tab thì khung "Làm tiếp câu 7/20" nằm trong thẻ bài đó (kèm dòng "Đồng hồ của câu đang làm vẫn chạy") với nút **Làm tiếp** / **Bỏ bài này** (bấm hai lần mới bỏ) | Về cổng |
| `/on-tap#/bai/16` | Đang làm bài 16 (cả bài một địa chỉ, chuyển câu không thêm mục lịch sử) | Làm tiếp đúng câu, cùng chế độ, cùng thứ tự đáp án, cùng điểm; đang xem đáp án thì hiện lại đáp án đó | Về danh sách, bài dở vẫn giữ; Forward vào lại |
| `/on-tap#/ket-qua` | Kết quả | Vẽ lại kết quả, không nộp lên bảng chung lần nữa | Về danh sách |
| `/p/1234` | Phòng thi (QR, hoặc gõ mã ở cổng) | Tự vào lại phòng (cùng tên, cùng `pid`), đúng giai đoạn: chờ, đếm ngược, đang làm câu, "Đã trả lời, chờ đáp án", xem đáp án, hết bài | Chưa vào phòng: về cổng. Đã vào: hỏi **Rời phòng?** (hộp hỏi giữ 12 giây; Back lần nữa hoặc bấm Rời phòng thì rời) |
| `/giao-vien/` | Trang giáo viên | Trang giáo viên | Rời trang |
| `/giao-vien/#/phong/1234` | Đang điều khiển phòng | Vào thẳng màn điều khiển (phòng không bị bắt đầu lại hay nhảy câu) | Về trang giáo viên, phòng vẫn chạy; Forward vào lại |

**Lưu gì, ở đâu** (mỗi bản lưu có số phiên bản `v` và mốc thời gian `at`; cũ hơn 3 giờ, hỏng hoặc khác phiên bản thì bỏ, không báo lỗi):

- `sessionStorage` (riêng từng tab, đóng tab là mất), khoá `quiz_self_v1`: bài ôn dở: tên, bài, chế độ (`mode`: `full` hoặc `wrong`) và các câu được chọn (`idx`, chỉ khi ôn câu sai), thứ tự đáp án đã xáo (`perm`: chỉ số gốc, khi nạp dựng lại từ `LESSONS`), câu đang làm, điểm, số câu đúng, tổng thời gian, chuỗi đúng, các câu đã làm, giờ bắt đầu câu (`qAt` bằng `Date.now()`, nên đồng hồ vẫn chạy trong lúc tải lại hoặc lúc ở danh sách bài), và `done` nếu đang xem đáp án. Ghi lại ngay sau mỗi lần chấm, chuyển câu (chấm, lưu, rồi mới vẽ).
- `sessionStorage`, khoá `quiz_result_v1`: kết quả vừa làm (có `id` để tô dòng của mình, chế độ `mode`, câu sai theo chỉ số gốc trong bài, đã nộp được chưa). Được ghi TRƯỚC khi nộp lên bảng chung.
- `sessionStorage`, khoá `quiz_from_v1`: cổng ghi ngay trước khi chuyển sang phòng, để trang phòng biết mục trước là cổng (nút về cổng thì lùi lịch sử thay vì chồng mục). Dùng một lần.
- `sessionStorage`, khoá `quiz_start_v1`: nút "Ôn lại bài này ở nhà" ghi bài cần mở, trang ôn tập đọc rồi vào thẳng chế độ "Cả bài". Dùng một lần.
- `localStorage`, khoá `quiz_name_v1`: tên dùng lần trước, điền sẵn ở phòng và trang ôn tập.
- `localStorage`, khoá `quiz_wrong_v1`: `{16:[2,6,…]}`, câu sai lần làm gần nhất của mỗi bài (chỉ số gốc), cho chế độ "Chỉ ôn câu sai lần trước".
- `localStorage`, khoá `quiz_live_v1` (dùng chung các tab): `{code, name, pid, left?}` như trước (đổi tên trong phòng chờ thì `name` đổi theo), thêm `v, at, perm, log` (câu đã làm, đúng/sai), `pick` (đáp án đã chọn ở câu hiện tại), `ended` (đang ở màn hết bài). Máy chủ giữ diễn biến phòng và câu trả lời (`me.ans` của `join`).
- Trang giáo viên không lưu gì thêm: mã phòng nằm trên địa chỉ, phòng và phiên đăng nhập ở máy chủ.

**Chống gian lận khi tải lại**: cùng thứ tự đáp án; câu đã trả lời không làm lại được (kể cả Back rồi Forward); hết giờ trong lúc tải lại thì câu đó tính hết giờ (0 điểm, đứt chuỗi, cộng đủ thời gian của câu); tải lại màn kết quả không nộp thêm; phòng thi không gửi câu trả lời lần hai.

**Không khôi phục** khi: đã bấm Rời phòng (QR lại thì điền sẵn tên, không tự vào); phòng đã hết hạn hoặc không còn (báo ngắn, ẩn ô nhập tên, xoá bản lưu); giáo viên đóng phòng khi chưa bắt đầu câu nào (báo "Giáo viên đã đóng phòng", không hiện màn kết quả 0 điểm); bài ôn bị khoá trong lúc đi vắng (về danh sách với hộp khoá như khi chọn chế độ); phiên giáo viên hết hạn (về đăng nhập, địa chỉ giữ `#/phong/1234`, đăng nhập xong vào lại đúng phòng); giáo viên tải lại khi phòng đã kết thúc, đã đóng hoặc là phòng của người khác (về danh sách phòng kèm câu báo); bản lưu cũ hơn 3 giờ hoặc hỏng; đã đóng hẳn tab (bài tự làm mất); trình duyệt chặn storage (trang vẫn chạy, chỉ không khôi phục). Mở file trên máy (`file://`): mọi lệnh history/storage đều bọc `try`, trang chạy như trước.

## Triển khai lên Vercel

1. Đẩy repo lên GitHub.
2. Vào Vercel, chọn Add New, Project, import repo. Không cần chọn framework (để "Other"), không cần lệnh build.
3. Trong dự án, vào tab Storage, chọn Marketplace, thêm **Upstash for Redis**, nối vào dự án. Vercel tự đặt `KV_REST_API_URL` và `KV_REST_API_TOKEN`; `api/leaderboard.js` đọc được cả hai tên này và `UPSTASH_REDIS_REST_*`.
4. Vào Settings, Environment Variables, thêm `ADMIN_TOKEN`: một chuỗi dài, ngẫu nhiên, chỉ dùng để tạo tài khoản quản trị đầu tiên và khôi phục mật khẩu quản trị.
5. Deploy lại để các biến có hiệu lực.
6. Mở `https://<dự-án>.vercel.app/giao-vien`, tạo tài khoản quản trị đầu tiên bằng `ADMIN_TOKEN`. Thấy dòng "Bảng chung của cả lớp" là đã nối được. Ô "Đường dẫn quiz" đã điền sẵn trang học sinh, bấm "Tạo mã QR".
7. Mở `https://<dự-án>.vercel.app/p/1234` và `/p/1234/`: phải hiện trang phòng (báo "Không tìm thấy phòng 1234"), không phải trang 404 của Vercel. Nếu 404 thì `vercel.json` chưa được áp dụng.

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

## Soạn bài bằng Excel

Trang giáo viên → tab **Bài học** → **⬇ File mẫu**, điền trong Excel (trang "📖 Hướng dẫn" có cách điền), rồi **⬆ Tải file lên** (hoặc kéo file vào). Web báo lỗi theo số dòng, cho xem thử từng câu, bấm **Xuất bản** mới có hiệu lực. Mỗi bài có (trong **⋯**) **Tải file Excel**, **Bản trước** (giữ 5 bản), **Xoá** (chỉ quản trị). Bài tải lên lưu trong Redis và thay bài cùng số trong `js/data/`. File mẫu dựng lại bằng `python3 scripts/make-template.py 16 mau/mau-soan-bai.xlsx`.

**Soạn bằng AI:** tab Bài học → thẻ **🤖 Soạn bằng AI**, đi theo 4 bước, mỗi màn hình một việc: ① gõ số bài (tên bài, điểm ngữ pháp, số câu nằm trong "Tuỳ chọn thêm", đóng sẵn) ② **Sao chép tin nhắn mẫu**, mở ChatGPT / Gemini / Claude, dán, đính kèm giáo trình ③ dán câu trả lời của AI (dán là tự kiểm tra, cùng luật với file Excel) ④ ổn thì **Xuất bản**; có lỗi thì **Sao chép tin nhắn sửa lỗi** gửi AI, dán câu AI sửa vào ô sửa (tự thay đúng câu). Mỗi câu trong phần xem thử có nút **🔁 Đổi câu này**. Đóng giữa chừng thì lần sau web hỏi "Tiếp tục / Bỏ bản này". Mỗi bài trong danh sách: **✏️ Sửa**, **🤖 Nhờ AI kiểm tra** (cả hai mở thẳng bước ④ với bài đó), **⋯** (Tải file Excel, Bản trước, Xoá). File Excel có trang "🤖 Soạn bằng AI" (cùng tin nhắn mẫu) và cột "Trang giáo trình". Tin nhắn mẫu: `js/ai-prompt.js`; đọc chữ AI, ghép, ghi file Excel: `js/lesson-format.js`; giao diện: `js/ai-admin.js`.

## Việc còn lại

- Gắn nhãn mức độ khó cho từng câu và cho chọn mức khi chơi (xem `docs/DIFFICULTY.md`).
- Dựng form góp ý (ô viết tự do cho giáo viên, và một phần cho sinh viên).
- Làm tiếp các bài khác (13–15 và 18–25) theo cùng khuôn.
- Chạy thử phòng thi trên Vercel + Upstash thật với cả lớp (mới kiểm bằng máy chủ giả lập), nhất là rewrite `/p/<mã>` của `vercel.json`.
- Giáo viên duyệt các mẹo "Khởi động" (`tips` trong `js/data/lesson16.js`, `lesson17.js`).
- Giáo viên duyệt khung "Ghi nhớ" (`forms` trong dữ liệu bài 16, 17).
