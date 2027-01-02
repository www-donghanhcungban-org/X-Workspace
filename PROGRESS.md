# PROGRESS.md — X-Workspace

## Đang làm

- T-776 (D-265, D-267) giữ loại CSV khi mất phản hồi. 12 ca Playwright đạt.
- T-774 (D-254, D-264) kiểm cả số byte sắp gửi dưới khóa workspace. Chặn từ lượt đầu khi trần bằng 0 hoặc không hợp lệ. Kiểm bằng hai ca gọi cạnh tranh trên PostgreSQL 16.
- T-773 (D-253, D-266) đã sửa AUD-CODE-124. Kiểm 14 ca Playwright, gồm nhận 0%, 10%, 50% và 90% phản hồi trên desktop và mobile. T-773 giữ biên nhận tạo cửa hàng khi mất phản hồi. Hai yêu cầu đồng thời trên PostgreSQL 16 chỉ ghi một cửa hàng và một sự kiện. Đã kiểm bằng bàn phím và màn hình 320 px với cỡ chữ 200%. FE-FORM-007 còn mở.
- 2027-01-02 · T-772 (D-252) yêu cầu TLS xác minh máy chủ và SCRAM trong Compose. Kiểm bằng `bash tests/db/tls-compose.sh` trên PostgreSQL 16 tạm. Sai mật khẩu làm phép kiểm sức khỏe thất bại. Trước khi nâng cấp cần đối chiếu SCRAM và lịch xoay chứng chỉ trong [RUNBOOK](docs/RUNBOOK.md). Chưa triển khai thật.
- #333–334 sửa cảnh báo theo nguồn và tỷ lệ đúng ngưỡng. AUD-CODE-122 và AUD-CODE-123 đã sửa.
- T-770 (D-250) sửa nhãn HTTP và kiểm 6 quy tắc cảnh báo bằng promtool. Chưa kiểm đường chuyển thông báo tới người trực.

- #331 ghi bằng chứng Docker. T-769 (D-249) chuyển doanh thu VND sang bigint xuyên suốt F-009. AUD-HAR-014 còn mở.
- #324 (D-237–238) sửa AUD-CODE-117–120 về biên nhận, dấu xoá và gửi lại đồng thời. #323 xử lý AUD-CODE-114–116.
- #321–322 sửa gửi trước hydration và giữ ID ở trần 200. FE-FORM-007 còn mở.

- #335 (T-771, D-251) ghi [điều kiện nghiệm thu](docs/ops/harden-debt.md) của 77 mục ở b583949a. Tại 97e63649 còn 71 MUST. Chưa đủ điều kiện phát hành.
- #310–319 (D-227 đến D-233) xử lý gửi lại khi mất phản hồi và tranh suất cuối của workspace, dự án và bí danh. Các ca PostgreSQL 16 ở `tests/auth/members.pg.test.ts` và `tests/knowledge/service.test.ts`. Sau khi ghi quyết định, nếu muốn xem thay đổi của người khác, lưu nội dung đang soạn rồi tải lại trang.
- #303–305 đồng bộ khung xw-8 và vá minimatch. PM-RISK-006 còn thiếu ngày hết hỗ trợ và điều khoản SocialAPI. Kiểm runtime Hermes thật cho UX-AI-004, BE-INT-007, AI-AGENTIC-003/008 và AI-AGENT-004. Sau khi hết lượt review chỉ ghi nợ mức cam trong sổ, sửa ở PR kế.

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
- `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md --strict` còn AUD-HAR-014 và AUD-SEC-015. Blueprint còn 74 MUST. Chưa cần quyết định thiết kế mới. Cần môi trường cách ly và ủy quyền trước khi xử lý dữ liệu thật.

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
