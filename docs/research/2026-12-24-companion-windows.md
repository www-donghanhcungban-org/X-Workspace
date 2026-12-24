# Nghiên cứu: cửa sổ Chrome cho agent, nhịp làm việc của người và quy định

Tra ngày 2026-12-24. "Đo" là chạy trong môi trường phát triển của dự án; "nguồn" là trang đã mở và đọc.

## 1. Chrome

| Dữ kiện                                                                                                    | Bằng chứng                                                                                   |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Bản Stable ngày 2026-12-23 là 159.0.8154.112                                                               | nguồn: <https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions.json> |
| Playwright 1.65.2 điều khiển được Chrome 159; mở 8 cửa sổ riêng bằng `Target.createTarget` với `newWindow` | đo trên Linux, Xvfb 1920x1080                                                                |
| Chrome không cho cửa sổ hẹp hơn 500 px                                                                     | đo: đặt 480 thành 500                                                                        |
| `partition.default_zoom_level` trong hồ sơ đặt zoom thật; cửa sổ 500 px ở 50% có bề rộng trang 1000 px     | đo: `innerWidth` 1000, toạ độ chuột khớp                                                     |
| `@puppeteer/browsers` 3.3.3 (2026-12-15), Apache-2.0, tải Chrome for Testing                               | nguồn: registry npm                                                                          |

Chưa thử trên Windows và macOS.

## 2. Nhịp của người

| Tham số          | Giá trị                                               | Nguồn                                                                                                                          |
| ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Đọc thầm         | trung bình 238 từ/phút, đa số 175–300                 | [Brysbaert 2019](https://www.gwern.net/doc/psychology/linguistics/2019-brysbaert.pdf)                                          |
| Khoảng cách việc | khớp log-normal; phần đuôi dài do chu kỳ ngày và tuần | [Stouffer 2006](https://arxiv.org/pdf/physics/0605027), [Malmgren](https://arxiv.org/pdf/0901.0585)                            |
| Nghỉ             | 5 phút mỗi giờ; 5–10 phút mỗi giờ                     | [OSHA](https://www.osha.gov/etools/computer-workstations/work-process), [HSE](https://www.hse.gov.uk/msd/dse/work-routine.htm) |

Không tìm được chuẩn tốc độ đọc tiếng Việt. Companion đếm âm tiết cách nhau bằng khoảng trắng như một từ; đây là giả định.

## 3. Quy định

- Meta cấm truy cập hoặc thu thập dữ liệu bằng phương tiện tự động khi chưa được phép ([điều khoản 3.2](https://www.facebook.com/legal/terms), [điều khoản thu thập tự động](https://www.facebook.com/legal/automated_data_collection_terms)). Điều khoản không phân biệt nhanh hay chậm.
- Zalo cấm dùng dịch vụ bằng phần mềm chưa được chấp thuận và có thể khoá tài khoản ([điều khoản 4.7, 14.2](https://zalo.vn/dieukhoan/)).
- Luật Trí tuệ nhân tạo 134/2025/QH15, Điều 11.1: người dùng phải nhận biết được khi đang tương tác với hệ thống AI. Điều 7 cấm giả mạo để lừa dối ([Công báo](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/26/l134signed-176941401701024378539.pdf)).

Hệ quả: Companion chỉ thao tác trong X-Workspace, nơi dữ liệu nền tảng đến qua API. Người duyệt từng tin nên khách không tương tác trực tiếp với AI. Đây là diễn giải kỹ thuật, không phải tư vấn pháp lý.

Chưa xác minh: điều khoản Instagram (không đọc được trang), chính sách tin tự động của Zalo OA.

## 4. Giám sát nhiều agent

- WCAG 2.2.2: nội dung tự cập nhật phải tạm dừng được. Mỗi cửa sổ có Tạm dừng và Dừng tất cả.
- Devin và Manus dừng agent trước khi người tiếp quản và chỉ chạy lại khi người trả quyền ([Devin](https://docs.devin.ai/work-with-devin/devin-session-tools.md), [Manus](https://manus.im/docs/features/cloud-browser)). Companion theo cùng cách, không tự chạy lại theo hẹn giờ.
