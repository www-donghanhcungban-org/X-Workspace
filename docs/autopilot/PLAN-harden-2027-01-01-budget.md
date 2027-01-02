# Chặn trước khi gửi vượt ngân sách byte

- [x] `T-774` Tính cả dữ liệu sắp gửi dưới khóa workspace. (nguồn: AI-OBS-003; files: src/ai/gateway.ts, tests/ai/budget.test.ts, tests/ai/budget.pg.test.ts, docs/autopilot/DECISIONS.md) — Gate: `npx vitest run tests/ai/budget.test.ts tests/ai/budget.pg.test.ts`
