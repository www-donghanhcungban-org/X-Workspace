# PROGRESS.md — X-Workspace

## Đang làm

### Đối chiếu thực trạng — 2026-12-13

- Phiên trước (các bàn giao `docs/work/2026-12-03-business-modules-plan/handover-account-2026-12-05.md` và
  `docs/work/2026-12-01-multichannel-messaging-plan/handover-modules-2026-12-04.md`) đã cũ **hơn một tuần**: PR #89
  đã MERGED từ lâu, hàng chục nhánh RET-01/02/03/04 mô tả trong đó đã một phần được merge qua PR #88, #93, #95; phần
  còn lại vẫn là worktree cục bộ chưa merge. Không dùng các bản bàn giao đó làm chỉ thị hiện hành — chỉ đối chiếu
  `git worktree list`, `gh pr list --state all` trực tiếp trước khi hành động, đúng như AGENTS.md yêu cầu.
- `main` hiện tại: `c0a0b5f2` (sau PR #97 vá minimatch). PR mở trên `main` lúc kiểm: **#98** (release-please 1.3.1,
  `defer-human` — tác giả `github-actions[bot]` không có quyền ghi, `pr-steward` đã tự xác định đúng, không phải
  lỗi), **#100** (dependabot npm bump, đã sửa `THIRD_PARTY_NOTICES.md` lệch lockfile ở commit `444f5dee`, CI đang
  chạy lại), **#101** (nâng X-Templates, draft, CLEAN, của phiên khác), **#102** (mới mở: `fix/auth-lockout-timing-test`
  — ổn định test khóa đăng nhập theo DB thay vì wall-clock, gate cục bộ xanh 2.144 test, đang chờ CI qua
  `merge-watch`). PR #99 (dependabot actions) đã review sạch và **MERGED** trong phiên này.
- Có **hơn 100 worktree cục bộ** (`git worktree list`) từ các phiên trước, phần lớn là chuỗi RET-01 (quản lý cửa
  hàng/vùng/kênh bán lẻ), RET-02 (nhập CSV doanh số/tồn/sell-out), RET-03 (KiotViet: hạn mức GET, Retry-After, parser
  JSON lossless), RET-04 (Haravan: xác minh HMAC webhook), MOD-00 (bật/tắt module an toàn), SUP-01 (đối soát thất
  thoát). Đa số các nhánh đó (hậu tố `-main-20261206`, `-after-grants-20261206`, …) đã **lỗi thời**: dựa trên `main`
  cũ trước PR #93/#95, cần rebase lại hoặc bỏ nếu nội dung đã vào main qua đường khác.
- Nhóm worktree **mới nhất và còn giá trị thật** (sửa 2026-12-12, dựa thẳng trên `main` hiện tại `c0a0b5f2`, **đã
  stage nhưng CHƯA COMMIT** — không reset/dọn; mỗi cái có file `docs/work/2026-12-12-*.md` ghi lý do/bằng chứng,
  đọc trước khi tiếp tục, đừng đoán):
  - `../X-Workspace-auth-lockout-timing` — ĐÃ xong trong phiên này → PR #102.
  - `../X-Workspace-proxy-prefetch-current` — bảo mật CSRF/prefetch proxy (`proxy.ts` + test + E2E), D-123.
  - `../X-Workspace-account-export-race-current`, `../X-Workspace-account-race-current` — race xuất/xoá tài khoản
    cạnh tranh với rời workspace (`src/auth/members.ts`, `src/retention/account.ts`, `src/workspaces/service.ts`).
  - `../X-Workspace-haravan-hmac-current`, `../X-Workspace-haravan-tenant-current` — RET-04: hàm HMAC webhook
    Haravan (`src/connectors/haravan/verify-webhook.ts`), D-095, chưa endpoint/kết nối thật.
  - `../X-Workspace-retail-csv-parser-current`, `-storage-current`, `-integration-current`, `-secure-current` —
    RET-02 CSV viết lại trên `main` hiện tại; đổi spec sang `F-009` (vì `main` đã dùng `F-008` cho Hermes).
  - `../X-Workspace-instrumentation` — nền cũ hơn (`25ee1464`), chưa rebase lên `c0a0b5f2`.
- `docs/xtemplates-feedback/FB-007..011.md` xuất hiện ở vài worktree (tự gom bởi `xt.py feedback add/collect`) —
  giữ nguyên, không gửi ra ngoài, gộp khi commit nhánh tương ứng.

- **2026-12-13:** PR #105 (đồng bộ X-Templates v3.40.0) đã MERGED; `guard.py` vẫn bản 3.39.0 — người chép từ tag v3.40.0 (xem `.xtemplates/README.md`). RM-01 (xác nhận phiên bản + dấu vân tay idempotency + admission nguyên tử, migration 0030) đang ở PR #106; khoá tư vấn đã kiểm trên PostgreSQL 16 thật (test tích hợp + kiểm đột biến). #101 (phiên khác, review chặn) và #98 (check bắt buộc không chạy) cần người.

