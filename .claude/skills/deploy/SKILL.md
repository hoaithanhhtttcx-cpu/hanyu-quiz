---
name: deploy
description: Đưa hanyu-quiz lên Vercel (kèm Upstash Redis cho bảng xếp hạng chung) và kiểm tra bản đang chạy - checklist trước deploy, các bước trên Vercel, biến môi trường, thử nộp bài thật, xoá bảng sau buổi học. Dùng khi người dùng nói "deploy", "đưa lên Vercel", "cập nhật bản đang chạy", "bảng xếp hạng không lưu", hoặc /deploy.
---

# Deploy lên Vercel

Kiến trúc: trang tĩnh (không build) + một hàm `api/leaderboard.js` lưu điểm trong Upstash Redis. Chi tiết API và giới hạn: `README.md` mục "Triển khai lên Vercel" và "Giới hạn cần biết".

## 0. Hiểu tình huống trước

Hỏi nếu chưa rõ:
- Dự án Vercel đã có chưa? Nối với repo GitHub `hoaithanhhtttcx-cpu/hanyu-quiz` (tự deploy khi đẩy lên `main`) hay deploy bằng CLI?
- Tài khoản Vercel có thể khác tài khoản GitHub: Vercel kết nối GitHub qua Login Connections; ở gói Hobby, tác giả commit phải là tài khoản GitHub đã nối với Vercel đó, nếu không deploy bị chặn.

Agent KHÔNG tự đăng nhập Vercel, không tạo hay xem token, không đặt biến môi trường thay người dùng. Agent chuẩn bị code, đưa checklist, và kiểm tra bản đang chạy qua đường dẫn công khai nếu mạng cho phép.

## 1. Trước khi deploy

1. Chạy skill `verify` (ít nhất `npm test` phải đạt).
2. `git status`: mọi thay đổi muốn đưa lên đã commit. Đẩy lên GitHub chỉ khi người dùng đồng ý. Nếu push bị từ chối vì quyền, đó là quyền của Claude với repo (cần cài Claude GitHub App cho repo hoặc nối lại GitHub trong claude.ai), không phải lỗi code; báo người dùng.
3. Không có bí mật trong repo: `.env*` và `.vercel/` nằm trong `.gitignore`; giá trị `ADMIN_TOKEN` không xuất hiện trong code hay README.
4. `.vercelignore` loại `tests` khỏi bản deploy. Thư mục `scripts/` và `.claude/` vô hại nhưng có thể thêm vào `.vercelignore` nếu muốn gọn.

## 2. Lần đầu trên Vercel (người dùng làm, agent hướng dẫn)

1. Vercel, Add New, Project, import repo. Framework Preset: Other. Không có lệnh build, Output Directory để trống.
2. Storage, Marketplace, thêm **Upstash for Redis**, nối vào dự án (Vercel tự đặt `KV_REST_API_URL`, `KV_REST_API_TOKEN`; API cũng đọc `UPSTASH_REDIS_REST_URL/TOKEN`).
3. Settings, Environment Variables: thêm `ADMIN_TOKEN` (chuỗi dài, ngẫu nhiên; chỉ dùng để tạo tài khoản quản trị đầu tiên và khôi phục mật khẩu quản trị).
4. Redeploy để biến môi trường có hiệu lực.
5. Người dùng mở `<url>/giao-vien`, tạo tài khoản quản trị đầu tiên bằng `ADMIN_TOKEN`, rồi tạo tài khoản cho giáo viên khác nếu cần. Agent không cần biết token hay mật khẩu.

Cách khác không qua tích hợp Git: `npm i -g vercel`, `vercel link`, `vercel env pull`, `vercel --prod` (người dùng chạy trên máy họ).

## 3. Kiểm tra bản đang chạy

Với đường dẫn người dùng đưa (ví dụ `https://<dự-án>.vercel.app`):

1. `curl -s '<url>/api/leaderboard?lesson=16'` trả `{"ok":true,...}`. Lỗi 500 thường là thiếu biến Upstash hoặc chưa redeploy.
2. `curl -s -o /dev/null -w '%{http_code}' '<url>/api/admin?a=me'` phải trả 401 (chưa đăng nhập). Người dùng mở `<url>/giao-vien`, đăng nhập: phải thấy "Bảng chung của cả lớp, tự cập nhật mỗi 5 giây" và nút xoá bảng.
3. Chơi thử một lượt với tên thử, thấy "Đã lưu lên bảng xếp hạng chung", rồi xem bảng trên máy khác.
4. Xoá dữ liệu thử: nút "Xoá bảng bài này" ở trang giáo viên (người dùng bấm, đã đăng nhập).

Đây là lần đầu API chạy với Upstash thật (HANDOVER ghi chưa từng thử): ghi lại kết quả và cập nhật `docs/HANDOVER.md` mục Kiểm thử khi đã xác nhận.

Nếu mạng của phiên không tới được `*.vercel.app`, nói rõ và đưa người dùng các bước trên để họ tự thử.

## 4. Trước và sau buổi học

- Trước: tạo QR ở trang giáo viên (`/giao-vien`) bằng đường dẫn production (không phải đường dẫn preview của nhánh).
- Sau: xoá bảng bài vừa chơi nếu muốn buổi sau bắt đầu lại; dữ liệu tự hết hạn sau 30 ngày không có ai ghi.
- Hạn mức miễn phí Vercel/Upstash chưa được kiểm tra: khuyên người dùng xem trang giá hiện hành trước lớp đông.
