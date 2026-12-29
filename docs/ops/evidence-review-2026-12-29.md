# Đối chiếu bằng chứng T-687 ngày 29/12/2026

Tại `c20496eb`, lệnh `python3 .xtemplates/scripts/xt.py audit plan --json` liệt kê 61 mục có tệp thay đổi. Bảng dưới phân loại từng mục theo tệp nguồn. Phiên chính rà mã và kiểm tự động. Chưa có xác nhận độc lập. Giữ nguyên trạng thái blueprint cho đến khi có thay đổi kèm bằng chứng.

## Môi trường

Trong vòng một phiên, `python3 .xtemplates/scripts/xt.py doctor --json` trả `ok: true` trên CPython 3.15.2 trong container Linux, còn cảnh báo `orchestration` và `blueprint-drift`. Container chạy bằng UID/GID người dùng, không có mạng, bỏ toàn bộ capabilities và bật no-new-privileges. Chỉ worktree được ghi, thư mục Git chung và hai runtime được gắn chỉ đọc. Không gắn socket Docker. Kết quả chỉ áp dụng cho lệnh chạy trong container. Máy chủ ngoài container vẫn thiếu cách ly khi vòng một phiên hoạt động.

FB-012 và T-661 vẫn mở. Không chạy lại lệnh bị chặn hay cổng tổng hợp chứa lệnh đó. T-686 vẫn cần người phục hồi độc lập.

## Cần ưu tiên sửa

- `src/db/schema.ts` lưu doanh thu ở `revenue_vnd` kiểu bigint. `src/retail/csv.ts` nhận số nguyên. Biểu thức trong `tests/config/baseline-floor.test.ts` bỏ sót tên cột này. Cần kiểm đơn vị VND, biên số an toàn, tổng nhiều dòng, quy tắc làm tròn và tách riêng việc xác nhận thanh toán.
- `tests/security/web-security.test.ts` đã cho phép nhập CSV và xuất dữ liệu chính chủ. Kiểm cỡ tệp và không ghi tệp xuống đĩa chưa chứng minh quyền được kiểm trước đọc. T-697 kiểm thời điểm gọi arrayBuffer. CSV là văn bản, cần đối chiếu tên tệp, mã hóa, cấu trúc và nội dung riêng.
- Lighthouse hiện chỉ chạy URL đăng nhập. Đo đủ ba URL cần thêm dữ liệu mẫu được phép và phiên thử nghiệm.

## Bảng tra cứu

