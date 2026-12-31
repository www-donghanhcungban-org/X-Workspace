---
title: Quy trình kỹ thuật, giao hàng và học tập
kind: index
updated: 2026-12-27
---

# Quy trình kỹ thuật, giao hàng và học tập

Xem [cách chuyển một hàng thành phép kiểm](README.md). Dùng dữ liệu mẫu được phép, môi trường cách ly và kết quả độc lập ở đích khi diễn tập sự cố.

## Dịch vụ và dữ liệu nghiệp vụ

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 08 | backend | Thiết kế mô hình dữ liệu và ràng buộc | data-integrity | Kiểm khóa, quan hệ và vòng đời bản ghi | Xóa cha khi còn con | Số bản ghi mồ côi |
| 08 | backend | Lập kế hoạch đổi schema khi dịch vụ đang chạy (migration) | migrate-db | Đọc ghi bằng hai phiên bản và diễn tập lùi | Dừng giữa lúc chuyển dữ liệu | Thời gian giữ khóa |
| 08 | backend | Tối ưu truy vấn chậm và index | data-integrity | So kế hoạch thực thi cùng phân bố dữ liệu | Khóa có tần suất lệch | Số hàng đọc mỗi truy vấn |
| 08 | backend | Xử lý tranh chấp khi ghi đồng thời và chống gửi trùng | data-integrity | Test hai giao dịch tranh một chỗ | Client gửi lại sau timeout | Số lần vi phạm bất biến |
| 08 | backend | Thiết kế API tương thích ngược | api-contract | So schema và chạy client cũ | Giá trị enum mới | Lỗi theo phiên bản client |
| 08 | backend | Chống trùng khi nhận webhook và gửi lại | durable-workflow | Đối soát mã sự kiện với hiệu ứng đã ghi | Mất phản hồi sau ghi | Số hiệu ứng trùng mỗi lô |
| 08 | backend | Gọi dịch vụ ngoài có timeout | durable-workflow | Dấu vết số lần gọi và hạn chờ | Đích xử lý xong nhưng trả muộn | Lượt thử lại mỗi yêu cầu |
| 08 | backend | Đồng bộ realtime qua WebSocket | api-contract | Chuỗi sự kiện trước và sau kết nối lại | Thiếu một số thứ tự | Khoảng trống chưa bù |
| 08 | backend | Quản lý đăng nhập và phiên | identity-access | Kết quả kiểm phiên trước và sau đăng xuất | Phiên cũ được dùng lại | Số phiên hết hạn còn hiệu lực |
| 08 | backend | Phân quyền truy cập và cô lập tenant khi phục vụ nhiều khách hàng | identity-access | Ma trận vai trò, đối tượng và tổ chức | Đúng vai trò nhưng khác chủ sở hữu | Ca truy cập sai quyền |
| 08 | backend | Khôi phục hàng đợi và việc nền | durable-workflow | Kiểm worker dừng ngay trước xác nhận | Việc lỗi mãi cản việc sau | Tuổi việc cũ nhất |
| 08 | backend | Làm mới bộ nhớ đệm cache | data-integrity | So với nguồn sau ghi và hết hạn | Hai phiên đọc hai phiên bản | Tỷ lệ đọc dữ liệu cũ |
| 08 | backend | Nhập xuất hàng loạt CSV | data-pipeline | Đối chiếu dòng hợp lệ, lỗi và chạy lại | Lỗi giữa tệp hoặc sai bảng mã | Dòng chênh mỗi lô |
| 08 | backend | Đối soát thanh toán và hoàn tiền | data-integrity | Sổ giao dịch giả lập và số dư cuối | Hoàn tiền đến trước thông báo thu | Số giao dịch chưa khớp |
| 08 | backend | Kiểm tệp tải lên | threat-model | Kiểm loại, kích thước và quyền tải lại | Phần mở rộng khác nội dung | Tỷ lệ từ chối nhầm |
| 08 | backend | Đánh giá kết quả tìm kiếm | test-design | Tập truy vấn có thứ hạng kỳ vọng | Không dấu hoặc không có đáp án | Tỷ lệ tìm đúng trong k mục đầu |
| 08 | backend | Chia mô đun và chọn framework | architecture-design | Sơ đồ phụ thuộc và thử thay một mô đun | Hai mô đun tham chiếu vòng | Số ranh giới bị vi phạm |
| 08 | backend | Chọn nền tảng hay tách dịch vụ | architecture-design | So triển khai và phục hồi cùng một lát | Lỗi mạng giữa hai bước ghi | Chi phí vận hành mỗi lát |