## Tiếp theo

1. Lần lượt rà, chạy gate đầy đủ (PostgreSQL thử), commit rồi mở PR nháp cho từng worktree "còn giá trị thật" ở
   trên — **FIFO đúng thứ tự PR đang mở** (#98 cần người; #100/#101/#102 đang xử lý) trước khi mở PR tiếp theo.
   Bắt đầu với `proxy-prefetch-current` (bảo mật, phạm vi hẹp) rồi đến `account-*-race-current` (cùng vùng
   `src/auth`, `src/workspaces` — kiểm xung đột file giữa hai worktree này trước khi mở cả hai PR).
2. RET-02 CSV (`retail-csv-*-current`): trước khi mở PR phải đổi spec sang `F-009` (vì `main` đã dùng `F-008` cho
   Hermes), dựng lại migration/snapshot đúng sau `0029` hiện hành trên `main`, đối chiếu lại toàn bộ AC-09.. của
   `docs/work/2026-12-03-business-modules-plan/working.md`.
3. RET-04 Haravan: còn thiếu xác minh tenant/chống replay và endpoint thật trước khi tích hợp provider — chưa dùng
   khóa/dữ liệu thật chưa ủy quyền.
4. Rất nhiều worktree cũ (hậu tố `-main-20261206`, chuỗi UI catalog/channels/list/status/admin/edit/links/assign,
   module-settings, retail-disable-ui*, retail-activation…) cần đối chiếu lại xem đã lạc hậu hay còn cần hồi sinh;
   không giả định — kiểm `git log`/diff so với `main` hiện tại trước khi quyết định giữ hay bỏ. Việc này tốn nhiều
   lượt, nên cân nhắc giao cho `coordinator` theo PLAN.md riêng (AGENTS.md §8) thay vì làm tay từng cái.
5. Dọn khi chắc chắn không còn cần: các worktree trùng lặp/lỗi thời (có bản `-current-20261212` mới hơn thay thế)
   — chỉ `git worktree remove` sau khi xác nhận nội dung đã merge hoặc bị bỏ có chủ đích, không xoá hàng loạt.

## Quyết định

- Sổ quyết định trên `main` thật ra đã tới **D-096** (không phải D-074 — D-075..D-095 bị bỏ qua vì các nhánh dùng
  một kho số chung không tuần tự khi merge, không phải lỗi). Mỗi worktree ở mục "Đang làm" chỉ thêm đúng một quyết
  định mới sau D-096 (D-117/D-118/D-123, đã kiểm không trùng số nhau) — mỗi PR mở riêng sẽ merge sạch. Kiểm lại
  (`git show origin/main:docs/autopilot/DECISIONS.md | tail`) trước khi commit nhánh khác: các nhánh xa hơn (CSV,
  KiotViet) có thể dùng số cao hơn trùng nhau, xem cảnh báo gốc ở handover-account-2026-12-05.md mục cuối.

## Bàn giao phiên

- Nền: `main` @ `c0a0b5f2` lúc viết file này (sau PR #97). Lệnh kiểm trước khi đọc bất kỳ trạng thái PR/CI nào:
  `git fetch origin main` rồi `gh pr list --state all`, `git worktree list` — đừng tin số liệu cũ trong bàn giao cũ.
- `xt.py pr next --pr <N>` nhận `--pr` độc lập với nhánh hiện tại (không cần checkout) — dùng để hỏi hành động kế
  tiếp cho từng PR thay vì đoán.
- PR #100: CI từng đỏ hai lượt do git fetch bị `non-fast-forward` (đua với PR #99 merge cùng lúc) — không phải lỗi
  code, chỉ cần `gh run rerun --failed` sau khi main ngừng đổi dồn dập.
- Nhiều `docs/db/explain/*.txt` dirty ở hầu hết worktree do chạy test — không stage, đây là quy ước đã có từ trước.
- Chưa xác minh trong lượt này: nội dung thật của các worktree `-current-20261212` (chỉ đọc file `docs/work/2026-12-12-*.md`
  đi kèm, chưa tự chạy lại toàn bộ gate của từng cái ngoài `proxy-prefetch-current`); CSV RET-02 chưa kiểm xung đột
  migration với `0029` thật trên `main`; Haravan/KiotViet chưa có khoá/endpoint nhà cung cấp thật.
- Cần người: PR #98 (release) chờ chủ dự án merge; D-095 Haravan cần xác minh app/khoá thật trước tích hợp provider;
  mọi hạ tầng/tài khoản thật khác vẫn theo `loop defer` cũ ở D-033/D-045.
