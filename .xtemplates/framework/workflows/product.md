---
title: Quy trình sản phẩm và agent
kind: index
updated: 2026-12-27
---

# Quy trình sản phẩm và agent

Tra các loại việc theo nhóm, dùng bằng chứng và ca biên để chọn cách kiểm phù hợp với dự án.

## Frontend

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 01 | frontend | Chọn khung web và kiến trúc dựng trang | architecture-design | Màn thử triển khai ở đích | Thiết bị yếu và nội dung cần lập chỉ mục | Công nâng cấp |
| 01 | frontend | Kiểm kiểu TypeScript ở biên API bằng công cụ dựng | api-contract | CI kiểm kiểu và dữ liệu sai dạng | Đầu vào thiếu trường | Lỗi hợp đồng |
| 01 | frontend | Xây token CSS | ui-system | Trang mẫu sáng tối và phóng chữ | Tương phản và chiều rộng nhỏ | Token bị lệch |
| 01 | frontend | Quản lý trạng thái giao diện | ui-design | Mô tả trạng thái và kiểm chuyển tiếp | Dữ liệu cũ đến muộn | Lỗi trạng thái |
| 01 | frontend | Lấy dữ liệu từ API và cập nhật giao diện | api-contract | Kiểm tải lại và lỗi mạng | Hai yêu cầu về ngược thứ tự | Lỗi đồng bộ |
| 01 | frontend | Thiết kế biểu mẫu (form) | ux-flow | Kiểm nhập liệu bằng bàn phím | Dữ liệu rỗng và sai dạng | Tỷ lệ gửi thành công |
| 01 | frontend | Hiển thị bảng dữ liệu lớn | ui-data-viz | Kiểm sắp xếp và phân trang | Danh sách rỗng và tải lỗi | Thời gian phản hồi |
| 01 | frontend | Kiểm khả năng tiếp cận và tương phản màu chữ của component | ui-a11y | Kiểm bàn phím và tên điều khiển | Focus mất khi đóng hộp thoại | Lỗi trợ năng |
| 01 | frontend | Bản địa hóa giao diện đa ngôn ngữ có tiếng Việt | ui-content | Kiểm chuỗi dài và tiếng Việt | Thiếu bản dịch | Tỷ lệ thiếu chuỗi |
| 01 | frontend | Đo LCP khi hiển thị nội dung chính của trang | ui-verify | Giá trị LCP theo thiết bị và mạng | Ảnh lớn trên mạng chậm | Phân vị LCP |
| 01 | frontend | Đo INP từ lúc bấm đến khi giao diện phản hồi | ui-verify | Mẫu tương tác kèm thời gian | Tác vụ dài trên máy yếu | Phân vị INP |
| 01 | frontend | Đo CLS khi bố cục trang nhảy lúc tải | ui-verify | Báo cáo dịch chuyển trên trang | Ảnh không khai kích thước | Phân vị CLS |
| 01 | frontend | Phát hành tài nguyên tĩnh | platform-delivery | Kiểm cache và khôi phục phiên bản | HTML cũ gọi tài nguyên đã xoá | Lỗi tải tài nguyên |
| 01 | frontend | Bảo vệ dữ liệu khi dựng phía máy chủ | threat-model | Kiểm dữ liệu hiển thị theo phiên | Cache chia sẻ giữa người dùng | Sự cố lộ dữ liệu |
| 01 | frontend | Kiểm SEO kỹ thuật, AEO, GEO cho trang web và quyền bot theo mục đích | ui-marketing | Ma trận URL và bot cùng mẫu truy vấn trích dẫn | Bot bị chặn nên không đọc được noindex | Tỷ lệ truy vấn được trích dẫn theo nguồn |
| 01 | frontend | Đồng bộ ngoại tuyến | durable-workflow | Diễn tập mất mạng và gửi lại | Xung đột khi kết nối lại | Hàng đợi chưa đồng bộ |
| 01 | frontend | Triển khai app desktop bằng công nghệ web | platform-delivery | Kiểm bản cài và nâng cấp | Mất quyền hệ thống | Lỗi khởi chạy |
| 01 | frontend | Kiểm thử giao diện web | ui-verify | Kết quả hành trình và ảnh trên nhiều cỡ | Dữ liệu rỗng và lỗi máy chủ | Tỷ lệ lỗi hành trình |

