# PROGRESS.md — X-Workspace

## Đang làm

- 2027-01-01 · T-747 (D-235) · Tạo dự án giữ khoá khi mất phản hồi, nhận lại cùng ID kể cả ở trần 200. FE-FORM-007 còn mở cho các luồng khác. Kiểm bằng `npm run e2e -- e2e/documents.spec.ts --workers=2` và Vitest với PostgreSQL thử.

- 2027-01-01 · T-748 (D-234) · Trang đăng nhập chặn gửi trước khi React sẵn sàng và đặt POST để tránh lộ mật khẩu qua URL. Kiểm bằng `npm run e2e -- e2e/auth-flow.spec.ts -g T-748 --workers=2` với DB thử.

- 2027-01-01 · #318 sửa AUD-CODE-107 và AUD-CODE-112. Sổ quyết định cập nhật từ biên nhận, không đọc lại trang sau khi ghi có khoá. Khi muốn xem thay đổi từ người khác, tải lại trang sau khi lưu nội dung đang soạn.
- #319, T-745 (D-232, daae72aa) sửa AUD-CODE-007. PostgreSQL 16 xác nhận chỉ một trong hai yêu cầu lấy suất dự án cuối, lấy suất bí danh cuối hoặc dùng chung một tên. Chạy `npx vitest run tests/auth/members.pg.test.ts tests/knowledge/service.test.ts` với TEST_DATABASE_URL thử. T-746 (D-233, 293a32df) sửa AUD-CODE-113. Kiểm quyền trước khi chờ khoá và kiểm lại trong giao dịch. Audit nghiêm ngặt còn vướng AUD-HAR-014 và AUD-SEC-015.

- 2027-01-01 · #314 (D-228) giữ trần 20 workspace khi tạo đồng thời. #315 (D-229) sửa nhận diện ô đã chỉnh khi gửi lại. Đã xử lý AUD-CODE-101, 102 và 108–110. T-743 (D-230) giữ khoá khi mất lựa chọn sau làm mới (AUD-CODE-111). T-744 (D-231) sửa AUD-CODE-107. Chromium desktop và mobile giữ nội dung khi chỉ nhận 50% hoặc 90% phản hồi ghi quyết định. Gửi lại giữ nguyên ID trong PostgreSQL thử. FE-FORM-007 còn mở. Chưa ký phát hành. Blueprint còn 79 MUST, doctor chưa xác nhận sandbox của vòng một phiên (AUD-HAR-014).

