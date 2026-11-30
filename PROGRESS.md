# PROGRESS.md — X-Workspace

## Đang làm

- Vòng harden: `docs/autopilot/PLAN-harden-2026-11-23.md` (D-017). PR #37 đã merge vào `main`.
- PR #41 (gộp công cụ khung 3.37.0) đã merge vào `main` (`c6455a5`). Nhánh `fix/reconcile-framework-upgrade` có thêm 4 commit sau thời điểm merge (ghi nốt bằng chứng PLAN-harden + D-044 + nâng `hookTimeout`/`testTimeout`) — các commit này **chưa vào main**, đã mở PR mới **#44** (nháp) cho chúng.
- PR #44 là nháp theo luật PR nháp mới (`LOOP-STOP-031`): PR #43 (`chore(main): release 1.0.2`, bot release-please, số nhỏ hơn, cùng nhánh đích `main`) còn mở nên **chưa `gh pr ready` PR #44** — chờ #43 merge/đóng trước.
- `loop verify --all` chạy 2 lần trong phiên: mọi task PLAN-harden (T-517..T-531, T-550, T-560..T-562, T-570, T-580..T-585, T-584) đã có bằng chứng xanh fresh. Một số lần đỏ ban đầu là do máy chia sẻ tài nguyên với các phiên Claude Code khác cùng lúc (10s hook timeout ở `beforeEach createTestDb`, không phải hồi quy thật) — đã hạ nhẹ bằng cách nâng `hookTimeout`/`testTimeout` trong `vitest.config.mts`.
- D-044 (chủ dự án chọn qua AskUserQuestion): T-521/T-524/T-550 không cài được Playwright system deps trong sandbox phiên này (`libnspr4.so`…, `--with-deps` cần sudo bị bộ phân loại Auto chặn hai lần) — phần e2e của ba Gate này đối chiếu CI run đã xanh thay cho chạy Playwright cục bộ.
- `loop status` không còn task PLAN-harden thiếu bằng chứng; các việc còn lại (T-009, T-108, T-540, T-541, T-542) đều `loop defer` (cần người — xem Bàn giao phiên).
- PR #44 bị `CONFLICTING` với `main` (origin/main đã tiến tới `c6455a5`, chính là merge PR #41) — đã giải xung đột (chỉ `PROGRESS.md`, `docs/autopilot/DECISIONS.md`; giữ bản HEAD mới hơn, D-044 không bị mất) và push (`aaaa338`); gate-fast xanh (125 test file, 1691 test). `gh pr view 44` xác nhận `mergeable: MERGEABLE`.
- PR #43 (release 1.0.2, bot) **vẫn còn `OPEN`**, chưa merge — PR #44 vẫn phải ở nháp chờ #43 theo `LOOP-STOP-031` (`pr next --pr 44` trả `WAIT … chờ: PR nháp`); không phải việc agent tự làm được (bot/PR người quản lý release).

## Tiếp theo

1. **Cần chủ dự án merge hoặc đóng PR #43** (release 1.0.2, bot) — PR #44 bị khoá nháp chờ đúng nó (số PR nhỏ hơn, cùng đích `main`, `LOOP-STOP-031`).
2. Sau khi #43 xong: `gh pr ready 44`, rồi merge **PR #44** (`merge_hard_exceptions: human` vì chạm xt.yaml/vitest.config/hook) — `merge-watch --pr 44` nên chạy nền.
3. Sau khi #44 merge: `/audit delta`, trả nợ review, `release-check --json` → `loop next-step`, GO-NO-GO (§5 người ký).
4. T-521/T-524/T-550 (e2e cục bộ): cài lại trong môi trường có quyền `sudo apt` (hoặc ảnh container đã có sẵn Playwright system deps) rồi `xt.py loop record --task T-521 -- '<Gate gốc>'` để có bằng chứng cục bộ đầy đủ thay D-044; không chặn merge vì CI đã xanh.
5. Dọn: tắt/xoá Postgres tạm cổng 55433 (db xw_e2e) nếu còn.

## Quyết định

- D-001..D-034 ở `docs/autopilot/DECISIONS.md`. Mới: D-031 phạm vi VN-only, D-032 duyệt 5 spec theo code thật, D-033 hợp đồng API (oasdiff/redocly chưa có nên 4 MUST chuyển cho người), D-034 lỗi `0011.down.sql`
- D-042: cập nhật danh tính 174 ca cho năm khóa nghiệm thu sau rà độc lập; `acceptance_lock` PASS với JUnit mới.
- Lỗi thật: `drizzle/0011_evidence_message_link.down.sql` bỏ cột `message_id` nhưng để lại dòng `evidence_items.source='message'` → migrator không tiến lại được (CHECK 23514). Migration nằm trong khoá v1.0.0 nên không sửa tại chỗ; test `tests/db/migration-data.test.ts` ghi nhận, RUNBOOK ghi bước dọn. Người duyệt ngoại lệ sửa down + cập nhật khoá

## Bàn giao phiên

- Nền: `main` @ `541928a`; nhánh làm việc `fix/reconcile-framework-upgrade`. Lệnh kiểm: `.xtemplates/scripts/dev-task.sh gate-fast` exit 0; `acceptance check --json` exit 0; kiểm guard nguồn v3.37.0 89 test exit 0.
- Chưa xác minh: SocialAPI và GitHub với khoá thật; Dockerfile/compose chưa build thật (không có Docker); các thẻ AC trong `e2e/` chưa chạy ở phiên này vì cần `E2E_DATABASE_URL`; luật VN (Luật 91/2025, NĐ 356/2025) mới đối chiếu nguồn thứ cấp, chưa với bản gốc
- Cần người (đã `loop defer`): T-009 `.env.example`; T-108 gỡ di sản projects-template; T-209/T-306/T-406 khoá thật; T-540..T-542 chữ ký GO-NO-GO; CMP-VN-004/006/007, CMP-AUDIT-010 (hồ sơ chuyển dữ liệu, diễn tập vi phạm, DSAR có due_at, đối chiếu Luật 91/2025 với bản gốc); WF-REL-004/007, OPS-DEPLOY-003/004 (diễn tập rollback artifact, smoke ở pipeline deploy, N−1); DB-BACKUP-002, OPS-DR-008; BASE-REPO-006, WF-REL-003, XC-OSS-007 (tag chú thích, ruleset tag, SHA256SUMS/SBOM); STD-API-008, STD-PROC-003, QA-INT-007, BE-API-001 (thêm oasdiff/redocly vào CI)
- Nâng Node 26 ("nâng luôn"): chưa làm, cần chủ dự án xác nhận nghĩa; chỉ làm sau CI xanh, commit riêng