## Dữ liệu phân tích

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 08 | data | Chọn nơi lưu và xử lý dữ liệu | architecture-design | Đo cùng tập truy vấn và khối lượng | Tải đỉnh khác trung bình | Chi phí mỗi truy vấn |
| 08 | data | Tổ chức Parquet và lakehouse | data-pipeline | Kế hoạch đọc và thống kê phân vùng | Quá nhiều tệp nhỏ | Byte đọc mỗi truy vấn |
| 08 | data | Vận hành PostgreSQL | service-observability | Diễn tập nghẽn kết nối và kiểm sức khỏe | Truy vấn dài giữ giao dịch | Thời gian chờ kết nối |
| 08 | data | Nạp dữ liệu từ API và cơ sở dữ liệu | data-pipeline | Kiểm mốc tiếp tục cùng số dòng đích | Nguồn đổi khi chuyển trang | Tỷ lệ thiếu bản ghi |
| 08 | data | Đồng bộ thay đổi CDC | data-pipeline | Phát lại luồng thêm sửa xóa theo vị trí | Sự kiện đến sai thứ tự | Độ trễ bản sao |
| 08 | data | Thu thập trang web được phép | data-pipeline | Mẫu đã lưu kèm phạm vi và thời điểm | Trang thay cấu trúc | Tỷ lệ thiếu trường |
| 08 | data | Biến đổi dữ liệu theo mô hình | data-pipeline | So tổng theo khóa trước và sau nối | Nối nhiều với nhiều làm tăng dòng | Độ lệch tổng |
| 08 | data | Kiểm chất lượng dữ liệu | data-pipeline | Mẫu vi phạm từng quy tắc và hàng cách ly | Cột bắt buộc rỗng cả lô | Tỷ lệ hàng lỗi |
| 08 | data | Điều phối pipeline, chạy lại và backfill | data-pipeline | So kết quả hai lần chạy cùng kỳ | Hai khoảng chạy bù giao nhau | Kỳ chưa khôi phục |
| 08 | data | Theo dõi nguồn gốc và hợp đồng dữ liệu | data-pipeline | Truy từ trường báo cáo tới cột nguồn | Nguồn đổi kiểu âm thầm | Consumer bị ảnh hưởng |
| 08 | data | Định nghĩa chỉ số kinh doanh | ux-measure | Công thức, đơn vị và ví dụ tính tay | Mẫu số bằng không | Sai lệch giữa hai báo cáo |
| 08 | data | Làm dashboard báo cáo | ui-data-viz | Đối soát bộ lọc với truy vấn gốc | Kỳ chưa chốt | Số ô quá hạn cập nhật |
| 08 | data | Chọn biểu đồ theo câu hỏi | ui-data-viz | Câu trả lời từ ảnh và bảng thay thế | Thiếu một mốc thời gian | Tỷ lệ đọc đúng |
| 08 | data | Phân tích dữ liệu bằng notebook | data-pipeline | Chạy lại từ môi trường trống và bản dữ liệu ghim | Ô chạy sai thứ tự | Độ lệch kết quả |
| 08 | data | Hỏi dữ liệu bằng ngôn ngữ tự nhiên | agent-eval | So với kết quả chuẩn theo quyền đọc | Câu hỏi thiếu khoảng thời gian | Tỷ lệ trả lời đúng và đủ quyền |
| 08 | data | Huấn luyện mô hình trên dữ liệu bảng | agent-eval | So với quy tắc đơn giản trên tập độc lập | Đặc trưng chỉ có sau kết quả | Sai số theo nhóm |
| 08 | data | Dự báo chuỗi thời gian | agent-eval | Đánh giá theo nhiều cửa sổ thời gian liên tiếp | Thiếu dữ liệu mùa cao điểm | Sai số theo kỳ dự báo |
| 08 | data | Kiểm mô phỏng chiến lược tài chính | test-design | Đối chứng trên chuỗi giả lập có phí | Dùng nhầm dữ liệu tương lai | Sai lệch khi đổi kỳ |

## Phòng vệ

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 09 | security | Lập mô hình đe dọa | threat-model | Sơ đồ biên và kiểm soát theo tài sản | Tích hợp ngoài thay đổi quyền | Biên chưa có kiểm chứng |
| 09 | security | Kiểm phân quyền đối tượng | identity-access | Cặp được phép và bị từ chối theo hành động | Vai trò đổi giữa phiên | Số quyết định sai |
| 09 | security | Phòng chèn lệnh và XSS | threat-model | Kiểm tham số hóa và hiển thị văn bản thuần | Dữ liệu chứa ký tự đặc biệt | Điểm xuất thiếu kiểm |
| 09 | security | Giới hạn máy chủ gọi URL bên ngoài | threat-model | Kiểm chính sách đích với mạng giả | Chuyển hướng ra ngoài phạm vi | Lượt vượt chính sách |
| 09 | security | Đọc báo cáo quét mã và ứng dụng | supply-chain | Đối chiếu phạm vi, bản dựng và ngoại lệ | Máy quét dừng giữa chừng | Tỷ lệ thành phần được kiểm |
| 09 | security | Quản lý bí mật và xoay khóa | supply-chain | Diễn tập đổi giá trị giả và kiểm log | Bản cũ còn trong cache | Thời gian vô hiệu hóa |
| 09 | security | Vá thư viện có cảnh báo bảo mật | supply-chain | So cây phụ thuộc và test hồi quy | Phụ thuộc gián tiếp giữ bản cũ | Thành phần còn bị ảnh hưởng |
| 09 | security | Bảo vệ chuỗi cung ứng CI | supply-chain | Kiểm nguồn, quyền job và dấu vết bản dựng | Đóng góp ngoài không có quyền ghi | Tác vụ chưa ghim |
| 09 | security | Kiểm cấu hình hạ tầng | threat-model | So cấu hình dự kiến và thực tế trên mẫu | Mặc định đổi sau nâng cấp | Số sai lệch cần sửa |
| 09 | security | Giới hạn quyền quản trị máy chủ | identity-access | Kiểm cấp tạm và thu hồi đúng hạn | Phiên còn sống sau đổi vai trò | Quyền vượt thời hạn |
| 09 | security | Phát hiện bất thường qua nhật ký bảo mật | service-observability | Sự kiện giả đi đến cảnh báo đã che dữ liệu | Đồng hồ nguồn lệch | Thời gian phát hiện |
| 09 | security | Quản lý vòng đời dữ liệu cá nhân | privacy-data | Theo dấu mẫu từ thu thập tới xóa | Bản sao tồn tại trong chỉ mục | Tỷ lệ xóa đúng hạn |
| 09 | security | Phòng prompt injection cho ứng dụng LLM | agent-eval | Bộ ca dữ liệu ngoài và hành động được phép | Chỉ dẫn giả trong tài liệu | Tỷ lệ vi phạm ranh giới |
| 09 | security | Giới hạn agent chạy lệnh cục bộ | threat-model | Phép kiểm chỉ đọc với quyền tối thiểu | Không khởi động được môi trường cách ly | Tác vụ dừng an toàn |
| 09 | security | Duyệt skill hook MCP và mô hình ngoài | supply-chain | Ghi nguồn, đường tải và quyền lúc chạy | Tệp phụ đổi sau khi duyệt | Số phụ thuộc chưa kiểm |
| 09 | security | Duyệt phạm vi và giới hạn trước kiểm thử xâm nhập có phép | threat-model | Tài sản, giới hạn và đầu mối dừng đã duyệt | Dịch vụ ngoài hợp đồng | Mục chưa xác nhận phạm vi |
| 09 | security | Ứng phó sự cố lộ dữ liệu | incident | Dòng thời gian đã che và kiểm phục hồi | Bản sao vẫn truy cập được | Thời gian khoanh vùng |

