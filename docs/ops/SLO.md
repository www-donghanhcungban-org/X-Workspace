# SLO — X-Workspace (OPS-SLO-001)

Phạm vi đo hiện tại gồm hai webhook SocialAPI và Telegram cùng thao tác xuất tài khoản. Các trang như `/app` chưa gọi `timed`, nên các chỉ số này chưa đại diện cho toàn bộ ứng dụng web. Nguồn số đo: `/api/metrics` (Prometheus text, Bearer), histogram `http_server_request_duration_seconds` với nhãn `method`, `route`, `status` (`src/observability/metrics.ts`). Cửa sổ đánh giá: 28 ngày trượt. Chưa có Prometheus/Grafana dựng sẵn (RUNBOOK §0): truy vấn dưới đây là **định nghĩa**; chạy được khi người triển khai gắn Prometheus vào `/api/metrics`.

Đặt `job_name: x-workspace` riêng cho các replica cùng môi trường. Kiểm tra `up{job="x-workspace"}` trước khi bật cảnh báo. Quy tắc làm tròn tỉ lệ đến 12 chữ số thập phân trước khi so sánh để tránh cảnh báo do sai số tại ngưỡng.

## SLI availability

Tỉ lệ yêu cầu tốt = yêu cầu không phải lỗi máy chủ (không 5xx) trên tổng yêu cầu, **loại** `/api/health*` và `/api/metrics` (giám sát tự gọi) và 4xx (lỗi của người gọi).

```promql
(sum(rate(http_server_request_duration_seconds_count{job="x-workspace",route!~"/api/health.*|/api/metrics",status=~"[23].."}[5m])) or vector(0))
/
(sum(rate(http_server_request_duration_seconds_count{job="x-workspace",route!~"/api/health.*|/api/metrics",status=~"[235].."}[5m])) > 0)
```

Nếu chỉ có 5xx, tử số bằng 0. Khi không có lưu lượng hợp lệ, truy vấn không trả điểm đo.

**Mục tiêu:** ≥ 99,5% trong 28 ngày (ngân sách lỗi 0,5% ≈ 3 giờ 22 phút). Xem các ngưỡng cảnh báo bên dưới.

## SLI latency

Tỉ lệ yêu cầu nhanh = yêu cầu hoàn thành trong 0,8 giây trên tổng (khớp ngân sách `p95 ≤ 800 ms` ở `PROJECT.md` mục Hiệu năng; 0,8 phải là một cận `le` của histogram).

```promql
sum(rate(http_server_request_duration_seconds_bucket{job="x-workspace",route!~"/api/health.*|/api/metrics",status=~"[235]..",le="0.8"}[5m]))
/
sum(rate(http_server_request_duration_seconds_count{job="x-workspace",route!~"/api/health.*|/api/metrics",status=~"[235].."}[5m]))
```

**Mục tiêu:** ≥ 95% trong 28 ngày.

## Cảnh báo

Quy tắc [web.yml](alerts/web.yml) dùng ngân sách lỗi 0,5% cho 5xx và 5% cho yêu cầu lâu hơn 800 ms. Cả hai cửa sổ phải vượt ngưỡng. Page nhanh ở 14,4 lần trong 1 giờ và 5 phút, page chậm ở 6 lần trong 6 giờ và 30 phút, ticket ở 1 lần trong 3 ngày và 6 giờ. Cấu hình nhận thông báo cần nhóm theo chỉ số và ưu tiên page. Chưa kết nối kênh trực thật.

Nhãn OTel `http.request.method`, `http.route`, `http.response.status_code` lần lượt xuất thành `method`, `route`, `status` cho Prometheus text 0.0.4. Không dùng dấu chấm trong tên nhãn. Chỉ tính 2xx, 3xx và 5xx. Nhãn gộp `other` không xác định được trạng thái nên không tính. Không có yêu cầu thì không phát cảnh báo tỉ lệ. Kiểm tra riêng trạng thái thu thập số liệu và giới hạn số chuỗi khi vận hành.

Chỉ nạp `web.yml` vào `rule_files`, không nạp tệp thử. Chạy lại `bash tests/server/check-alerts.sh` mỗi khi đổi quy tắc, ghi [biên bản](alert-drills.md) trước khi bật. [Hướng dẫn xử lý](runbooks/web-slo.md).

## Ghi chú

- Ngưỡng lùi sau deploy dùng cùng số đo: RUNBOOK §Smoke test.
- Máy chủ đơn lẻ (một `app`, một `db`) nên SLO này là **mục tiêu nội bộ**, không phải cam kết với khách. Chưa có số đo thật (chưa chạy thật); ghi baseline sau tuần đầu.
- Kiểm tự động: `tests/config/runbook.test.ts` đòi cả hai truy vấn dùng tên metric có thật trong mã và cận `0.8` có trong `BUCKETS` của `src/observability/metrics.ts`.
