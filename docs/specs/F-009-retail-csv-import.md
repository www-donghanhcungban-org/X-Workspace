---
status: approved
approved_by: phiên chính (D-138)
approved_at: 2026-12-14
feature: F-009
requirements: [R-008]
---

# SPEC F-009 — Nhập CSV doanh số và tồn kho theo cửa hàng (RET-02)

Trạng thái: Approved for implementation

Cho phép chủ workspace/quản trị nhập tệp CSV doanh số và tồn kho theo ngày, theo cửa hàng đã có trong danh mục (F-007). Nguồn dữ liệu chung cho các báo cáo sau (RET-10…); chưa có báo cáo trong lát này. Module `retail.stores` phải đang bật.

## 1. Định dạng tệp

Doanh thu chỉ có một đơn vị là đồng Việt Nam (VND, 0 chữ số lẻ). Bộ đọc CSV chuyển chuỗi số nguyên trực tiếp sang `bigint`. Drizzle đọc và ghi `bigint`, cột `currency` luôn là VND kể cả khi ghi đè. API chỉ trả kết quả nhập, không đưa tiền vào JSON. Không nhân, chia hoặc phân bổ tiền ở đây. Từ chối mọi phần lẻ thay vì làm tròn, kể cả khi giá trị sau làm tròn có thể nằm trong giới hạn. Số lượng và tồn kho là số nguyên có giới hạn riêng.

- Tên bắt đầu bằng chữ hoặc số, tiếp theo có thể có chữ, dấu kết hợp, số, khoảng trắng, dấu gạch ngang, gạch dưới và ngoặc tròn. Chỉ một đuôi `.csv` không phân biệt hoa thường, không cách ngay trước dấu chấm. Không dựa vào MIME. CSV không có chữ ký nhị phân cố định nên máy chủ kiểm UTF-8, tiêu đề và cấu trúc từng dòng.

- UTF-8 (chấp nhận BOM), phân cách dấu phẩy, ngoặc kép theo RFC 4180, dòng đầu là tiêu đề, kết thúc dòng `\n` hoặc `\r\n`. Tối đa 5 MB và 20.000 dòng dữ liệu; tệp rỗng hoặc chỉ có tiêu đề bị từ chối.
- Loại `sales`: cột `store_code,date,sku,quantity,revenue`. Loại `stock`: cột `store_code,date,sku,on_hand`. Tiêu đề phải đúng tên và đủ cột (thứ tự tuỳ ý, không cột thừa, không trùng); khác đi thì từ chối cả tệp kèm lý do.
- `store_code`: mã cửa hàng (F-007), phải có và đang hoạt động trong workspace. `date`: `YYYY-MM-DD` là ngày hợp lệ, không quá 1 ngày sau ngày UTC hiện tại và không trước 2000-01-01. `sku`: 1–64 ký tự sau khi cắt khoảng trắng hai đầu, không ký tự điều khiển. `quantity`: số nguyên từ −1.000.000 đến 1.000.000 (âm = hàng trả). `revenue`: số nguyên đồng từ −100.000.000.000 đến 100.000.000.000, không dấu thập phân hay phân cách hàng nghìn. `on_hand`: số nguyên từ 0 đến 10.000.000.
- Ô bắt đầu bằng `=`, `+`, `-` (trừ số hợp lệ ở cột số), `@` trong cột chữ (`sku`) bị từ chối để dữ liệu không thành công thức khi người khác mở lại tệp xuất.

## 2. Tiêu chí chấp nhận

### AC-01 — Nhập hợp lệ

- Given tệp đúng định dạng, cửa hàng có trong workspace
- When owner/admin nhập
- Then mọi dòng được lưu trong một giao dịch; kết quả báo loại, số dòng, mã lô; ghi `audit_events` (loại, số dòng, băm tệp; không ghi nội dung).

### AC-02 — Lũy đẳng theo băm tệp

- Given đã nhập một tệp (SHA-256 của byte gốc, cùng loại, cùng workspace)
- When nhập lại đúng tệp đó, kể cả hai yêu cầu đồng thời
- Then không đổi dữ liệu, không tạo lô thứ hai; kết quả báo "đã nhập trước đó" kèm lô cũ.

### AC-03 — Sai thì từ chối cả tệp, báo theo dòng (ca lỗi)

- Given tệp có dòng sai (cửa hàng lạ/ngừng hoạt động, ngày/số sai, khoá trùng trong tệp, ô nguy hiểm)
- When nhập
- Then không dòng nào được lưu và không ghi băm tệp; kết quả liệt kê tối đa 100 lỗi gồm số dòng (tính cả tiêu đề), cột và lý do, kèm tổng số dòng lỗi.

### AC-04 — Ghi đè theo khoá

- Given đã có dữ liệu cho (cửa hàng, ngày, sku)
- When nhập tệp khác (băm khác) có cùng khoá
- Then giá trị được thay bằng giá trị mới và gắn lô mới; khoá khác giữ nguyên.

### AC-05 — Quyền và tenant (ca lỗi)

- Given thành viên thường, người ngoài workspace, hoặc mã cửa hàng của workspace khác
- When nhập
- Then thành viên thường/người ngoài bị từ chối trước khi đọc tệp; mã cửa hàng workspace khác coi như không tồn tại (lỗi dòng), không lộ cửa hàng đó có thật.

### AC-06 — Module tắt (ca lỗi)

- Given `retail.stores` đang tắt
- When nhập
- Then bị từ chối (`FeatureDisabledError`), không lưu gì.

### AC-07 — Giới hạn (ca lỗi)

