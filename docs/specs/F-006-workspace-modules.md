---
status: approved
approved_by: phiên chính (D-062)
approved_at: 2026-12-04
feature: F-006
requirements: [R-007]
---

# SPEC F-006 — Nền module theo workspace

Trạng thái: Approved for implementation

Phạm vi hiện tại: registry thuần và bảng lưu cờ theo workspace; chưa có quyền quản lý, giao diện hay bất kỳ hành vi bật/tắt nào. Các phần đó phải được bổ sung vào đặc tả cùng test ở các lát tiếp theo. Không coi các lát nền là hoàn thành MOD-00.

## 2. Tiêu chí chấp nhận

### AC-01 — Định danh ổn định

- Given registry đã khai báo
- When hệ thống nạp registry
- Then mọi định danh có dạng chữ thường, số và dấu gạch, gồm hai phần phân cách bằng dấu chấm.

### AC-02 — Module hiện có

- Given registry cho các chức năng hiện có
- When đọc định nghĩa
- Then các module lõi được khai báo đã triển khai và mặc định bật; không thay đổi quyền hoặc hành vi ứng dụng.

### AC-03 — Module tương lai mặc định tắt

- Given định nghĩa module chưa triển khai
- When kiểm registry
- Then module đó chỉ hợp lệ khi mặc định tắt.

### AC-04 — Trùng định danh (ca lỗi)

- Given hai định nghĩa cùng ID
- When kiểm registry
- Then từ chối registry.

### AC-05 — Phụ thuộc không tồn tại (ca lỗi)

- Given module tham chiếu ID không có trong registry
- When kiểm registry
- Then từ chối registry.

### AC-06 — Chu trình phụ thuộc (ca lỗi)

- Given một hoặc nhiều module phụ thuộc vòng
- When kiểm registry
- Then từ chối registry, kể cả khi vòng chỉ có một module.

### AC-07 — Cờ riêng theo workspace

- Given hai workspace có cùng định danh module
- When lưu trạng thái cho từng workspace
- Then hai trạng thái độc lập và một workspace không có hai dòng cùng khóa.

### AC-08 — Dọn cờ khi xoá workspace

- Given workspace có dòng cờ module
- When workspace được xoá qua quy trình được phép
- Then cờ của workspace đó bị xoá và cờ workspace khác còn nguyên.

### AC-09 — Dữ liệu cờ sai dạng (ca lỗi)

- Given khoá rỗng, cấu hình không phải object hoặc người cập nhật rỗng
- When ghi trực tiếp vào bảng
- Then cơ sở dữ liệu từ chối dòng sai.

### AC-10 — Migration thuận và lùi

- Given dữ liệu tổng hợp ở schema trước migration
- When áp migration, lùi rồi áp lại
- Then dữ liệu bảng cũ giữ nguyên; các cờ đã tạo sau migration bị mất khi lùi như mô tả trong migration down.

## 3. Ca biên

| Nhóm | Ca | Hành vi | AC |
| --- | --- | --- | --- |
| Rỗng/null | ID rỗng | Từ chối | AC-01 |
| Cực đại/độ dài | ID dài bất thường | Từ chối | AC-01 |
| Trùng lặp/idempotency | ID trùng | Từ chối | AC-04 |
| Song song | registry bất biến trong mã | Không có ghi chung | AC-02 |
| Mất mạng giữa chừng | không gọi mạng | không áp dụng — hàm thuần | AC-02 |
| Thời gian/múi giờ | không dùng thời gian | không áp dụng — hàm thuần | AC-02 |
| Quyền | không có điểm truy cập hay thay đổi cờ | không áp dụng — chưa có thao tác | AC-02 |
| Tiền/đơn vị | không xử lý tiền | không áp dụng — không có tiền | AC-02 |

## 10. Câu hỏi mở

Không có.

## 12. Truy vết

AC-01..06: `tests/modules/registry.test.ts`; AC-07..10: `tests/modules/storage.test.ts`. Các yêu cầu cổng server, audit, giao diện và tìm kiếm của MOD-00 chưa được đóng bằng lát này.