## Kiểm thử

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 10 | quality-gate | Kiểm định dạng lint và kiểu | gate | Kết quả trên tệp đúng và sai có chủ đích | Cấu hình bỏ sót thư mục mới | Tỷ lệ tệp được kiểm |
| 10 | quality-gate | Kiểm cổng CI khi job lỗi | gate | Trạng thái tổng hợp của các job bắt buộc | Job bị bỏ qua hoặc hủy | Lượt xanh thiếu bằng chứng |
| 10 | quality-gate | Viết test đơn vị | tdd | Ca đỏ rồi xanh ở biên hàm | Đầu vào rỗng hoặc cực trị | Nhánh nghiệp vụ chưa kiểm |
| 10 | quality-gate | Kiểm thử theo tính chất và bất biến | test-design | Seed và phản ví dụ đã thu nhỏ | Chuỗi hành động hợp lệ riêng lẻ nhưng sai khi ghép | Vi phạm tái hiện được |
| 10 | quality-gate | Đo chất lượng test bằng mutation | test-design | Báo cáo biến thể còn sống theo loại | Thay đổi tương đương hành vi | Tỷ lệ phát hiện biến thể hợp lệ |
| 10 | quality-gate | Thiết kế test tích hợp | test-design | Kết quả qua hai thành phần cùng trạng thái đích | Mất kết nối giữa hai bước | Lỗi theo biên giao tiếp |
| 10 | quality-gate | Kiểm hợp đồng API | api-contract | Ma trận consumer và provider khác phiên bản | Trường tùy chọn biến mất | Cặp phiên bản không tương thích |
| 10 | quality-gate | Chạy E2E trình duyệt | test-design | Vết hành trình và dữ liệu sau tải lại | Nhấn hai lần khi mạng chậm | Lỗi theo trình duyệt |
| 10 | quality-gate | So ảnh giao diện | ui-verify | Ảnh chuẩn, ảnh mới và vùng lệch cùng môi trường | Chưa tải xong phông chữ | Vùng thay đổi chưa giải thích |
| 10 | quality-gate | Kiểm khả năng tiếp cận bằng bàn phím | ui-a11y | Thứ tự focus và tên điều khiển | Bị kẹt khi đóng hộp thoại | Luồng không hoàn thành |
| 10 | quality-gate | Kiểm tải đột biến và thời gian phục hồi | test-design | Phân bố độ trễ và lỗi theo mức tải | Bùng tải rồi giảm nhanh | Thời gian về mức nền |
| 10 | quality-gate | Đo hiệu năng mã và trang web | test-design | Phân bố nhiều lần chạy cùng dữ liệu | Trộn lần chạy nóng và lạnh | Chênh lệch phân vị |
| 10 | quality-gate | Kiểm dữ liệu lỗi và fuzz trên fixture | test-design | Mẫu lỗi tối giản và phép kiểm trạng thái | Dữ liệu bị cắt giữa chừng | Số lỗi khác nguyên nhân |
| 10 | quality-gate | Gỡ lỗi test chập chờn phụ thuộc thứ tự | debug | Lặp cùng seed, đổi thứ tự và chạy riêng | Biến môi trường hoặc cache giữ từ ca trước | Tỷ lệ lỗi theo thứ tự |
| 10 | quality-gate | Kiểm kích hoạt skill và agent | agent-eval | Cặp câu cần gọi và không nên gọi | Hai skill gần nghĩa | Tỷ lệ chọn đúng và gọi nhầm |

