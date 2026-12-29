# PROGRESS.md — X-Workspace

## Đang làm

- 2026-12-29 · T-676, D-199, AUD-PERF-003. Với 200 dự án giả, trang chi tiết chỉ truy vấn bí danh một lần và giới hạn theo workspace lẫn dự án. Đạt 13 ca bằng `npx vitest run tests/knowledge/project-page-queries.test.ts tests/knowledge/decisions.test.ts` và 2 ca desktop/mobile bằng `npx playwright test e2e/documents.spec.ts --workers=1 -g 'bí danh ở trang dự án'` gồm gỡ và tải lại trang. Chưa đo độ trễ production.

- 2026-12-29 · #260 (3ef12ab3, T-689) khép AUD-CODE-080. Kiểm `npx vitest run tests/jobs/runner.test.ts -t AUD-CODE-080`. Cổng trước khi đẩy đạt 3.157 ca với PostgreSQL thử. Còn AUD-HAR-014, nợ review và diễn tập T-686 với người vận hành độc lập.

- 2026-12-29 · #259 (76c0ebfb, T-682) khép AUD-CODE-071, 072 và 083. Đã kiểm 54 ca bằng `npx vitest run tests/ai/reply-proposal.test.ts`. Bộ lọc có thể từ chối cả mã đơn bốn chữ số thiếu ngữ cảnh. Chưa phân biệt điều khoản giữa các sản phẩm.

- 2026-12-29 · #258 (c7e03b29, T-683) khép AUD-CODE-074, 081 và 082. Đã kiểm 3.128 ca đạt ở cổng cục bộ. CI đạt. Migration 0040 chưa áp dụng lên dữ liệu thật.

- 2026-12-28 · D-202. [Rà soát 13 nhóm](docs/ops/AUDIT-REPORT-2026-12-28.md) và [kế hoạch](docs/autopilot/PLAN-harden-2026-12-28-audit.md). Đã nhập #251 T-681 (8cff20d1), #252 T-680 (9526c91f) và #253 T-686 (3e576778). Gate-fast trên bản ghép đạt 3099 ca, 1 lỗi dự kiến, 1 bỏ qua. Ba lượt CI đạt. Đã khép AUD-DATA-012 đến 015. #254 (6b6ca63d, T-679) đã xử lý AUD-CODE-069 và 070, CI đạt. #255 (204abd7b, T-684) khép AUD-CODE-075 và 078, kiểm trên PostgreSQL thử. #256 (7fdc2c4b, T-688) khép AUD-CODE-073 sau 6 ca hồi quy. #257 (008ecac7, T-685) khép AUD-CODE-076 và 079, còn AUD-CODE-080. Chưa đủ điều kiện phát hành.

