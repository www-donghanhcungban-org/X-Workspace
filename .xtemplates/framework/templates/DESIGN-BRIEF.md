---
title: Mẫu brief thiết kế
kind: template
updated: 2026-12-07
---

# Mẫu DESIGN-BRIEF.md

> Người phụ trách sản phẩm hoặc agent viết brief trước khi dựng phương án ở G4. Ghi ngay trong hồ sơ tính năng đã có; chỉ tạo file riêng khi cần chia sẻ. Sửa nhỏ chỉ cập nhật quyết định liên quan. Dùng [quy trình thiết kế](../06-design-ux/interface-design-workflow.md), [mẫu phương án](DESIGN-OPTIONS.md) và [mẫu thử tác vụ](TASK-TRIAL.md).

Các trường mở rộng dưới đây là ghi chú thiết kế. Khi xuất `DESIGN-EVIDENCE.json`, giữ schema đã có:
chỉ ánh xạ sáu trường brief được [hợp đồng](../00-method/design-outcome-contract.md) định nghĩa.
`design-outcome` từ chối khoá bổ sung; không đưa rubric hoặc ghi chú vào hồ sơ đã ghim digest.

```markdown
# DESIGN-BRIEF — <tên tính năng>

| Trường | Nội dung |
|---|---|
| Người dùng chính | <vai trò, mục tiêu và bối cảnh thực hiện> |
| Một tác vụ | <điểm xuất phát → hành động → kết quả người dùng cần> |
| Phạm vi sửa | <tạo UI mới / extend: mở rộng / refresh: tinh chỉnh / redesign: thiết kế lại; route, hành vi và nội dung phải giữ> |
| Mục đích màn hình | <thao tác nghiệp vụ / đọc hiểu / thuyết phục / trải nghiệm; ưu tiên khi xung đột> |
| Thiết bị | <thiết bị, cách nhập liệu và kích thước màn hình cần ưu tiên> |
| Hệ đang có | <đường dẫn token, component và pattern thật; thêm vào nguồn nào khi thiếu> |
| Nội dung và tài sản | <copy, dữ liệu, ảnh có quyền; thiếu gì; fixture mẫu phải ghi rõ> |
| Hướng thị giác | <bố cục, typography, mật độ, điểm nhấn phù hợp sản phẩm; vì sao phù hợp tác vụ> |
| Tham chiếu | <nguồn + ngày; học chi tiết gì và chủ động bỏ gì; không sao chép nhận diện> |
| Dữ liệu dài | <ví dụ tên/văn bản dài hoặc danh sách nhiều hàng và cách dùng> |
| Dữ liệu rỗng | <tình huống chưa có kết quả và hành động tiếp theo> |
| Trạng thái liên quan | <loading, error/retry, validation, permission, offline... theo capability; N/A có lý do> |
| Ràng buộc | <bàn phím, zoom, motion, hiệu năng, dữ liệu/giá/pháp lý và milestone đã chốt> |
| Tiêu chí thành công | <kết quả quan sát được và cách nhận ra người dùng đã hoàn thành> |
| Phần chưa biết | <giả định có thể đảo ngược; điều cần thử bằng bản chạy hoặc người dùng> |
```
