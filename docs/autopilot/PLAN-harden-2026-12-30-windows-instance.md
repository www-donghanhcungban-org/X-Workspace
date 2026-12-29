# Kênh gọi cửa sổ Windows theo hồ sơ

- [x] `T-715` Bỏ tên pipe chung trên Windows, giữ một chủ cho mỗi hồ sơ và kiểm tra phục hồi sau khi tiến trình bị dừng. (nguồn: AUD-CODE-049; files: companion/instance.ts, companion/README.md, tests/companion/instance-race.test.ts, tests/companion/companion.test.ts, tests/companion/windows-control.mjs) — Gate: `node tests/companion/windows-control.mjs`

Ngày 30/12/2026, trên Windows Node v26.7.0, năm lần chạy với thư mục thử đều có một chủ và ba yêu cầu, hồ sơ thứ hai không nhận nhầm, tệp không hợp lệ được giữ nguyên và chủ mới lấy lại khoá sau khi dừng đột ngột. Linux Node v24.21.0 đạt 94 ca Companion.

Kiểm ACL của thư mục thử mới dưới hồ sơ Windows bằng Get-Acl cho thấy chỉ tài khoản hiện tại, SYSTEM và Administrators có quyền. Không thử đăng nhập tài khoản thứ hai. Không kết luận mọi máy đều có cùng ACL. D-210 bỏ hẳn kênh named pipe từng được nêu ở #223.

D-211 bổ sung ca chủ thoát trước lượt đọc. Bên gửi chờ chủ nhận yêu cầu hoặc lấy lại khoá. Năm lần chạy Windows đạt sau sửa. Node 26.7 trên Windows nằm ngoài dải hỗ trợ của dự án. Node 24.21 trên Linux đạt 94 ca.
