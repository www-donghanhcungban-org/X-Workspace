---
status: approved
approved_by: phiên chính (D-071)
approved_at: 2026-12-05
feature: F-007
requirements: [R-008]
---

# SPEC F-007 — Lưu trữ nền danh mục cửa hàng và phạm vi

Trạng thái: Approved for implementation

Lát lưu trữ chuẩn bị cho RET-01 sau MVP. Không có route, giao diện hay quyền truy cập dữ liệu bán hàng; `retail.stores` vẫn chưa được bật. Quyền đọc/ghi thực tế phải được bổ sung và kiểm riêng trước khi coi RET-01 hoàn thành. D-071 chọn phân quyền tường minh theo vùng/cửa hàng và mặc định không có phạm vi.

Mã lưu trong DB gồm 1–64 ký tự ASCII chữ thường, chữ số hoặc dấu gạch; ký tự đầu là chữ hoặc số. Tên dài 1–120 ký tự và phải có ít nhất một ký tự không phải khoảng trắng. Dịch vụ sau chịu trách nhiệm chuẩn hoá đầu vào và giải thích lỗi; DB chỉ bảo vệ định dạng lưu trữ.

## 2. Tiêu chí chấp nhận

### AC-01 — Danh mục riêng theo workspace

- Given hai workspace tồn tại
- When tạo vùng, cửa hàng và kênh với cùng mã trong mỗi workspace
- Then mỗi danh mục được lưu độc lập và không thể có hai bản ghi cùng loại, mã và workspace.

### AC-02 — Trường sai (ca lỗi)

- Given mã không theo định dạng, tên rỗng hoặc dài quá giới hạn
- When ghi vùng, cửa hàng hoặc kênh
- Then cơ sở dữ liệu từ chối dữ liệu sai.

### AC-03 — Liên kết cùng workspace

- Given vùng, cửa hàng và kênh tồn tại trong một workspace
- When gắn cửa hàng với vùng và kênh
- Then liên kết được lưu một lần và việc gắn lặp không tạo bản sao.

### AC-04 — Liên kết chéo workspace (ca lỗi)

- Given vùng, cửa hàng hoặc kênh thuộc các workspace khác nhau
- When ghi liên kết vùng–cửa hàng hoặc cửa hàng–kênh chéo workspace
- Then cơ sở dữ liệu từ chối liên kết, không thay đổi dữ liệu.

### AC-05 — Gán phạm vi cho thành viên hiện tại

- Given thành viên, vùng và cửa hàng thuộc cùng workspace
- When gán phạm vi vùng hoặc cửa hàng
- Then mỗi phạm vi chỉ tồn tại một lần và khi thành viên bị gỡ các gán của thành viên đó bị xóa.

### AC-06 — Gán chéo workspace (ca lỗi)

- Given người không là thành viên hoặc vùng/cửa hàng thuộc workspace khác
- When ghi gán phạm vi
- Then cơ sở dữ liệu từ chối, không tạo quyền.

### AC-07 — Ngừng hoạt động không xóa

- Given vùng, cửa hàng hoặc kênh đang hoạt động
- When đổi trạng thái thành ngừng hoạt động
- Then bản ghi và liên kết còn nguyên; hành vi quyền truy cập và ngăn liên kết mới thuộc lát dịch vụ sau.

### AC-08 — Migration tiến và lùi

- Given dữ liệu tổng hợp trước migration
- When áp migration, lùi và áp lại
- Then dữ liệu bảng cũ giữ nguyên; danh mục được tạo sau migration mất khi lùi và không được coi là đã khôi phục.

### AC-09 — Kiểm phạm vi cửa hàng ở server

- Given thành viên có phạm vi cửa hàng trực tiếp hoặc phạm vi vùng chứa cửa hàng
- When chạy thao tác đọc nội bộ qua cổng phạm vi
- Then chỉ cửa hàng được gán mới truy cập được; owner/admin truy cập mọi cửa hàng trong workspace của mình.

### AC-10 — Từ chối ngoài phạm vi (ca lỗi)

- Given người ngoài, thành viên không có gán hoặc ID cửa hàng thuộc workspace khác
- When chạy thao tác qua cổng phạm vi
- Then bị từ chối và hàm thao tác không được gọi; member không được dùng cổng quản lý.

### AC-11 — Thu hồi và chuyển vùng