- 2026-12-28: T-678/D-200, AUD-CODE-068: bỏ nháp đúng phiên bản đang xem; v3 của tab khác không bị đóng từ v2 cũ, queued mới không bị huỷ. Kiểm 18 E2E hội thoại, 7 ca PostgreSQL; chi tiết ở PLAN-harden-2026-12-28-draft-discard-version.md và sổ audit. Không gửi thật.
- #249 T-677/D-198 sửa AUD-CODE-067: biên nhận lưu nháp tại chỗ, không tự GET; #248 T-675/D-196 xử lý phản hồi POST bị cắt (AUD-CODE-034). Kiểm 16 E2E trên bản #249.
- #247 T-674/D-195: POST SocialAPI không thử lại trước Retry-After; GET giữ hợp đồng F-002/AC-07. Chưa thử tài khoản thật.
- #245–246 T-672/673 khép AUD-CODE-032; #244 T-670 giữ UTC gốc; #240 T-667 giữ bài/lịch khi mất phản hồi.
- #242–243 T-668/671 xuất lịch sử công việc chính chủ, đồng bộ F-008; HT-06 và STD-PRIV-004 còn mở cho Hermes/Telegram. #241 T-669 ghi trách nhiệm production.
- #232 xw-7 đồng bộ X-Templates v3.52.0, T-660 khai nguồn 58 skill; #233–239 sửa nháp/biểu mẫu, phụ thuộc, loopback và bằng chứng. Kết quả từng lát, lệnh kiểm và quyết định: `docs/autopilot/PLAN-harden-2026-12-27.md`, `docs/autopilot/PLAN-harden-2026-12-28*.md`, `docs/ops/AUDIT-STATUS.md`, `git log --oneline main`.
- 2.0.0 đã phát hành (#222), Companion #223–227. Chưa nghiệm thu trên thiết bị thật.

## Tiếp theo

1. T-679 xử lý AUD-CODE-069/070 từ #250. Kiểm thiếu mã hội thoại, sai đích, phiên bản cũ và số vượt int4. OPS-DR-008 còn chờ người thứ hai kiểm khôi phục và quyền trên bản thử. Tiếp tục từ origin/main, giữ riêng các thay đổi tài liệu.
2. Kiểm lại blueprint sau khi xử lý T-661, FB-012. Bảy mục còn dùng chung lệnh bị guard chặn do đường dẫn tests/eval. Không chạy vòng qua guard. Đợt trước có 54/353 mục lỗi. Đã chạy lại hai nhóm cấu hình cho 24 mục, kiểm riêng 21 mục sai định dạng và thay bằng chứng phụ thuộc T-510 ở hai mục. Chưa có lượt `loop verify --all` xanh trên bản ghép cuối.
3. Đã xem hai stash ngày 27/12. Stash detached dựa trên xw-2, gồm thay đổi lớn ở guard, tài liệu và phản hồi cũ. Stash explain chứa số đo và UUID từ lần chạy khác. Giữ cả hai để đối chiếu, không áp đè lên xw-7.
4. Tiếp tục rà các MUST còn mở: ưu tiên mục agent có thể tự kiểm bằng mã/CI (xem danh sách qua `xt.py blueprint-status BLUEPRINT.md`), để lại `loop defer` rõ ràng cho mục cần hạ tầng/tài khoản/quyết định kinh doanh thật.
5. RM-05/RM-07/RM-08 (nhắn tin tin cậy, theo `docs/work/2026-12-06-reliable-messaging-agent/working.md` nếu còn hiệu lực — đối chiếu lại vì đã nhiều PR trôi qua từ lần cập nhật cuối của kế hoạch đó).
6. F-010/F-011 (Companion + proxy): chưa thử trên Windows/macOS và màn hình thật, chưa thử WireGuard thật — cần người.
7. Đối chiếu lại các tài liệu `docs/work/2026-12-*` còn mở (nhiều bàn giao cũ nhắc PR #187-#210 đã merge từ lâu — coi là lịch sử, không phải việc cần làm).

## Quyết định

- D-202 đưa việc chống mất dữ liệu lên đầu. Dự toán sẽ được đối chiếu sau 10 ngày công để loại phần trùng với kế hoạch đa kênh.

- D-185 giữ quyền dọn nhánh và worktree theo yêu cầu. D-186 ghi nguồn cho skill và kiểm từng thư mục. D-187 chỉ cho sửa nháp từ phiên bản đầu do yêu cầu gốc tạo, báo xung đột khi không thể xác định bản đang sửa. Xem `docs/autopilot/DECISIONS.md`. D-188 tách cập nhật báo cáo EXPLAIN. D-189 dùng khóa PostgreSQL cho hai thứ tự tranh chấp. D-190 kiểm bằng chứng Gate trong dự án tạm.

## Bàn giao phiên

- #244 (`5cb8f8f3`, T-670) giữ giờ UTC gốc khi thử gửi lại bài sau đổi múi giờ. T-673 đã ghép trong #246 (`5e717467`). Lệnh kiểm PR và worktree là `gh pr list`, `git worktree list` và `python3 .xtemplates/scripts/xt.py pr next --pr <N>`.
- Hai stash cũ còn nguyên. Đối chiếu Git trước khi dùng các đường dẫn hay trạng thái PR trong bàn giao cũ.
- Chưa xác minh điều kiện phát hành. Các mục cần hạ tầng hay người thật gồm RUM, log lỗi, kiểm tay trợ năng, quyền dữ liệu và nghiệm thu Hermes. Chưa có bằng chứng để đóng các mục đó.