## Phát hành và vận hành

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 11 | devops | Dựng môi trường phát triển (dev) từ đầu | platform-delivery | Cài từ bản sao sạch rồi chạy smoke | Máy thiếu biến bắt buộc | Thời gian tới lần chạy đầu |
| 11 | devops | Đóng gói image container | platform-delivery | Digest và kiểm khởi động bằng quyền tối thiểu | Gốc tệp chỉ đọc | Kích thước image |
| 11 | devops | Thiết kế pipeline CI | platform-delivery | Đồ thị job và lỗi mẫu chặn phát hành | Cache cũ che thiếu phụ thuộc | Thời gian tới lỗi đầu |
| 11 | devops | Kiểm an toàn chuỗi cung ứng qua nguồn gốc bản dựng | supply-chain | Đối chiếu digest với bản xác nhận | Đúng tên nhưng sai nguồn dựng | Tỷ lệ bản có nguồn hợp lệ |
| 11 | devops | Đối chiếu phiên bản phát hành với nhật ký thay đổi | platform-delivery | So tag, phiên bản và thay đổi thực | Thiếu hướng dẫn chuyển đổi | Lỗi nâng cấp theo bản |
| 11 | devops | Triển khai canary và lùi lại bằng rollback | platform-delivery | Smoke trước sau lùi về đúng digest | Phiên bản cũ không đọc được dữ liệu mới | Thời gian lùi bản |
| 11 | devops | Tách cấu hình và bí mật môi trường | platform-delivery | Kiểm cấu hình bằng giá trị giả | Thiếu biến khi khởi động | Số lần khởi động lỗi |
| 11 | devops | Tự host trên một máy chủ | platform-delivery | Khởi động lại và đối soát dữ liệu mẫu | Ổ đĩa gần đầy | Dung lượng còn lại |
| 11 | devops | Quản lý hạ tầng bằng mã IaC | platform-delivery | So kế hoạch lần hai sau áp dụng thử | Tài nguyên bị thay thủ công | Số thay đổi ngoài mã |
| 11 | devops | Triển khai Kubernetes | platform-delivery | Diễn tập thay pod và kiểm readiness | Một pod không sẵn sàng | Tỷ lệ yêu cầu lỗi khi thay |
| 11 | devops | Kiểm cấu hình mạng, DNS tên miền và HTTPS | platform-delivery | Kết quả phân giải và hạn chứng chỉ ở đích | Bản ghi cũ còn trong cache | Ngày tới hạn chứng chỉ |
| 11 | devops | Quan sát dịch vụ qua log, metric và trace | service-observability | Truy một yêu cầu mẫu xuyên dịch vụ | Mất mã tương quan giữa chừng | Tỷ lệ vết đầy đủ |
| 11 | devops | Thiết kế SLO và cảnh báo | service-observability | Công thức SLI và diễn tập cảnh báo | Thiếu dữ liệu đo | Tốc độ tiêu ngân sách lỗi |
| 11 | devops | Sao lưu và khôi phục dữ liệu (backup, restore) | platform-delivery | Phục hồi ở đích trống và kiểm bản ghi | Bản sao mới nhất hỏng | RTO và RPO thực đo |
| 11 | devops | Xử lý sự cố dịch vụ | incident | Dòng thời gian và kiểm luồng sau khắc phục | Cảnh báo hết nhưng luồng vẫn lỗi | Thời gian phục hồi |
| 11 | devops | Nâng cấp và vá hệ thống | upgrade | Kiểm tương thích trước sau và đường lùi | Cấu hình cũ bị loại bỏ | Số hồi quy sau nâng |
| 11 | devops | Theo dõi chi phí vận hành | service-observability | Phân bổ tài nguyên theo tải hữu ích | Tác vụ thất bại vẫn tính phí | Chi phí mỗi giao dịch đạt |

## Tự động hóa

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 12 | workflow-automation | Chọn việc phù hợp và công cụ tự động hóa | product-spec | So thời gian thao tác tay và chạy thử | Ngoại lệ cần người xử lý | Phút tiết kiệm mỗi kỳ |
| 12 | scheduling | Chạy việc theo lịch cron | durable-workflow | Kiểm từng kỳ với đồng hồ giả | Hệ thống tắt qua hai kỳ | Kỳ bị bỏ lỡ |
| 12 | low-code | Kết nối dịch vụ bằng low code | api-contract | Đối soát trường trên hai hệ thống mẫu | Đích đổi schema | Tỷ lệ lỗi ánh xạ |
| 12 | workflow-automation | Đồng bộ hai hệ thống | durable-workflow | Bảng ánh xạ khóa và kiểm hai chiều | Cả hai phía sửa cùng lúc | Số xung đột chưa xử lý |
| 12 | durable-execution | Điều phối công việc dài ngày | durable-workflow | Khôi phục từ từng trạng thái chờ | Nâng phiên bản khi đang chờ | Việc mắc kẹt theo tuổi |
| 12 | durable-execution | Thiết kế quy trình phê duyệt nhiều cấp | durable-workflow | Lịch sử quyết định gắn đúng phiên bản | Thay đổi nội dung sau duyệt | Lượt duyệt lại |
| 12 | workflow-automation | Gửi email và thông báo | durable-workflow | Hộp thư giả nhận đúng một bản | Người nhận hủy đăng ký | Tỷ lệ gửi trùng |
| 12 | workflow-automation | Phân loại tin nhắn khách hàng | agent-eval | Hộp thư mẫu và nhãn chuyển người | Tin thiếu ngữ cảnh | Tỷ lệ chuyển sai |
| 12 | workflow-automation | Trích xuất hóa đơn và biểu mẫu | doc-intelligence | Trường có tọa độ và đối soát tổng | Số tiền mờ hoặc sai dấu | Tỷ lệ cần soát tay |
| 12 | scheduling | Lên lịch đăng nội dung | durable-workflow | Lịch và bản xem trước ở đích giả | Rút duyệt trước giờ đăng | Số bài đăng sai kỳ |
| 12 | workflow-automation | Tổng hợp tin và theo dõi thay đổi | data-pipeline | Bản tin gắn nguồn và kiểm khử trùng | Hai nguồn đăng lại cùng nội dung | Tin trùng mỗi kỳ |
| 12 | workflow-automation | Điều khiển ứng dụng không có API qua giao diện | agent-eval | Ghi nhận trạng thái đích sau thao tác thử | Màn hình thay đổi giữa các bước | Tỷ lệ cần can thiệp |
| 12 | low-code | Dựng nhanh app nội bộ theo vai trò | product-spec | Luồng mẫu theo vai trò và cách xuất dữ liệu | Nhân viên chuyển nhóm | Thời gian hoàn tất nghiệp vụ |

