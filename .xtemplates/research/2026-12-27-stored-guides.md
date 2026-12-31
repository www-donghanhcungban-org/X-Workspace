---
title: Từ câu hỏi dài đến việc cần kiểm
kind: research
updated: 2026-12-27
---

# Từ câu hỏi dài đến việc cần kiểm

## Phạm vi và độ tin cậy

Ngày 27/12/2026, đối chiếu Git từ [đợt trước](2026-12-27-stored-workflows.md) tới [6ad0edb](https://github.com/www-donghanhcungban-org/stored/tree/6ad0edb8d7f19c6cba9b54f978f368484d2e5029). Hai commit [#273](https://github.com/www-donghanhcungban-org/stored/pull/273) và [#274](https://github.com/www-donghanhcungban-org/stored/pull/274) đổi 266 tệp. Không có thay đổi trong `data/projects.json`. Phần mới nằm ở [hướng dẫn công việc](https://github.com/www-donghanhcungban-org/stored/blob/6ad0edb8d7f19c6cba9b54f978f368484d2e5029/recipes/README.md) và [skill tổng](https://github.com/www-donghanhcungban-org/stored/tree/6ad0edb8d7f19c6cba9b54f978f368484d2e5029/skills).

Đếm trong cây nguồn có 27 trang chi tiết, 394 đầu việc, 28 tệp hướng dẫn skill, 141 tệp tham chiếu, 32 script Python trong thư mục skill. Đọc cấu trúc, điều kiện hoàn tất, mẫu tình huống và sổ lỗi. Phân tích 127 câu hỏi trong 28 tệp eval với 605 tiêu chí. Đây là số tiêu chí được khai báo. Không có kết quả chạy 605 tiêu chí. Chưa kiểm riêng từng nguồn của 141 tệp tham chiếu. Không chạy script, cài plugin hay nhập nội dung thực thi từ kho ngoài.

## Thay đổi trong khung

[Ba cách tra](../framework/workflows/README.md) dùng chung 58 skill hiện có. [Bảng 28 hướng dẫn](../framework/workflows/guides.md) ánh xạ theo cùng phần tên sau tiền tố `kho-`, gồm dấu hiệu chọn, bước đầu, cách làm, phép kiểm, điều kiện dừng và bàn giao. Chỉ định riêng /ui-marketing cho việc tiếp thị nằm trong nhiều hạng mục. Nếu hai skill khác nhau, ưu tiên skill của việc. Mỗi hàng chi tiết có bằng chứng, ca biên và số đo riêng.

| Trang mới theo thứ tự trong từng bảng | Số việc | Đầu ra tiêu biểu cần kiểm |
|---|---:|---|
| Mẫu trang và bản địa hóa | 13 | Biến trong bản dịch, bố cục và quyền dùng tài nguyên |
| Vòng lặp agent | 12 | Khôi phục sau gián đoạn, phụ thuộc, giới hạn thử |
| RAG và đọc tài liệu | 17 | Truy vết theo trang, quyền, nguồn, từ chối |
| Sản phẩm | 15 | Sự kiện, phân bổ, lộ trình bỏ cờ |
| Tiếng Việt và kho nội bộ | 15 | Chuẩn hóa, truy vấn, đối chiếu phiên bản nguồn |
| Kiểm soát | 16 | Phạm vi, ngoại lệ và khả năng từ chối |
| Dự án và hỗ trợ | 9 | Tuổi việc dở, hạn, người nhận |
| CAD, bản đồ và mô phỏng | 17 | Đơn vị, hệ trục, sai lệch của mẫu |
| Chất lượng và sản xuất | 14 | Hệ đo, độ ổn định, hồ sơ và lô |
| Ứng dụng cá nhân | 16 | Khả năng phục hồi, giới hạn phiên từ xa |

Cộng 72 việc vào [sản phẩm](../framework/workflows/product.md) và 72 vào [kỹ thuật](../framework/workflows/delivery.md). Giữ nhóm theo bảng 72 hạng mục ở X-Templates. Lịch sử agent và điều khiển từ xa thuộc 05, cờ tính năng thuộc 11. Gắn việc kiểm hook của plugin vào plugin-marketplace để mỗi hạng mục có ít nhất một việc. Bốn điểm gọi trong /factory, /research, /autopilot, /handover nối quá trình chọn, kiểm và giao lại. Mười skill chuyên môn bổ sung phép thử tại nơi thực hiện. Kết quả tra không tự kích hoạt skill.

## Đối chiếu nguồn ngoài

Đọc tài liệu gốc ngày 27/12/2026. Các phép thử ở cột cuối là cách áp dụng vào khung. Chưa đo trên hệ thống sản xuất.

| Căn cứ | Điều rút ra | Cách áp dụng |
|---|---|---|
| [Đặc tả Agent Skills](https://agentskills.io/specification) và [đánh giá đầu ra](https://agentskills.io/skill-creation/evaluating-skills) | Nạp chi tiết khi cần, so cùng đầu vào với và không có thay đổi | Tách điểm định tuyến khỏi kiểm kết quả thực tế trong /agent-eval. Để hướng dẫn ngoài phần luôn nạp. |
| [Azure AI Search](https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview) và [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) | Kiểm quyền theo tài liệu khi truy vấn. Chủ bảng thường được miễn RLS | Dùng đúng vai trò ứng dụng, kiểm cả ngữ cảnh gửi đi và sau khi thu hồi trong bộ nhớ đệm. |
| [Policy testing của OPA](https://www.openpolicyagent.org/docs/policy-testing) và [GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use) | Có ca cho phép và từ chối. Mã PR chưa tin cậy cần tách khỏi ngữ cảnh quyền cao | Kiểm ca thiếu trường, phạm vi ghi và quyền thật của nơi áp dụng. Không thêm hook. |
| [PostgreSQL WITH](https://www.postgresql.org/docs/current/queries-with.html) và [hàm xử lý chuỗi](https://www.postgresql.org/docs/current/functions-string.html) | WITH có thể ghi dữ liệu. lpad cắt phần bên phải nếu chuỗi quá dài | /migrate-db rà cả câu lệnh con, /data-integrity và /durable-workflow thử mã có hậu tố và số 0 đầu. |
| [Unicode](https://www.unicode.org/faq/normalization.html) | Tương đương chuẩn tắc khác với tìm gần đúng | Thử chuỗi tổ hợp, giữ nguyên bản gốc và tránh dùng khóa bỏ dấu làm danh tính. |
| [RFC 7946](https://datatracker.ietf.org/doc/html/rfc7946#section-4) | GeoJSON theo RFC dùng thứ tự kinh độ, vĩ độ | Kiểm điểm bất đối xứng, không suy rộng thứ tự này cho mọi hệ tọa độ. |
| [NIST về ổn định](https://itl.nist.gov/div898/handbook/ppc/section4/ppc45.htm) và [năng lực](https://www.itl.nist.gov/div898/handbook/pmc/section1/pmc16.htm) | Năng lực dựa trên quy trình ổn định, cần kiểm giả định phân phối và độc lập | Phân biệt giới hạn kiểm soát với dung sai, không dùng kết quả phần mềm để chứng nhận thiết bị. |
| [Microsoft Research về SRM](https://www.microsoft.com/en-us/research/articles/diagnosing-sample-ratio-mismatch-in-a-b-testing/) | Cần chẩn đoán sai lệch tỷ lệ mẫu trước khi kết luận tác động | Đối chiếu người được gán với người thực sự được ghi nhận, không đặt ngưỡng lệch cố định cho mọi cỡ mẫu. |
| [Kanban Guide](https://kanbanguides.org/the-kanban-guide/2025.5/pdf/kanban-guide.v2025.5.en.pdf) | WIP tính từ lúc bắt đầu đến khi kết thúc | Kiểm cả việc chờ và bị chặn khi tính năng lực nhận việc. |
| [W3C về chuyển động](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) và [Google về noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing) | Có thể giảm chuyển động không thiết yếu. Bot phải đọc được chỉ thị noindex | Đối chiếu cùng thao tác khi tắt chuyển động. Tách quyền truy cập URL, lập chỉ mục và chuyển đổi. |

[Sổ lỗi ở mốc nguồn](https://github.com/www-donghanhcungban-org/stored/blob/6ad0edb8d7f19c6cba9b54f978f368484d2e5029/docs/ops/AUDIT-STATUS.md) ghi một mục đã sửa và bảy mục mở. Đặc biệt, một cảnh báo kiểm migration có thể trả mã thành công, phụ thuộc viết lệch có thể bị bỏ qua, chữ TODO có thể được coi là bằng chứng. Không dùng các bộ kiểm này để thay Gate. Chưa thử tính tương thích của chúng trên Windows. Không mặc định lấy cỡ mẫu, hạn chi phí, nghĩa vụ pháp lý hoặc quyền thực thi từ nguồn tham khảo.

## Đo trên dữ liệu văn bản

Đối chiếu bản gốc `06d9669e` với nhánh D-1004. Đọc các tiêu đề đánh số trong `recipes/*-chi-tiet.md`, bỏ số thứ tự. Dùng thứ tự 17 trang cũ như [lần trước](2026-12-27-stored-workflows.md), sau đó ghép mười trang mới theo thứ tự bảng ở trên với phần nối thêm ở mỗi tệp. Đúng hàng nghĩa là đúng tệp và dòng, không chỉ trùng tên skill. So với `_search_workflows` của CLI. Trước khi có bảng mới, 71/144 tiêu đề mới có kết quả gần đúng nhưng chưa có hàng tương ứng.

| Đầu vào sau khi chỉnh | Có kết quả | Đúng đầu tiên | Đúng trong ba kết quả |
|---|---:|---:|---:|
| 250 tiêu đề cũ | 250 | 238 | 248 |
| 144 tiêu đề mới | 144 | 142 | 144 |
| Tổng 394 tiêu đề | 394 | 380 | 392 |

Tập cũ giảm từ 228 xuống 218 hàng đúng đầu tiên khi thêm các việc tương tự. Làm rõ tên việc theo bối cảnh như hàng đợi ngoại tuyến trên điện thoại và dữ liệu huấn luyện giúp nâng kết quả lên 238, giữ 248/250 trong ba hàng đầu. Hai câu một từ Web và DevOps vẫn thiếu ngữ cảnh học tập. Dùng ba hàng đầu để chọn theo đầu ra và ca biên. 64 câu ngắn hồi quy về skill vẫn khớp ở vị trí đầu.

Với mô tả dài, lấy nguyên trường prompt ở từng `skills/*/evals/evals.json` làm dữ liệu cho hàm tra trong bộ nhớ. Nhóm mong đợi là tên thư mục bỏ tiền tố kho-. Không truyền câu hỏi cho shell hoặc mô hình. Tại mốc cũ, `--workflow` trả rỗng cả 127 trường hợp. Đo `--guide` theo đúng nhóm nguồn, kể cả khi có nhóm khác cũng phù hợp.

| Lượt | Có kết quả | Đúng đầu tiên | Đúng trong ba nhóm |
|---|---:|---:|---:|
| 99 câu trước câu cuối của từng nhóm, sau lượt chỉnh đầu | 99 | 86 | 98 |
| 28 câu cuối từng nhóm, trước khi sửa theo lỗi của lượt này | 20 | 10 | 14 |
| Cả 127 câu sau chỉnh | 127 | 110 | 126 |

Đã đọc ví dụ RAG trước khi chia lượt. Sau lượt hai đã bổ sung dấu hiệu như lịch phản hồi, biến số nhiều, thuật ngữ đóng gói ứng dụng và vùng chạm. Câu RLS dùng vai trò migration vẫn khớp backend và kiểm soát thay vì RAG. Giữ cách phân loại theo nội dung, tránh suy đoán có truy hồi chỉ vì xuất hiện một truy vấn cơ sở dữ liệu.

Tất cả kết quả cuối đều là hồi quy trên nguồn đã biết. Chưa có bộ câu hỏi độc lập, chưa đo lợi ích thời gian hoặc chất lượng thực thi của agent. Lần tiếp theo cần cố định thêm tình huống mới, gồm cả câu không thuộc nhóm nào, trước khi mở bản cần đánh giá. Kiểm tra ngoại tuyến không cần kho nguồn bằng `python3 -m unittest tests.test_workflow_catalog tests.test_find_workflow tests.test_find tests.test_skill_routing`.