- Given tệp quá 5 MB, quá 20.000 dòng, thiếu cột, thừa cột hoặc không phải UTF-8 hợp lệ
- When nhập
- Then từ chối cả tệp với lý do rõ; không lưu gì.

### AC-08 — Migration tiến và lùi

- Given dữ liệu có trước migration
- When áp, lùi, áp lại
- Then bảng cũ giữ nguyên; bảng mới mất khi lùi.

## 3. Lưu trữ

`retail_import_batches` (workspace, loại, `file_sha256`, kích thước, số dòng, người nhập, lúc nhập; duy nhất theo workspace+loại+băm), `retail_sales_daily` (khoá chính workspace+cửa hàng+ngày+sku; `quantity` integer, `revenue_vnd` bigint đồng, `currency` char(3) mặc định VND và chỉ chấp nhận VND), `retail_stock_daily` (cùng khoá; `on_hand` integer). Khoá ngoại ghép (workspace, cửa hàng/lô) nên không ghi chéo workspace; xoá cửa hàng, lô hoặc workspace thì dữ liệu gắn với nó xoá theo (cascade; không có `restrict` vì xoá workspace phải dọn được mà thứ tự xoá giữa các bảng con không cố định). Hiện không có đường xoá cửa hàng hay lô qua giao diện: cửa hàng chỉ ngừng hoạt động (F-007 AC-07).

## 3. Ca biên

| Nhóm                  | Ca                                            | Hành vi                                                                          | AC           |
| --------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- | ------------ |
| Rỗng/null             | tệp rỗng, chỉ tiêu đề, ô rỗng                 | từ chối cả tệp / lỗi dòng                                                        | AC-03, AC-07 |
| Cực đại/độ dài        | 5 MB, 20.000 dòng, sku 65 ký tự, số vượt biên | từ chối kèm lý do                                                                | AC-03, AC-07 |
| Trùng lặp/idempotency | nhập lại cùng tệp; hai khoá trùng trong tệp   | lũy đẳng theo băm; trùng khoá trong tệp là lỗi dòng                              | AC-02, AC-03 |
| Song song             | hai yêu cầu nhập cùng tệp cùng lúc            | ràng buộc duy nhất theo băm; chỉ một lô                                          | AC-02        |
| Mất mạng giữa chừng   | không gọi mạng ngoài                          | không áp dụng — nhập chạy trong một giao dịch DB, lỗi giữa chừng hoàn tác cả tệp | AC-01        |
| Thời gian/múi giờ     | ngày không có giờ; ngày tương lai             | `date` là ngày lịch (không múi giờ); quá 1 ngày sau ngày UTC hiện tại bị từ chối | AC-03        |
| Quyền                 | member, người ngoài, cửa hàng workspace khác  | từ chối trước khi đọc tệp; cửa hàng lạ là lỗi dòng không lộ sự tồn tại           | AC-05        |
| Tiền/đơn vị           | doanh thu                                     | số nguyên đồng (bigint), không số thực                                           | AC-01, AC-03 |

## 10. Câu hỏi mở

- [x] Lỗi một dòng thì nhập một phần hay từ chối cả tệp — Đã quyết: D-138.

Giao diện nhập (D-140): trang `/app/[workspaceId]/retail/import` (Server Action `importRetailCsvAction`, nhận tệp qua `FormData`; trần thân action nâng lên 6 MB, dịch vụ vẫn giữ giới hạn 5 MB trên byte thật). Chỉ owner/admin thấy mục điều hướng và form, và chỉ khi module `retail.stores` bật; module tắt thì trang chỉ dẫn tới mục Module. Kết quả `imported`/`duplicate`/`rejected` hiện thành lời nhắn; `rejected` kèm bảng dòng–cột–lỗi (tối đa 100 dòng đầu, có tổng số lỗi). Mẫu CSV hiện thẳng trong trang để chép (không có đường tải xuống nào được thêm). Ô chọn tệp là đường tải lên duy nhất của ứng dụng, được miễn hẹp ở `tests/security/web-security.test.ts` với điều kiện khoá bằng test riêng (D-141).

Chưa thuộc lát này: báo cáo, nhập tự động theo lịch, kết nối KiotViet/Haravan (RET-03/04).

## 12. Truy vết

AC-01..07: `tests/retail/csv-import.test.ts` (bộ phân tích: `tests/retail/csv-parse.test.ts`); AC-08: `tests/retail/import-storage.test.ts`. Giao diện: `tests/security/attack/bola-server-action.test.ts` (quyền, module tắt, hình dạng form, từ chối cả tệp, lũy đẳng) và `tests/retail/csv-template.test.ts` (tệp mẫu).

## Thay đổi

| Ngày       | Thay đổi                                  |
| ---------- | ----------------------------------------- |
| 2026-12-14 | Tạo spec (D-138).                         |
| 2026-12-14 | Giao diện nhập và mẫu CSV (D-140, D-141). |

### Gửi lại khi mất phản hồi (D-256)

Giữ loại dữ liệu đã chọn và yêu cầu chọn lại cùng tệp. Không lưu tệp trên thiết bị để gửi tự động. Nếu lô đã nhập, F-009/AC-02 trả kết quả trùng. Kiểm bằng ca FE-FORM-007 trong `e2e/retail-import.spec.ts`.

D-267. Khi biểu mẫu yêu cầu riêng biên nhận, máy chủ vẫn kiểm tra quyền và tệp như thường lệ. Kết quả nhập hoặc báo trùng không kèm cây trang. Kiểm bằng `npm run e2e -- e2e/retail-import.spec.ts -g "mất phản hồi sau khi nhập"` với PostgreSQL thử, khi trình duyệt nhận 0%, 50% và 90% phản hồi.
