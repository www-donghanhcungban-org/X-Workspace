# PLAN harden — Facebook Page và cổng phát hành

> Duyệt: D-066 · Nền: main c37a99f · Blueprint: BLUEPRINT.md

Mục tiêu: kết nối Messenger của Facebook Page có thể kiểm thử an toàn, hiển thị đúng khả năng và giới hạn, sau đó xác minh với Page thử được ủy quyền. Không bao gồm Messenger cá nhân hay tự động gửi tin.

Các PR đi theo hàng đợi; không coi test giả lập là bằng chứng quyền Meta. Dữ liệu hoặc khóa thật và merge ngoại lệ cứng theo quy định dự án. Mỗi lát có đường lùi; không ghi bí mật hay tin thật vào Git.

## Task

### Lát 1 — nền kiểm thử và bảo mật

- [x] `T-635` Xác thực chữ ký webhook Meta trên bytes gốc; từ chối bí mật rỗng và chữ ký sai định dạng (files: src/providers/facebook/webhook-signature.ts, tests/providers/facebook-webhook-signature.test.ts) — Gate: `npx vitest run tests/providers/facebook-webhook-signature.test.ts`
- [x] `T-634` Sửa AUD-SEC-006 🟠: đã kiểm xóa owner đồng thời trên PostgreSQL 16 với TEST_DATABASE_URL. #54 khóa workspace. #200 dùng FK RESTRICT theo D-160 thay cho lockUser của nhánh fix/mvp-account-race (nguồn: audit:AUD-SEC-006; files: src/auth/, src/retention/, tests/auth/) — Gate: `npx vitest run tests/auth/members.pg.test.ts`

### Lát 2 — kết nối và nhận tin

- [ ] `T-636` Quản lý kết nối Page, quyền và token theo workspace; kiểm thiếu quyền và reconnect không nhân đôi (files: src/connections/, src/providers/facebook/, tests/providers/facebook/) — Gate: `npx vitest run tests/providers/facebook/connection.test.ts`
- [ ] `T-637` Adapter đọc hội thoại và tin, xác thực đầu vào và phân trang; báo lỗi quyền thay vì inbox rỗng (sau: T-636; files: src/providers/facebook/, tests/providers/facebook/) — Gate: `npx vitest run tests/providers/facebook/read.test.ts`
- [ ] `T-638` Webhook Page có xác thực, phân tuyến đúng tài khoản, lưu bền và chống trùng (sau: T-635, T-636; files: src/providers/facebook/, src/inbox/, app/api/webhooks/, tests/providers/facebook/) — Gate: `npx vitest run tests/providers/facebook/webhook.test.ts`
- [ ] `T-639` Backfill có checkpoint, thể hiện giới hạn lịch sử và kiểm trùng với webhook (sau: T-637, T-638; files: src/inbox/, tests/providers/facebook/) — Gate: `npx vitest run tests/providers/facebook/sync.test.ts`

### Lát 3 — gửi và nghiệm thu

- [ ] `T-640` Gửi phản hồi do người dùng chọn, kiểm policy và giữ unknown khi kết quả mơ hồ (sau: T-639; files: src/providers/facebook/, src/actions/, tests/providers/facebook/) — Gate: `npx vitest run tests/providers/facebook/send.test.ts`
- [ ] `T-641` Nghiệm thu với Meta app và Page thử được ủy quyền; lưu bằng chứng đã che, không lưu token hoặc nội dung thật (sau: T-639; files: docs/work/2026-12-01-multichannel-messaging-plan/) — Gate: `test -s docs/work/2026-12-01-multichannel-messaging-plan/facebook-pilot-evidence.md`
- [ ] `T-642` Kiểm phát hành, đối chiếu MUST và review sau khi các lát đã merge (sau: T-640, T-641; files: docs/autopilot/, GO-NO-GO.md) — Gate: `python3 .xtemplates/scripts/xt.py release-check`

Phụ thuộc bên ngoài: app/Page thử, quyền Meta và dữ liệu thử được chủ tài khoản cho phép; không có thì hoãn T-641, không giả chứng cứ. Các mục blueprint, hạ tầng và phát hành chưa giải quyết được tiếp tục theo kết quả release-check và kế hoạch harden tiếp theo.
