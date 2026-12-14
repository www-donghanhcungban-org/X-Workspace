---
status: approved
approved_by: phiên chính (D-062)
approved_at: 2026-12-04
feature: F-006
requirements: [R-007]
---

# SPEC F-006 — Nền module theo workspace

Trạng thái: Approved for implementation

Phạm vi hiện tại: registry thuần, bảng lưu cờ, bộ đánh giá và dịch vụ đọc trạng thái có kiểm thành viên; chưa có quyền quản lý, giao diện hay bất kỳ hành vi bật/tắt thực tế nào. Các phần đó phải được bổ sung vào đặc tả cùng test ở các lát tiếp theo. Không coi các lát nền là hoàn thành MOD-00.

## 2. Tiêu chí chấp nhận

### AC-01 — Định danh ổn định

- Given registry đã khai báo
- When hệ thống nạp registry
- Then mọi định danh có dạng chữ thường, số và dấu gạch, gồm hai phần phân cách bằng dấu chấm.

### AC-02 — Module hiện có

- Given registry cho các chức năng hiện có
- When đọc định nghĩa
- Then các module lõi được khai báo đã triển khai và mặc định bật; không thay đổi quyền hoặc hành vi ứng dụng.

### AC-03 — Module tương lai mặc định tắt

- Given định nghĩa module chưa triển khai
- When kiểm registry
- Then module đó chỉ hợp lệ khi mặc định tắt.

### AC-04 — Trùng định danh (ca lỗi)

- Given hai định nghĩa cùng ID
- When kiểm registry
- Then từ chối registry.

### AC-05 — Phụ thuộc không tồn tại (ca lỗi)

- Given module tham chiếu ID không có trong registry
- When kiểm registry
- Then từ chối registry.

### AC-06 — Chu trình phụ thuộc (ca lỗi)

- Given một hoặc nhiều module phụ thuộc vòng
- When kiểm registry
- Then từ chối registry, kể cả khi vòng chỉ có một module.

### AC-07 — Cờ riêng theo workspace

- Given hai workspace có cùng định danh module
- When lưu trạng thái cho từng workspace
- Then hai trạng thái độc lập và một workspace không có hai dòng cùng khóa.

### AC-08 — Dọn cờ khi xoá workspace

- Given workspace có dòng cờ module
- When workspace được xoá qua quy trình được phép
- Then cờ của workspace đó bị xoá và cờ workspace khác còn nguyên.

### AC-09 — Dữ liệu cờ sai dạng (ca lỗi)

- Given khoá rỗng, cấu hình không phải object hoặc người cập nhật rỗng
- When ghi trực tiếp vào bảng
- Then cơ sở dữ liệu từ chối dòng sai.

### AC-10 — Migration thuận và lùi

- Given dữ liệu tổng hợp ở schema trước migration
- When áp migration, lùi rồi áp lại
- Then dữ liệu bảng cũ giữ nguyên; các cờ đã tạo sau migration bị mất khi lùi như mô tả trong migration down.

### AC-11 — Mặc định hệ thống

- Given cấu hình khả dụng chưa được đặt
- When tính tập module khả dụng
- Then chỉ module đã triển khai được đưa vào tập mặc định.

### AC-12 — Cấu hình sai (ca lỗi)

- Given cấu hình danh sách rỗng, có phần tử rỗng hoặc ID không biết
- When phân tích cấu hình
- Then từ chối thay vì âm thầm bật hoặc bỏ qua module.

### AC-13 — Hai lớp kiểm độc lập

- Given module được triển khai
- When tính trạng thái từ cấu hình hệ thống và cờ workspace
- Then module chỉ có hiệu lực khi cả hai lớp cho phép; thiếu dòng workspace dùng mặc định registry.

### AC-14 — Module chưa triển khai (ca lỗi)

- Given module chưa triển khai, kể cả khi cấu hình hệ thống là all và workspace bật
- When tính trạng thái
- Then module vẫn không có hiệu lực.

### AC-15 — Kiểm phụ thuộc

- Given module phụ thuộc vào module khác
- When tính trạng thái
- Then module chỉ có hiệu lực nếu mọi phụ thuộc có hiệu lực trong cùng workspace.

### AC-16 — Module không biết (ca lỗi)

- Given một ID không có trong registry
- When yêu cầu tính trạng thái
- Then từ chối thay vì coi module đang bật.

### AC-17 — Thành viên xem trạng thái

- Given người dùng là thành viên workspace
- When yêu cầu dịch vụ đọc trạng thái module của workspace đó
- Then nhận danh mục và trạng thái hiệu lực theo hai lớp cờ, không nhận cấu hình lưu trong bảng.

### AC-18 — Người ngoài (ca lỗi)

- Given người dùng không thuộc workspace
- When gọi trực tiếp dịch vụ đọc trạng thái
- Then từ chối và không tiết lộ trạng thái hay cấu hình của workspace.

### AC-19 — Cô lập workspace