- Given phạm vi đã được gán và sau đó bị thu hồi, thành viên bị gỡ hoặc cửa hàng chuyển vùng
- When chạy thao tác mới qua cổng phạm vi
- Then kết quả dựa trên trạng thái hiện tại; kiểm và trả bản ghi được phép hoặc thao tác quản lý DB cùng giao dịch có khóa workspace, không trao quyền cũ.

Mọi thay đổi gán phạm vi, thành viên và vùng của cửa hàng phải dùng cùng khóa workspace; cổng này chưa tự bảo vệ các thao tác ghi ngoài hợp đồng đó.

### AC-12 — Quyền quản lý phạm vi

- Given owner hoặc admin đang là thành viên workspace
- When yêu cầu gán hoặc thu hồi phạm vi vùng hay cửa hàng cho một thành viên
- Then thay đổi được kiểm và thực hiện tại server trong giao dịch có khóa workspace.

Thao tác gán, thay đổi thành viên và thay đổi trạng thái hoạt động của vùng/cửa hàng phải dùng cùng khóa workspace để không cấp mới cho tài nguyên đã ngừng hoạt động.

### AC-13 — Gán không hợp lệ (ca lỗi)

- Given người yêu cầu là member/người ngoài, thành viên đích không tồn tại hoặc tài nguyên ở workspace khác
- When yêu cầu thay đổi phạm vi
- Then từ chối, không thay đổi gán và không tiết lộ tài nguyên workspace khác.

### AC-14 — Lặp thay đổi phạm vi

- Given trạng thái gán hiện tại
- When lặp yêu cầu gán đã có hoặc thu hồi gán không có
- Then trạng thái không đổi và không sinh audit mới.

### AC-15 — Audit và rollback

- Given yêu cầu hợp lệ làm thay đổi gán
- When ghi thay đổi
- Then ghi audit cùng giao dịch với SHA-256 định danh người nhận và ID tài nguyên (D-096), không ghi tên hay nội dung nhạy cảm; lỗi audit hoặc lỗi giữa chừng làm rollback cả thay đổi.

### AC-16 — Gỡ thành viên đồng thời

- Given thành viên đang có gán phạm vi
- When gỡ thành viên cạnh tranh với thay đổi gán
- Then cả hai dùng cùng khóa workspace; sau khi gỡ không còn gán mồ côi và không thể cấp lại cho người không là thành viên.

## 3. Ca biên

| Nhóm | Ca | Hành vi | AC |
| --- | --- | --- | --- |
| Rỗng/null | mã hoặc tên rỗng | từ chối | AC-02 |
| Cực đại/độ dài | mã/tên quá dài | từ chối | AC-02 |
| Trùng lặp/idempotency | mã hoặc liên kết trùng | từ chối trùng; ứng dụng xử lý retry ở lát sau | AC-01, AC-03 |
| Song song | hai ghi cùng khóa | ràng buộc duy nhất bảo vệ ở DB | AC-01, AC-05 |
| Mất mạng giữa chừng | lát này không gọi mạng ngoài | không áp dụng — dịch vụ sau phải kiểm gián đoạn kết nối | — |
| Thời gian/múi giờ | dấu thời gian | timestamp UTC có múi giờ | AC-07 |
| Quyền | người hoặc tài nguyên khác workspace | từ chối gán ở DB | AC-04, AC-06 |
| Tiền/đơn vị | không lưu tiền | không áp dụng — dữ liệu bán hàng thuộc RET-02 | AC-01 |

## 10. Câu hỏi mở

- [x] Phạm vi thành viên mặc định và cách cấp quyền — Đã quyết: D-071.
- [x] Dấu vết audit không phụ thuộc độ dài định danh người nhận — Đã quyết: D-096.

Các chính sách route, đổi vùng và xử lý tác động đang chạy chưa thuộc phạm vi lát lưu trữ này.

## 12. Truy vết

AC-01..08: `tests/retail/storage.test.ts`; AC-09..11: `tests/retail/scope.test.ts` và `tests/retail/scope.pg.test.ts`; AC-12..16: `tests/retail/grants.test.ts` và `tests/retail/grants.pg.test.ts`. Dịch vụ chỉ dùng nội bộ, chưa có route hoặc UI và không bật module bán lẻ; nhánh đọc chỉ nhận bản ghi đã lọc. Các thao tác ghi phải chọn quyền quản lý và không thực hiện tác động mạng trong giao dịch.
