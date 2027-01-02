# Nợ nghiệm thu đợt 01/01/2027

Mốc gốc [b583949a](https://github.com/www-donghanhcungban-org/X-Workspace/tree/b583949a) có 77 mục MUST mở. D-251. Mỗi dòng là một điều kiện cần kiểm riêng. Cột chờ ghi phần cần người hoặc môi trường thực, vẫn có thể cải thiện phần mã. Không dùng bảng này để miễn hoặc xác nhận đạt. [Blueprint](../../BLUEPRINT.md) là nguồn trạng thái hiện tại.

## Chờ người hoặc đích chạy

| ID              | Phần thiếu và điều kiện tiếp tục                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| STD-A11Y-004    | Người thử cần ghi thiết bị, trình đọc màn hình và kết quả thao tác bàn phím trên các luồng chính. Axe không thay được bước này.                                                                  |
| STD-SEC-007     | Chủ hạ tầng cần cấp đích kiểm chuẩn đã ủy quyền và biên bản CIS của hệ điều hành, DB, container thực tế.                                                                                         |
| FE-PERF-001     | Chủ vận hành cần cung cấp thống kê thực địa p75 đã loại định danh. Số đo lab không đại diện lưu lượng thật.                                                                                      |
| PRF-WEB-005     | Cần dữ liệu thực địa mobile của năm URL và cấu hình required check. Vẫn cần kiểm ngân sách lab trên từng URL.                                                                                    |
| BE-FILE-001     | CSV không có chữ ký nhị phân cố định. Cần chủ dự án xét ngoại lệ giới hạn cho F-009 dựa trên kiểm tên, UTF-8 và cấu trúc ở #330.                                                                 |
| UX-CONTENT-006  | Chưa có checkout thu tiền. Cần xét phạm vi miễn hoặc nghiệm thu tổng giá khi có luồng thanh toán.                                                                                                |
| DB-BACKUP-001   | Chủ sản phẩm cần chốt RPO, RTO cho DB và kho tệp. docs/ops/RPO-RTO.md mới ghi thời gian dựng chỉ mục.                                                                                            |
| DB-BACKUP-002   | Vận hành cần cung cấp lịch thật và kênh trực đã duyệt để thử nhận cảnh báo backup thất bại.                                                                                                      |
| DB-BACKUP-004   | Cần đích lưu tách biệt được cấp quyền ghi tối thiểu, bằng chứng mã hóa và kiểm quyền xóa.                                                                                                        |
| WF-ENV-006      | Cần hai đích staging và production có lịch sử chạy cùng digest đã ký.                                                                                                                            |
| WF-ENV-008      | Chủ dự án chưa cấp grant deploy theo đích trong PLAN. Cần cấu hình environment và phê duyệt tại nhà cung cấp.                                                                                    |
| WF-ENV-012      | Cần lịch sử cấu hình production đã che giá trị bí mật và một lần hoàn tác có dấu vết.                                                                                                            |
| LOOP-ORCH-001   | coordinator.md di sản còn công cụ Agent. Theo ADR-0003, chủ dự án xử lý năng lực di sản rồi chạy harness-check.                                                                                  |
| LOOP-STOP-001   | harness-check đạt phần guard nhưng trả 1 ở coordinator.md. Cần xử lý di sản và chạy lại toàn bộ mẫu lệnh lồng.                                                                                   |
| LOOP-STOP-002   | harness-check trả 1 ở coordinator.md. Cần xử lý di sản và kiểm lại nhánh từ chối merge sai head và auto-merge.                                                                                   |
| SEC-INFRA-001   | Cần IAM của từng dịch vụ, worker và job ở đích thật để kiểm quyền tối thiểu.                                                                                                                     |
| SEC-INFRA-002   | Cần cấu hình subnet và firewall của DB, hàng đợi và kho bí mật thực tế. Không suy từ Docker cục bộ.                                                                                              |
| SEC-INFRA-003   | Cần quy tắc ingress thực tế và kết quả kiểm chứng chỉ mở cổng được phép.                                                                                                                         |
| SEC-LOG-006     | Cần kho log riêng và số đo lệch giờ NTP trên máy triển khai.                                                                                                                                     |
| SEC-SECRET-005  | Cần định danh runtime và kho bí mật thật, kiểm quyền lấy và xoay khóa mà không đọc giá trị trong phiên này.                                                                                      |
| OPS-DR-003      | Chủ hạ tầng cần xác nhận hai nơi lưu độc lập và một bản ngoài vùng sự cố.                                                                                                                        |
| OPS-DR-004      | Cần chứng minh mã hóa đường truyền, nơi lưu và khả năng phục hồi khóa tách biệt.                                                                                                                 |
| OPS-DR-007      | Cần hai danh tính thật và kết quả từ chối xóa bản sao bằng danh tính ghi.                                                                                                                        |
| OPS-DR-008      | Cần người khác tác giả thực hiện diễn tập phục hồi cả DB và blob theo runbook, ghi thời gian và kết quả.                                                                                         |
| OPS-COST-001    | Chủ dự án chưa xác nhận ngân sách tháng, nơi nhận cảnh báo và tài khoản dịch vụ. Không phát sinh chi phí thật.                                                                                   |
| OPS-DEPLOY-001  | Cần hồ sơ phát hành có digest build duy nhất qua các môi trường đã cấp quyền.                                                                                                                    |
| OPS-DEPLOY-002  | Cần bản phát hành trước và đích diễn tập có quyền rollback để đo giới hạn 15 phút.                                                                                                               |
| OPS-DEPLOY-004  | Cần lịch sử chạy smoke sau deploy thật, bao gồm đăng nhập thử và header bảo mật.                                                                                                                 |
| OPS-IR-006      | Cần timeline đã che dữ liệu, mã bản sao và người xác nhận trước thao tác không thể đảo ngược. Không tạo sự cố thật để thử.                                                                       |
| OPS-IAC-006     | Chưa có đích IaC production được chọn. Cần bằng chứng bảo vệ xóa và người duyệt riêng kế hoạch thay thế tài nguyên dữ liệu.                                                                      |
| BASE-ERR-011    | Cần kênh trực được ủy quyền và mốc giờ nhận lỗi thử từ staging. Không gửi thông báo thật khi chưa có quyền.                                                                                      |
| OPS-OBS-001     | Cần đích thu log tập trung và bằng chứng truy vấn sự kiện theo mã yêu cầu sau khi ship.                                                                                                          |
| CMP-AUDIT-010   | Cần biên bản diễn tập có người tham gia, mốc phát hiện đến xử lý và người nhận hành động tiếp theo.                                                                                              |
| CMP-VN-004      | Chủ dữ liệu cần đối chiếu quốc gia xử lý, nhà cung cấp thực dùng và hồ sơ chuyển dữ liệu đã nộp nếu áp dụng.                                                                                     |
| CMP-VN-006      | Có runbook data-breach.md. Cần người phụ trách xác nhận kết quả diễn tập thông báo, không gửi báo cáo giả.                                                                                       |
| PM-HANDOVER-004 | Cần chủ mới và biên nhận chuyển quyền, xoay khóa trên nền tảng. Không chia sẻ khóa qua chat.                                                                                                     |
| PM-HANDOVER-005 | Cần trường hợp rời dự án đã được ủy quyền và biên nhận thu hồi. Không tự thu hồi tài khoản để thử.                                                                                               |
| PM-HANDOVER-009 | Cần tên miền và thuê bao đang sử dụng, ngày hết hạn, chủ gia hạn và bằng chứng nhắc lịch trước hạn.                                                                                              |
| PM-PLAN-005     | PLAN có người phụ trách, chưa có grant theo đích, chữ ký ứng viên và bằng chứng thực hiện. Không tự cấp grant.                                                                                   |
| PM-PRIO-003     | Cần bằng chứng CI và smoke của lát đầu trong lịch sử hoặc chủ dự án xem xét miễn. Không viết lại lịch sử.                                                                                        |
| PM-RISK-003     | Cần bằng chứng đối phó rủi ro cao nhất ngay lát đầu hoặc chủ dự án xét ngoại lệ lịch sử.                                                                                                         |
| XC-UNITS-006    | F-009 từ chối phần lẻ, không nhân chia tiền. Cần xét phạm vi miễn cho phép tính chưa tồn tại, không tự thêm làm tròn doanh thu nhập.                                                             |
| PRF-WEB-009     | Cần đích preview và staging được cấp quyền, đối chiếu cấu hình và vòng đời từng PR.                                                                                                              |
| PRF-WEB-020     | Cần kiểm chứng MFA trên tài khoản đặc quyền ở các hệ thống quản trị thật, đồng thời kiểm tra luồng quản trị trong ứng dụng.                                                                      |
| WF-REVIEW-007   | ADR-0012 và xt.yaml giao steward merge migration khi đủ điều kiện. Theo tiêu chí này chủ dự án cần xét miễn phạm vi đó, giữ review rủi ro ở head.                                                |
| SEC-AI-002      | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Đối chiếu danh sách công cụ tại ranh giới Hermes. Thử danh sách rỗng và công cụ ngoài quyền. |
| AI-AGENTIC-007  | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Xác minh giới hạn lồng, số con đồng thời và quyền con của runtime bên ngoài.                 |
| AI-AGENTIC-008  | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Thử duyệt hết hạn và gọi thẳng công cụ khi chưa duyệt.                                       |
| AI-AGENT-002    | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Thử công cụ hợp lệ với đích, đường dẫn và người nhận ngoài phạm vi.                          |
| AI-AGENT-003    | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Thử validator ném lỗi và kết quả sai schema, kiểm không có hành động được thực hiện.         |
| AI-AGENT-004    | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Kiểm phân tách người yêu cầu, người duyệt và hủy khi quá hạn.                                |
| AI-AGENT-007    | F-008, src/tasks/hermes.ts chỉ gửi Runs, chưa có profile Hermes cô lập để kiểm chính sách thực thi. Kiểm nguồn và giới hạn dữ liệu trả về từ tool, gồm văn bản chứa chỉ thị giả.                 |
| STD-PRIV-004    | HT-06 cần kiểm quyền xuyên Hermes và Telegram trên đích được phép. e2e/rights.spec.ts kiểm tài khoản cục bộ.                                                                                     |
| CMP-RIGHTS-004  | HT-06 cần biên nhận dừng xử lý từ Hermes, nhà cung cấp mô hình và Telegram sau khi thu hồi. tests/tasks/service.test.ts chỉ chứng minh chặn dispatch và yêu cầu dừng.                            |
| CMP-RIGHTS-007  | HT-06 cần xác nhận xóa bản sao bên xử lý, kể cả khi khôi phục. Thời hạn lưu tại X-Workspace không chứng minh phần này.                                                                           |
| BE-INT-007      | Cần runtime Hermes thử để xác minh phạm vi và thời hạn giữ khóa, phản hồi 429 theo F-008. Adapter gửi Idempotency-Key nhưng fixture không xác nhận máy chủ giữ khóa.                             |
| SEC-AI-007      | src/tasks/hermes.ts dùng Bearer theo cấu hình runtime. Cần đích thử có cấp token giới hạn theo người và phiên để thử chéo workspace, kiểm hạn một giờ.                                           |
| UX-AI-004       | Cần profile Hermes thử có bước duyệt để đối chiếu nội dung xem trước với tác động thực hiện khi thay đổi nguồn hoặc nội dung.                                                                    |
| AI-AGENTIC-003  | Cần quan sát tác động trong runtime Hermes khi tranh lease và mất biên nhận. Outbox Telegram của ứng dụng không bao phủ lệnh ghi do runtime thực hiện.                                           |
| AI-AGENTIC-006  | Cần runtime thử hỗ trợ giới hạn bước, agent con, token, tiền và thời gian. Đối chiếu cảnh báo và trạng thái dừng của từng giới hạn.                                                              |
| CMP-AI-006      | Cần chủ vận hành xác nhận danh mục quyết định do công cụ Hermes được phép thực hiện và bằng chứng người rà soát hoặc kênh khiếu nại cho tác động đáng kể.                                        |

## Các phần tiếp tục được bằng mã, kiểm thử hoặc tài liệu

| ID            | Việc cần đối chiếu                                                                          |
| ------------- | ------------------------------------------------------------------------------------------- |
| BASE-DATA-005 | T-769 kiểm mọi cột doanh thu và cấm chuyển đổi qua số thực.                                 |
| QA-UNIT-004   | T-769 thử ba khoản nhỏ, số âm, bằng không và hai biên.                                      |
| XC-UNITS-005  | T-769 kiểm số nguyên đồng và mã VND từ CSV tới Drizzle.                                     |
| OPS-SLO-004   | T-770 thử cửa sổ nhanh, chậm, ticket và hai trường hợp chỉ vượt một cửa sổ.                 |
| OPS-SLO-005   | T-770 đối chiếu severity, chủ trực, tác động và runbook của từng rule.                      |
| OPS-SLO-006   | T-770 ghi kết quả kích hoạt bằng số liệu giả, tách khỏi xác nhận nhận tin thật.             |
| UX-STATE-001  | Lập ma trận tải, trống, lỗi, thành công và thử nút khôi phục của từng màn hình.             |
| FE-FORM-007   | Rà mọi luồng tạo mới sau #321–324. Thử gửi lại khi mất biên nhận và trước hydration.        |
| DB-SEC-003    | Kiểm xác minh máy chủ TLS và từ chối kết nối không mã hóa trên DB thử.                      |
| OPS-COST-003  | Đối chiếu bộ đếm token với lần gọi, giá có ngày, cache và báo cáo theo workspace.           |
| CMP-AI-001    | Rà danh mục tính năng, phân loại theo mục đích sử dụng và ghi chỗ cần chủ dữ liệu xác nhận. |
| CMP-VN-007    | Kiểm thời hạn, đối soát yêu cầu và dấu vết thực hiện ở từng bên xử lý.                      |
| PM-RISK-006   | Đối chiếu RISKS.md với phụ thuộc hiện hành, hỗ trợ, EOL, telemetry và đường xuất dữ liệu.   |
| XC-DX-006     | Đo hook commit thường trên clone sạch. Không giảm phạm vi gate-fast để đạt thời gian.       |
| AI-OBS-003    | Thử ngân sách theo tính năng và workspace tại 80% và 100% khi gọi đồng thời.                |
| AI-OBS-009    | Kiểm thu hồi khóa ảo giới hạn theo tính năng mà không lộ khóa nhà cung cấp.                 |

## Hai mục audit tách riêng

- AUD-HAR-014. T-768 chỉ chứng minh tiến trình trong Docker. Máy chủ của điều phối viên chưa được cách ly.
- AUD-SEC-015. Chưa có mẫu đại diện được phép dùng và có nhãn độc lập. Không dùng hội thoại thật. Xem [kế hoạch kiểm](../work/2026-12-29-completion-review/working.md).