## Di động

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 01 | mobile | Chọn cách phát triển app theo nền tảng | ui-mobile | Màn thử trên thiết bị đích | Thiết bị đời cũ | Chi phí bảo trì |
| 01 | mobile | Quản lý điều hướng và vòng đời app | ui-mobile | Kiểm chuyển nền và quay lại | Hệ điều hành kết thúc tiến trình | Lỗi phục hồi |
| 01 | mobile | Thiết kế thao tác cảm ứng | ui-mobile | Kiểm chạm trên thiết bị thật | Vùng chạm nhỏ | Tỷ lệ thao tác nhầm |
| 01 | mobile | Xử lý mạng yếu và hàng đợi ngoại tuyến trên điện thoại | durable-workflow | Diễn tập ngắt mạng khi gửi | Gửi trùng sau kết nối | Việc chờ đồng bộ |
| 01 | mobile | Thiết kế thông báo đẩy | ui-mobile | Kiểm nhận và mở đúng màn | Quyền thông báo bị từ chối | Tỷ lệ mở |
| 01 | mobile | Xin quyền thiết bị và bảo vệ dữ liệu | privacy-data | Ma trận quyền và mục đích | Người dùng rút quyền | Lỗi truy cập |
| 01 | mobile | Đo khả năng khởi động nhanh của app | ui-verify | Số đo khởi động nguội trên thiết bị yếu | Bộ nhớ gần đầy | Phân vị thời gian khởi động |
| 01 | mobile | Kiểm thử app di động trên máy thật và thiết bị mô phỏng | ui-verify | Ma trận phiên bản thiết bị | Xoay màn hình lúc tải | Lỗi theo thiết bị |
| 01 | mobile | Chuẩn bị bản App Store | ui-store-assets | Bản thử cùng ảnh và mô tả | Thiếu quyền khai báo | Lỗi xét duyệt |
| 01 | mobile | Chuẩn bị bản Google Play | ui-store-assets | Gói ký và bản thử nội bộ | Thiết bị không tương thích | Lỗi cài đặt |
| 01 | mobile | Theo dõi ứng dụng sau phát hành | service-observability | Dashboard lỗi và phiên bản | Rollout phải dừng | Tỷ lệ crash |

## Thiết kế

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 01 | design-skill | Chọn hướng thị giác | ui-design | Hai hướng trên cùng nội dung | Nội dung thực dài | Mức hoàn thành tác vụ |
| 01 | design-skill | Thiết kế hệ màu | ui-system | Bảng vai trò màu và tương phản | Nền tối | Lỗi tương phản |
| 01 | design-skill | Chọn chữ và nhịp bố cục | ui-design | Mẫu chữ nhiều cỡ | Phóng 200 phần trăm | Lỗi tràn chữ |
| 01 | design-skill | Dựng hệ thiết kế và token | ui-system | Token và component mẫu | Chủ đề tối | Token trùng |
| 01 | design-skill | Thiết kế trang giới thiệu sản phẩm trên màn nhỏ | ui-marketing | Trang thử với mục tiêu rõ | Màn hình nhỏ | Tỷ lệ hành động |
| 01 | design-skill | Thiết kế dashboard quản trị | ui-data-viz | Bảng mẫu với dữ liệu đại diện | Không có dữ liệu | Thời gian tìm chỉ số |
| 01 | design-skill | Thiết kế luồng nhiều bước | ux-flow | Sơ đồ và thử hành trình | Quay lại bước trước | Tỷ lệ hoàn tất |
| 01 | design-skill | Chọn câu chữ cho trạng thái trống và lỗi | ui-content | Bộ thông báo lỗi và trống | Văn bản quá dài | Lỗi cần hỗ trợ |
| 01 | ui-library | Chọn thư viện component | ui-system | So sánh API và trợ năng | Component thiếu bàn phím | Chi phí nâng cấp |
| 01 | ui-library | Thiết kế trình soạn thảo | ui-design | Thử nhập và khôi phục nội dung | Dán dữ liệu lỗi | Mất dữ liệu |
| 01 | design-tool | Tạo biểu tượng và minh họa | ui-illustration | Bộ hình theo kích thước dùng thật | Nền tương phản thấp | Tệp không dùng |
| 01 | design-skill | Chọn skill thiết kế cho agent | ui-design | Đầu ra và ca kiểm theo nhiệm vụ | Skill không kích hoạt | Tỷ lệ chọn đúng |
| 01 | design-tool | Đối chiếu Figma và mã | ui-figma | Ảnh so với thiết kế đã duyệt | Font chưa tải | Sai khác hiển thị |
| 01 | agentic-ui | Kiểm giao diện do agent dựng khi chạy | agent-eval | Ca schema và tương tác | Thành phần không hợp lệ | Tỷ lệ render lỗi |
| 01 | design-skill | Rà thiết kế trước phát hành | ui-verify | Kiểm ảnh và tương tác | Màn rỗng và lỗi | Sai khác tồn đọng |

