# Kiểm đích và phiên bản bỏ nháp

- [x] `T-679` Yêu cầu mã hội thoại ở biên máy chủ, so lại đích khi bỏ nháp, chặn phiên bản ngoài miền int4 trước truy vấn. Thử thiếu đích, sai hội thoại, v2 đến sau v3 và 2147483648. Mọi lần từ chối phải giữ nháp và hàng đợi (nguồn: audit:AUD-CODE-069, AUD-CODE-070; files: src/actions/drafts.ts, tests/actions/, tests/conversations/ai-draft.test.ts, tests/security/authz-isolation.test.ts, docs/ops/AUDIT-STATUS.md) — Gate: `npx vitest run tests/actions/discard-after-queue.test.ts -t 'AUD-CODE-069|AUD-CODE-070'`
