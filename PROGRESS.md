# PROGRESS.md — X-Workspace

## Đang làm

- **2026-12-27 · F-012 · Dock cho Companion** trên nền ed2df6cd, nhánh feat/companion-dock. [Kế hoạch và nghiệm thu](docs/work/2026-12-27-companion-dock/working.md), [hướng dẫn Windows](dock/README.md), ADR-0018, D-185. Bật riêng từng lần bằng `--dock`. Không cần migration. Mặc định giữ hành vi cũ. Trước phát hành còn cần kiểm tra thật trên Windows 11, ký số và review độc lập vì thay đổi Companion và route đọc của workspace.

- **2026-12-26, đồng bộ lại sau một thời gian dài không cập nhật:** checkout cục bộ bị kẹt ở detached HEAD rất cũ (trước #50), có thay đổi dở dang (guard.py, AGENTS.md, CLAUDE.md…) — đã `git stash` giữ nguyên (stash "detached HEAD 2fe26279 dở dang…", chưa xử lý, xem Bàn giao phiên), rồi đưa checkout về đúng `origin/main`. PROGRESS.md trước đó lệch xa thực tế (dừng ở #185 dù main đã tới #222/2.0.0) — file này viết lại từ `git log`/blueprint-status thật, không suy từ bản cũ.
- **#215 (Companion, D-178/179, ADR-0016) và #222 (release 2.0.0)** đã merge từ lâu; tiếp đó #223–#227 sửa Companion (nhớ proxy, `--reset`, gọi cửa sổ, phóng to) đã merge. Xem danh sách đầy đủ bằng `git log --oneline <bản cũ>..main`.
- **Blueprint:** đã xác nhận lại 7 MUST có bằng chứng cũ ghi "cần kiểm lại" hoặc chưa tick (PR #228, #229): `FE-BUILD-004`, `BASE-GATE-007`, `BASE-GATE-019`, `BASE-REPO-008`, `ARC-ADR-004`, `UX-CONTENT-005`, `FE-TEST-001`. `blueprint-status` hiện: MUST đạt 361 · miễn 74 · **chưa 76** (từ 83).
- **76 MUST còn mở hầu hết cần hạ tầng/tài khoản thật hoặc quyết định của chủ dự án**, không phải việc agent tự đóng được: `BASE-ERR-011` (Sentry/GlitchTip thật), `BASE-SEC-010`/`STD-SEC-007` (quét CIS trên hạ tầng thật), `STD-A11Y-004` (kiểm tay có biên bản người+ngày), `STD-PRIV-004`/`UX-AI-004` (mở lại theo F-008/Hermes, cần runtime thật), `FE-PERF-001` (RUM 28 ngày trên traffic thật), `DB-BACKUP-001` (RPO/RTO do chủ dự án chốt), `BE-INT-007` (nghiệm thu trên runtime Hermes thật), `BASE-GATE-009` (repo một người, `required_approving_review_count: 0` có chủ ý — xem `docs/ops/repository-settings.md`).

## Tiếp theo

1. Xử lý stash `backup/detached-local-wip-2026-12-26` / `stash@{0}` — xem nội dung, quyết định giữ phần nào (nhiều khả năng đã lỗi thời so với framework hiện tại, v3.51.0) rồi xoá stash nếu không còn giá trị.
2. Tiếp tục rà 76 MUST còn mở: ưu tiên mục agent có thể tự kiểm bằng mã/CI (xem danh sách qua `xt.py blueprint-status BLUEPRINT.md`), để lại `loop defer` rõ ràng cho mục cần hạ tầng/tài khoản/quyết định kinh doanh thật.
3. RM-05/RM-07/RM-08 (nhắn tin tin cậy, theo `docs/work/2026-12-06-reliable-messaging-agent/working.md` nếu còn hiệu lực — đối chiếu lại vì đã nhiều PR trôi qua từ lần cập nhật cuối của kế hoạch đó).
4. F-010/F-011 (Companion + proxy): chưa thử trên Windows/macOS và màn hình thật, chưa thử WireGuard thật — cần người.
5. Đối chiếu lại các tài liệu `docs/work/2026-12-*` còn mở (nhiều bàn giao cũ nhắc PR #187-#210 đã merge từ lâu — coi là lịch sử, không phải việc cần làm).

## Quyết định

- Sổ quyết định: xem `docs/autopilot/DECISIONS.md` (tới D-180+ theo bản cũ; đối chiếu `git show origin/main:docs/autopilot/DECISIONS.md | tail` trước khi thêm — KHÔNG suy số tiếp theo từ PROGRESS.md).
- 2026-12-26: đồng bộ checkout cục bộ về `origin/main` bằng `git stash` (không `reset --hard`/`clean`) rồi `checkout main && merge --ff-only origin/main` — không mất commit nào, vì `main` cục bộ vốn là tổ tiên của `origin/main`; nhánh/commit lạ (detached HEAD) được giữ trong stash để người xem lại.

## Bàn giao phiên

- Nền: `main` @ `eba85201` (sau #229). Không còn PR work nào mở ngoài release-please tự động (nếu có, xem `gh pr list`).
- Chưa xác minh: nội dung hai stash còn lại có còn giá trị không (xem mục dưới); kế hoạch RM-05..08 và các bàn giao `docs/work/2026-12-*` có còn khớp trạng thái thật của main hay không — chưa đối chiếu từng mục, chỉ mới đối chiếu `git log`/blueprint-status.
- **Stash chưa xử lý** ở thư mục làm việc chính (không phải worktree phụ, không còn worktree phụ nào — đã dọn theo bàn giao rất cũ): `git stash list` có `stash@{0}` (ghi "detached HEAD 2fe26279 dở dang trước khi đồng bộ origin/main 2026-12-26") và `stash@{1}` ("wip explain files before rebase", cũ hơn, có thể đã hết giá trị). Xem trước khi `stash drop`.
- Lệnh kiểm trạng thái PR/CI: `git fetch origin main`, `gh pr list`; `xt.py pr next --pr <N>`. `merge_actor: steward` — phiên không tự merge, PR ready + CI xanh thì cron `pr-steward.yml` (10 phút/lần) merge.
- Các bàn giao cũ trong `docs/work/2026-12-*` nhắc worktree phụ (`../X-Workspace-*`) không còn tồn tại trên máy này — đừng tin các đường dẫn đó, đối chiếu Git/GitHub trước khi hành động theo chúng.