## Motion và video

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 02 | agentic-video | Lập kịch bản và khung hình | design-presentation | Kịch bản và storyboard | Chữ dài quá khung | Tỷ lệ cảnh được duyệt |
| 02 | video-engine | Dựng video bằng mã | ui-motion | Khung mẫu cùng thời gian cố định | Font chưa sẵn sàng | Thời gian dựng |
| 02 | video-engine | Cắt và dựng video từ cảnh quay thật | ui-motion | Bản dựng và danh sách nguồn | Cảnh thiếu âm thanh | Lỗi đồng bộ |
| 02 | video-engine | Rút video dài thành clip | ui-motion | Clip kèm mốc nguồn | Câu bị cắt thiếu ngữ cảnh | Tỷ lệ hoàn thành |
| 02 | agentic-video | Tạo video demo sản phẩm | ui-demo | Bản quay từ luồng thực | Tài khoản mẫu hết hạn | Lỗi luồng demo |
| 02 | agentic-video | Giải thích bằng hình động | design-presentation | Kịch bản và cảnh đã kiểm | Công thức quá nhỏ | Mức hiểu của người xem |
| 02 | agentic-video | Tạo cảnh bằng AI | ui-illustration | Bản mẫu và nguồn đầu vào | Sai hình dạng | Tỷ lệ cảnh dùng được |
| 02 | video-engine | Tạo phụ đề video | ui-content | Phụ đề khớp lời và thời gian | Hai người nói chồng | Lỗi từ và thời gian |
| 02 | video-engine | Cân bằng âm thanh video | ui-motion | Mẫu nghe đầu cuối | Đoạn quá lớn hoặc im lặng | Mức âm lượng |
| 02 | agentic-video | Dịch và lồng tiếng video | ui-content | Bản dịch và đối chiếu thời điểm | Câu dài hơn cảnh | Lỗi đồng bộ |
| 02 | animation-library | Thiết kế chuyển động giao diện | ui-motion | Bản thử và giảm chuyển động | Người dùng tắt hiệu ứng | Độ trễ thao tác |
| 02 | motion-design | Thiết kế trang kể chuyện khi cuộn | ui-motion | Ảnh và khung hình tại các mốc | Cuộn ngược nhanh | Khung hình rớt |
| 02 | motion-design | Dựng cảnh 3D trên web | ui-motion | Cảnh thử trên thiết bị đích | Không có WebGL | Tốc độ khung hình |
| 02 | video-engine | Kiểm bản video xuất cuối | ui-verify | Kiểm âm thanh phụ đề và tỉ lệ | Khung đen hoặc chữ tràn | Lỗi xuất |
| 02 | agentic-video | Tự động hóa sản xuất video hàng loạt | durable-workflow | Lô mẫu với nhật ký từng bản | Một cảnh dựng lỗi | Số bản cần làm lại |

## Âm thanh và thị giác

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 03 | speech | Chép lời tệp ghi âm | doc-intelligence | Bản chép đối chiếu âm gốc | Nhiều giọng và tiếng ồn | Tỷ lệ lỗi từ |
| 03 | speech | Tách người nói và lập biên bản | doc-intelligence | Bản chép gắn nguồn thời gian | Người nói xen ngang | Tỷ lệ nhầm người |
| 03 | speech | Chép lời trực tiếp | service-observability | Đo độ trễ bản chép | Mạng gián đoạn | Độ trễ hiển thị |
| 03 | speech | Đọc văn bản thành giọng nói | ui-content | Mẫu nghe và văn bản nguồn | Tên riêng và số | Lỗi phát âm |
| 03 | speech | Nhân bản giọng được phép | privacy-data | Bằng chứng đồng ý và mẫu nghe | Rút đồng ý | Yêu cầu thu hồi |
| 03 | speech | Xây trợ lý thoại trực tiếp | agent-eval | Kịch bản hội thoại có số đo | Người dùng ngắt lời | Độ trễ phản hồi |
| 03 | speech | Lọc và tách âm thanh | ui-verify | Mẫu trước sau cùng mức âm | Mất tiếng nói nhỏ | Chất lượng nghe |
| 03 | image-gen | Tạo hình ảnh theo yêu cầu | ui-illustration | Ảnh mẫu và mô tả | Chữ nhỏ hoặc sai nội dung | Tỷ lệ ảnh được duyệt |
| 03 | image-gen | Sửa ảnh, tách nền và phóng to chi tiết | ui-illustration | Ảnh trước sau và alpha | Tóc và viền mảnh | Lỗi viền |
| 03 | computer-vision | Nhận diện và đếm vật thể | agent-eval | Bộ ảnh gán nhãn và dự đoán | Vật thể che khuất | Sai số đếm |
| 03 | computer-vision | Kiểm lỗi sản phẩm bằng ảnh | test-design | Mẫu lỗi cùng nhãn đối chứng | Khác ánh sáng | Tỷ lệ bỏ sót |
| 03 | computer-vision | Hỏi đáp trên ảnh với mô hình đa phương thức | agent-eval | Câu hỏi kèm vùng nguồn | Ảnh mờ hoặc không đủ thông tin | Độ chính xác |
| 03 | computer-vision | Xử lý camera và khuôn mặt | privacy-data | Ma trận dữ liệu và quyền | Người dùng từ chối camera | Lỗi quyền truy cập |

