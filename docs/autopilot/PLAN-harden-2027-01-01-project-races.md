# Ghi dự án và bí danh song song

- [x] `T-745` Kiểm giới hạn dự án, giới hạn bí danh và chống trùng tên chéo hai bảng khi ghi đồng thời trong một workspace. (nguồn: AUD-CODE-007; files: src/auth/members.ts, src/knowledge/service.ts, tests/auth/members.pg.test.ts, docs/autopilot/DECISIONS.md, docs/ops/AUDIT-STATUS.md, PROGRESS.md) — Gate: `npx vitest run tests/auth/members.pg.test.ts tests/knowledge/service.test.ts`
