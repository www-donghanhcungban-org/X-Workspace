---
status: proposed
implementation-status: partial
date: 2026-12-10
---

# ADR-0012: Cập nhật X-Templates và giữ review cho vùng quan trọng

## Bối cảnh

X-Workspace tiếp quản công cụ theo ADR-0003. Theo yêu cầu của chủ dự án, lấy thay đổi từ X-Templates sau 3.39.0 đến commit `89a9127f5295dc57ae9061bc9f132aa319211f8a`, bao gồm D-780/D-781: không review mọi PR, vẫn review thay đổi đặc biệt quan trọng. Đây là commit trên `main` upstream, không phải bản phát hành mới.

## Các phương án đã cân nhắc

1. Chạy bộ cài upstream ghi đè công cụ: đồng bộ nhanh nhưng làm mất tùy chỉnh và trái ADR-0003.
2. Hòa trộn ba phía, giữ tùy chỉnh dự án và kiểm thử từng ranh giới: tốn công hơn nhưng có thể kiểm và đảo ngược.

## Quyết định

Hòa trộn ba phía từ `943ba624ae67c02af171ca84cedc4b6144f806c9`; giữ những tùy chỉnh và cơ chế tiếp quản của X-Workspace. Không chạy bộ cài đè lên dự án. Giữ `merge_review: optional`, đặt `immediate_review: off`; `merge-check` vẫn yêu cầu review độc lập ở đúng head khi `merge_hard_reasons` xác định đường dẫn hoặc nhãn nhạy cảm. `merge_risk_paths` khai các miền thực tế xử lý tài khoản, tiền và dữ liệu người dùng. Cả tên cũ khi đổi tên và chính sách nhánh đích được xét. Audit cuối pha và các yêu cầu người duyệt khác không thay đổi.

Không đưa cơ chế quản lý bản cài, đóng gói bản phân phối upstream vào dự án theo ADR-0003. Giữ các module tài nguyên cũ trong lúc chưa xác nhận mọi tham chiếu dự án đã được di trú. Các thay đổi này phải qua kiểm thử và review trước merge; chưa chứng nhận cập nhật hoàn tất.

## Hệ quả và đường lùi

Danh sách đường dẫn bảo vệ rộng nên có thể yêu cầu review thêm; khi thêm miền xử lý dữ liệu phải cập nhật danh sách và test. Review theo tên đường dẫn không tự phát hiện mọi ảnh hưởng gián tiếp, người thực hiện vẫn phân loại diff. Đường lùi là revert PR tích hợp và khôi phục cấu hình trước đó; không sửa lịch sử.
