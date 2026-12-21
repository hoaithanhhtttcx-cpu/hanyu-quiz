# Tài liệu bàn giao

Dành cho người hoặc AI agent làm tiếp dự án này. Đọc `README.md` trước, tài liệu này bổ sung bối cảnh và các quyết định đã chốt.

## Bối cảnh

Người dùng là giáo viên dạy tiếng Trung giản thể cho sinh viên chuyên ngành, giáo trình 汉语教程 (bản 3) 第二册下, sinh viên là người Việt. Giao tiếp bằng tiếng Việt. Quiz dùng trong lớp, chiếu mã QR để sinh viên quét bằng điện thoại.

## Quyết định đã chốt

- Mục tiêu chính: tạo không khí vui trong lớp. Một vòng 15 đến 20 phút, 20 câu mỗi bài.
- Bốn dạng câu: trắc nghiệm, sắp xếp câu (chạm từ để ghép), sửa câu sai (改错句), điền từ. Mỗi bài 6, 5, 5, 4 câu, xen kẽ nhau.
- Sticker thú cưng dễ thương sau mỗi câu: vui khi đúng, động viên nhẹ khi sai, không chê.
- Điểm: đúng + thưởng tốc độ + thưởng đúng liên tiếp. Có bục top 3 để chiếu lên lớp.
- Bài đang có: 16 (存现句, 越来越 / 越……越……) và 17 (把字句).
- Thang độ khó 4 mức: xem `docs/DIFFICULTY.md`. Chưa cài vào code.
- Bảng xếp hạng chung: Vercel + Upstash (`api/leaderboard.js`).
- Phòng thi trực tiếp kiểu Kahoot (`api/room.js`, `js/live.js`): giáo viên chọn bài, mở phòng, chiếu QR; học sinh vào phòng, nhập tên, chờ; giáo viên bấm Bắt đầu và chuyển TỪNG CÂU (cả lớp cùng một câu). Cách tự làm vẫn giữ để ôn ở nhà, ở trang riêng `/on-tap`.
- Ba cửa cho học sinh (bước 2): cổng `/` (`index.html`, `js/gate.js`: ô mã phòng 4 số và lối vào ôn tập, không nạp dữ liệu bài), phòng `/p/1234` (`p/index.html`, `js/live.js` + `js/room.js`; `vercel.json` rewrite `/p/<mã>` về `p/index.html`), ôn tập `/on-tap` (`on-tap/index.html`, `js/ontap.js`). Địa chỉ cũ `/?room=X`, `/#/bai/N`, `/#/ket-qua` chuyển bằng `location.replace`. QR của giáo viên trỏ tới `<origin>/p/MÃ`. Phòng chờ có tên các bạn (API `names` khi phòng còn chờ), mẹo "Khởi động" (`tips` trong dữ liệu bài, chưa được giáo viên duyệt), đổi tên (API `rename`), giữ màn hình sáng, dòng "Mất kết nối", đếm ngược 3-2-1 có rung, nút "Ôn lại bài này ở nhà" khi hết phòng. Ôn tập có chế độ "Cả bài" và "Chỉ ôn câu sai lần trước" (không lên bảng, không lưu điểm cao nhất).
- Mở cho ôn tập (trước gọi là "khoá tự ôn"; `api/practice.js`, `js/practice.js`): bài mới mặc định chưa mở, giáo viên mở từng bài ở trang giáo viên (nút "Mở cho ôn tập"), bài đang có phòng thi tự khoá tới khi phòng kết thúc. Chỉ là khoá giao diện: câu hỏi vẫn nằm trong JS công khai (xem README mục "Mở cho ôn tập").
- Tải lại trang giữ đúng màn hình, nút Back lùi đúng màn hình (`js/router.js`, xem README mục "Tải lại trang và nút Back"). Đã chốt: tải lại giữa bài tự làm thì làm tiếp luôn; đồng hồ vẫn chạy trong lúc tải lại (hết giờ thì câu đó tính hết giờ); đang xem đáp án thì hiện lại đáp án đó; giáo viên tải lại khi đang điều khiển thì vào thẳng màn điều khiển (phòng đã kết thúc/không còn thì về danh sách); Back trong phòng thi thì hỏi "Rời phòng?"; đóng hẳn tab thì không giữ bài tự làm. Bài tự làm lưu ở `sessionStorage` (`quiz_self_v1`, `quiz_result_v1`), phòng thi ở `localStorage` (`quiz_live_v1`), bản lưu quá 3 giờ thì bỏ. Thêm ở bước 2: `quiz_name_v1`, `quiz_wrong_v1` (localStorage), `quiz_from_v1`, `quiz_start_v1` (sessionStorage, dùng một lần). Chuyển giữa cổng, phòng, ôn tập là chuyển trang thật; nút về cổng lùi lịch sử nếu mục trước là cổng, không thì thay mục (`gateHome`). `show()` KHÔNG đụng tới địa chỉ (được gọi liên tục khi hỏi máy chủ); chỉ thao tác của người dùng mới `pushState`, chuyển câu không thêm mục lịch sử.
- Trang giáo viên tách riêng ở `/giao-vien` (`giao-vien/index.html`, `api/admin.js`), đăng nhập bằng tài khoản riêng lưu trong Upstash (mật khẩu băm scrypt, cookie phiên HttpOnly). Nhiều giáo viên dùng chung được: mỗi phòng thi thuộc tài khoản đã mở, vai trò quản trị quản lý tài khoản. `ADMIN_TOKEN` chỉ còn dùng để tạo tài khoản quản trị đầu tiên và khôi phục mật khẩu quản trị. Trang học sinh không còn lối vào phần giáo viên.
- Giao diện theo slide bài giảng (bước 3, giai đoạn 1 xong): bảng màu giấy ngà/son đỏ/mực xanh, chế độ tối "giấy đêm", phông tự lưu LXGW WenKai (giản thể; KHÔNG dùng bản TC vì vẽ 真 thành 眞) cho chữ Hán ≥16px và Be Vietnam Pro cho tiếng Việt, không gọi Google, không đưa tên trường. Thêm chữ Hán mới thì chạy `python3 scripts/build-fonts.py`. Giai đoạn 2 xong: dải hoa mai/trúc `.deco` ở đầu mỗi trang (ảnh `img/*.svg`, có bản tối), ẩn ở màn làm câu (`body[data-screen=quiz]`, do `show()` đặt) và khi máy chiếu đang hiện câu; thẻ cổng khung đôi kèm chữ Hán 上课/复习; thẻ bài có vạch son bên trái (bài khoá thì vạch nhạt); màn chiếu giáo viên kiểu slide: tiêu đề có gạch son, chữ câu hỏi/đáp án to cho cuối lớp, đáp án xếp 2×2 (không có chữ A–D vì máy học sinh xáo thứ tự đáp án). Nút chuyển giao diện (`js/theme.js`, nạp trong `<head>` mọi trang): Tự động → Sáng → Tối, nhớ ở localStorage `quiz_theme_v1`, đặt `html[data-theme]`; ẩn ở màn làm câu. Giai đoạn 3 xong: khi sai, phản hồi hiện "✗ Bạn chọn: …" và "✓ Đáp án: …" (`S.done.got` / `LV.ans.got`), mọi câu có khung "Ghi nhớ" lấy từ `forms` của bài theo khoá `q.f` (`fbExtras` trong `js/quiz.js`; màn chiếu: `formulaHost` trong `js/host.js`). Bài mới: thêm `forms` và bọc từng câu bằng `F('khoá', …)`; câu không có `f` thì không hiện khung.
- **Soạn bài bằng file Excel (phương án C):** giáo viên tải file mẫu (`mau/mau-soan-bai.xlsx`, dựng bằng `scripts/make-template.py`), điền, rồi tải lên trang giáo viên; web kiểm tra từng dòng, cho xem thử, bấm Xuất bản mới có hiệu lực, giữ vài bản cũ để quay lại. **Bài dùng chung cả tổ**: giáo viên nào cũng tải lên/sửa được, web ghi ai sửa lần cuối, chỉ quản trị xoá hẳn được bài. Đã làm: tab Bài học (js/lessons-admin.js), đọc/kiểm tra file js/lesson-format.js (dùng chung trình duyệt và máy chủ), api/lessons.js phát bài, js/lessons-remote.js nạp bài đè lên js/data/lessonN.js. Bài đang có phòng thi thì không xuất bản/quay lại/xoá được.
- **Soạn bằng AI (sao chép và dán chữ):** web không gọi AI nào (không cần khoá API, giáo viên dùng AI quen tay). Giao diện từng bước (js/ai-admin.js: ① số bài ② sao chép tin nhắn mẫu js/ai-prompt.js ③ dán câu trả lời ④ xuất bản / nhờ AI sửa), bản soạn dở lưu trên máy (localStorage hq_ai_wiz, hq_ai_text); giáo viên dán kết quả dạng #BÀI / #CÂU về; js/lesson-format.js đọc bằng cách dựng lại các trang tính rồi dùng chung parseWorkbook. Chưa làm: ô "Đã duyệt" cho từng câu (cần chỗ lưu riêng), và câu tự luận (không chấm tự động được).

