# X-Workspace · Kế hoạch hoàn thiện ngày 29/12/2026

**Chưa đủ điều kiện ký phát hành.** Mốc tiếp theo là chứng minh một chủ dự án có thể tiếp tục việc hôm trước, duyệt đúng nội dung, tra lại nguồn và khôi phục toàn bộ dữ liệu trên một kênh. Giữ thứ tự D-202. Ưu tiên kiểm tra cách ly, hai hành vi Windows và chất lượng nháp trước khi mở rộng.

[Cơ sở #270](https://github.com/www-donghanhcungban-org/X-Workspace/tree/c20496eb8a14318d9529d3042cd506e4b66df2eb) · [CI trên main](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52445519821) · [151 dòng có liên kết nguồn](inventory.csv) · [Kế hoạch D-202](https://github.com/www-donghanhcungban-org/X-Workspace/blob/c20496eb/docs/autopilot/PLAN-harden-2026-12-28-audit.md)

## 1. Điều đã kiểm

- GitHub và origin/main trùng c20496eb, không có PR mở tại lúc kiểm. Từ mốc sổ 3efe8010 có 21 PR, 81 tệp đổi. Công cụ audit plan yêu cầu xem lại cả 13 nhóm. Sổ cũ ghi 5 nhóm đã quét, 8 rút gọn. Lần này rà phần thay đổi, đối chiếu sổ, log và một số đường mã. Chưa chứng nhận lại toàn bộ 13 nhóm.
- Cả 20 job CI đạt, gồm 8 phần kiểm thử, 8 phần đo độ phủ, tổng hợp độ phủ, hợp đồng API, chất lượng và E2E. E2E đạt 165, bỏ qua 33. Log gate xác nhận cả 9 tệp PostgreSQL chạy, gồm nháp, ngân sách và dọn dữ liệu. Vẫn thấy một ca lỗi dự kiến ở gate (6). Gitleaks chạy cục bộ với che dữ liệu trên 788 commit trả 0, không phát hiện rò rỉ.
- Blueprint strict trả 1. Trong 511 MUST có 365 đạt, 76 miễn, 70 mở. Kiểm lại 11 mục đã đánh đạt thiếu lệnh, ba miễn trừ thiếu hạn BASE-GATE-009, UX-STATE-006, WF-TEAM-007 và bảy yêu cầu đổi phiên bản. Các nhóm cảnh báo có thể chồng lấn. Doctor còn báo lệch blueprint với khung xw-7. So khác biệt trước khi ghép lại rồi đếm lại từ đầu.
- Audit strict trả 1. Có 2 mục cam, 79 xanh còn mở, không có đỏ mở. Bốn mục dưới đây đã nằm trong 81. Hai sổ có thể cùng nói về một rủi ro. 151 dòng là số bản ghi cần xử lý, không dùng để ước tính số lỗi.
- floor chỉ xác nhận khai báo lệnh. perf còn trống trong xt.yaml. Chưa có GO-NO-GO của dự án ở bản này. Chưa chạy lại loop verify --all và release-check vì FB-012 liên quan lệnh từng bị guard chặn. Kết luận trên dựa vào các điều kiện còn thiếu, chưa có kết quả release-check mới.

### Phần đã nhập, tránh làm lại

| PR                     | Kết quả đã có                                                 | Phần cần chứng minh thêm                                                         |
| ---------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| #250, #254, #257, #266 | Bỏ đúng phiên bản nháp, giữ mã đối soát, xử lý xóa đồng thời  | Mất phản hồi trên từng kênh, hành vi sau khởi động lại và đối soát trước gửi lại |
| #251–253               | Xoay bản sao, kiểm hạn lưu, tách đích diễn tập                | Người khác phục hồi cả DB và kho tệp, đo thời gian và lượng dữ liệu mất          |
| #255–256, #259–260     | Ngân sách song song, tin dài, giá và thời hạn, che lỗi worker | Đo loại nhầm, kiểm quyền và giới hạn xuyên runtime                               |
| #258, #270             | Mốc phân trang theo tài khoản, truy vấn bí danh theo dự án    | Thử hai worker lệch nhịp và kiểm nguồn theo quyền khi chuyển dự án               |
| #261–265               | Báo cáo, workflow, image, thư viện và TypeScript              | Đối chiếu tài liệu phiên bản và rà lại bằng chứng trên bản ghép                  |
| #267–269               | Proxy, socket Unix và giữ tab đã chọn                         | Windows, thứ tự cửa sổ và quyền pipe                                             |

## 2. Bốn mục chặn audit nghiêm ngặt

P0 trong bảng tra biểu thị thứ tự xử lý. Mức gốc giữ nguyên theo sổ. Khởi động hai nhánh bằng chứng môi trường và thiết bị cùng ngày, độc lập với kiểm thử trên dữ liệu giả.

| Mục                            | Người thực hiện                       | Cách xác nhận để xử lý sổ                                                                                                                                                                                                                                           |
| ------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUD-HAR-014 · cam              | Chủ môi trường và người duy trì khung | Doctor trả 0 với ba cảnh báo ở worktree sạch khi vòng lặp không hoạt động. Cảnh báo cách ly vẫn còn. Xác nhận lớp cách ly thật, lưu doctor --json đúng ngữ cảnh một phiên. Xử lý FB-012 riêng qua quy trình sửa guard có kiểm hồi quy. Không đổi quyền để vượt lỗi. |
| AUD-CODE-087 · cam             | Kỹ sư Companion và người thử Windows  | Theo D-205, companion/session.ts dòng 84–108, 292–299 và e2e/companion.spec.ts dòng 856–870. Mở hai tab mỗi cửa sổ, chọn tab thứ hai, che bằng ứng dụng khác rồi gọi lại. Kiểm cửa sổ lên trước và tab được giữ. Ghi phiên bản OS, Chrome và video.                 |
| AUD-CODE-049 · xanh, nợ review | Người kiểm thử Windows                | Đối chiếu quyền pipe trong companion/instance.ts dòng 12–14, 92–101 trên máy thử hai tài khoản. Xác nhận chỉ đúng chủ phiên được điều khiển. Chưa kết luận có lỗi. Khóa socket Unix không xác minh được Windows.                                                    |
| AUD-SEC-015 · xanh, nợ review  | Kỹ sư AI và người chấm độc lập        | Trong RM-08 gắn nhãn nháp an toàn và nháp buộc chuyển người, gồm hai ví dụ ở sổ. Đếm loại nhầm và lọt nguy hiểm riêng, so với D-143 trên cùng mẫu, lưu mẫu số và quyết định review. Chưa có số liệu thật.                                                           |

## 3. Thứ tự triển khai đề xuất

Mỗi thay đổi có ca tái hiện trước khi sửa, PR riêng khi nghiệm thu độc lập, review đúng head theo phạm vi. Nếu thiếu thiết bị, tiếp tục phần dùng dữ liệu tổng hợp. Giữ mục chưa xác minh ở trạng thái mở.

1. **Ngày công 1–2, bằng chứng và tài liệu.** Đối chiếu AUD-DOC-005/006/007/009. PROJECT.md dòng 229 còn ghi chưa có webhook dù có sáu route API gồm hai webhook. Đã có F-001 đến F-011. Trên nhánh riêng docs/reconcile-audit-270, năm tệp đã stage, diff --cached --check đạt và 124/124 ca đạt qua vitest run tests/config/{project-management,repo-docs,specs,runbook,data-classification}.test.ts. Chưa tính vào main. Chạy gate-fast, đối chiếu từng dòng trước khi đổi sổ. Tách lịch sử CHANGELOG khỏi thay đổi này.
2. **Ngày công 2–4, quyền và đồng bộ.** Kiểm AUD-CODE-077 tại app/app/[workspaceId]/retail/import/actions.ts dòng 58, 83–87 và src/retail/csv-import.ts dòng 62–74. Với thành viên thường hoặc module tắt, yêu cầu không đọc arrayBuffer và không ghi. Chưa thấy ghi sai quyền. Thêm ca vào tests/conversations/sync-fair.test.ts cho worker chậm nhận 410 sau khi worker khác tiến trang. Mốc mới phải còn nguyên. Đây là giả thuyết kiểm hồi quy ở src/conversations/sync.ts dòng 483–566.
3. **Ngày công 4–6, nháp và gửi.** Kiểm RM-05/07/08 với nguồn đổi phiên bản, mất quyền, đổi người nhận, duyệt hết hạn, thao tác hai tab, 429 và mất biên nhận. Kiểm lại tests/actions, tests/providers và E2E hội thoại. AI-AGENTIC-003 còn thiếu bằng chứng fencing và tác động bên trong Hermes. Không suy từ kiểm thử sổ gửi sang toàn runtime. Chạy lại ca Companion AUD-CODE-064 với một worker 20 lần có trace để phân biệt lỗi chờ và hành vi cửa sổ.
4. **Ngày công 6–10, phục hồi và quyền dữ liệu.** Người thử độc lập dựng lại DB, kho tệp và chỉ mục trên đích tách biệt. Đối chiếu lệnh chờ và quyền sau phục hồi. Thử HT-06 với định danh giả, xuất, rút đồng ý, xóa và ngừng tác vụ qua Hermes/Telegram. Ghi số đo, giới hạn, việc chưa đạt và cập nhật lịch sau ngày 10.

Đây là lịch đề xuất cho đợt đầu. Không cộng lại ước lượng D-202 cho các PR đã nhập. Chưa ấn định ngày phát hành khi chưa đo thời gian chờ máy, hạ tầng và người chấm.

## 4. Phân công 70 MUST

Mỗi ID thuộc một nhóm chính. Dùng dòng nguồn trong CSV để nghiệm thu từng mục. 01 do người duy trì quy trình phụ trách, 02–03 do kỹ sư ứng dụng và AI, 04 do phụ trách dữ liệu, 05 do nhóm giao diện và người thử, 06–09 do vận hành phối hợp chủ dự án. Chuẩn bị 06–09 từ đầu vì cần đầu vào ngoài repo.

| Nhóm                     |  Số | ID                                                                                                                                                                           | Bằng chứng cần thu                                                                                                                                   |
| ------------------------ | --: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 Công cụ và quy trình  |   7 | WF-REVIEW-007, LOOP-ORCH-001, LOOP-STOP-001, LOOP-STOP-002, PM-PRIO-003, PM-RISK-003, XC-DX-006                                                                              | Kiểm lại 7 yêu cầu đổi, quyền review, hook trên clone sạch và thời gian commit 5 tệp dưới 30 giây.                                                   |
| 02 Gửi và duyệt          |   6 | UX-AI-004, FE-FORM-007, BE-INT-007, AI-AGENTIC-003, AI-AGENTIC-008, AI-AGENT-004                                                                                             | Hai worker tranh một lệnh, hết hạn duyệt, mất biên nhận, 429 và khởi động lại. Một tác động, giữ trạng thái chưa rõ khi thiếu biên nhận.             |
| 03 Quyền và chi phí AI   |  13 | SEC-AI-002, SEC-AI-007, OPS-COST-001, OPS-COST-003, CMP-AI-001, CMP-AI-006, AI-AGENTIC-006, AI-AGENTIC-007, AI-AGENT-002, AI-AGENT-003, AI-AGENT-007, AI-OBS-003, AI-OBS-009 | Thử vượt quyền, vượt ngân sách đồng thời, thu hồi phiên và nguồn không tin cậy. Đo riêng từng workspace, chặn trước tác động và ghi nhận quyết định. |
| 04 Quyền dữ liệu         |   7 | STD-PRIV-004, CMP-RIGHTS-004, CMP-RIGHTS-007, CMP-AUDIT-010, CMP-VN-004, CMP-VN-006, CMP-VN-007                                                                              | Kiểm xuất, xóa, rút quyền qua mọi kho và runtime. Đối chiếu hồ sơ xử lý, chuyển dữ liệu và diễn tập sự cố với người phụ trách.                       |
| 05 Giao diện và tốc độ   |   4 | STD-A11Y-004, UX-STATE-001, FE-PERF-001, PRF-WEB-005                                                                                                                         | Đủ bốn trạng thái, bàn phím và trình đọc màn hình. Đo p75 mobile với LCP ≤ 2,5 giây, INP ≤ 200 ms, CLS ≤ 0,1.                                        |
| 06 Phục hồi              |   8 | DB-BACKUP-001, DB-BACKUP-002, DB-BACKUP-004, OPS-DR-003, OPS-DR-004, OPS-DR-007, OPS-DR-008, OPS-IR-006                                                                      | Chốt RPO/RTO mỗi kho. Phục hồi DB và tệp độc lập, kiểm quyền tách biệt, mã hóa, lỗi lịch sao lưu, số liệu và thời gian.                              |
| 07 Hạ tầng và tài khoản  |   8 | STD-SEC-007, DB-SEC-003, SEC-INFRA-001, SEC-INFRA-002, SEC-INFRA-003, SEC-SECRET-005, OPS-IAC-006, PRF-WEB-020                                                               | Đối chiếu cấu hình đã che bí mật, quyền tối thiểu, MFA, TLS, cổng mạng, kiểm chuẩn và bảo vệ dữ liệu khi thay hạ tầng.                               |
| 08 Cảnh báo              |   6 | BASE-ERR-011, SEC-LOG-006, OPS-OBS-001, OPS-SLO-004, OPS-SLO-005, OPS-SLO-006                                                                                                | Bơm lỗi trên staging, đo thời gian nhận, kiểm log ngoài máy, tốc độ tiêu hao ngân sách lỗi, người trực và runbook.                                   |
| 09 Phát hành và bàn giao |  11 | WF-ENV-006, WF-ENV-008, WF-ENV-012, OPS-DEPLOY-001, OPS-DEPLOY-002, OPS-DEPLOY-004, PM-HANDOVER-004, PM-HANDOVER-005, PM-HANDOVER-009, PM-PLAN-005, PRF-WEB-009              | Đối chiếu preview, digest, quyền theo đích và lịch sử cấu hình. Thử smoke, quay lui dưới 15 phút, bàn giao và thu hồi quyền.                         |

## 5. Xử lý 77 mục audit còn lại

Sau khi tách bốn mục P0, lọc cột Nhóm trong CSV theo R- và mã nhóm. Với từng dòng, đọc lại mã tại head, ghi ca đối chứng và kết quả. Nếu đã sửa, dẫn PR và kiểm thử. Nếu còn lỗi, tạo ca đỏ và sửa. Nếu chưa tái hiện, ghi điều kiện còn thiếu. Không đóng hàng loạt theo tuổi của ghi chú.

| Đợt                           | Phạm vi                             | Tiêu chí kết thúc                                                                                                                           |
| ----------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Quyền và toàn vẹn · 27        | SEC 5, DATA 10, CFG 4, CODE 8       | Ưu tiên quyền liên workspace, lưu giữ, tác động lặp và cấu hình. Kiểm bằng hai người, hai workspace, hai kết nối PostgreSQL và dữ liệu giả. |
| Khả năng kiểm chứng · 36      | HAR 11, DOC 12, CI 6, DEP 4, TEST 3 | Đối chiếu hook, lệnh CI, gói phụ thuộc và đặc tả trên checkout sạch. Ghi rõ ca bỏ qua, lỗi dự kiến và điều kiện chạy kiểm thử DB.           |
| Trải nghiệm và kiến trúc · 14 | A11Y 6, XFEAT 4, ARCH 2, PERF 2     | Kiểm bàn phím, thông báo lỗi và quyền xuyên luồng. Đo số truy vấn, tải và độ trễ trước và sau trên cùng bộ dữ liệu.                         |

## 6. Điều kiện chuyển mốc

**A01–A08 theo D-202.** Chuẩn bị mẫu một chủ, một workspace, một kênh. Xác nhận khả năng nhận, tải bù, duyệt, gửi và đối soát riêng từng quyền. Trước dùng thật cần người vận hành, tài khoản và người nhận thử được cấp phép, giới hạn chi phí, quyền dữ liệu, kết quả phục hồi và kiểm thiết bị. Dùng dữ liệu giả khi còn thiếu. Không tự cấp quyền theo PM-PLAN-005.

- Ngày thử 1–2 đo thao tác tay, đối chiếu lịch sử và quyền. Ngày 3–4 nhận tin, soạn, duyệt và đối soát. Ngày 5 kiểm Windows và tiếp quản. Ngày 6 mở Hôm nay, bàn giao đúng việc, quyền và bằng chứng, so với bản phục hồi. Ngày 7 chấm độc lập P01–P10.
- Bộ 50 câu gồm 15 tình trạng, 10 lý do, 10 phiên bản, 5 bàn giao, 10 thiếu hoặc mâu thuẫn. Cần ít nhất 45/50 đúng có nguồn, nhận ra 10/10 trường hợp thiếu hoặc mâu thuẫn. Không gửi nhầm, gửi trùng, xác nhận sai hoặc lộ dữ liệu. Có sự cố thì dừng luồng liên quan, giữ biên nhận, đối soát và thử lại sau sửa.
- **Sau A08** mới mở B01–05 cho danh mục nguồn và thu hồi quyền, B06–10 cho giao ca và nhập CSV không cộng đôi. B11 cần B05 và quyền đọc sàn. B12–15 cần dữ liệu đơn và bản kê khớp kỳ để giải thích chênh lệch. C01–03 chỉ tối ưu sau B15, so chi phí và số lần sửa tay với phương án tắt AI. Giữ đề án đa kênh riêng cho đến lúc đạt điều kiện tương ứng.

**G7 trên đúng ứng viên.** Rà lại diff 13 nhóm, xử lý nợ review, đối chiếu blueprint sau khi ghép, chạy lại kiểm tra nghiêm ngặt và cổng CI. Khi FB-012 đã được giải quyết hợp lệ, chạy loop verify --all và release-check --json. Mỗi FAIL cần có việc và bằng chứng tương ứng. Chỉ trình ký khi không còn NO-GO hay BLOCKER, có digest ứng viên, bằng chứng quay lui và quyết định vận hành. Cấu hình hiện tại yêu cầu người ký. Kế hoạch này không cấp quyền triển khai hay gửi tin.

## 7. Cách kiểm lại mốc

Chạy tại checkout đúng SHA. Các lệnh strict hiện trả 1 vì các mục đã nêu. Không dùng kết quả ở nhánh đang soạn thay cho main.

```bash
git rev-parse HEAD
git diff --shortstat 3efe8010..c20496eb
gh run view 52445519821 --json headSha,conclusion,jobs
python3 .xtemplates/scripts/xt.py doctor --json
python3 .xtemplates/scripts/xt.py audit plan
python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md --strict
python3 .xtemplates/scripts/xt.py blueprint-status BLUEPRINT.md --strict --json
gitleaks git --redact --no-banner .
```
