---
title: Tra quy trình theo việc cần làm
kind: index
updated: 2026-12-27
---

# Từ việc cần làm tới bằng chứng

Khi chỉ có mô tả dài, thử `python3 scripts/xt.py find --guide --limit 3 "nhân viên bị thu hồi quyền mà RAG vẫn trích dẫn tài liệu cũ"`. Lệnh tìm các cụm dấu hiệu liền nhau, không phân biệt dấu và hoa thường. Mỗi cụm chỉ tính một lần theo số từ. Nếu điểm bằng nhau thì lấy theo thứ tự trong bảng. Có thể tra thẳng bằng mã nhóm như `rag` hoặc `kho-rag`. Các gợi ý giúp chọn phép thử, chưa xác nhận nguyên nhân. Bỏ thông tin nhạy cảm trước khi nhập câu tra.

Khi đã xác định việc, dùng `python3 scripts/xt.py find --workflow --guide --limit 1 "kiểm quyền cập nhật và xóa tài liệu RAG"`. Chế độ kết hợp xếp theo việc như trước và ghép hướng dẫn theo hạng mục hoặc skill được chỉ rõ. Trong JSON, trường `guide` chứa thông tin nhóm. Ưu tiên skill của việc cụ thể. Ví dụ trên cần kiểm phân quyền bằng hai vai trò với cùng một câu hỏi, thử lại cả sau khi bộ nhớ đệm đã có dữ liệu.

Dùng `python3 scripts/xt.py find --workflow --limit 3 "nhận webhook trùng"`. Trong dự án đã cài, thay đường dẫn bằng `.xtemplates/scripts/xt.py`. Tra bằng tên hạng mục như `backend` để xem tổng quan trước, hoặc mô tả ngắn việc cần làm, có hoặc không dấu. Thêm `--json` để lấy cả vị trí nguồn. Không tìm được thì rút gọn cụm từ hoặc chọn theo [catalog skill](../skill-catalog.md). Tra ID và đối chiếu blueprint bằng `find` thông thường.

1. **Chọn** một hàng khớp đầu ra và nền tảng. Đọc skill chính và kiểm tra công cụ, dữ liệu, quyền thật sự có. Với lĩnh vực chưa có chuyên gia riêng, skill chỉ hỗ trợ bước ghi trong hàng.
2. **Lập kế hoạch** bằng một mẫu được phép dùng, kết quả mong đợi và ca biên có thể làm lộ lỗi. Ghi cách đo hiện trạng. Chuyển bằng chứng thành phép kiểm cụ thể của dự án trước khi triển khai.
3. **Làm và kiểm** một thay đổi nhỏ. Chạy cả ca đúng lẫn ca biên, kiểm trạng thái cuối độc lập với lời báo thành công. Khi phù hợp, thử cố ý làm sai trên fixture và xác nhận phép kiểm phát hiện được.
4. **Bàn giao** phiên bản, lệnh, kết quả, chỗ lưu bằng chứng và đường lùi. Với chỉ số đã chọn, ghi nguồn, mẫu số hoặc đơn vị, cửa sổ đo, người theo dõi và điều kiện xem lại. Tách số thử nghiệm khỏi số vận hành. Thiếu số thì ghi chưa đo.

Ví dụ, với đơn hàng mẫu, ghi số hiệu ứng trước khi nhận sự kiện. Phát lại cùng mã sự kiện sau khi bên nhận đã ghi nhưng mất phản hồi. Đọc sổ đích để kiểm chỉ có một hiệu ứng. Thử thêm mã khác hợp lệ để phát hiện bộ lọc chặn nhầm. Bàn giao bảng đối soát và theo dõi số hiệu ứng trùng trên tổng sự kiện duy nhất theo phiên bản.

Các hàng là gợi ý, không tự chạy lệnh, cài thêm công cụ, cấp quyền, đổi Gate hay yêu cầu review. Mốc đề xuất từ tài liệu ngoài cần kiểm chứng trên dự án. Khi chạm dữ liệu thật, bám quyền và điểm dừng của dự án.