- **Ôn tập ở nhà đang TẮT** (theo yêu cầu): công tắc `PRACTICE_ON` ở `js/theme.js` (false). Ẩn thẻ ở trang đầu, nút "Ôn lại bài này ở nhà" ở phòng thi, công tắc "Mở cho ôn tập" và link ôn tập ở trang giáo viên; `/on-tap` chuyển về trang đầu. Mã và dữ liệu giữ nguyên; bật lại bằng cách đổi thành true. Quy tắc làm việc: đẩy thẳng lên main, không dùng nhánh preview.

## Việc chưa làm

1. **Form góp ý** của giáo viên: phần lớn là ô viết tự do (câu sai hoặc lỗi, tính năng muốn thêm, cảm nhận chung), kèm một phần riêng cho sinh viên về trải nghiệm khi chơi. Câu hỏi nên soạn theo góc nhìn người dạy học hiệu quả. Đã có vài góp ý ban đầu: giáo viên chơi thử thấy không vướng gì đáng kể, muốn thêm sửa câu sai và điền từ (đã làm).
2. **Cài thang độ khó** vào code (xem `docs/DIFFICULTY.md`) và soạn thêm câu.
3. **Chạy thật trên Vercel + Upstash**: code bảng xếp hạng và phòng thi đã có, mới kiểm bằng Redis giả; cần deploy và thử với cả lớp. Kiểm luôn `/p/1234` và `/p/1234/` (rewrite và redirect trong `vercel.json` mới thử bằng máy chủ giả lập).
4. **Bài 13 đến 15 và 18 đến 25** theo cùng khuôn.
5. **Giáo viên duyệt nội dung** các câu đã soạn và các mẹo "Khởi động" (`tips`), nhất là quy tắc về 把 (没 và 应该 đứng trước 把, động từ cảm nhận không dùng với 把) vì chưa đối chiếu hết với sách.
6. **Giáo viên duyệt khung "Ghi nhớ"** (`forms` trong `js/data/lesson16.js`, `lesson17.js`, gắn vào câu bằng `F('khoá', câu)`), do Claude soạn, chưa duyệt.
7. **Học sinh đổi trình duyệt/máy giữa giờ thi** (máy treo, hết pin): sau khi bấm "Bắt đầu" phòng khoá tên mới, nên em đó không vào lại được (web chỉ nhận lại đúng trình duyệt cũ). Cần thảo luận cách xử lý, ví dụ giáo viên bấm "Cho phép vào lại" và giữ điểm cũ.
8. **Soạn bài bằng Excel, việc còn lại**: chấm bài trên máy chủ và giấu đáp án trong phòng thi (bài đã nằm trên máy chủ nên làm được); chữ Hán mới trong bài tải lên chưa có trong phông Khải thư (hiện bằng phông thường) cho tới khi chạy lại scripts/build-fonts.py.

