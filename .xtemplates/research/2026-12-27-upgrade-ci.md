# Khoảng chờ CI sau khi PR sẵn sàng

Ngày 27/12/2026, đối chiếu `created_at` của sự kiện `ready_for_review` trong `issues/{N}/events` với lần chạy `CI` của cùng head trong `actions/runs?head_sha={SHA}&per_page=100`. Chỉ lấy sự kiện `pull_request`. Các lệnh đọc API bằng `gh api` trả 0. Giờ trong bảng là UTC.

| PR và head | CI nháp bị hủy | Sẵn sàng | CI mới được tạo | Chênh lệch |
|---|---|---|---|---|
| [#1519](https://github.com/www-donghanhcungban-org/X-Templates/pull/1519) · `6081f6b7` | [13:41:17](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52117170849) | 13:41:20 | [13:41:22](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52117180146) | 2 giây |
| [#1520](https://github.com/www-donghanhcungban-org/X-Templates/pull/1520) · `fdd252f3` | [15:29:12](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52130338091) | 15:29:13 | [15:29:15](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52130345597) | 2 giây |

Ở #1520, `gh pr checks` còn trả lỗi [quality của lượt nháp](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52130338091/job/161195469310) khi lượt mới đã xếp hàng. `pr next` trả `WAIT`. Nhóm kiểm hồi quy bên dưới qua 15 ca, mã thoát 0.

T-5926 kiểm lại một lần khi lần đọc đầu của `merge-watch` cho `fix` và còn đủ thời gian. Kiểm hồi quy bằng `python3 -m unittest tests.test_merge.MergeWatchTest tests.test_merge.CiRunStateTest`. Khoảng mặc định 30 giây dài hơn hai chênh lệch quan sát được. Hai mẫu chỉ đo tới lúc tạo lượt chạy với độ phân giải giây. Chưa đo thời điểm API bắt đầu trả lượt đó và chưa có cận trên cho thời gian chờ. Khi hết hạn hoặc lần đọc thứ hai vẫn đỏ, lệnh giữ kết quả `fix`.