## Agent viết mã

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 04 | agent-workspace | Kiểm repo đã sẵn sàng cho agent | factory | Lệnh cài và kiểm chạy được | Phụ thuộc thiếu | Thời gian khởi tạo |
| 04 | harness-pack | Viết tệp luật dự án cho agent | tech-docs | Luật ngắn gắn nguồn | Luật xung đột | Số lần áp sai |
| 04 | reasoning-skill | Viết mới hoặc chọn skill theo nhiệm vụ | research | Bộ tình huống chọn skill | Yêu cầu đa lĩnh vực | Tỷ lệ chọn đúng |
| 04 | plugin-marketplace | Thiết lập hook và quyền của plugin | threat-model | Kiểm hành động cho phép và chặn | Hook lỗi | Lỗi chặn oan |
| 04 | agent-workspace | Giao việc cho agent phụ | factory | Phạm vi và kết quả theo tệp | Việc trùng tệp | Thời gian phối hợp |
| 04 | spec-driven | Triển khai tính năng mới theo đặc tả | product-spec | Tiêu chí và test nghiệm thu | Đầu vào thiếu | Tỷ lệ nghiệm thu |
| 04 | coding-agent | Sửa lỗi tái hiện được | debug | Test đỏ trước và xanh sau | Lỗi chỉ xảy ra theo thứ tự | Lỗi tái phát |
| 04 | coding-agent | Tái cấu trúc và nâng cấp | upgrade | Test hành vi trước sau | Dữ liệu phiên bản cũ | Hồi quy |
| 04 | codebase-knowledge | Tìm hiểu kho mã nguồn lạ và giải thích kiến trúc repo | architecture-design | Luồng gọi có đường dẫn mã | Mã chết hoặc cấu hình khác | Phần chưa xác minh |
| 04 | coding-agent | Dùng agent làm giao diện từ dữ liệu mẫu | ui-design | Ảnh và luồng trên dữ liệu mẫu | Trạng thái lỗi | Sai khác giao diện |
| 04 | agent-workspace | Phân chia agent chạy song song | factory | Danh sách tệp không giao nhau | Xung đột cùng tệp | Tỷ lệ xung đột |
| 04 | pattern-loop | Phục hồi tác vụ chạy dài không cần người giám sát | durable-workflow | Nhật ký checkpoint và chạy lại | Mất tiến trình | Thời gian phục hồi |
| 04 | code-review | Review mã nguồn do agent AI viết | review | Phát hiện có đường tái hiện | Test xanh giả | Số lỗi lọt |
| 04 | context-optimization | Đo chi phí và hiệu quả agent | agent-eval | Số đo trước sau cùng bộ ca | Cache và thời gian khởi động | Chi phí mỗi tác vụ |
| 04 | coding-agent | Dùng agent cho công việc nghiệp vụ | product-spec | Đầu ra và kiểm từ người dùng | Thiếu dữ liệu | Tỷ lệ hoàn tất |

## Xây agent

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 05 | agent-framework | Chọn mức tự chủ của agent | architecture-design | Bảng so phương án trên cùng bộ ca | Hành động khó đảo ngược | Tỷ lệ hoàn thành theo mức |
| 05 | agent-framework | Thiết kế vòng lặp và chọn khung agent | architecture-design | Sơ đồ vòng lặp và kết quả thử dừng | Công cụ treo hoặc đầu ra sai dạng | Số lần chạm giới hạn |
| 05 | agent-framework | Thiết kế công cụ cho agent | mcp-tools | Hợp đồng tham số và kết quả thử gọi | Gọi lặp gây tác dụng trùng | Tỷ lệ gọi sai tham số |
| 05 | agent-framework | Quản lý ngữ cảnh agent | agent-eval | Kết quả kiểm ràng buộc sau khi tóm tắt | Tóm tắt bỏ sót quyết định | Lỗi sau tóm tắt |
| 05 | agent-framework | Thiết kế bước duyệt giữa chừng | durable-workflow | Kiểm duyệt gắn với nội dung hành động | Nội dung thay đổi khi chờ duyệt | Thời gian chờ duyệt |
| 05 | agent-framework | Lưu trạng thái để agent chạy dài | durable-workflow | Biên bản dừng và phục hồi từng bước | Hành động hoàn tất trước khi lưu | Số tác vụ phục hồi lỗi |
| 05 | agent-memory | Thiết kế bộ nhớ dài hạn cho agent | rag-engineering | Kết quả thử nhớ sửa và xoá theo người dùng | Dữ liệu cũ hoặc sai người | Tỷ lệ truy hồi sai |
| 05 | agent-framework | Phối hợp nhiều agent | agent-eval | So sánh kết quả và chi phí trên cùng bộ ca | Hai agent sửa cùng tệp | Việc trùng theo lượt |
| 05 | protocol | Viết máy chủ MCP | mcp-tools | Kết quả kiểm hợp đồng và đầu vào sai | Đầu vào sai dạng | Tỷ lệ lỗi lời gọi |
| 05 | protocol | Kết nối máy chủ MCP qua mạng | identity-access | Kiểm quyền truy cập và thu hồi | Danh tính thiếu quyền gọi công cụ | Lời gọi bị từ chối |
| 05 | protocol | Kết nối agent với agent và giao diện | api-contract | Hợp đồng thông điệp và kiểm tương thích | Bên nhận không phản hồi | Tác vụ hết hạn |
| 05 | browser-agent | Điều khiển trình duyệt bằng agent | agent-eval | Nhật ký kiểm kết quả ở hệ thống đích | Trang thay đổi sau khi tải | Tỷ lệ hoàn thành luồng |
| 05 | browser-agent | Đánh giá agent điều khiển máy tính qua ứng dụng | agent-eval | Kịch bản và bản ghi thao tác thử | Cửa sổ bất ngờ xuất hiện | Tỷ lệ hoàn thành tác vụ |
| 05 | sandbox | Cô lập môi trường chạy mã do agent AI viết | threat-model | Kết quả kiểm giới hạn tài nguyên và truy cập | Tiến trình không kết thúc | Số lần vượt giới hạn |
| 05 | llm-gateway | Thiết kế cổng kết nối nhiều model | architecture-design | Kết quả thử chuyển nhà cung cấp và giới hạn | Nhà cung cấp chính không phản hồi | Độ trễ và chi phí mỗi lượt |
| 05 | personal-agent | Xây trợ lý cá nhân chạy dài | privacy-data | Danh sách quyền và kết quả thử dừng | Dữ liệu ngoài chứa chỉ dẫn giả | Hành động cần xem lại |

