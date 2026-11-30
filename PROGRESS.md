# PROGRESS.md — X-Workspace

## Đang làm

- Vòng harden đợt 2: `docs/autopilot/PLAN-harden-2026-11-30.md` (D-045). Nhóm (a) 30 task trong phiên: T-601..T-608 xong (xem Quyết định); đang làm T-609.
- Nhóm (b)/(c)/(d) (~45 mục blueprint: hạ tầng/tài khoản thật, quyền GitHub admin, quyết định chủ dự án/pháp lý, đã deferred ở D-033 trước) đều `loop defer` ngay từ đầu đợt, không mở task.
- PR #44 (nháp) đang gom các commit của đợt 1 + đợt 2 trên `fix/reconcile-framework-upgrade`, chờ PR #43 theo `LOOP-STOP-031`.
- PR #44 trước đó đỏ `readme-smoke` (job CI mới ở đợt 1 thiếu service Postgres/`TEST_DATABASE_URL` — tự vi phạm guard AUD-HAR-005 do chính mình thêm) — đã sửa, thêm service giống job `gate`.
- Phát hiện thật qua T-608 (EXPLAIN truy vấn lõi): `conversations.list()` lọc+sắp theo workspace thiếu chỉ mục khớp `ORDER BY` — thêm `conversations_workspace_sort_idx` (migration 0024); autovacuum riêng cho 4 bảng ghi nhiều (migration 0025).
- Dependabot #13 (esbuild dev-server CORS, qua `@esbuild-kit/core-utils` không bảo trì của drizzle-kit) — sửa bằng `overrides.esbuild` trong package.json, `npm audit` về 0.
- Môi trường sandbox: `xt_cpu_share.py` chia sẻ CPU rất nặng lúc có phiên khác chạy song song — một lượt `gate-fast` từng mất ~10-15 phút thay vì ~4 phút bình thường; không phải lỗi test.

## Tiếp theo

1. Tiếp tục vòng lặp PLAN-harden-2026-11-30.md từ T-609 (DB-SEC-002/004, vai trò DB) tới T-630.
2. Xong đợt 2: `/audit delta`, trả nợ review, `release-check --json` → `loop next-step`, GO-NO-GO (§5 người ký).
3. **Cần chủ dự án merge hoặc đóng PR #43** (release 1.0.2, bot) — PR #44 bị khoá nháp chờ đúng nó (`LOOP-STOP-031`).
4. Sau khi #43 xong: `gh pr ready 44`, rồi người merge **PR #44** (`merge_autonomy: L1` — máy không tự merge).
5. T-521/T-524/T-550 (e2e cục bộ, đợt 1): cài lại Playwright system deps khi có quyền `sudo apt`, đối chiếu D-044.
6. Dọn: tắt/xoá Postgres tạm cổng 55433 (db xw_e2e) nếu còn.

## Quyết định

- D-001..D-034, D-042, D-044 ở `docs/autopilot/DECISIONS.md` (đợt 1). D-045: duyệt PLAN-harden-2026-11-30 (đợt 2, 115 mục MUST), chia nhóm (a) làm trong phiên / (b)(c)(d) defer ngay.
- T-601..T-608 đợt 2 (đã tick `[x]`/`[~]` trong BLUEPRINT + PLAN, bằng chứng ở `.autopilot/evidence/T-60N.json`): T-601 quét lỗ hổng ảnh Docker + hardening thật (gói build-only, npm nội bộ, Debian vá), T-602 CI readme-smoke, T-603 CI link-check, T-604 runbook DLQ, T-605/ARC-RES-009/BE-REL-004 graceful shutdown (đã có sẵn), T-606/BE-REL-006 rate-limit Postgres-backed + Retry-After chuẩn, T-607/BE-INT-002 xoay secret webhook giữ 1 thế hệ (BE-INT-007 không áp dụng — vendor không hỗ trợ Idempotency-Key), T-608/DB-PERF-001+008 EXPLAIN truy vấn lõi + autovacuum riêng.
- Lỗi thật đã sửa trong đợt 2: PLAN multi-line task làm mất Gate (parser `xt.py` chỉ đọc một dòng) — viết lại toàn bộ T-601..T-630 thành một dòng; migration SQL nhiều câu cần `--> statement-breakpoint` (PGlite từ chối "nhiều lệnh trong một prepared statement" nếu thiếu) — vỡ ở migration 0025 lúc đầu, đã sửa.

## Bàn giao phiên

- Nền: `main` @ `541928a`; nhánh làm việc `fix/reconcile-framework-upgrade` (PR #44, đã đẩy tới `92da5e3`). Lệnh kiểm: `.xtemplates/scripts/dev-task.sh gate-fast` exit 0 (127 file, 1707 test).
- Chưa xác minh: SocialAPI và GitHub với khoá thật; Dockerfile/compose chưa build thật qua Docker daemon thật (chỉ `docker build` một lần cho quét Trivy); các thẻ AC trong `e2e/` chưa chạy ở phiên này; luật VN (Luật 91/2025, NĐ 356/2025) mới đối chiếu nguồn thứ cấp, chưa với bản gốc.
- Cần người (đã `loop defer` ở D-033 và D-045, xem `docs/autopilot/PLAN-harden-2026-11-30.md` mục "Việc cần người"): khoá/tài khoản thật (SocialAPI, GitHub admin), quyết định pháp lý/VN, duyệt GO-NO-GO, oasdiff/redocly.