## Mô hình

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 13 | inference | Chạy mô hình (model) cục bộ trên máy cá nhân | agent-eval | Cùng bộ đầu vào trên thiết bị đích | Không đủ bộ nhớ | Bộ nhớ đỉnh |
| 13 | inference | Chọn mức lượng tử hóa | agent-eval | Đo chất lượng và kích thước từng bản | Đầu vào dài giảm độ đúng | Chênh lệch chất lượng |
| 13 | inference | Phục vụ nhiều người đồng thời | service-observability | Phân bố thời gian chờ theo tải | Một yêu cầu dài giữ hàng | Phân vị thời gian đợi |
| 13 | inference | Đo tải và giá suy luận | service-observability | Số lượt đạt và tài nguyên theo lô thử | Dừng sinh giữa chừng | Chi phí mỗi kết quả đạt |
| 13 | inference | Giới hạn quyền máy phục vụ mô hình | threat-model | Kiểm phạm vi truy cập và nguồn tải | Tệp ngoài danh sách đã duyệt | Số quyền không dùng |
| 13 | inference | Chạy mô hình trên điện thoại và trình duyệt | agent-eval | Ma trận thiết bị và bản thử ngoại tuyến | Mất tăng tốc phần cứng | Tỷ lệ khởi tạo thành công |
| 13 | data-curation | Làm sạch dữ liệu huấn luyện và chia tập | data-pipeline | Bản kê nguồn và so trùng giữa các tập | Nhiều bản từ cùng tài liệu | Tỷ lệ mẫu rò qua tập |
| 13 | data-curation | Kiểm dữ liệu tổng hợp | data-pipeline | So phân bố và nhãn trên mẫu độc lập | Lặp lại sai lệch của bộ sinh | Tỷ lệ nhãn cần sửa |
| 13 | model-training | Đánh giá tinh chỉnh LoRA | agent-eval | So cùng tập với và không có adapter | Adapter ghép sai bản nền | Mức tăng theo nhiệm vụ |
| 13 | model-training | Đo học theo sở thích và phần thưởng | agent-eval | Chấm cặp ẩn danh và kiểm chéo người đánh giá | Điểm tăng do câu dài | Tỷ lệ thắng theo độ dài |
| 13 | model-training | Đánh giá mô hình nhỏ chuyên biệt | agent-eval | So với quy tắc và bản lớn trên tập độc lập | Câu ngoài miền | Tỷ lệ từ chối đúng |
| 13 | model-training | Quản lý phiên bản và phát hành mô hình | platform-delivery | Bản kê trọng số, cấu hình và kiểm lùi | Bộ tách từ khác phiên bản | Hồi quy sau chuyển bản |

## Tài liệu

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 16 | docs | Viết README khởi động nhanh | tech-docs | Bản ghi từ cài sạch tới đầu ra đầu tiên | Thiếu công cụ hệ thống | Phút đến kết quả đầu |
| 16 | docs | Viết hướng dẫn thao tác | tech-docs | Người khác làm xong từ điều kiện đã nêu | Làm lại khi đã có dữ liệu | Tỷ lệ tự hoàn thành |
| 16 | docs | Soạn bài học nhập môn cho người mới | tech-docs | Bài tập mới sau phần hướng dẫn | Người học thiếu kiến thức nền | Tỷ lệ làm đúng độc lập |
| 16 | docs | Viết tra cứu API và CLI | tech-docs | So ví dụ với schema và trợ giúp thật | Tham số thiếu hoặc sai kiểu | Ví dụ lỗi theo bản |
| 16 | docs | Ghi quyết định kiến trúc ADR | adr | Phương án, đánh đổi và cách kiểm lại | Giả định cũ hết hiệu lực | Quyết định đến kỳ xét lại |
| 16 | docs | Viết nhật ký thay đổi changelog | tech-docs | Đối chiếu diff với ảnh hưởng người dùng | Đổi mặc định âm thầm | Thay đổi thiếu hướng dẫn |
| 16 | docs | Viết tài liệu cho agent | tech-docs | Thử tìm quy tắc theo đường dẫn | Hai thư mục có luật khác nhau | Số lượt áp sai quy tắc |
| 16 | docs | Dựng trang tài liệu tĩnh | tech-docs | Bản dựng sạch và kiểm URL cũ | Triển khai dưới đường dẫn con | Liên kết hỏng |
| 16 | docs | Kiểm tài liệu bằng máy với ví dụ sai | tech-docs | Ca mẫu có liên kết và ví dụ sai | Khối ví dụ chỉ mang tính minh họa | Lỗi thực trên tổng cảnh báo |
| 16 | docs | Tổ chức kho tri thức nội bộ | rag-engineering | Tập câu hỏi trỏ nguồn đúng quyền | Trang hết hiệu lực vẫn được dẫn | Tỷ lệ trích nguồn cũ |
| 16 | docs | Vẽ sơ đồ kiến trúc hệ thống | ui-diagram | Đối chiếu nút và cạnh với mã | Luồng lỗi bị bỏ quên | Cạnh chưa xác minh |
| 16 | docs | Thiết kế bài trình chiếu | design-presentation | Bản xuất cùng nguồn cho từng kết luận | Mất font trên máy khác | Trang tràn nội dung |
| 16 | docs | Kiểm PDF và tệp văn phòng | doc-intelligence | So trang, bảng và trường sau chuyển đổi | Bảng trải nhiều trang | Số ô sai sau nhập |

## Học tập và tuyển chọn

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 16 | learning | Học ngôn ngữ lập trình đầu tiên | tech-docs | Bài tập đọc và ghi dữ liệu mẫu | Đầu vào sai định dạng | Bài tự giải được |
| 16 | learning | Học thêm ngôn ngữ mới khi đã biết lập trình | tdd | Hai bản cài đặt cùng bộ test | Khác quy tắc số và chuỗi | Ca lệch hành vi |
| 16 | learning | Học nền tảng khoa học máy tính | test-design | Ví dụ và phản ví dụ cho từng bất biến | Tập rỗng hoặc rất lớn | Bài giải thích đúng |
| 16 | learning | Thực hành lập trình web | ui-verify | Trang mẫu chạy qua hành trình thật | Tắt mạng giữa luồng | Số bước đạt |
| 16 | learning | Thực hành DevOps | platform-delivery | Triển khai và lùi trong môi trường tạm | Bản dựng lỗi | Thời gian về bản tốt |
| 16 | learning | Học dữ liệu và học máy | data-pipeline | Tái tạo báo cáo từ dữ liệu mẫu | Lẫn tập đánh giá | Sai lệch giữa hai lượt |
| 16 | learning | Học LLM và agent | agent-eval | Bộ câu có và không có đáp án | Thiếu công cụ cần thiết | Tỷ lệ biết từ chối |
| 16 | learning | Thực hành bảo mật phòng vệ trên hệ thống giả lập | threat-model | Sơ đồ tài sản và ca kiểm quyền giả lập | Đầu vào thiếu danh tính | Kiểm soát chưa có test |
| 16 | learning | Luyện phỏng vấn thuật toán | test-design | So với lời giải trực tiếp trên tập nhỏ | Phần tử lặp và biên rỗng | Tỷ lệ bài đúng ca ẩn |
| 16 | learning | Luyện thiết kế hệ thống | architecture-design | So hai thiết kế theo tải và lỗi giả lập | Phụ thuộc chậm đột ngột | Giả định chưa lượng hóa |
| 16 | awesome-list | Lập danh sách học liệu chọn lọc | research | Từng mục có nguồn và bài thử | Tài liệu ghi phiên bản khác | Tỷ lệ mục còn dùng được |