## Prompt và đánh giá AI

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 06 | eval-observability | Phân loại lỗi từ bản ghi AI | agent-eval | Bảng nhóm lỗi và mẫu đã che dữ liệu | Bản ghi thiếu ngữ cảnh | Số lỗi theo nhóm |
| 06 | eval-observability | Xây bộ ca đánh giá AI | agent-eval | Bộ ca có nguồn nhãn và cách chấm | Ca cần từ chối | Tỷ lệ phủ nhóm lỗi |
| 06 | eval-observability | Chấm đầu ra AI bằng mã | agent-eval | Bộ chấm cùng ca đúng và sai | Nhiều đáp án đều hợp lệ | Tỷ lệ chấm sai |
| 06 | eval-observability | Chấm đầu ra bằng model | agent-eval | Đối chiếu nhãn người trên tập giữ lại | Các lớp nhãn mất cân bằng | Tỷ lệ nhận đúng từng lớp |
| 06 | eval-observability | So sánh hai phương án AI | agent-eval | Bảng kết quả ghép cặp và độ bất định | Một nhóm ca giảm chất lượng | Chênh lệch theo nhóm |
| 06 | eval-observability | Đánh giá hệ thống RAG | rag-engineering | Kết quả truy hồi và trả lời có nguồn | Không có đáp án trong kho | Tỷ lệ truy hồi đúng |
| 06 | eval-observability | Đánh giá agent trên bộ ca | agent-eval | Trạng thái cuối cùng và nhật ký từng lượt | Công cụ lỗi giữa tác vụ | Tỷ lệ thành công và chi phí |
| 06 | eval-observability | Đánh giá chép lời và đọc tài liệu | doc-intelligence | Mẫu đối chiếu và kết quả theo từng trường | Tên riêng và số tiền sai | Tỷ lệ lỗi trường quan trọng |
| 06 | eval-observability | Chọn model theo chất lượng, độ trễ và chi phí mô hình | agent-eval | Bảng chất lượng độ trễ và chi phí theo phiên bản | Model không xử lý được đầu vào | Chi phí mỗi việc hoàn tất |
| 06 | prompt | Viết và cải tiến prompt | agent-eval | Bản prompt cùng kết quả bộ ca trước sau | Thiếu dữ liệu để trả lời | Tỷ lệ đạt theo nhóm ca |
| 06 | prompt | Kiểm đầu ra AI đúng khuôn theo lược đồ | api-contract | Lược đồ và kết quả kiểm cú pháp nghiệp vụ | Trường bắt buộc không có dữ liệu | Tỷ lệ đầu ra sai nội dung |
| 06 | eval-observability | Theo dõi chi phí AI và độ trễ qua vết gọi | service-observability | Mẫu vết đã che dữ liệu và bảng chi phí | Dịch vụ ghi vết không sẵn sàng | Chi phí mỗi việc hoàn tất |
| 06 | eval-observability | Giám sát dịch vụ AI | service-observability | Bảng chỉ số và kết quả thử cảnh báo | Dịch vụ phụ thuộc ngừng đáp ứng | Tỷ lệ lỗi và độ trễ |

