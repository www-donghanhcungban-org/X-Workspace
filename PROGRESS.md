# PROGRESS.md — X-Workspace

## Đang làm

- Vòng harden: `docs/autopilot/PLAN-harden-2026-11-23.md` (D-017). PR #37 đã merge vào `main`; trạng thái vòng cục bộ chưa bật.
- Đang xử lý bản cập nhật công cụ quy trình trên nhánh `fix/reconcile-framework-upgrade`: gộp hook, giữ quyền sở hữu theo ADR-0003, khôi phục nhận diện AC theo D-036. Bản nguồn v3.37.0 đã xác minh attestation, commit `297e7bf5d1fd8f84f8fb4bb9d297522294f85d98`.
- Xong từ T-501 đến T-531, T-550 (floor xanh), T-560 (5 spec F-001..F-005 có AC truy vết test, lint spec), T-561 (API-CONTRACT + OpenAPI + test so khớp), T-580/T-581 (migration trên dữ liệu, diễn tập rollback DB)
- PLAN hiện đánh dấu xong T-582, T-585, T-583 và T-570; T-584 còn mở.

- Theo D-035, kiểm tra tấn công bổ sung được ghi ở T-585; xem sổ audit và test hiện hành để đối chiếu các phát hiện còn mở.

## Tiếp theo

1. T-584 (`blueprint-status --run` + `audit check --strict`) sau khi xử lý PR công cụ; T-583 và T-570 đã đánh dấu hoàn tất trong PLAN.
2. Sau đó: `/audit delta`, trả nợ review, `release-check --json` → `loop next-step`, GO-NO-GO (§5 người ký)
3. Theo dõi PR công cụ qua `xt.py pr next` và `merge-watch` theo cấu hình nhánh đích.
4. Dọn: tắt/xoá Postgres tạm cổng 55433 (db xw_e2e) nếu còn

## Quyết định

- D-001..D-034 ở `docs/autopilot/DECISIONS.md`. Mới: D-031 phạm vi VN-only, D-032 duyệt 5 spec theo code thật, D-033 hợp đồng API (oasdiff/redocly chưa có nên 4 MUST chuyển cho người), D-034 lỗi `0011.down.sql`
- D-042: cập nhật danh tính 174 ca cho năm khóa nghiệm thu sau rà độc lập; `acceptance_lock` PASS với JUnit mới.
- Lỗi thật: `drizzle/0011_evidence_message_link.down.sql` bỏ cột `message_id` nhưng để lại dòng `evidence_items.source='message'` → migrator không tiến lại được (CHECK 23514). Migration nằm trong khoá v1.0.0 nên không sửa tại chỗ; test `tests/db/migration-data.test.ts` ghi nhận, RUNBOOK ghi bước dọn. Người duyệt ngoại lệ sửa down + cập nhật khoá

## Bàn giao phiên

- Nền: `main` @ `541928a`; nhánh làm việc `fix/reconcile-framework-upgrade`. Lệnh kiểm: `.xtemplates/scripts/dev-task.sh gate-fast` exit 0; `acceptance check --json` exit 0; kiểm guard nguồn v3.37.0 89 test exit 0.
- Chưa xác minh: SocialAPI và GitHub với khoá thật; Dockerfile/compose chưa build thật (không có Docker); các thẻ AC trong `e2e/` chưa chạy ở phiên này vì cần `E2E_DATABASE_URL`; luật VN (Luật 91/2025, NĐ 356/2025) mới đối chiếu nguồn thứ cấp, chưa với bản gốc
- Cần người (đã `loop defer`): T-009 `.env.example`; T-108 gỡ di sản projects-template; T-209/T-306/T-406 khoá thật; T-540..T-542 chữ ký GO-NO-GO; CMP-VN-004/006/007, CMP-AUDIT-010 (hồ sơ chuyển dữ liệu, diễn tập vi phạm, DSAR có due_at, đối chiếu Luật 91/2025 với bản gốc); WF-REL-004/007, OPS-DEPLOY-003/004 (diễn tập rollback artifact, smoke ở pipeline deploy, N−1); DB-BACKUP-002, OPS-DR-008; BASE-REPO-006, WF-REL-003, XC-OSS-007 (tag chú thích, ruleset tag, SHA256SUMS/SBOM); STD-API-008, STD-PROC-003, QA-INT-007, BE-API-001 (thêm oasdiff/redocly vào CI)
- Nâng Node 26 ("nâng luôn"): chưa làm, cần chủ dự án xác nhận nghĩa; chỉ làm sau CI xanh, commit riêng