- Given hai workspace có trạng thái cờ khác nhau
- When thành viên đọc workspace của mình
- Then kết quả chỉ phụ thuộc các cờ của workspace đó.

### AC-20 — Cờ dữ liệu không biết (ca lỗi)

- Given bảng chứa khóa không có trong registry
- When dịch vụ đọc trạng thái
- Then từ chối kết quả thay vì âm thầm cho phép module.

## 3. Ca biên

| Nhóm                  | Ca                                     | Hành vi                          | AC    |
| --------------------- | -------------------------------------- | -------------------------------- | ----- |
| Rỗng/null             | ID rỗng                                | Từ chối                          | AC-01 |
| Cực đại/độ dài        | ID dài bất thường                      | Từ chối                          | AC-01 |
| Trùng lặp/idempotency | ID trùng                               | Từ chối                          | AC-04 |
| Song song             | registry bất biến trong mã             | Không có ghi chung               | AC-02 |
| Mất mạng giữa chừng   | không gọi mạng                         | không áp dụng — hàm thuần        | AC-02 |
| Thời gian/múi giờ     | không dùng thời gian                   | không áp dụng — hàm thuần        | AC-02 |
| Quyền                 | không có điểm truy cập hay thay đổi cờ | không áp dụng — chưa có thao tác | AC-02 |
| Tiền/đơn vị           | không xử lý tiền                       | không áp dụng — không có tiền    | AC-02 |

## 10. Câu hỏi mở

Không có.

## 12. Truy vết

AC-01..06: `tests/modules/registry.test.ts`; AC-07..10: `tests/modules/storage.test.ts`; AC-11..16: `tests/modules/availability.test.ts`; AC-17..20: `tests/modules/state-reader.test.ts`. Các yêu cầu ghi cờ, audit, cổng route/job, giao diện và tìm kiếm của MOD-00 chưa được đóng bằng lát này.

## Dịch vụ ghi cờ — lát chuẩn bị

- Admin hoặc owner được yêu cầu thay đổi cờ; thành viên thường và người ngoài bị từ chối trước khi kiểm tra mã module. Khóa workspace và kiểm quyền trong cùng giao dịch với thay đổi.
- Không cho bật module chưa triển khai hoặc bị cấu hình hệ thống hay phụ thuộc chặn. Chưa cho tắt module đã triển khai vì các cổng route, job và tìm kiếm chưa được kết nối; ngoại lệ (D-139): module đánh dấu `disableSafe` trong sổ đăng ký, hiện chỉ `retail.stores` (mọi đường vào qua `requireFeature`, dữ liệu đã nhập giữ nguyên khi tắt). Trang `/app/<workspace>/modules` liệt kê module; owner/admin bật/tắt được module `disableSafe`, module lõi hiển thị "luôn bật".
- Ghi audit trong cùng giao dịch khi giá trị thay đổi; lặp yêu cầu cùng giá trị không tạo audit mới. Không ghi cấu hình vào audit, và giữ nguyên cấu hình đã lưu.
- Kiểm: `npx vitest run tests/modules/state-writer.test.ts`. Đây chưa phải chức năng quản lý module hoàn chỉnh.

## Kiểm module phía server — lát chuẩn bị

Dịch vụ `requireFeature` kiểm workspace tồn tại, đọc cờ hiện tại và kết hợp cờ hệ thống, trạng thái triển khai cùng phụ thuộc. Workspace khác không ảnh hưởng; mã hoặc dữ liệu cờ không biết bị từ chối. Dịch vụ không thay thế kiểm quyền hay xác minh workspace và chưa được nối vào route, action hoặc job. Mỗi tác vụ phải kiểm lại trước tác động ra ngoài; không xem kiểm tra đơn lẻ là thu hồi được hành động đã gửi.

Kiểm: `npx vitest run tests/modules/require-feature.test.ts`.

## Hàng rào webhook hộp thư — lát chuẩn bị

Webhook SocialAPI xác thực chữ ký trước, sau đó bỏ qua sự kiện khi `core.inbox` không khả dụng, không ghi nội dung. Lỗi kiểm cấu hình hoặc cơ sở dữ liệu vẫn được báo lỗi để nhà cung cấp thử lại. Cờ hệ thống chưa được nối từ cấu hình ứng dụng; kiểm tra này chưa xử lý race với tắt module hoặc đối soát những sự kiện bị bỏ qua. D-068 vẫn chặn tắt module hiện có.

Kiểm: `npx vitest run tests/inbox/webhook.test.ts`.

## Hàng rào dịch vụ bằng chứng — lát chuẩn bị

Khi `core.evidence` không khả dụng, dịch vụ từ chối đọc hoặc nhập bằng chứng, gồm cả nhập hệ thống; thao tác của người dùng vẫn kiểm quyền trước. Dữ liệu đã lưu không bị xóa. Tác vụ dọn và xóa theo quyền dữ liệu không bị chặn; xuất dữ liệu dùng đường đọc riêng kiểm quyền `data.export` và giới hạn workspace (D-069). Cờ hệ thống hiện được truyền qua cấu hình dịch vụ, chưa được nối từ cấu hình ứng dụng. Lát này chưa bảo vệ truy vấn metadata trực tiếp, tìm kiếm, AI và toàn bộ job; chưa cho tắt module.

