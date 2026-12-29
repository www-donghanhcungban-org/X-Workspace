# Thông báo khi workspace đạt giới hạn dự án

- [x] `T-708` Hiện lý do ở cấp biểu mẫu khi không thể tạo thêm dự án. Kiểm cả tên trùng và quyết định đã bị thay thế. (nguồn: AUD-XFEAT-001; files: src/actions/labels.ts, tests/actions/labels.test.ts, tests/forms/documents-actions.test.ts) — Gate: `npx vitest run tests/actions/labels.test.ts tests/forms/documents-actions.test.ts`

Ở b6999bc2, chỉ project_limit còn hiện lỗi xung đột chung. Giữ thông báo cố định để không lộ nội dung lỗi nội bộ.
