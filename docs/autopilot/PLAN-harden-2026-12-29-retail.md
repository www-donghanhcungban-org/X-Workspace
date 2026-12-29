# Kiểm quyền trước khi đọc CSV

- [x] `T-697` Thành viên thường hoặc module bị tắt không đọc byte và không ghi. Chủ có quyền vẫn nhập được. (nguồn: AUD-CODE-077; files: app/app/[workspaceId]/retail/import/actions.ts, src/retail/csv-import.ts, tests/forms/retail-import-actions.test.ts, tests/security/attack/bola-server-action.test.ts) — Gate: `npx vitest run tests/security/attack/bola-server-action.test.ts tests/forms/retail-import-actions.test.ts tests/retail/csv-import.test.ts`

F-009 nhận tệp CSV nên mở lại BE-FILE-001 và BE-FILE-005. T-697 chỉ kiểm thời điểm ứng dụng gọi `File.arrayBuffer()` sau khi framework nhận FormData. Giới hạn thân yêu cầu vẫn áp dụng trước đó. Khi nhập hợp lệ, dịch vụ dùng cùng dãy byte để phân tích, băm và ghi kích thước, sau đó kiểm lại quyền và module trong giao dịch.

Trước sửa, hai kiểm tra đều ghi nhận một lần đọc khi bị từ chối. Sau sửa, cả hai đều không đọc, nhánh thành công đọc một lần. Còn phải đối chiếu yêu cầu đuôi tệp với F-009 và kiểm các đường tải xuống độc lập.