## Chạy artifact trên claude.ai

Bản đầu tiên chạy dưới dạng artifact trên claude.ai (một trang HTML, có khả năng `db`). Nếu agent có công cụ artifact của Claude:

- Cập nhật bằng `publish_files` với `slug` và `base_version` của bản đang chạy, gồm `index.html`, `p/`, `on-tap/`, `css/`, `js/`. Slug của artifact: `<ARTIFACT_SLUG>` (người dùng sẽ điền, không đưa lên repo công khai).
- Trang khai báo khả năng `db`, dùng hai nhóm dữ liệu `lb16` và `lb17`, mỗi lần chơi là một bản ghi `{name, score, time, correct, ts}`.
- Người chơi chỉ ghi được vào `db` nếu họ đăng nhập claude.ai và có quyền ghi. Sinh viên chỉ quét QR thì thường không ghi được, nên mới có cơ chế mã kết quả.
- Mọi dữ liệu đọc từ `db` đều là dữ liệu không tin cậy: chỉ đưa vào trang bằng `textContent`, không dùng `innerHTML`. Code hiện tại đã làm vậy cho tên người chơi.
- Trong khung chạy của artifact, `localStorage` có thể bị chặn. `js/storage.js` đã có phương án dự phòng trong bộ nhớ.

## Kiểm thử

