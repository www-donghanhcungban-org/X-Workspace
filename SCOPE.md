# SCOPE.md — thay đổi phạm vi sau khi đóng băng MVP

Phạm vi MVP (bảng MoSCoW trong `PROJECT.md` §2) đóng băng ở cổng G1. Mọi thay đổi sau đó:

1. Đi qua file này, mỗi thay đổi một dòng: ngày · người quyết · mục thêm/bớt · mục bị đẩy ra để bù.
2. Là một commit sửa `PROJECT.md` có tiêu đề `docs(scope): …` nêu mục bị đổi (ID `F-NNN`).
3. Khi trễ hạn thật: cắt Could/Should trước; không hạ cổng chất lượng; không kéo hạn mà không có người quyết ghi tên (ghi ở `PROGRESS.md` mục Quyết định, kèm ngày).

Điều kiện xét một thay đổi: có người dùng thật cần, spec có tiêu chí chấp nhận, và đã chỉ ra mục nào bị đẩy ra.

| Ngày       | Người quyết                        | Thay đổi                                                                                  | Bù bằng                           |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------- |
| 2026-11-23 | chủ dự án (qua phiên chính, D-016) | Trang dự án xw-4e và cổng hành động gửi tin thuộc hướng "trợ lý công việc" (`docs/work/`) | không đẩy mục Must nào ra (Could) |
| 2026-12-04 | phiên chính (D-062) | Thêm F-006 sau MVP: nền module theo workspace, triển khai theo lát | không đẩy mục Must MVP; hoãn module nghiệp vụ sau nền |
| 2026-12-05 | phiên chính (D-071) | Thêm F-007 sau MVP: lưu trữ nền danh mục và phạm vi RET-01; chưa mở truy cập | không đẩy mục Must MVP; các lát RET-01 sau phụ thuộc quyền và UI |
| 2026-12-06 | chủ dự án xác nhận triển khai ngay; phiên chính D-074 | Thêm F-008: nền Telegram DM → task ledger → Hermes Runs API cho owner, một workspace/runtime; tắt mặc định | không đẩy Must MVP; hoãn group, Zalo live, sửa task/rerun, approval bridge và tool broker tới lát sau có nghiệm thu |
| 2026-12-17 | phiên chính (D-066) | MC-01 sau MVP, đọc tin Messenger của một Facebook Page thử tại Việt Nam (F-002/F-003) | Hoãn gửi đến MC-07, giữ nguyên phạm vi MVP |
| 2026-12-24 | chủ dự án yêu cầu; phiên chính D-174 | Thêm F-010 sau MVP: Companion mở 4–8 cửa sổ Chrome cho agent làm việc trong X-Workspace | không đẩy Must MVP; loại tự gửi tin, thao tác trên Facebook/Zalo và giấu dấu hiệu tự động hoá |
| 2026-12-24 | chủ dự án yêu cầu; phiên chính D-176 | Thêm F-011 sau MVP: đường ra mạng xã hội bắt buộc qua proxy/VPN, mặc định bật | không đẩy Must MVP; loại proxy xoay vòng và proxy riêng từng tài khoản |