- 2026-12-31 · Tạo workspace và ghi quyết định gửi lại không tạo bản trùng (#310, #311, #312, D-227); cổng test giới hạn worker theo RAM (#309). FE-FORM-007 còn mở: thao tác tạo khác chưa trả lại kết quả cũ. Nợ: AUD-CODE-101 (trần workspace), 102, 107–110. UX-AI-004, BE-INT-007, AI-AGENTIC-003/008, AI-AGENT-004 cần nghiệm thu runtime Hermes thật. Quy trình rà một lượt: không sửa mã trong PR đã rà, ghi nợ rồi sửa ở PR kế.
- 2026-12-31 · Đã đồng bộ X-Templates v3.53.0 (xw-8, #303), vá `minimatch` (#304), đóng AUD-DATA-016 và AUD-CODE-100 (#305), ghép lại blueprint theo xw-8. Còn 79 MUST. Trong các mục đổi yêu cầu, PM-RISK-006 còn mở: thiếu ngày hết hỗ trợ và điều khoản SocialAPI trong docs/RISKS.md. Cổng cục bộ dễ quá hạn khi máy có phiên khác chạy cổng, chờ máy rảnh rồi chạy.
- 2026-12-30 · Bàn giao theo yêu cầu sau T-720. [#295](docs/autopilot/PLAN-harden-2026-12-30-draft-revocation.md) bỏ căn cứ đã rút. [#296](docs/autopilot/PLAN-harden-2026-12-30-draft-evidence.md) bỏ số tiền cũ, xử lý tin trùng thời điểm và nguồn bị cắt. [#297](docs/autopilot/PLAN-harden-2026-12-30-draft-amount-conflict.md) chặn số tiền và thời hạn mâu thuẫn, giữ thông tin bổ sung. Kiểm 154 ca với dữ liệu giả. Không thay đổi quyền gửi.
- [Companion Windows](docs/autopilot/PLAN-harden-2026-12-30-windows-instance.md) và [thứ tự cửa sổ](docs/autopilot/PLAN-harden-2026-12-30-window-restore.md) đã xử lý qua #292–294. Đo thứ tự trên Debian 12, Openbox và Chrome 161. Chưa xác minh trên hai tài khoản Windows hoặc màn hình Windows thật.
- Chưa đủ điều kiện phát hành. [Kế hoạch hoàn thiện](docs/work/2026-12-29-completion-review/working.md) và [sổ audit](docs/ops/AUDIT-STATUS.md) là nơi đối chiếu các mục còn mở. Không áp migration 0040 lên dữ liệu thật trong phiên này.

## Tiếp theo

1. Làm việc từ `origin/main` ở worktree sạch. Kiểm `git worktree list`, `git status -sb` và `gh pr list`. Giữ nguyên thay đổi của người dùng ở `docs/omnichannel-master-plan` và các stash cũ.
2. AUD-HAR-014 cần cách ly thật cho vòng một phiên. Chạy `python3 .xtemplates/scripts/xt.py doctor --json` trong đúng môi trường. [T-687](docs/ops/evidence-review-2026-12-29.md) chỉ chứng minh lệnh thử trong container. Không thay cấu hình để bỏ cảnh báo.
3. AUD-SEC-015 cần mẫu đại diện được phép dùng, có nhãn độc lập. So cùng mẫu theo RM-08, tách số loại nhầm trên tổng nháp an toàn và số lọt trên tổng nháp cần chuyển người. Chưa có quyền dùng hội thoại thật.
4. T-661 và [FB-012](docs/xtemplates-feedback/FB-012.md) cần rà quy tắc nhận diện đường dẫn kiểm thử. Không chạy vòng qua guard. Kiểm lại bảy mục liên quan sau khi xử lý. T-686 và OPS-DR-008 còn cần người thứ hai diễn tập phục hồi.
5. Chạy `python3 .xtemplates/scripts/xt.py blueprint-status BLUEPRINT.md --strict` và đối chiếu các MUST còn thiếu. HT-06 và STD-PRIV-004 còn cần chứng cứ Hermes/Telegram. Chưa xác minh RUM, log lỗi thực tế, trợ năng thủ công và WireGuard thật.

## Quyết định

- [D-214 đến D-219](docs/autopilot/DECISIONS.md) giữ căn cứ theo nhóm và thời điểm. Ưu tiên lời rút khi trùng giờ, chỉ chấp nhận lại khi có xác nhận muộn hơn. Tin chỉ nêu tiền không làm mất hạn trong tin khác cùng lúc. Khi nguồn thiếu hoặc câu phủ định có nhiều nhóm, bộ lọc có thể chuyển người duyệt cả nháp an toàn.
- D-185 giữ nhánh và worktree tới khi có yêu cầu dọn. D-202 ưu tiên chống mất dữ liệu. D-210 đến D-213 ghi cách xử lý kênh Windows và cửa sổ nhiều tab.

## Bàn giao phiên

- 2026-12-30 · Commit cuối trên main trước bàn giao là `af09bb29c5b8068edbe95d4a063ad1b12664ecad` (#297, [CI đạt](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52658897237)). Nhánh bàn giao `chore/handover-2026-12-30-720`.
- Lệnh kiểm `bash .xtemplates/scripts/dev-task.sh gate-fast` qua hook trên mã #297, 3.206 ca đạt, một ca thất bại dự kiến, 52 ca bỏ qua. Lượt cũ với 18 tiến trình gặp timeout F-005/AC-02. F-005 chạy riêng đạt 36 ca, toàn cổng đạt với 6 tiến trình và ngưỡng cũ.
- `python3 .xtemplates/scripts/xt.py loop status` trả inactive tại worktree bàn giao. Thư mục gốc vẫn ở nhánh kế hoạch cũ, vòng một phiên trả continue và chờ T-661. Chưa thay đổi tệp làm dở của người dùng. Không lấy số liệu blueprint ở nhánh cũ làm kết quả trên main.
- `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md --strict` còn AUD-HAR-014 và AUD-SEC-015. Blueprint còn 78 MUST. Chưa cần quyết định thiết kế mới. Cần môi trường cách ly và ủy quyền trước khi xử lý dữ liệu thật.

| PR merge trong 7 ngày (từ 2026-12-23)                     | Giá trị             |
| --------------------------------------------------------- | ------------------- |
| PR đã merge                                               | 86                  |
| Lead time mở → merge (trung vị · P95)                     | 0.32 giờ · 7.61 giờ |
| Run CI `pull_request` mỗi PR (trung vị · P95 · tổng)      | 3 · 4 · 231         |
| Run `failure` · `cancelled` (tỉ lệ)                       | 6 · 94 (43%)        |
| PR làn chuẩn (`xt-standard-lane`)                         | 45                  |
| PR revert                                                 | 0                   |
| Push (head SHA riêng biệt) mỗi PR (trung vị · P95 · tổng) | 2 · 3 · 152         |
| PR xanh ngay lần push đầu                                 | 13/86 (15%)         |
| Run `cancelled` cùng SHA với run khác                     | 93                  |
