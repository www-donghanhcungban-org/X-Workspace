# Ngân sách chờ khi thử gửi lại qua SocialAPI

- [x] `T-674` Nếu Retry-After vượt ngân sách thì không phát lại POST. Đếm các lần gọi transport khi gửi tin ở hai phía của ngưỡng 30 giây; giữ hợp đồng GET và điều kiện xác nhận chưa gửi theo D-165 (nguồn: AC-RM-12, D-195; files: src/providers/socialapi/client.ts, tests/providers/send.test.ts, docs/specs/F-002-provider-accounts.md) — Gate: `npx vitest run tests/providers/send.test.ts tests/providers/socialapi tests/actions/unknown.test.ts`