Kiểm: `npx vitest run tests/evidence/service.test.ts`.

## Xử lý job đồng bộ bị tắt — lát chuẩn bị

Đồng bộ hộp thư kiểm `core.inbox` trước khi giải mã khóa hoặc gọi provider; worker coi tín hiệu tắt tại bước kiểm đầu là bỏ qua, không thử lại hoặc đưa job vào hàng chết. Lỗi từ các bước khác vẫn theo chính sách retry hiện tại. Cấu hình hệ thống chưa nối container; lát này chưa xử lý race hoặc đối soát sau khi bật lại, nên D-068 vẫn chặn tắt module hiện có. Job đối soát và retention không bị thay đổi.

Kiểm: `npx vitest run tests/jobs/runner.test.ts tests/inbox/service.test.ts`.

## Lọc kết quả tìm kiếm — lát chuẩn bị

Khi `core.evidence` không khả dụng, tìm kiếm sau kiểm quyền không trả metadata hay đoạn trích bằng chứng; `reindexMissing` bỏ qua nếu tìm kiếm hoặc bằng chứng không khả dụng. Đọc lại trạng thái trước khi trả kết quả. Cờ hệ thống được truyền qua cấu hình dịch vụ, chưa nối container; `reindex-core` xuyên workspace, các đường AI và cạnh tranh với thao tác tắt vẫn cần được xử lý trước khi cho phép tắt.

Kiểm: `npx vitest run tests/search/service.test.ts`.

## Dựng lại toàn bộ chỉ mục — lát chuẩn bị

Trước khi xóa chỉ mục, công cụ kiểm cấu hình và kiểm `core.search` cùng `core.evidence` ở mọi workspace; nếu workspace nào bị chặn, dừng và giữ nguyên chỉ mục hiện tại (D-070). Trong khi dựng lại, kiểm lại trước khi đọc mỗi blob. Công cụ chưa giải quyết được cạnh tranh đầy đủ giữa thay đổi cờ và tác động đang diễn ra; D-068 vẫn cấm tắt module hiện hữu.

Kiểm: `npx vitest run tests/search/reindex.test.ts`.

## Kiểm nguồn hỏi đáp AI — lát chuẩn bị

Sau khi truy xuất nguồn, dịch vụ kiểm `core.search` và `core.evidence` trước khi gọi mô hình và kiểm lại sau khi mô hình trả lời. Nếu một module không khả dụng thì từ chối thao tác; kiểm tra sau không thu hồi được dữ liệu đã gửi. Cấu hình hệ thống chưa nối container, và vẫn có khoảng cạnh tranh giữa kiểm tra và gửi. D-068 tiếp tục chặn tắt module hiện có.

Kiểm: `npx vitest run tests/ai/answer.test.ts`.

## Bảo vệ job đăng bài — lát chuẩn bị

Sau khi nhận bài đến hạn, worker kiểm `core.posts` trước giải mã khóa và gọi nhà cung cấp. Nếu module không khả dụng, bài chưa gửi được trả về trạng thái chờ, không tính thêm lần thử; kết quả job ghi số bài bỏ qua. Nếu kiểm trạng thái gặp lỗi khác, worker trả lại các bài chưa xử lý và báo lỗi để retry. Việc trả bài chỉ thành công khi trạng thái và lần nhận vẫn khớp, không ghi đè tác vụ phục hồi đã đánh dấu kết quả chưa rõ. Đối soát bài đã gửi và phục hồi bài kẹt vẫn chạy.

Cấu hình hệ thống chưa nối container; kiểm đơn lẻ chưa loại bỏ cạnh tranh giữa kiểm và gửi. D-068 vẫn chặn tắt module hiện có.

Kiểm: `npx vitest run tests/posts/service.test.ts tests/jobs/runner.test.ts`.

## Công bằng hàng đợi đăng bài — lát chuẩn bị

Trước khi áp giới hạn nhận bài, truy vấn loại các bài thuộc workspace có cờ `core.posts` tắt rõ ràng. Bài của workspace đó vẫn ở hàng chờ và không ngăn bài đến hạn của workspace khác. Đây chỉ là bộ lọc bảo thủ: bài còn lại vẫn qua kiểm module đầy đủ trước khi gửi, gồm cấu hình hệ thống và trạng thái cập nhật. Số `skipped` chỉ đếm bài đã nhận rồi bị chặn, không đếm các bài bị loại ngay trong truy vấn. Thay đổi cờ đồng thời vẫn có thể xảy ra sau kiểm; D-068 tiếp tục chặn tắt module hiện có.

Kiểm: `npx vitest run tests/posts/service.test.ts`.
