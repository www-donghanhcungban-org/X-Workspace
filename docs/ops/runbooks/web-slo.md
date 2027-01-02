# Khi ứng dụng trả lỗi hoặc chậm

Người trực vận hành tiếp nhận page ngay, tạo sự cố và ghi mốc UTC. Với ticket, kiểm trong ca làm việc tiếp theo. Nếu đồng thời nhận hai mức thì ưu tiên page.

1. Xác nhận từ điểm đo độc lập bằng một yêu cầu đọc. Kiểm tra trạng thái scrape, đồng hồ và nhãn. Không coi mất dữ liệu là phục hồi.
2. So sánh tỉ lệ 5xx và tỉ lệ quá 800 ms theo route, phiên bản và thời điểm triển khai. Chỉ xem mẫu đường dẫn, không đưa dữ liệu cá nhân vào thông báo.
3. Kiểm tra hàng đợi, mức sử dụng kết nối PostgreSQL và dịch vụ nguồn. Xác định số workspace bị ảnh hưởng. Theo [quy trình sự cố](../incident-response.md) nếu có nguy cơ mất dữ liệu.
4. Khi thấy hồi quy do bản mới, áp dụng quy trình rollback trong [runbook](../../RUNBOOK.md) theo thẩm quyền. Giữ bằng chứng trước khi can thiệp dữ liệu.
5. Đo lại bằng yêu cầu đọc và cả hai cửa sổ. Ghi thời điểm khôi phục, người chịu trách nhiệm và việc ngăn tái diễn.
