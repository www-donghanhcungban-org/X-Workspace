# PROGRESS.md — X-Workspace

## Đang làm

- **2026-12-14:** đã MERGED #105 (đồng bộ X-Templates v3.40.0), #106 (RM-01 + migration 0030, khoá tư vấn kiểm trên
  PostgreSQL 16 thật), #107 (RM-03/AC-RM-14 đối soát không tự xác nhận khi mơ hồ, D-124), #108 (RM-03/AC-RM-12
  `maxPostRetries`, D-125), #109 (CI chạy lại khi PR ready để đánh thức steward, D-126), #110 (RM-02/AC-RM-07/08 kiểm
  đích và quyền ngay trước khi gửi, D-127). Còn của RM: RM-02 (quyền module/account, context revisions,
  stale/takeover), RM-03 (biên nhận/correlation, mức bằng chứng delivery AC-RM-16), RM-04+. Kế hoạch:
  `docs/work/2026-12-06-reliable-messaging-agent/working.md` §12.
- **Cần người:** #98 (release, check bắt buộc không chạy — người merge hoặc cấp `XT_RELEASE_TOKEN`); #101 (xw-4 của
  phiên khác: xung đột 17 file với #105, review chặn chưa có phát hiện — tác giả rebase lên main hoặc đóng);
  `guard.py` vẫn bản 3.39.0 — chép từ tag v3.40.0 (xem `.xtemplates/README.md`). 68 MUST blueprint còn mở chủ yếu cần
  hạ tầng/người (ruleset, RUM, RPO/RTO, CIS, a11y tay) hoặc F-008 thật.
- **Cách làm PR:** `merge_actor: steward` — phiên không merge; PR ready thì CI chạy lại rồi steward merge qua
  `workflow_run` (bằng chứng #109/#110). Guard chặn force-push: nối nhánh phiên với remote cũ bằng `git merge -s ours`.
- **Mất theo container:** các worktree cục bộ cũ (RET-01..04, race tài khoản, Haravan HMAC/D-095, CSV RET-02) không còn
  ở môi trường này và chưa vào git; chỉ `proxy-prefetch` (#104) và `auth-lockout` (#102) đã merge. Muốn làm lại thì
  dựng từ kế hoạch ở `docs/work/2026-12-03-business-modules-plan/working.md` (CSV: spec `F-009`, migration sau `0030`).

## Tiếp theo

1. Hoàn tất RM-02/RM-03 còn lại, rồi RM-04 (fair sync, checkpoint danh sách, coverage/media), mỗi lát một PR.
2. RET-02 CSV, RET-04 Haravan (chỉ hàm HMAC; chưa dùng khoá/dữ liệu thật), race xuất/xoá tài khoản: làm lại theo kế
   hoạch, kiểm `git log` so với `main` trước khi dựng.
3. F-008: acceptance cần khoá bot thật (đang `loop defer`).

## Quyết định

- Sổ quyết định tới **D-127** (số không tuần tự vì các nhánh dùng chung một kho số). Kiểm
  `git show origin/main:docs/autopilot/DECISIONS.md | tail` trước khi thêm; dùng `xt.py loop decide`.

## Bàn giao phiên

- Nền: `main` @ `558778e` (sau #110). Lệnh kiểm trước khi tin trạng thái PR/CI: `git fetch origin main`, `gh pr list`.
- Chưa xác minh: ngữ nghĩa 429 cho POST của SocialAPI (D-125 chọn mặc định chặt); khoá tư vấn RM-01 mới kiểm trên
  PostgreSQL 16 cục bộ, chưa trên dịch vụ thật.
- `xt.py pr next --pr <N>` hỏi hành động kế tiếp cho từng PR, không cần checkout.
- `docs/db/explain/*.txt` bị test sinh lại — không stage (`git checkout -- docs/db/explain`).
- Cần người: #98, #101, `guard.py`; D-095 Haravan cần app/khoá thật; hạ tầng/tài khoản thật vẫn theo `loop defer`
  D-033/D-045.