| Tệp | Phạm vi | Khi đọc |
|---|---|---|
| Trang này | 17 nhóm, 72 hạng mục | Khi cần chọn bước đầu |
| [Sản phẩm và agent](product.md) | 188 việc | Giao diện, media, agent, RAG, thử nghiệm và tiếng Việt |
| [Kỹ thuật và giao hàng](delivery.md) | 206 việc | Dữ liệu, kiểm soát, vận hành, công nghiệp, tài liệu và tiện ích |
| [Hướng dẫn](guides.md) | 28 nhóm tình huống | Từ triệu chứng đến bước làm, điều kiện dừng và giao lại |

Cả 72 hạng mục đều có việc chi tiết. Nhóm của một hàng theo hạng mục ở bảng dưới nên có thể khác vị trí chuyên đề. Ví dụ cờ tính năng thuộc nhóm 11 và xuất hiện cùng thử nghiệm sản phẩm.

## Chọn điểm bắt đầu

| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |
|---|---|---|---|---|---|---|
| 01 | design-skill | Định hướng thiết kế giao diện | ui-design | Hai bản thử cùng một nhiệm vụ | Chỉ có màn lý tưởng | Tỷ lệ hoàn tất không trợ giúp |
| 01 | design-tool | Chuyển thiết kế Figma thành mã | ui-figma | Đối chiếu ảnh và kích thước ở hai cỡ | Thiếu font hoặc quyền xuất | Số sai khác theo màn |
| 01 | ui-library | Chuẩn hóa thư viện thành phần | ui-system | Bảng API và trạng thái bàn phím | Chủ đề tối mất focus | Tỷ lệ thành phần đạt |
| 01 | layout-template | Dựng bố cục theo mẫu tham khảo | ui-reference | Ghi nguồn và thử với nội dung riêng | Tỷ lệ màn khác mẫu | Số vùng tràn |
| 01 | ai-ui-generator | Thử giao diện do AI sinh | ui-verify | Ảnh và bản ghi thao tác thực | Nút đẹp nhưng vô hiệu | Tỷ lệ luồng chạy được |
| 01 | agentic-ui | Hiển thị tiến trình agent | ux-flow | Luồng chờ, dừng và phục hồi | Kết quả về sau khi huỷ | Tỷ lệ huỷ có hiệu lực |
| 01 | frontend | Xây giao diện web | ui-design | Màn tương tác trên thiết bị đích | Mạng chậm và danh sách rỗng | Thời gian hoàn thành |
| 01 | mobile | Làm ứng dụng di động | ui-mobile | Luồng chính trên máy thật | Quay lại sau khi mất mạng | Số phiên lỗi |
| 01 | localization | Dịch và bản địa hóa ứng dụng | ui-content | Bảng chuỗi theo ngôn ngữ | Chuỗi dài và số nhiều | Tỷ lệ thiếu bản dịch |
| 02 | animation-library | Chọn thư viện hoạt ảnh | ui-motion | Cùng cảnh ở các tốc độ phát | Bật giảm chuyển động | Số khung bị bỏ |
| 02 | motion-design | Thiết kế chuyển động có chủ đích | ui-motion | Bản ghi trước và sau tương tác | Đảo hướng giữa chừng | Độ trễ phản hồi |
| 02 | video-engine | Kiểm tính lặp lại khi dựng phim | test-design | Đối chiếu khung ở cùng mốc thời gian | Đổi tốc độ máy dựng | Tỷ lệ khung lệch |
| 02 | agentic-video | Kiểm video do agent tạo | ui-verify | Khung đầu giữa cuối ở hai khổ | Chữ tràn hoặc cảnh đứng | Cảnh lỗi trên mỗi bản |
| 03 | speech | Đánh giá nhận dạng giọng nói tiếng Việt | agent-eval | Mẫu có quyền dùng và đáp án tham chiếu | Tên riêng, số và vùng miền | Tỷ lệ sai theo nhóm |
| 03 | image-gen | Tạo minh họa cho sản phẩm | ui-illustration | Hình gốc và bản thử trong bố cục | Ảnh mất chi tiết ở cỡ nhỏ | Tỷ lệ ảnh dùng được |
| 03 | computer-vision | Đánh giá thị giác máy tính | agent-eval | Bộ ảnh độc lập theo thiết bị | Che khuất và thiếu sáng | Sai âm theo điều kiện |
| 04 | coding-agent | Giao một lát tính năng cho agent | autopilot | Phạm vi tệp và Gate tái chạy được | Có thay đổi ngoài phạm vi | Việc đạt ngay lần đầu |
| 04 | coding-tool-commercial | So sánh công cụ lập trình trả phí | research | Ma trận quyền dữ liệu và giá theo tác vụ | Giá thử hết hạn | Chi phí mỗi việc đạt |
| 04 | agent-workspace | Cách ly không gian làm việc của agent | autopilot | Bản đồ nhánh, tệp và kiểm sau gộp | Hai việc dùng chung dữ liệu tạm | Số lần xung đột |
| 04 | harness-pack | Đánh giá gói skill và hook | supply-chain | Bảng nguồn, quyền và hành vi khi cài | Hook tự cập nhật | Số thành phần chưa ghim |
| 04 | plugin-marketplace | Rà soát quyền plugin trước khi cài | supply-chain | Đối chiếu manifest, mã và điểm gửi dữ liệu | Chỉ dẫn quảng bá ẩn | Số quyền thừa |
| 04 | spec-driven | Viết đặc tả để triển khai | product-spec | Yêu cầu nối tới ca nghiệm thu | Hai quy tắc mâu thuẫn | Tiêu chí chưa có test |
| 04 | code-review | Rà thay đổi mã nguồn | review | Diff và cách tái hiện theo tệp | Kiểm chứng chưa chạy | Lỗi xác nhận được trên tổng phát hiện |
| 04 | codebase-knowledge | Đọc hiểu luồng xử lý trong repo | architecture-design | Sơ đồ từ điểm vào tới nơi ghi | Nhánh tắt bằng cấu hình | Số cạnh chưa kiểm |
| 04 | context-optimization | Rút gọn ngữ cảnh bàn giao | handover | Thử nối việc từ bản tóm tắt | Sót ràng buộc cũ | Lượt cần đọc lại |
| 04 | pattern-loop | Tổ chức vòng lặp phát triển | autopilot | Gate, bằng chứng và điều kiện dừng | Cùng lỗi lặp lại | Vòng trên mỗi việc đạt |
| 04 | reasoning-skill | So sánh cách giải bài toán | agent-eval | Cùng bộ ca với và không dùng skill | Ca chưa từng thấy | Chênh lệch tỷ lệ đúng |
| 05 | agent-framework | Chọn kiến trúc agent | architecture-design | So với quy trình tất định đơn giản | Công cụ không phản hồi | Chi phí mỗi tác vụ đạt |
| 05 | personal-agent | Giới hạn quyền trợ lý cá nhân | privacy-data | Danh mục dữ liệu và kiểm thu hồi | Tài khoản bị gỡ quyền | Dữ liệu còn sau xoá |
| 05 | autonomous-agent-history | Rút kinh nghiệm từ agent tự chủ cũ | research | Bảng thất bại có nguồn và điều kiện lặp | Demo thiếu mã chạy | Tỷ lệ tái hiện |
| 05 | protocol | Nối công cụ qua MCP | mcp-tools | Hợp đồng và kiểm quyền hai đầu | Khả năng không được hỗ trợ | Lỗi theo phiên bản |
| 05 | agent-memory | Truy hồi bộ nhớ agent | rag-engineering | Ca nhớ đúng chủ thể và quên sau xoá | Người dùng đổi phiên | Tỷ lệ nhớ sai |
| 05 | llm-gateway | Định tuyến yêu cầu mô hình | architecture-design | Diễn tập giới hạn tải và chuyển tuyến | Đích dự phòng khác quyền dữ liệu | Tỷ lệ chuyển thành công |
| 05 | browser-agent | Chuyển quyền điều khiển trình duyệt | mcp-tools | Nhật ký bên thực thi từ chối lệnh cũ | Người vừa giành lại quyền | Lệnh lọt sau thu hồi |
| 05 | sandbox | Kiểm môi trường cách ly | threat-model | Kết quả kiểm ranh giới bằng dữ liệu giả | Thiếu công cụ cách ly | Lượt chưa chứng minh cách ly |
| 05 | remote-access | Kiểm soát truy cập từ xa | identity-access | Kiểm cấp và hết hạn phiên thử | Quyền bị rút giữa phiên | Thời gian thu hồi |
| 06 | prompt | Đo chất lượng câu lệnh AI | agent-eval | So sánh ghép cặp trên tập giữ lại | Đầu vào thiếu căn cứ | Tỷ lệ đạt theo lớp |
| 06 | eval-observability | Đánh giá hành vi agent và chi phí | agent-eval | Vết gọi và trạng thái cuối đã che dữ liệu | Báo thành công khi ghi lỗi | Tỷ lệ thành công thực |
| 07 | rag | Hỏi đáp tài liệu có nguồn RAG | rag-engineering | Đáp án kèm đoạn nguồn và ca từ chối | Tài liệu ngoài quyền | Tỷ lệ dẫn đúng |
| 07 | vector-db | Chọn cơ sở dữ liệu vector | rag-engineering | So truy hồi với tìm kiếm đối chứng | Xóa tài liệu sau lập chỉ mục | Recall tại k theo quyền |
| 07 | document-intelligence | Trích xuất bảng và OCR tài liệu PDF | doc-intelligence | Từng ô gắn trang và giá trị chuẩn | Ô gộp hoặc số mờ | Tỷ lệ sai theo trường |
| 08 | backend | Thiết kế dịch vụ backend | api-contract | Kiểm consumer với hợp đồng phiên bản | Client cũ và trường mới | Tỷ lệ lỗi hợp đồng |
| 08 | data | Xây đường ống dữ liệu | data-pipeline | Đối soát nguồn đích sau chạy lại | Lô thiếu hoặc trùng | Độ trễ dữ liệu |
| 09 | security | Xác định rủi ro bảo mật | threat-model | Bản đồ tài sản và kiểm phòng vệ | Đầu vào ngoài biên tin cậy | Rủi ro chưa xử lý |
| 09 | policy-as-code | Kiểm chính sách bằng mã | test-design | Cặp cho phép và từ chối cùng đầu vào | Thiếu thuộc tính quyền | Quyết định sai trên bộ ca |
| 09 | checklist | Chọn yêu cầu cần kiểm | blueprint | Danh sách ID áp dụng và bằng chứng | Yêu cầu bị miễn thiếu lý do | Số mục còn mở |
| 09 | reverse-engineering | Đối chiếu hành vi phần mềm cũ được phép | test-design | Bộ mẫu vào ra qua giao diện công khai | Phiên bản cũ thiếu tài liệu | Số khác biệt chưa giải thích |
| 10 | quality-gate | Thiết kế cổng kiểm thử | test-design | Lỗi mẫu khiến cổng đỏ | Công cụ không chạy | Tỷ lệ lỗi mẫu bị bỏ lọt |
| 11 | devops | Đưa dịch vụ lên môi trường mới | platform-delivery | Bản ghi phát hành và lùi bản | Smoke lỗi sau chuyển tải | Thời gian hồi phục |
| 11 | feature-management | Triển khai dần bằng cờ tính năng | platform-delivery | Kiểm bật tắt trên từng nhóm | Máy khách dùng cờ cũ | Chênh lệch lỗi giữa nhóm |
| 12 | workflow-automation | Tự động hóa nghiệp vụ lặp lại | durable-workflow | Nhật ký và đối soát tác dụng cuối | Phát lại sự kiện | Số tác dụng trùng |
| 12 | durable-execution | Phục hồi quy trình nhiều bước | durable-workflow | Diễn tập dừng ở từng điểm ghi | Mất phản hồi sau khi ghi | Thời gian tiếp tục |
| 12 | low-code | Thẩm định nền tảng kéo thả | research | Thử xuất, nhập lại và thu hồi quyền | Nút phụ thuộc dịch vụ ngoài | Tỷ lệ bước chuyển được |
| 12 | scheduling | Đặt lịch tác vụ định kỳ | durable-workflow | Nhật ký kỳ chạy và chạy bù | Giờ địa phương lặp | Số kỳ thiếu hoặc thừa |
| 12 | project-management | Ưu tiên công việc sản phẩm | product-spec | Phạm vi theo giá trị và phụ thuộc | Việc gấp thiếu tiêu chí | Thời gian chờ quyết định |
| 13 | model-training | Đánh giá tinh chỉnh mô hình | agent-eval | So với bản gốc trên dữ liệu giữ lại | Giảm chất lượng nhóm nhỏ | Chênh lệch theo nhóm |
| 13 | data-curation | Tuyển dữ liệu huấn luyện | data-pipeline | Nguồn, quyền và vết chia tập | Mẫu gần trùng qua tập | Tỷ lệ lẫn tập |
| 13 | inference | Phục vụ suy luận mô hình | service-observability | Đo tải theo độ dài đầu vào | Bộ nhớ đầy khi đồng thời | Độ trễ đến kết quả đầu |
| 14 | cad-bim | Kiểm trao đổi bản vẽ CAD BIM | test-design | Đối chiếu kích thước sau xuất nhập | Nhầm hệ đơn vị | Sai lệch kích thước |
| 14 | geospatial | Kiểm tọa độ bản đồ | data-integrity | Bộ điểm chuẩn theo hệ quy chiếu | Đảo kinh độ và vĩ độ | Sai số khoảng cách |
| 14 | simulation | Kiểm mô phỏng số | test-design | So với ca có nghiệm chuẩn | Đổi bước thời gian | Độ lệch khi giảm bước |
| 14 | quality-mgmt | Truy vết sai lệch chất lượng | product-spec | Luồng phát hiện, khắc phục và kiểm lại | Đóng hồ sơ thiếu chứng cứ | Tỷ lệ tái phát |
| 14 | manufacturing | Đối soát lô sản xuất | data-integrity | Truy ngược vật tư từ mã lô mẫu | Tách lô rồi gộp lại | Tỷ lệ lô thiếu nguồn |
| 15 | product-research | Khảo sát nhu cầu người dùng | ux-research | Ghi nhận theo nhóm và phản chứng | Chỉ hỏi khách trung thành | Tỷ lệ giả thuyết có bằng chứng |
| 15 | product-analytics | Đo chuyển đổi sản phẩm | ux-measure | Định nghĩa sự kiện và phễu thử | Sự kiện trùng hoặc thiếu đồng ý | Tỷ lệ hoàn tất theo nhóm |
| 16 | docs | Viết tài liệu kỹ thuật | tech-docs | Chạy ví dụ từ bản cài sạch | Lệnh phiên bản cũ | Tỷ lệ ví dụ chạy được |
| 16 | learning | Xây lộ trình học thực hành | tech-docs | Bài tập độc lập kèm tiêu chí | Chỉ làm được khi có mẫu | Tỷ lệ tự hoàn thành |
| 16 | awesome-list | Tuyển danh sách công cụ | research | Đối chiếu nguồn và ngày kiểm | Liên kết có hoa hồng | Mục còn xác minh được |
| 16 | vietnam | Xác minh tài nguyên tiếng Việt | research | Đối chiếu nguồn gốc và thuật ngữ | Bản dịch đã cũ | Tỷ lệ liên kết còn đúng |
| 16 | own-repo | Tổng kết bài học dự án | handover | Bằng chứng gắn commit và ca hồi quy | Kết luận từ một lần chạy | Lỗi tái diễn |
| 17 | desktop-utility | Chọn tiện ích máy tính | research | Thử bằng hồ sơ trống, kiểm quyền và gỡ | Tệp còn sau gỡ | Dung lượng và quyền còn lại |
| 17 | app-launcher | Đánh giá bộ cài ứng dụng tự host | platform-delivery | Cài sạch, xuất dữ liệu và phục hồi | Nâng cấp làm đổi cấu hình | Thời gian khôi phục |
