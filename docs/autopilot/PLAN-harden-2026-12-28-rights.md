# Lịch sử giao việc trong tệp tài khoản

- [x] `T-668` Xuất thông tin trạng thái của chính người dùng khi còn là chủ workspace. Không xuất nội dung, mã nhạy cảm hay thông tin người khác. Kiểm tra khi mất quyền và workspace có nhiều chủ (nguồn: blueprint:STD-PRIV-004; files: src/retention/account.ts, tests/tasks/account-lifecycle.test.ts, e2e/rights.spec.ts, app/app/account/page.tsx, docs/openapi.yaml) — Gate: `npx vitest run tests/tasks/account-lifecycle.test.ts tests/retention/rights.test.ts tests/config/api-contract.test.ts`

Giữ STD-PRIV-004 mở đến khi nghiệm thu các quyền qua Hermes. Tệp không chứa nội dung công việc hoặc thông tin định danh Telegram.