## Mẫu giao diện và ngôn ngữ

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 01 | layout-template | Chọn mẫu trang quản trị nội bộ | ui-design | Màn thử tác vụ quản trị | Bảng trống và phân quyền | Tỷ lệ hoàn tất tác vụ |
| 01 | layout-template | Chọn khung ứng dụng SaaS | architecture-design | Bảng nhu cầu và giới hạn khung | Thiếu cách xuất dữ liệu | Phần phải tự xây |
| 01 | layout-template | Dựng trang giới thiệu từ khối sẵn | ui-marketing | Trang thử và nguồn thành phần | Màn hẹp và ảnh thiếu quyền | Tỷ lệ hoàn tất |
| 01 | layout-template | Chọn mẫu trang tĩnh và app desktop | ui-reference | Mẫu chạy trên nền tảng đích | Thiếu tài nguyên khi ngoại tuyến | Lỗi dựng |
| 01 | layout-template | Dọn mẫu giao diện trước khi dùng thật | supply-chain | Danh sách nội dung và phụ thuộc đã rà | Dữ liệu mẫu còn lộ | Số mục chưa xử lý |
| 01 | ai-ui-generator | Dựng giao diện từ ảnh chụp | ui-rebuild | Ảnh đối chiếu và giao diện có tương tác | Ảnh thiếu trạng thái lỗi | Số sai khác tác vụ |
| 01 | ai-ui-generator | Dựng app thử từ mô tả | ui-demo | Bản thử và danh sách giả định | Mô tả thiếu dữ liệu đầu vào | Tác vụ hoàn tất |
| 01 | ai-ui-generator | Đưa bản AI dựng vào repo thật | supply-chain | Diff, nguồn tài nguyên và kiểm thử | Phụ thuộc không rõ quyền | Mục chưa xác minh |
| 01 | localization | Tách chuỗi giao diện trong mã | ui-content | Danh sách khóa và chuỗi đã tách | Chuỗi ghép lúc chạy | Số chuỗi còn cứng |
| 01 | localization | Kiểm số nhiều, ngày và độ dài chữ khi dịch | ui-content | Các bản dịch và ảnh màn hẹp | Số không và chữ dài | Số lỗi tràn |
| 01 | localization | Tổ chức quy trình dịch có người duyệt | ui-content | Bản dịch, phản hồi và phiên bản duyệt | Thiếu người duyệt ngôn ngữ | Tỷ lệ chuỗi đã duyệt |
| 01 | localization | Kiểm bản dịch AI trong CI | test-design | Bộ câu và kết quả kiểm trên fixture | Bỏ mất biến trong chuỗi | Tỷ lệ sai biến |
| 01 | localization | Dịch tài liệu để đọc nhanh | research | Bản dịch kèm nguồn và phần chưa chắc | Từ chuyên ngành đa nghĩa | Số đoạn cần kiểm |

## Vòng lặp agent

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 04 | coding-tool-commercial | Chọn công cụ viết mã trả phí | research | Bảng giới hạn và chi phí theo nguồn | Giá hoặc điều khoản đổi | Chi phí mỗi việc |
| 04 | coding-tool-commercial | Kiểm soát chi phí công cụ agent | agent-eval | Bảng sử dụng theo kỳ và tác vụ | Lượt chạy bị lặp | Chi phí mỗi lượt |
| 04 | coding-tool-commercial | Giao việc viết mã cho agent trên mây | threat-model | Phạm vi tệp và quyền trong môi trường thử | Phiên bị thu hồi giữa lượt | Việc vượt phạm vi |
| 04 | pattern-loop | Lưu kế hoạch vòng lặp agent trên đĩa | autopilot | Kế hoạch và kết quả khôi phục | Tiến trình dừng giữa lần ghi | Việc chưa có trạng thái |
| 04 | pattern-loop | Đặt cổng dừng vòng lặp agent | test-design | Ca đạt và ca dừng có kết quả | Lỗi lặp nhưng không tiến triển | Số vòng trước dừng |
| 04 | pattern-loop | Phối hợp nhiều agent làm việc và rà chéo lẫn nhau | architecture-design | Phân công tệp và kết quả kiểm xung đột | Hai việc cùng sửa một tệp | Số xung đột |
| 04 | reasoning-skill | Chọn khi nào cần hỏi model mạnh hơn ở điểm khó | research | Bảng câu hỏi và căn cứ lựa chọn | Nguồn trả lời mâu thuẫn | Số quyết định chưa đủ căn cứ |
| 04 | pattern-loop | Thử tối ưu có số đo bằng agent | optimize | Baseline và kết quả cùng bộ đo | Kết quả thay đổi theo môi trường | Chênh lệch chỉ số |
| 04 | reasoning-skill | Chọn cách suy luận theo nhiệm vụ | research | Các giả định và điều kiện kiểm | Dữ kiện thiếu | Giả định chưa xác nhận |
| 04 | reasoning-skill | So nhiều phương án trước khi chọn | architecture-design | Bảng tiêu chí và lý do chọn | Phương án thiếu đường lùi | Tiêu chí chưa kiểm |
| 04 | pattern-loop | Tìm xem đã có giải pháp nào làm được việc tương tự chưa | research | Kết quả tìm trong repo và nguồn gốc | Mã cũ không còn được gọi | Tỷ lệ dùng lại |
| 05 | autonomous-agent-history | Học từ agent tự chủ đời đầu | research | Bảng sự kiện kèm nguồn gốc | Demo không có mã hoặc phép đo | Số kết luận chưa tái hiện |