| Mục            | Tệp đã đổi                                                                           | Kết quả rà và giới hạn                                                         |
| -------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| BASE-DATA-005  | `tests/config/baseline-floor.test.ts`                                                | Lệch căn cứ miễn vì có doanh thu VND. Cần kiểm lại kiểu và phép tính.          |
| STD-A11Y-005   | `PROJECT.md`, `tests/config/baseline-floor.test.ts`                                  | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| STD-API-005    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| STD-API-006    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| ARC-STYLE-006  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| ARC-INT-001    | `tests/config/api-contract.test.ts`                                                  | Phân biệt POST webhook với Server Action. Kiểm cả tác động lặp tại worker.     |
| UX-CONTENT-006 | `tests/config/baseline-floor.test.ts`                                                | Có doanh thu. Xét riêng điều kiện tồn tại màn thanh toán.                      |
| UX-VIZ-002     | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| UX-STATE-008   | `e2e/connections.spec.ts`, `e2e/rights.spec.ts`                                      | Cần kiểm cả nội dung xác nhận và Esc qua E2E.                                  |
| FE-PERF-002    | `.github/workflows/lighthouse.yml`, `lighthouserc.json`                              | Mới có /login, chưa đủ bằng chứng cho ba URL.                                  |
| BE-API-008     | `docs/API-CONTRACT.md`, `tests/config/api-contract.test.ts`                          | Phân biệt POST webhook với Server Action. Kiểm cả tác động lặp tại worker.     |
| BE-CACHE-002   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-CACHE-005   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-CACHE-007   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-FILE-001    | `tests/security/web-security.test.ts`                                                | Lệch căn cứ miễn vì có nhập CSV. Kiểm F-009 và quyền từng thao tác.            |
| BE-FILE-005    | `tests/security/web-security.test.ts`                                                | Lệch căn cứ miễn vì có nhập CSV. Kiểm F-009 và quyền từng thao tác.            |
| BE-RT-001      | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-RT-002      | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-RT-003      | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| BE-RT-004      | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| DB-MODEL-002   | `tests/config/baseline-floor.test.ts`                                                | Lệch căn cứ miễn vì có doanh thu VND. Cần kiểm lại kiểu và phép tính.          |
| DB-SEARCH-002  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| DB-SEC-002     | `AGENTS.md`                                                                          | Kiểm cách ly ứng dụng riêng với quyền DB và cấu hình triển khai.               |
| DB-SEC-004     | `docs/RUNBOOK.md`                                                                    | Kiểm cách ly ứng dụng riêng với quyền DB và cấu hình triển khai.               |
| DB-SEC-007     | `tests/security/authz-isolation.test.ts`, `tests/security/web-security.test.ts`      | Kiểm cách ly ứng dụng riêng với quyền DB và cấu hình triển khai.               |
| WF-REL-003     | `.github/workflows/release.yml`                                                      | Tệp quy trình chưa chứng minh quyền tag, rollback hoặc smoke trên đích.        |
| WF-REL-004     | `AGENTS.md`, `docs/RUNBOOK.md`                                                       | Tệp quy trình chưa chứng minh quyền tag, rollback hoặc smoke trên đích.        |
| WF-REL-007     | `docs/RUNBOOK.md`                                                                    | Tệp quy trình chưa chứng minh quyền tag, rollback hoặc smoke trên đích.        |
| LOOP-OPT-001   | `tests/config/process-tooling.test.ts`                                               | So với các đợt tối ưu đã thực hiện, nhất là T-676.                             |
| LOOP-OPT-002   | `tests/config/process-tooling.test.ts`                                               | So với các đợt tối ưu đã thực hiện, nhất là T-676.                             |
| LOOP-OPT-003   | `tests/config/process-tooling.test.ts`                                               | So với các đợt tối ưu đã thực hiện, nhất là T-676.                             |
| LOOP-OPT-005   | `tests/config/process-tooling.test.ts`                                               | So với các đợt tối ưu đã thực hiện, nhất là T-676.                             |
| QA-PERF-002    | `AGENTS.md`                                                                          | Cần số đo môi trường và lịch chạy, không suy từ cấu hình.                      |
| QA-PERF-006    | `AGENTS.md`                                                                          | Cần số đo môi trường và lịch chạy, không suy từ cấu hình.                      |
| QA-PERF-008    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| QA-DATA-007    | `tests/config/test-strategy.test.ts`                                                 | Kiểm nguồn dữ liệu thực sự của bộ thử.                                         |
| QA-DATA-008    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| QA-UNIT-004    | `tests/config/baseline-floor.test.ts`                                                | Lệch căn cứ miễn vì có doanh thu VND. Cần kiểm lại kiểu và phép tính.          |
| OPS-IAC-001    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| OPS-IAC-003    | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| OPS-OBS-008    | `package.json`, `tests/log/security-events.test.ts`                                  | Đối chiếu cả runtime ngoài ứng dụng trước khi giữ miễn.                        |
| CMP-RIGHTS-003 | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| CMP-INTL-002   | `PROJECT.md`, `docs/compliance/data-inventory.csv`, `tests/config/repo-docs.test.ts` | Cần chủ dữ liệu xác nhận địa bàn và luồng chuyển hiện tại.                     |
| CMP-INTL-005   | `docs/privacy/transfers.md`, `tests/config/repo-docs.test.ts`                        | Cần chủ dữ liệu xác nhận địa bàn và luồng chuyển hiện tại.                     |
| CMP-INTL-006   | `tests/config/repo-docs.test.ts`                                                     | Cần chủ dữ liệu xác nhận địa bàn và luồng chuyển hiện tại.                     |
| CMP-INTL-007   | `PROJECT.md`, `tests/config/repo-docs.test.ts`                                       | Cần chủ dữ liệu xác nhận địa bàn và luồng chuyển hiện tại.                     |
| PM-METRIC-003  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| PM-METRIC-004  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| PM-METRIC-005  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| PM-METRIC-006  | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| XC-I18N-001    | `package.json`                                                                       | Đối chiếu cả runtime ngoài ứng dụng trước khi giữ miễn.                        |
| XC-OSS-004     | `SECURITY.md`                                                                        | Đối chiếu cấu hình kho và nội dung bản phát hành thực tế.                      |
| XC-OSS-007     | `package.json`                                                                       | Đối chiếu cấu hình kho và nội dung bản phát hành thực tế.                      |
| XC-GREEN-002   | `lighthouserc.json`                                                                  | Cần số đo môi trường và lịch chạy, không suy từ cấu hình.                      |
| XC-GREEN-007   | `src/retention/account.ts`                                                           | Đối chiếu lịch xóa trên mọi kho, gồm bản sao lưu và artefact.                  |
| XC-UNITS-005   | `tests/config/baseline-floor.test.ts`                                                | Lệch căn cứ miễn vì có doanh thu VND. Cần kiểm lại kiểu và phép tính.          |
| XC-UNITS-006   | `tests/config/baseline-floor.test.ts`                                                | Lệch căn cứ miễn vì có doanh thu VND. Cần kiểm lại kiểu và phép tính.          |
| AI-PROTO-001   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| AI-PROTO-002   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| AI-PROTO-003   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |
| AI-PROTO-004   | `tests/config/baseline-floor.test.ts`                                                | Có kiểm tĩnh trong baseline-floor. Xác nhận lại phạm vi ngoài mã trước khi ký. |

## Kiểm thử bổ trợ

158 ca đạt trong 8 tệp ở worktree có bản cập nhật tài liệu chưa nhập. Chạy bằng Bash trong container với Node 24.21.0.

```bash
npx vitest run --maxWorkers=2 tests/config/{baseline-floor,api-contract,process-tooling,repo-docs,test-strategy}.test.ts tests/security/{web-security,authz-isolation}.test.ts tests/log/security-events.test.ts
```

Kết quả này không đóng các miễn trừ sai phạm vi.

## Companion trên Linux

Ngày 29/12, AUD-CODE-064 không tái hiện trong 20/20 lượt (11 phút) trên Linux với Chrome for Testing 161.0.8219.4 headless, Node 24.21.0 và mã ứng dụng ở `2b185ae7` có cây Git trùng `c76a8a7e`. Đã kiểm tra CRC của 20 tệp trace ZIP cục bộ. Lượt đầu thiếu đường dẫn Chromium mặc định và dừng trước khi thử hành vi. Lượt đo dùng `PW_CHROMIUM_PATH` trỏ đến chrome-headless-shell bản 1260 đã cài.

```bash
npm run build
npx playwright test e2e/companion.spec.ts --project desktop -g 'cửa sổ đang chờ đăng nhập rơi' --workers=1 --repeat-each=20 --trace on
```

Ca này quan sát hai yêu cầu liên tiếp của cùng cửa sổ trước khi điều hướng sang trang lỗi. Chưa xác định nguyên nhân lần lỗi cũ. Cần kiểm riêng thứ tự cửa sổ và quyền pipe trên Windows cho AUD-CODE-087 và AUD-CODE-049.