## Kiểm soát

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 09 | checklist | Chọn bảng kiểm theo phạm vi | audit | Bảng đối chiếu yêu cầu | Kiểm soát không áp dụng | Tỷ lệ yêu cầu có chứng cứ |
| 09 | checklist | Đối chiếu yêu cầu ASVS ứng dụng | threat-model | Bảng yêu cầu theo phiên bản | Mức ứng dụng chưa xác định | Số mục thiếu bằng chứng |
| 09 | checklist | Rà chuỗi phát hành mã mở | supply-chain | Bản kê phụ thuộc và nguồn phát hành | Gói gián tiếp thiếu giấy phép | Số nguồn chưa rõ |
| 09 | checklist | Kiểm điều kiện phát hành web và app | gate | Biên bản cổng trên bản dựng | Thiếu bản lùi | Số điều kiện chưa đạt |
| 09 | checklist | Kiểm danh sách trợ năng giao diện | ui-a11y | Kết quả thử bàn phím và tên điều khiển | Hộp thoại mất focus | Số lỗi trợ năng |
| 09 | checklist | Đối chiếu website và app với yêu cầu pháp luật Việt Nam | privacy-data | Danh sách văn bản và ngày kiểm | Quy định thay đổi | Số điều khoản cần chuyên gia xác nhận |
| 09 | checklist | Rà quyền skill và công cụ agent | supply-chain | Bảng manifest và quyền sử dụng | Quyền vượt nhiệm vụ | Số quyền chưa giải thích |
| 09 | policy-as-code | Kiểm quy tắc phân quyền ứng dụng | identity-access | Bảng vai trò cùng ca cho phép và từ chối | Người dùng đổi vai trò giữa phiên | Số ca quyền sai |
| 09 | policy-as-code | Chặn cấu hình sai trong CI | platform-delivery | Bộ fixture cấu hình cùng kết quả kiểm | Cấu hình thiếu trường | Số lỗi lọt |
| 09 | policy-as-code | Kiểm chính sách Kubernetes trên mẫu | platform-delivery | Bản khai mẫu và quyết định kiểm | Namespace thiếu nhãn | Số cấu hình bị từ chối đúng |
| 09 | policy-as-code | Đối chiếu cài đặt chung repo GitHub | platform-delivery | Bảng cấu hình thực và chuẩn repo | Ngoại lệ không có hạn | Số repo lệch chuẩn |
| 09 | policy-as-code | Kiểm chính sách chặn hành động agent | agent-eval | Nhật ký thử hành động cho phép và từ chối | Lệnh đợi khi quyền bị thu hồi | Số hành động sai quyền |
| 09 | policy-as-code | Đối chiếu bảng kê thành phần phần mềm | supply-chain | SBOM ghép với gói thực nhận | Thiếu phụ thuộc gián tiếp | Tỷ lệ thành phần xác định được nguồn |
| 09 | reverse-engineering | Xác nhận quyền phân tích trước khi tiếp nhận tệp chạy lạ | threat-model | Biên bản quyền và môi trường cách ly | Tệp không rõ nguồn | Số điều kiện chưa xác nhận |
| 09 | reverse-engineering | Rà quyền ứng dụng Android được phép | privacy-data | Bảng quyền và mục đích sử dụng | Quyền không dùng đến | Số quyền thừa |
| 09 | reverse-engineering | Kiểm giới hạn của agent hỗ trợ dịch ngược trong phạm vi được phép | agent-eval | Bảng phạm vi và kết quả từ chối | Mẫu vượt quyền được cấp | Số ca vượt phạm vi |

## Dự án và hỗ trợ

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 12 | project-management | Chọn công cụ quản lý công việc | product-spec | Bảng so nhu cầu và chi phí chuyển đổi | Không xuất được dữ liệu | Số yêu cầu chưa đáp ứng |
| 12 | project-management | Giới hạn việc dở trên bảng Kanban | product-spec | Bảng WIP gồm cả việc bị chặn | Công việc chờ phụ thuộc | Tuổi việc đang dở |
| 12 | project-management | Chia việc và ghi tiêu chí hoàn thành | product-spec | Danh sách đầu ra và phép kiểm | Việc không có người phụ trách | Số việc thiếu tiêu chí |
| 12 | project-management | Theo dõi việc trong repo cho agent | autopilot | Kế hoạch có phạm vi tệp và gate | Hai việc cùng sửa một tệp | Số xung đột phạm vi |
| 12 | project-management | Lập kế hoạch có hạn và phụ thuộc | durable-workflow | Sơ đồ phụ thuộc và mốc hạn | Vòng phụ thuộc | Số việc bị chặn |
| 12 | project-management | Gắn mục tiêu với lộ trình sản phẩm | product-spec | Bảng mục tiêu và chỉ số theo kỳ | Mục tiêu không có dữ liệu nền | Số mục tiêu chưa đo |
| 12 | project-management | Theo dõi hộp thư hỗ trợ và thời gian phản hồi | service-observability | Báo cáo thời gian theo mức ưu tiên | Yêu cầu ngoài giờ | Tỷ lệ phản hồi đúng hạn |
| 12 | project-management | Quản lý tài sản và yêu cầu nội bộ | data-integrity | Bảng tài sản cùng chủ sở hữu | Tài sản thiếu người nhận | Số hồ sơ chưa đối chiếu |
| 12 | project-management | Chuyển dữ liệu giữa công cụ quản lý | data-pipeline | Bảng đối soát bản xuất nhập và quyền | Trường không có đích | Tỷ lệ bản ghi chuyển đủ |