## Hỏi đáp trên tài liệu

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 07 | document-intelligence | Trích nội dung PDF có lớp chữ | doc-intelligence | Văn bản so với trang mẫu | Thứ tự cột bị đảo | Tỷ lệ trang lỗi |
| 07 | document-intelligence | OCR tài liệu bản quét | doc-intelligence | Bản trích và mẫu đối chiếu | Trang nghiêng hoặc mờ | Lỗi ký tự |
| 07 | document-intelligence | Đọc bảng trong tài liệu | doc-intelligence | Bảng trích so với ô nguồn | Ô gộp qua nhiều trang | Tỷ lệ ô sai |
| 07 | document-intelligence | Rút trường từ biểu mẫu và hợp đồng | doc-intelligence | Trường có vị trí nguồn | Trường không tồn tại | Tỷ lệ trường sai |
| 07 | document-intelligence | Đọc Word, Excel, email và web | doc-intelligence | Mẫu theo định dạng và phần trích | Tệp hỏng hoặc thiếu trang | Tỷ lệ đọc lỗi |
| 07 | document-intelligence | Dịch tài liệu giữ bố cục | doc-intelligence | Hai bản đối chiếu trang và nội dung | Chữ dài làm tràn khung | Trang cần sửa |
| 07 | document-intelligence | Gộp tách ký và che PDF | privacy-data | Bản thử và kiểm nội dung sau xuất | Dữ liệu còn trong lớp ẩn | Số mục che lỗi |
| 07 | document-intelligence | Lưu trữ tài liệu lâu dài và trợ năng | doc-intelligence | Tệp thử và kết quả kiểm truy cập | Thiếu lớp chữ hoặc thẻ | Tỷ lệ tệp đạt |
| 07 | rag | Đo xem có cần RAG cho kho tài liệu không | rag-engineering | So baseline tìm kiếm với câu hỏi mẫu | Không có nguồn đáng tin | Tỷ lệ câu trả lời có căn cứ |
| 07 | rag | Cắt đoạn tài liệu và gắn nhãn | rag-engineering | Đoạn mẫu kèm nguồn và phiên bản | Bảng bị tách giữa hàng | Tỷ lệ đoạn thiếu nguồn |
| 07 | vector-db | Chọn model nhúng cho truy hồi | rag-engineering | So kết quả trên tập truy vấn giữ lại | Tiếng Việt và thuật ngữ hiếm | Recall theo nhóm |
| 07 | vector-db | Vận hành kho vector | rag-engineering | Kiểm nạp, xóa và phục hồi trên dữ liệu giả | Chỉ mục không đồng bộ | Độ trễ truy hồi |
| 07 | rag | Tìm lai và xếp hạng lại tài liệu | rag-engineering | So kết quả từ khóa và ngữ nghĩa | Từ viết tắt hiếm | Recall trong kết quả đầu |
| 07 | rag | Trả lời có trích dẫn và từ chối khi thiếu nguồn | rag-engineering | Câu trả lời đối chiếu đoạn nguồn | Nguồn không chứa đáp án | Tỷ lệ trích dẫn đúng |
| 07 | rag | Kiểm quyền, cập nhật và xóa tài liệu RAG | identity-access | Test quyền trước truy hồi và sau thu hồi | Chỉ mục còn bản cũ | Lượt lộ tài liệu |
| 07 | rag | Đánh giá sản phẩm hỏi đáp tài liệu | research | So quyền, chi phí và kết quả mẫu | Không xuất được dữ liệu | Câu sai theo nhóm |
| 07 | rag | Nghiên cứu nhiều nguồn web | research | Bảng nguồn, ngày và nhận định | Nguồn sao chép lẫn nhau | Số nhận định thiếu nguồn |

## Nghiên cứu sản phẩm và thử nghiệm

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 15 | product-research | Chọn giả định sản phẩm để kiểm | ux-experiment | Danh sách giả định và phép kiểm | Không có cách quan sát | Giả định chưa kiểm |
| 15 | product-research | Phỏng vấn người dùng | ux-research | Kịch bản và ghi chú có đồng ý | Câu hỏi dẫn dắt | Nhu cầu theo nhóm |
| 15 | product-research | Thiết kế khảo sát người dùng | ux-research | Bảng hỏi và thử với mẫu nhỏ | Câu hỏi bỏ sót phương án | Tỷ lệ hoàn tất |
| 15 | product-research | Nghiên cứu thị trường và đối thủ | research | Bảng nguồn và ngày xác minh | Thông tin giá đã cũ | Số nhận định thiếu nguồn |
| 15 | product-research | Thử khả dụng giao diện | ux-research | Kịch bản và kết quả từng tác vụ | Người dùng mắc kẹt | Tỷ lệ hoàn tất |
| 15 | product-research | Dùng người dùng AI giả lập | agent-eval | So phản hồi giả lập với dữ liệu được phép | Ý kiến lặp theo prompt | Khác biệt với mẫu thực |
| 15 | product-analytics | Chọn chỉ số và đặt sự kiện sản phẩm | ux-measure | Từ điển sự kiện và mẫu ghi | Sự kiện trùng | Tỷ lệ sự kiện hợp lệ |
| 15 | product-analytics | Đếm truy cập website | ux-measure | Định nghĩa phiên và báo cáo mẫu | Bot hoặc thiếu đồng ý | Phiên hợp lệ |
| 15 | product-analytics | Đo phễu, giữ chân và đường đi | ux-measure | Truy vấn và mẫu số từng bước | Sự kiện đến muộn | Tỷ lệ chuyển bước |
| 15 | product-analytics | Xem lại phiên dùng có quyền | privacy-data | Phạm vi thu và kết quả che dữ liệu | Trường nhạy cảm hiện trên màn | Số lượt lộ dữ liệu |
| 15 | product-analytics | Đo liên kết ngắn và nguồn khách | ux-measure | Bảng nguồn và phép đối chiếu lượt truy cập | Tham số bị mất khi chuyển trang | Tỷ lệ thiếu nguồn |
| 11 | feature-management | Triển khai cờ tính năng | platform-delivery | Kết quả bật tắt theo nhóm giả | Cờ cũ trên máy khách | Lỗi theo nhóm |
| 11 | feature-management | Dọn cờ tính năng cũ | platform-delivery | Danh sách cờ, chủ sở hữu và test sau gỡ | Còn tham chiếu ở nhánh khác | Số cờ quá hạn |
| 15 | product-analytics | Kiểm lệch phân bổ trước khi đọc kết quả thử nghiệm A/B | ux-experiment | So số người mỗi nhóm với tỷ lệ phân bổ dự kiến | Sample ratio mismatch | Tỷ lệ phân bổ theo nhóm |
| 15 | product-analytics | Đo hiện diện trong câu trả lời AI | ux-measure | Tập truy vấn và nguồn trích theo kỳ | Câu trả lời thay đổi giữa lượt | Tỷ lệ có trích dẫn |

