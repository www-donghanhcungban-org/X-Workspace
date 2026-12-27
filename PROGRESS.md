# PROGRESS.md — X-Workspace

## Đang làm

- **2026-12-27**. Đã cập nhật `main` tới #232 (`843ec6b5`, xw-7). T-660, D-186 xử lý FB-009 và CMP-LIC-004. Đã đối chiếu 58 skill với X-Templates v3.52.0, thêm nguồn riêng từng thư mục, kiểm giấy phép cả trong SBOM. Chạy lại bằng `npx vitest run tests/config/licenses.test.ts tests/config/process-tooling.test.ts`. Blueprint sau thay đổi có 364 MUST đạt, 76 miễn, 71 mở. Việc ghép lại blueprint theo xw-7 vẫn tách riêng theo D-185.
- Kế tiếp theo `docs/autopilot/PLAN-harden-2026-12-27.md` là các lỗi biểu mẫu và lưu nháp trong sổ audit.

- Đã phát hành 2.0.0 (#222), sửa Companion (#223–227), cập nhật bằng chứng blueprint (#228, #229, #231). Xem `git log --oneline main` để đối chiếu các bàn giao cũ.

## Tiếp theo

1. Đã xem hai stash ngày 27/12. Stash detached dựa trên xw-2, gồm thay đổi lớn ở guard, tài liệu và phản hồi cũ. Stash explain chứa số đo và UUID từ lần chạy khác. Giữ cả hai để đối chiếu, không áp đè lên xw-7.
2. Tiếp tục rà 71 MUST còn mở: ưu tiên mục agent có thể tự kiểm bằng mã/CI (xem danh sách qua `xt.py blueprint-status BLUEPRINT.md`), để lại `loop defer` rõ ràng cho mục cần hạ tầng/tài khoản/quyết định kinh doanh thật.
3. RM-05/RM-07/RM-08 (nhắn tin tin cậy, theo `docs/work/2026-12-06-reliable-messaging-agent/working.md` nếu còn hiệu lực — đối chiếu lại vì đã nhiều PR trôi qua từ lần cập nhật cuối của kế hoạch đó).
4. F-010/F-011 (Companion + proxy): chưa thử trên Windows/macOS và màn hình thật, chưa thử WireGuard thật — cần người.
5. Đối chiếu lại các tài liệu `docs/work/2026-12-*` còn mở (nhiều bàn giao cũ nhắc PR #187-#210 đã merge từ lâu — coi là lịch sử, không phải việc cần làm).

## Quyết định

- D-185 giữ quyền dọn nhánh và worktree theo yêu cầu. D-186 ghi nguồn cho skill và kiểm từng thư mục. Xem `docs/autopilot/DECISIONS.md`.

## Bàn giao phiên

- Nền `main` @ `843ec6b5`. Lệnh kiểm PR và worktree là `gh pr list`, `git worktree list` và `python3 .xtemplates/scripts/xt.py pr next --pr <N>`.
- Hai stash cũ còn nguyên. Đối chiếu Git trước khi dùng các đường dẫn hay trạng thái PR trong bàn giao cũ.
- Chưa xác minh điều kiện phát hành. Các mục cần hạ tầng hay người thật gồm RUM, log lỗi, kiểm tay trợ năng, quyền dữ liệu và nghiệm thu Hermes. Chưa có bằng chứng để đóng các mục đó.