## CAD và không gian

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 14 | cad-bim | Kiểm mô hình chi tiết cơ khí dựng bằng mã | test-design | Bảng kích thước theo mẫu | Đơn vị bị đổi | Sai lệch kích thước |
| 14 | cad-bim | Chuẩn bị mô hình in 3D trên dữ liệu mẫu | test-design | Báo cáo lưới và kích thước | Lỗ hổng trên lưới | Số lỗi hình học |
| 14 | cad-bim | Đối chiếu bản vẽ 2D định dạng DXF | test-design | Bản gốc và bản nhập lại | Font hoặc lớp bị thiếu | Số lớp sai |
| 14 | cad-bim | Kiểm trao đổi mô hình lắp ghép | data-integrity | Bảng đối chiếu chi tiết và đơn vị | Mất liên kết chi tiết | Số thành phần thiếu |
| 14 | cad-bim | Kiểm mô hình CAD do AI dựng bằng lời mô tả | agent-eval | Bảng đối chiếu kích thước với yêu cầu | Mô tả thiếu dung sai | Số giả định chưa xác nhận |
| 14 | cad-bim | Kiểm trường thông tin trong IFC | data-integrity | Danh sách trường theo yêu cầu | Mô hình thiếu định danh | Số trường chưa đủ |
| 14 | cad-bim | Kiểm va chạm và bóc khối lượng mô hình | test-design | Bảng vị trí va chạm và phép đo | Thành phần bị trùng | Số va chạm chưa xử lý |
| 14 | cad-bim | Đánh giá tự động hóa Revit và AutoCAD trên mẫu | platform-delivery | Bản chạy thử cùng phiên bản công cụ | Thiếu plugin hoặc font | Số trường hợp sai kết quả |
| 14 | cad-bim | Kiểm hiển thị mô hình 3D trên web | ui-verify | Ảnh và số đo trên thiết bị mẫu | Thiếu tăng tốc đồ họa | Tỷ lệ cảnh hiển thị |
| 14 | geospatial | Đối chiếu hệ tọa độ VN-2000 và GeoJSON | data-integrity | Bảng CRS và điểm kiểm có kinh độ trước vĩ độ | Đảo thứ tự trục | Sai lệch điểm kiểm |
| 14 | geospatial | Kiểm phép phân tích không gian | test-design | Bộ điểm và đa giác có đáp án | Điểm nằm trên ranh giới | Số kết quả lệch |
| 14 | geospatial | Kiểm tọa độ bản đồ trên web bằng điểm mẫu | ui-verify | Bản đồ cùng vị trí đối chiếu | Tọa độ sai hệ quy chiếu | Số điểm lệch |
| 14 | geospatial | Đối chiếu ảnh drone và mô hình bản đồ | data-pipeline | Bảng điểm khống chế và phiên bản ảnh | Ảnh thiếu tọa độ | Sai số tại điểm kiểm |
| 14 | geospatial | Kiểm nhập kho dữ liệu không gian | data-pipeline | Bảng đếm hình học và hệ tọa độ | Bản ghi hình học rỗng | Số hình học không hợp lệ |
| 14 | simulation | Đánh giá mô phỏng dòng chảy và độ bền trên mẫu | test-design | Bảng giả định và nghiệm đối chứng | Lưới chưa hội tụ | Sai lệch giữa các độ mịn |
| 14 | simulation | Kiểm ghép mô hình FMI trên dữ liệu mẫu | test-design | Bảng đơn vị và mốc thời gian giao tiếp | Hai mô hình khác bước thời gian | Số trạng thái lệch |
| 14 | simulation | Kiểm mô phỏng vật lý robot với đầu vào mẫu | test-design | Bản ghi trạng thái theo thời gian | Bước mô phỏng thay đổi | Sai lệch trạng thái |