## Tiếng Việt và dữ liệu Việt Nam

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 16 | vietnam | Chuẩn hóa chữ Việt theo NFC | data-integrity | So chuỗi dựng sẵn và dấu tổ hợp | Dấu kết hợp sai thứ tự | Số chuỗi chuẩn hóa thay đổi |
| 16 | vietnam | Tìm kiếm tiếng Việt có dấu và không dấu | test-design | Bộ truy vấn có dấu và không dấu | Hai tên khác nhau khi bỏ dấu | Tỷ lệ tìm đúng |
| 16 | vietnam | Nhập họ tên người Việt | ui-content | Mẫu họ tên có dấu và nhiều từ | Tên ngắn hoặc tên nước ngoài | Tỷ lệ nhập lỗi |
| 16 | vietnam | Nhập và xác thực số điện thoại | data-integrity | Bộ số mẫu với mã quốc gia | Số sai độ dài | Tỷ lệ số không hợp lệ |
| 16 | vietnam | Đối chiếu địa chỉ sau sáp nhập đơn vị hành chính | data-integrity | Bảng chuyển đổi có nguồn và thời điểm | Địa chỉ cũ thiếu đơn vị | Số địa chỉ chưa đối chiếu |
| 16 | vietnam | Hiển thị tiền, ngày và giờ Việt Nam | data-integrity | Mẫu định dạng có đơn vị và múi giờ | Thời điểm giao ngày | Số định dạng sai |
| 16 | vietnam | Kiểm gõ tiếng Việt trong ứng dụng | ui-verify | Kiểm nhập qua bộ gõ và trình duyệt | Xóa giữa chuỗi dấu tổ hợp | Lỗi nhập trên thiết bị |
| 16 | vietnam | Biên tập văn bản tiếng Việt | ui-content | Bản nháp và biên bản soát nghĩa | Thuật ngữ chưa có bản dịch | Số lỗi cần sửa |
| 16 | vietnam | Đánh giá tách từ và nhận tên tiếng Việt | agent-eval | Bộ câu đã gán nhãn và kết quả | Tên riêng trùng từ thường | Điểm theo từng nhóm câu |
| 16 | vietnam | Chọn model xử lý tiếng Việt | agent-eval | So chất lượng và chi phí trên cùng tập giữ lại | Câu pha nhiều ngôn ngữ | Tỷ lệ lỗi theo nhóm |
| 16 | vietnam | Chuẩn bị dữ liệu huấn luyện tiếng Việt | data-pipeline | Hồ sơ nguồn, quyền và phân chia tập | Nội dung trùng giữa các tập | Tỷ lệ trùng |
| 16 | vietnam | Tra cứu và dẫn văn bản pháp luật | research | Đường dẫn nguồn chính thức và ngày đối chiếu | Văn bản sửa đổi hoặc hết hiệu lực | Số dẫn chiếu chưa xác minh |
| 16 | own-repo | Tìm bài học trong dự án cũ | research | Bảng bài học kèm đường dẫn và phiên bản | Tài liệu cũ không khớp mã | Số nhận định chưa xác minh |
| 16 | own-repo | Khởi tạo dự án từ khung hiện có | factory | Bản cài thử và lệnh kiểm trên dự án mẫu | Thiếu tùy chọn hoặc tệp bắt buộc | Thời gian cài thử |
| 16 | own-repo | Duy trì repo dùng lại được | supply-chain | Hướng dẫn cài và kiểm từ bản sao sạch | Phụ thuộc không còn sẵn | Số bước cài lỗi |
