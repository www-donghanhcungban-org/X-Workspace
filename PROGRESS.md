# PROGRESS.md — X-Workspace

## Đang làm

- Vòng harden: `docs/autopilot/PLAN-harden-2026-11-23.md` (D-017). PR #37 đã merge vào `main`.
- PR #41 (gộp công cụ khung 3.37.0, nhánh `fix/reconcile-framework-upgrade`) đã giải xung đột với `main` (PR #42 marketing research đã merge), đẩy `19e5c2a`, CI xanh toàn bộ (gate/e2e/CodeQL/gitleaks/npm-audit/pr-policy…), `mergeStateStatus: CLEAN`. PR chạm hook/agent/xt.yaml nên `merge_hard_exceptions: human` — **chờ chủ dự án merge PR #41**.
- `loop verify --all` chạy xong (`.autopilot/verified.json`): T-517/T-518/T-526/T-522/T-584 đã ghi bằng chứng xanh trong phiên này (một số lần đỏ đầu là do máy chia sẻ tài nguyên với một phiên Claude Code khác cùng lúc chạy gate nặng trên repo khác — 10s hook timeout ở `beforeEach createTestDb` khắp nhiều file test không liên quan, không phải hồi quy thật; T-517 ghi lại Gate với `--maxWorkers=4` cho lần chạy này, lệnh npm script gốc không đổi).
- T-521 và phần e2e của T-550 (`floor --run`) còn ĐỎ cục bộ: chromium headless shell thiếu thư viện hệ thống (`libnspr4.so`…); `npx playwright install --with-deps` cần `sudo apt` — bị bộ phân loại Auto chặn (Undermining Oversight, không phải lỗi mã). CI (GitHub Actions) đã cài đủ deps và xanh (xem check `e2e` của PR #41), nên đây là giới hạn riêng của sandbox phiên này, không chặn merge.
- PLAN hiện đã tick hết T-501..T-531, T-550, T-560..T-562, T-570, T-580..T-585, T-584 — không còn task mở trong PLAN-harden.

## Tiếp theo

1. **Cần chủ dự án merge PR #41** (`gh pr merge 41`) — ngoại lệ cứng người merge vì PR chạm hook/agent/xt.yaml.
2. Sau khi merge: `/audit delta`, trả nợ review, `release-check --json` → `loop next-step`, GO-NO-GO (§5 người ký).
3. T-521/T-550 (e2e cục bộ): cài lại trong môi trường có quyền `sudo apt` (hoặc ảnh container đã có sẵn Playwright system deps) rồi `xt.py loop record --task T-521 -- '<Gate>'`; không chặn merge vì CI đã xanh.
4. Dọn: tắt/xoá Postgres tạm cổng 55433 (db xw_e2e) nếu còn.

## Quyết định

- D-001..D-034 ở `docs/autopilot/DECISIONS.md`. Mới: D-031 phạm vi VN-only, D-032 duyệt 5 spec theo code thật, D-033 hợp đồng API (oasdiff/redocly chưa có nên 4 MUST chuyển cho người), D-034 lỗi `0011.down.sql`
- D-042: cập nhật danh tính 174 ca cho năm khóa nghiệm thu sau rà độc lập; `acceptance_lock` PASS với JUnit mới.
- Lỗi thật: `drizzle/0011_evidence_message_link.down.sql` bỏ cột `message_id` nhưng để lại dòng `evidence_items.source='message'` → migrator không tiến lại được (CHECK 23514). Migration nằm trong khoá v1.0.0 nên không sửa tại chỗ; test `tests/db/migration-data.test.ts` ghi nhận, RUNBOOK ghi bước dọn. Người duyệt ngoại lệ sửa down + cập nhật khoá

## Bàn giao phiên

- Nền: `main` @ `541928a`; nhánh làm việc `fix/reconcile-framework-upgrade`. Lệnh kiểm: `.xtemplates/scripts/dev-task.sh gate-fast` exit 0; `acceptance check --json` exit 0; kiểm guard nguồn v3.37.0 89 test exit 0.
- Chưa xác minh: SocialAPI và GitHub với khoá thật; Dockerfile/compose chưa build thật (không có Docker); các thẻ AC trong `e2e/` chưa chạy ở phiên này vì cần `E2E_DATABASE_URL`; luật VN (Luật 91/2025, NĐ 356/2025) mới đối chiếu nguồn thứ cấp, chưa với bản gốc
- Cần người (đã `loop defer`): T-009 `.env.example`; T-108 gỡ di sản projects-template; T-209/T-306/T-406 khoá thật; T-540..T-542 chữ ký GO-NO-GO; CMP-VN-004/006/007, CMP-AUDIT-010 (hồ sơ chuyển dữ liệu, diễn tập vi phạm, DSAR có due_at, đối chiếu Luật 91/2025 với bản gốc); WF-REL-004/007, OPS-DEPLOY-003/004 (diễn tập rollback artifact, smoke ở pipeline deploy, N−1); DB-BACKUP-002, OPS-DR-008; BASE-REPO-006, WF-REL-003, XC-OSS-007 (tag chú thích, ruleset tag, SHA256SUMS/SBOM); STD-API-008, STD-PROC-003, QA-INT-007, BE-API-001 (thêm oasdiff/redocly vào CI)
- Nâng Node 26 ("nâng luôn"): chưa làm, cần chủ dự án xác nhận nghĩa; chỉ làm sau CI xanh, commit riêng
