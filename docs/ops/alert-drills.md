# Diễn tập cảnh báo ngày 01/01/2027

T-770 · D-250. Dữ liệu tổng hợp, không phát thông báo ra ngoài. Kết quả xác nhận quy tắc khi Prometheus đánh giá. Chưa xác nhận Alertmanager chuyển thông báo tới người trực.

Chạy `bash tests/server/check-alerts.sh` từ gốc repo với Node 24, phụ thuộc dự án và `promtool` 2.53.5 trên PATH. Lệnh kiểm dữ liệu thật do bộ xuất sinh từ mẫu, cú pháp, các kịch bản [web.test.yml](alerts/web.test.yml), nhãn, người phụ trách và đường dẫn đến [runbook](runbooks/web-slo.md). Chạy lại sau mỗi lần đổi quy tắc. Không bật trên đích thật nếu chưa kiểm đường nhận.

| Quy tắc | Giá trị mô phỏng kích hoạt sau 72 giờ | Giá trị không kích hoạt | Kết quả |
| --- | --- | --- | --- |
| WebAvailabilityFast | 10% lỗi | 4% | Đạt |
| WebAvailabilitySlow | 4% lỗi | 1% | Đạt |
| WebAvailabilityTicket | 1% lỗi | 0% | Đạt |
| WebLatencyFast | 80% chậm | 35% | Đạt |
| WebLatencySlow | 35% chậm | 10% | Đạt |
| WebLatencyTicket | 10% chậm | 0% | Đạt |

Các chuỗi có cả 404, lỗi của probe và lỗi của endpoint metric. Hai ca riêng cho WebAvailabilityFast xác nhận một phút lỗi sau 59 phút tốt hoặc 5 phút tốt sau 55 phút lỗi đều không gọi trực. Kết quả ngày 01/01/2027 đạt cả sáu quy tắc và 31 ca Vitest.

## Kiểm tra lại ngày 02/01/2027

Chạy lại cùng lệnh trong Docker. Cả sáu quy tắc và 31 ca Vitest đạt. Khi 1.140 trong 1.200 yêu cầu mỗi phút đạt ngưỡng trong 72 giờ, WebLatencyTicket không kích hoạt. Truy vấn availability trả 0 khi chỉ có lỗi 503 và không trả điểm đo sau 5 phút không có yêu cầu. Chưa kiểm kênh nhận thông báo thật.

Sau review, promtool 2.53.5 xác nhận hai ca hồi quy. Với 7 trên 25 yêu cầu mỗi phút đạt 800 ms, tỷ lệ chậm đúng 72% nên WebLatencyFast không gọi trực. Khi X-Workspace chỉ trả 503, WebAvailabilityFast vẫn gọi trực dù một job khác trả 1.000 phản hồi 200 mỗi phút. Cả 31 ca Vitest đạt.