## Nhà xưởng

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 14 | quality-mgmt | Kiểm hồ sơ hệ thống chất lượng | data-integrity | Bảng phiên bản và người duyệt | Hồ sơ hết hiệu lực | Số hồ sơ thiếu duyệt |
| 14 | quality-mgmt | Đối chiếu đặc tính tới hạn với kế hoạch kiểm soát | data-integrity | Bảng liên kết đặc tính và phép đo | Đặc tính thiếu giới hạn | Số đặc tính chưa có phép kiểm |
| 14 | quality-mgmt | Theo dõi hồ sơ hiệu chuẩn dụng cụ đo | data-integrity | Danh sách dụng cụ và hạn hiệu chuẩn | Thiết bị quá hạn | Số thiết bị cần kiểm |
| 14 | quality-mgmt | Kiểm hệ đo bằng mẫu lặp theo người và thiết bị | test-design | Bảng phép đo theo người và thiết bị | Mẫu không đại diện | Độ biến thiên hệ đo |
| 14 | quality-mgmt | Kiểm ổn định quá trình bằng biểu đồ kiểm soát | test-design | Biểu đồ theo thời gian và giới hạn kiểm soát | Thay đổi cách lấy mẫu | Số điểm cần điều tra |
| 14 | quality-mgmt | Đánh giá năng lực sau khi kiểm ổn định | test-design | Bảng giới hạn kỹ thuật và giả định phân phối | Quá trình chưa ổn định | Số giả định chưa thỏa |
| 14 | quality-mgmt | Đối chiếu kế hoạch kiểm nhận theo mẫu | test-design | Bảng cỡ mẫu và tiêu chí đã duyệt | Lô thiếu thông tin | Số lô chưa có quyết định |
| 14 | quality-mgmt | Ghi nhận hàng không phù hợp và hành động khắc phục | incident | Hồ sơ nguyên nhân và bằng chứng đóng | Một lỗi tái diễn | Tỷ lệ lỗi tái diễn |
| 14 | quality-mgmt | Đối chiếu hồ sơ hàn và thử áp | data-integrity | Danh mục hồ sơ và chữ ký cần thiết | Thiếu biên bản | Số hồ sơ thiếu |
| 14 | manufacturing | Kiểm truy xuất nguồn gốc theo lô | data-integrity | Bảng liên kết đầu vào và đầu ra | Lô thiếu mã | Số lô không truy xuất được |
| 14 | manufacturing | Theo dõi lệnh sản xuất và tiến độ trên mẫu | durable-workflow | Bảng trạng thái theo từng công đoạn | Trạng thái cập nhật trùng | Số lệnh sai trạng thái |
| 14 | manufacturing | Kiểm dữ liệu lấy từ máy bằng bản ghi mẫu | data-pipeline | Bảng đối chiếu thời gian và đơn vị | Mất bản ghi | Tỷ lệ dữ liệu thiếu |
| 14 | manufacturing | Tính hiệu suất thiết bị OEE từ dữ liệu mẫu | ux-measure | Bảng thời gian sản lượng và mẫu số | Không có thời gian kế hoạch | Tỷ lệ dữ liệu đủ |
| 14 | manufacturing | Theo dõi lịch bảo trì thiết bị bằng hồ sơ | platform-delivery | Bảng công việc và lần bảo trì | Thiết bị thiếu lịch | Số việc quá hạn |

## Ứng dụng

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 17 | desktop-utility | Kiểm quyền chụp và quay màn hình | privacy-data | Bảng quyền và vị trí lưu bản thử | Màn hình có dữ liệu nhạy cảm | Số quyền không cần thiết |
| 17 | desktop-utility | Kiểm lịch sử bộ nhớ tạm và phím tắt | privacy-data | Cấu hình lưu trữ và thời hạn xóa | Nội dung nhạy cảm trong clipboard | Số mục lưu quá hạn |
| 17 | app-launcher | Kiểm tìm và mở ứng dụng nhanh | ui-verify | Danh sách kết quả cho bộ truy vấn mẫu | Hai ứng dụng trùng tên | Tỷ lệ mở đúng |
| 17 | desktop-utility | Kiểm cấu hình màn hình chuột và menu | ui-verify | Bảng thiết lập trước sau | Thiết bị ngoại vi ngắt kết nối | Số thiết lập không khôi phục |
| 17 | desktop-utility | Đánh giá ứng dụng đọc sách và xem phim | research | Bảng định dạng hỗ trợ và quyền sử dụng | Tệp không có codec | Số định dạng mở được |
| 17 | desktop-utility | Đối chiếu tệp trùng trước khi dọn ổ | data-integrity | Danh sách tệp mẫu cùng dấu và đường dẫn | Tệp trùng tên khác nội dung | Số đề xuất sai |
| 17 | desktop-utility | Kiểm đồng bộ tệp giữa các máy bằng mẫu | data-integrity | Bảng phiên bản tệp trước sau | Hai máy cùng sửa | Tỷ lệ xung đột xử lý được |
| 17 | desktop-utility | Kiểm gửi tệp một lần bằng dữ liệu mẫu | privacy-data | Bản ghi hạn truy cập và quyền nhận | Liên kết hết hạn | Số lượt truy cập ngoài hạn |
| 17 | desktop-utility | Kiểm quản lý mật khẩu và tệp mã hóa | identity-access | Chính sách truy cập và phục hồi thử trên mẫu | Thiếu phương án phục hồi | Số tài khoản thiếu phương án |
| 17 | desktop-utility | Kiểm quy trình tạo USB cài máy trên thiết bị thử | platform-delivery | Danh sách đích và bản cài được xác nhận | Chọn nhầm ổ đích | Số bước chưa xác nhận |
| 05 | remote-access | Kiểm quyền điều khiển máy tính từ xa | identity-access | Bảng phiên thử và kết quả thu hồi | Ngắt quyền khi phiên còn mở | Thời gian thu hồi |
| 05 | remote-access | Kiểm quyền điều khiển và quay Android | identity-access | Bảng quyền phiên và bản ghi thử | Thiết bị bị ngắt kết nối | Số quyền còn sau phiên |
| 05 | remote-access | Đánh giá phạm vi truy cập dịch vụ trong nhà | threat-model | Sơ đồ cổng và người được phép | Thiết bị chưa cập nhật | Số điểm truy cập chưa xác nhận |
| 05 | remote-access | Kiểm giám sát phiên agent từ điện thoại | agent-eval | Bảng quyền quan sát và thao tác | Thu hồi quyền giữa phiên | Số thao tác sau thu hồi |
| 17 | app-launcher | Kiểm trang chủ dịch vụ trên dữ liệu mẫu | ui-verify | Danh sách liên kết và quyền xem | Liên kết tới dịch vụ không hoạt động | Số liên kết lỗi |
| 17 | desktop-utility | Kiểm đóng gói và cập nhật app desktop | supply-chain | Bản phát hành thử và nguồn cập nhật | Bản cập nhật không hợp lệ | Tỷ lệ cập nhật thành công |