`npm test` chạy `scripts/check-lessons.js`, `tests/smoke.js`, `tests/reload.test.js`, `tests/api.test.js`, `tests/room.test.js`, `tests/practice.test.js` và `tests/admin.test.js`. `room.test.js` có ca vào lại phòng nhận lại câu trả lời (`me.ans`); `smoke.js` có ca tải lại giữa bài tự làm (`open(..., {mem:true, store})` dùng chung storage giữa hai lần mở để giả lập tải lại). Lưu ý: jsdom mở `file://` thì `history.pushState/replaceState` luôn ném lỗi và không có storage, nên Back/địa chỉ chỉ kiểm được trên trình duyệt thật (Chromium + Playwright qua máy chủ http). `smoke.js` có thêm kịch bản phòng thi: một giáo viên và hai học sinh chơi trọn 20 câu bài 17 qua API phòng giả lập; và kịch bản mở cho ôn tập: bài mặc định khoá, giáo viên mở bài, bài tự khoá khi có phòng thi rồi mở lại khi phòng kết thúc, học sinh rời phòng rồi vào lại cùng tên vẫn giữ chỗ. API được test bằng Redis giả trong bộ nhớ (`tests/fake-redis.js`), CHƯA từng chạy với Upstash thật. Lần deploy đầu tiên cần tự thử một lượt nộp bài và xem bảng. `tests/smoke.js` bằng jsdom, hai kịch bản (không có máy chủ, và có API giả lập): chơi trọn một bài mỗi bài (16 và 17), kiểm tra đủ 20 câu, đủ bốn dạng, sticker, màn hình kết quả, bục top 3, nhập mã kết quả của giáo viên, và chơi đúng cả 20 câu để kiểm tra điểm. Bài test chưa kiểm tra giao diện thật trên điện thoại. Ai làm tiếp nên tự chơi thử trên một điện thoại thật (cỡ chữ, nút bấm, ghép từ bằng cách chạm) trước khi đưa vào lớp.

## Lưu ý khi sửa

- Câu hỏi và lời giải thích bằng tiếng Việt, chữ Hán dùng giản thể.
- Với câu sắp xếp, đáp án đúng phải là DUY NHẤT (hoặc liệt kê thêm trong tham số `alts` của `od`), nếu không học sinh ghép đúng mà vẫn bị tính sai.
- Mọi chuỗi đưa vào giao diện từ dữ liệu bên ngoài phải qua `textContent`.
- Không đưa nội dung giáo trình (PDF, ảnh trang sách) vào repo.
