# Kiểm kê khóa giới hạn yêu cầu xác thực

- [x] `T-705` Đối chiếu migration 0022 với phân loại dữ liệu và kiểm kê. (nguồn: AUD-DATA-009; files: PROJECT.md, docs/compliance/data-inventory.csv, tests/config/data-classification.test.ts) — Gate: `npx vitest run tests/config/data-classification.test.ts`

Ngày 29/12/2026, kiểm tại bản cài từ lockfile. `src/auth/auth.ts` dùng Postgres. Better Auth gọi `createRateLimitKey` với IP hoặc giá trị chung khi thiếu IP và đường dẫn. Trong `better-auth/dist/api/rate-limiter/index.mjs`, `deleteExpiredRows` chạy sau khi đặt lại thành công một bộ đếm hết hạn. Nếu không có lượt như vậy thì dòng cũ có thể còn trong bảng. Cửa sổ đếm 60 giây không bảo đảm thời hạn xóa.
