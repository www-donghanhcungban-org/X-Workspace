# Kế hoạch phát triển các mảng vận hành chuỗi còn thiếu, có bật/tắt theo workspace

- Ngày: **2026-12-03** (Asia/Ho_Chi_Minh). Trạng thái: **kế hoạch; chưa triển khai**.
- Đầu vào: ảnh "AI skill map (trích)" của một chuỗi thời trang (9 mảng, 257 skill) do chủ dự án gửi, yêu cầu "lập kế hoạch phát triển những mảng còn thiếu, cho phép admin bật tắt".
- Nguồn và mức bằng chứng: [nghiên cứu 2026-12-03](../../research/2026-12-03-business-chain-modules.md). Quyết định: **D-062**; kiến trúc bật/tắt: [ADR-0009](../../adr/0009-workspace-feature-toggles.md) (đề xuất).
- Giữ nguyên: [ADR-0002](../../adr/0002-x-workspace-direction.md), [ADR-0006](../../adr/0006-outbound-actions.md), [ADR-0007](../../adr/0007-modular-monolith.md); kế hoạch [tin nhắn đa kênh](../2026-12-01-multichannel-messaging-plan/working.md) (D-052) và [bộ công cụ marketing](../../research/2026-11-29-social-marketing-toolkit.md) (D-039).
- Phạm vi MVP đã đóng băng: mỗi đợt dưới đây khi bắt đầu phải thêm một dòng `SCOPE.md` và spec `F-NNN` có tiêu chí chấp nhận.

## 1. Cách đọc ảnh

> Bổ sung ngày 2026-12-06: [thiết kế phản hồi tin nhắn có kiểm chứng](../2026-12-06-reliable-messaging-agent/working.md) nối MOD-01, CS-01, RET-13 và ECO-02 với MC-06/MC-07. Playbook đối ngoại phải lọc nguồn theo người nhận và duyệt đúng phiên bản; quyền đọc nội bộ không tự cho phép tiết lộ cho khách. [Nghiên cứu hiện trạng](../../research/2026-12-06-reliable-messaging-agent.md) ghi rõ AI draft chưa triển khai, D-068 chưa cho tắt module hiện hữu và F-007 mới có storage. Những hàng “Có nền” bên dưới không chứng nhận các phần đó đã hoàn tất. Browser cá nhân vẫn chỉ là nghiên cứu MC-R1, chưa thay mục “Không làm”.

Ảnh là bản đồ **vai trò** trong chuỗi. "Skill" ở đây là một **playbook AI**: đầu vào có phạm vi dữ liệu, mẫu prompt, schema đầu ra, người duyệt. Vì vậy kế hoạch làm hai lớp:

- **Module** (khoảng 30, ánh xạ một-một với các nhánh con trong ảnh): dữ liệu, màn hình, quyền, job. Admin bật/tắt theo workspace.
- **Playbook** trong module: các skill cụ thể (vd "báo cáo tuần theo cửa hàng", "kịch bản livestream"), bật/tắt riêng bên trong module đang bật. Con số 257 là của doanh nghiệp đó; X-Workspace cung cấp khung để thêm playbook không cần migration.

Nguyên tắc chung giữ từ ADR-0002/0006: AI chỉ **đề xuất**; mọi hành động ra ngoài (gửi tin, đăng bài, ZNS, ghi sang hệ thống khác) qua sổ hành động có duyệt; câu trả lời số liệu phải có trích dẫn nguồn; không cào dữ liệu, không theo dõi cá nhân.

## 2. Hiện trạng so với 9 mảng

Ký hiệu: **Có nền** — đã dùng được, chỉ cần playbook · **Một phần** — có hạ tầng, thiếu dữ liệu hoặc màn hình · **Thiếu**.

| #   | Mảng (ảnh)                 | Module con             | Hiện trạng                                                                                   | Thiếu gì                                                                                         |
| --- | -------------------------- | ---------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | HĐQT / CEO                 | Executive Decision AI  | **Có nền**: sổ quyết định, dự án, hỏi đáp có trích dẫn (`src/knowledge`, `src/ai/answer.ts`) | Playbook "tờ trình quyết định" gom số liệu từ các module khác                                    |
|     |                            | CEO Command Center AI  | **Thiếu**                                                                                    | Bảng KPI hợp nhất (doanh thu, tồn, đơn sàn, CSKH), cảnh báo ngưỡng, báo cáo tuần có trích dẫn    |
| 2   | Kinh doanh cửa hàng        | Retail Operation AI    | **Thiếu**                                                                                    | Danh mục cửa hàng/vùng; dữ liệu POS (KiotViet, Haravan, CSV); báo cáo doanh số/tồn theo cửa hàng |
|     |                            | ASM AI                 | **Thiếu**                                                                                    | Phạm vi theo vùng; checklist thăm cửa hàng có ảnh (kho bằng chứng); so sánh cửa hàng             |
|     |                            | Store Manager AI       | **Thiếu**                                                                                    | Mục tiêu ngày/ca, checklist mở/đóng ca, giao việc                                                |
|     |                            | Sales Staff AI         | **Thiếu**                                                                                    | Hỏi đáp sản phẩm, tồn, chính sách đổi trả từ kho tri thức; kịch bản tư vấn                       |
| 3   | Siêu thị                   | Supermarket Sales AI   | **Thiếu**                                                                                    | Sell-in/sell-out theo hệ thống siêu thị qua CSV (API chưa xác minh), đối soát, lịch PG           |
| 4   | Online / TMĐT / Livestream | Online Sales AI        | **Một phần**: hộp thư hợp nhất, nháp trả lời, kế hoạch Zalo/FB/TikTok/Shopee (D-052)         | Gắn hội thoại với đơn/khách                                                                      |
|     |                            | Marketplace AI         | **Thiếu**                                                                                    | Đơn, sản phẩm, đánh giá từ Shopee/TikTok Shop/Haravan (chỉ đọc)                                  |
|     |                            | Livestream Commerce AI | **Thiếu**                                                                                    | Lịch phiên, kịch bản, checklist Luật TMĐT 2025, kết quả phiên (nhập tay/CSV)                     |
|     |                            | Ecommerce Growth AI    | **Thiếu**                                                                                    | Báo cáo hợp nhất theo sàn, so kỳ                                                                 |
| 5   | Nhượng quyền               | Franchise AI           | **Thiếu**                                                                                    | Vai trò đối tác chỉ thấy cửa hàng của mình; bộ chuẩn vận hành; audit cửa hàng đối tác            |
| 6   | Truyền thông Marketing     | Content AI             | **Một phần**: đăng bài, hẹn giờ (F-004), nháp                                                | Lịch nội dung, playbook viết theo giọng thương hiệu                                              |
|     |                            | Campaign AI            | **Thiếu**                                                                                    | Chiến dịch gắn bài/kênh/ngân sách/kết quả                                                        |
|     |                            | Media AI               | **Một phần**: kho bằng chứng theo hash có blob                                               | Thư viện media có thẻ, quyền dùng, hạn dùng                                                      |
|     |                            | Marketing Growth AI    | **Thiếu**                                                                                    | Báo cáo hiệu quả theo chiến dịch                                                                 |
| 7   | Thiết kế / POSM            | Design & POSM AI       | **Thiếu**                                                                                    | Yêu cầu thiết kế (ticket), bộ nhận diện, checklist POSM theo cửa hàng có ảnh xác nhận            |
| 8   | CSKH                       | Customer Support AI    | **Có nền**: hộp thư, nháp AI, sổ hành động, che PII                                          | Playbook theo chính sách đổi trả                                                                 |
|     |                            | CRM AI                 | **Thiếu**                                                                                    | Hồ sơ khách hợp nhất (POS + sàn + tin nhắn), đồng ý tiếp thị, phân khúc                          |
|     |                            | Customer Experience AI | **Thiếu**                                                                                    | Khiếu nại có SLA, đánh giá sàn, khảo sát                                                         |
| 9   | Hành chính nhân sự         | HR Operation AI        | **Thiếu**                                                                                    | Hồ sơ nhân sự (nhạy cảm), đơn từ, hỏi đáp nội quy                                                |
|     |                            | Recruitment AI         | **Thiếu**                                                                                    | Tin tuyển, ứng viên; AI chỉ tóm tắt, không chấm/loại (Luật AI 2025)                              |
|     |                            | Training AI            | **Thiếu**                                                                                    | Khoá học từ kho tri thức, bài kiểm tra                                                           |
|     |                            | Payroll Support AI     | **Thiếu**                                                                                    | Bảng lương **nháp** từ chấm công nhập, quy tắc có phiên bản, người duyệt                         |

Ngoài ảnh nhưng đã có nghiên cứu: kế toán văn phòng ([2026-11-24](../2026-11-24-ke-toan-van-phong-research.md)) — đưa vào registry như module tương lai, không thuộc đợt nào ở đây.

## 3. Bật/tắt module (MOD-00, nền cho mọi đợt)

Chi tiết và phương án đã loại ở ADR-0009. Tóm tắt thiết kế:

### 3.1 Registry trong mã

`src/modules/registry.ts` khai báo mỗi module một lần, kiểm bằng test:

```ts
type ModuleDef = {
  id: string; // "retail.store-manager"
  area: Area; // 1..9 theo ảnh, + "core"
  title: string;
  dataClass: "normal" | "sensitive"; // sensitive: chỉ owner bật (HCNS, CRM)
  dependsOn: string[]; // "retail.asm" cần "retail.stores"
  requires?: ("connector:kiotviet" | "ai" | "outbound")[]; // hiển thị điều kiện còn thiếu
  defaultEnabled: boolean; // module mới: false
  playbooks: PlaybookDef[]; // skill AI bên trong, mỗi cái bật/tắt riêng
  configSchema?: ZodType; // cấu hình riêng, validate khi lưu
};
```

Module hiện có (hộp thư, hội thoại, tài liệu, tìm kiếm, đăng bài, dự án) cũng vào registry với `defaultEnabled: true` để workspace cũ không đổi hành vi.

### 3.2 Hai khoá độc lập (như `OUTBOUND_LIVE` + `outbound_enabled`)

1. **Người vận hành máy chủ**: biến môi trường `XW_MODULES_AVAILABLE` (danh sách hoặc `all`, mặc định = module ổn định). Module không có ở đây thì không hiện, không bật được.
2. **Admin workspace**: bảng `workspace_features(workspace_id, feature_key, enabled, config jsonb, updated_by, updated_at)`, khoá chính `(workspace_id, feature_key)`; `feature_key` là `module.id` hoặc `module.id/playbook.id`. Không có dòng = theo `defaultEnabled`.

Giá trị mặc định phải giữ hành vi các workspace đang dùng; danh sách cấu hình có mã không biết hoặc sai cú pháp phải bị từ chối rõ ràng. Module mới không mặc nhiên được bật chỉ vì người vận hành dùng `all`: vẫn cần cờ workspace và đủ điều kiện phụ thuộc. Các module hiện có chỉ được cho phép tắt khi mọi đường truy cập và tác vụ liên quan đã có hàng rào và kiểm thử.

### 3.3 Ai được bật/tắt

| Hành động                                                  | member | admin | owner |
| ---------------------------------------------------------- | ------ | ----- | ----- |
| Xem danh sách module và trạng thái                         | ✓      | ✓     | ✓     |
| Bật/tắt module và playbook `normal` (`modules.manage`)     |        | ✓     | ✓     |
| Bật/tắt module `sensitive` (`modules.manageSensitive`)     |        |       | ✓     |
| Xoá dữ liệu của một module (`data.erase`, không đảo ngược) |        |       | ✓     |

"Admin" trong yêu cầu được hiểu là vai trò admin của workspace (cộng owner). Cách hiểu chặt hơn cho dữ liệu nhạy cảm theo AGENTS.md §5 (1).

### 3.4 Hành vi khi tắt

- **Server là hàng rào**: mọi trang, server action, route API, job nền của module gọi `requireFeature(workspaceId, id)`. Tắt → trang trả 404, action trả lỗi `feature_disabled`, job chưa bắt đầu bỏ qua và không thử lại. Job kiểm lại trước từng tác động ra ngoài; thao tác đã gửi trước khi tắt không thể thu hồi và phải ghi nhận kết quả thực tế. Ẩn menu chỉ là phụ.
- **Tắt không xoá dữ liệu.** Dữ liệu giữ theo retention của workspace. Tìm kiếm và hỏi đáp AI **loại** tài liệu của module đang tắt (lọc trước khi trả, như lọc quyền hiện nay).
- Kết nối bên ngoài của module (webhook Haravan, đồng bộ KiotViet) bị chặn xử lý ở server ngay khi tắt. Hủy đăng ký webhook từ xa là bước riêng có thể thất bại: ghi trạng thái và thử lại an toàn, không coi thao tác từ xa đã thành công khi chưa có xác nhận. Bật lại thì đối soát từ con trỏ; không tự gửi dữ liệu ra ngoài khi chưa có quyền phù hợp.
- Phụ thuộc: bật module tự kiểm `dependsOn` đã bật; tắt module đang có module khác phụ thuộc → từ chối và liệt kê.
- Mỗi lần đổi ghi `audit_events` trong cùng giao dịch (`feature.enabled`/`feature.disabled`, ai, lúc nào, các trường cấu hình được phép kiểm toán trước/sau); không ghi bí mật hay dữ liệu nhạy cảm vào audit. Ghi audit thất bại thì hoàn tác thay đổi.
- Đọc trạng thái mỗi request (một truy vấn theo khoá chính), không cache giữa request để tắt có hiệu lực ngay.

### 3.5 Màn hình

`/app/[workspaceId]/settings/modules`: nhóm theo 9 mảng như ảnh; mỗi module hiện trạng thái, nhãn dữ liệu nhạy cảm, phụ thuộc, điều kiện còn thiếu (chưa có kết nối KiotViet, AI cục bộ chưa cấu hình…), danh sách playbook. Tắt module nhạy cảm và xoá dữ liệu module dùng nút xác nhận hiện có (`ConfirmSubmitButton`).

### 3.6 Nghiệm thu MOD-00

- Ma trận quyền (3 vai × 2 lớp dữ liệu) có test; member gọi trực tiếp server action bật module → bị từ chối.
- Module tắt: route 404, action `feature_disabled`, job bỏ qua, tìm kiếm/AI không trả tài liệu của nó — mỗi ý một test.
- Module không có trong `XW_MODULES_AVAILABLE`: không bật được kể cả owner.
- Bật/tắt song song cùng khoá: kết quả cuối nhất quán, audit đủ hai sự kiện.
- Tắt trong khi job đang chạy: job kiểm lại trước tác động tiếp theo; hành động đã gửi không bị báo nhầm là chưa gửi. Webhook đến sau khi tắt không xử lý nội dung; lỗi hủy đăng ký từ xa được ghi nhận và không làm bật lại module.
- Workspace có sẵn trước migration: các màn hình hiện có vẫn chạy (e2e hiện có xanh).
- `gate-fast` xanh; độ phủ không giảm dưới ngưỡng `xt.yaml`.

## 4. Lộ trình

Thứ tự theo phụ thuộc dữ liệu: không có danh mục cửa hàng và dữ liệu bán hàng thì CEO/ASM/cửa hàng trưởng không có số. Mỗi mã là một lát, một PR, mặc định tắt khi merge.

| Đợt                                           | Lát    | Nội dung                                                                                                                                                                       | Điều kiện ngoài                           | Kiểm được bằng                               |
| --------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------- |
| **M0 Nền**                                    | MOD-00 | Registry, `workspace_features`, quyền, `requireFeature`, màn hình module, lọc tìm kiếm/AI                                                                                      | không                                     | §3.6                                         |
|                                               | MOD-01 | Khung playbook: định nghĩa (prompt có phiên bản, phạm vi dữ liệu, schema đầu ra Zod, người duyệt), chạy qua `ModelPort`, lưu `ai_runs`; bộ đánh giá có phiên bản theo playbook | AI cục bộ hoặc cloud đã bật               | test schema + bộ eval mẫu                    |
| **M1 Dữ liệu bán hàng**                       | RET-01 | Cửa hàng, vùng, kênh; gán nhân viên vào cửa hàng/vùng; **phạm vi dữ liệu theo vai** (ASM thấy vùng, cửa hàng trưởng thấy cửa hàng)                                             | không                                     | test cô lập phạm vi như R-001                |
|                                               | RET-02 | Nhập CSV chung (doanh số, tồn, sell-out siêu thị) có mẫu, kiểm Zod, lũy đẳng theo băm tệp, báo lỗi theo dòng                                                                   | không                                     | test nhập lặp không trùng                    |
|                                               | RET-03 | Connector KiotViet chỉ đọc: hàng hoá, tồn theo chi nhánh, hoá đơn; con trỏ; ngân sách < 5.000 GET/giờ                                                                          | khoá KiotViet thật để thử                 | fixture từ tài liệu; thử thật cần người      |
|                                               | RET-04 | Connector Haravan chỉ đọc + webhook HMAC, đối soát định kỳ                                                                                                                     | app Haravan                               | test chữ ký sai → 401                        |
| **M2 Vai trò cửa hàng & CEO**                 | RET-10 | Retail Operation: báo cáo doanh số/tồn theo cửa hàng, so kỳ, cảnh báo tồn thấp                                                                                                 | RET-01..03                                | số khớp dữ liệu mẫu                          |
|                                               | RET-11 | ASM: checklist thăm cửa hàng có ảnh (kho bằng chứng), xếp hạng theo chỉ số do người cấu hình                                                                                   | RET-01                                    | test phạm vi vùng                            |
|                                               | RET-12 | Store Manager: mục tiêu ngày/ca, checklist mở/đóng ca, giao việc                                                                                                               | RET-01                                    | e2e luồng ca                                 |
|                                               | RET-13 | Sales Staff: hỏi đáp sản phẩm/tồn/chính sách có trích dẫn; kịch bản tư vấn                                                                                                     | RET-03 hoặc CSV                           | eval 30 câu                                  |
|                                               | SUP-01 | Supermarket Sales: sell-in/sell-out theo hệ thống siêu thị từ CSV, đối soát, lịch PG                                                                                           | RET-02                                    | test đối soát lệch                           |
|                                               | EXE-01 | CEO Command Center: KPI hợp nhất từ các module đang bật, ngưỡng cảnh báo, báo cáo tuần có trích dẫn                                                                            | ≥ 1 module dữ liệu                        | mọi số trong báo cáo có nguồn                |
|                                               | EXE-02 | Executive Decision: playbook tờ trình gom số liệu + sổ quyết định                                                                                                              | EXE-01                                    | eval                                         |
| **M3 TMĐT & Livestream**                      | ECO-01 | Marketplace: đơn/sản phẩm/đánh giá Shopee, TikTok Shop chỉ đọc                                                                                                                 | app Partner được duyệt (cần người)        | fixture; thử thật cần người                  |
|                                               | ECO-02 | Online Sales: gắn hội thoại hộp thư với khách/đơn                                                                                                                              | ECO-01 hoặc RET-03                        | test ghép                                    |
|                                               | ECO-03 | Livestream: lịch phiên, kịch bản, checklist Luật TMĐT 2025 (danh tính người live, nội dung quảng cáo, KOL/KOC), kết quả nhập tay/CSV                                           | không                                     | test checklist chặn "sẵn sàng" khi thiếu mục |
|                                               | ECO-04 | Ecommerce Growth: báo cáo hợp nhất theo sàn, so kỳ                                                                                                                             | ECO-01                                    | số khớp mẫu                                  |
| **M4 Marketing & Thiết kế**                   | MKT-01 | Campaign: chiến dịch gắn bài/kênh/ngân sách (số nguyên VND)/kết quả                                                                                                            | không                                     | test tiền số nguyên                          |
|                                               | MKT-02 | Media: thư viện media trên kho bằng chứng, thẻ, quyền dùng, hạn dùng                                                                                                           | không                                     | test hết hạn ẩn khỏi chọn                    |
|                                               | MKT-03 | Content: lịch nội dung, playbook giọng thương hiệu, nhãn "AI soạn"                                                                                                             | MOD-01                                    | eval                                         |
|                                               | MKT-04 | Marketing Growth: hiệu quả theo chiến dịch                                                                                                                                     | MKT-01                                    | số khớp mẫu                                  |
|                                               | DES-01 | Design & POSM: yêu cầu thiết kế, bộ nhận diện, checklist POSM theo cửa hàng có ảnh xác nhận                                                                                    | RET-01                                    | e2e                                          |
| **M5 Khách hàng**                             | CRM-01 | CRM (**sensitive**): hồ sơ khách hợp nhất, đồng ý tiếp thị kiểm chứng được, phân khúc; quyền chủ thể ≤ 2 ngày làm việc                                                         | cập nhật DPIA                             | test xuất/xoá theo khách                     |
|                                               | CX-01  | Customer Experience: khiếu nại có SLA, đánh giá sàn, khảo sát                                                                                                                  | ECO-01 tuỳ chọn                           | test SLA quá hạn                             |
|                                               | CS-01  | Customer Support: playbook theo chính sách đổi trả                                                                                                                             | MOD-01                                    | eval                                         |
|                                               | CRM-02 | Gửi ZNS theo mẫu qua sổ hành động và hạn mức                                                                                                                                   | OA + số dư thật (**cần người**, tốn tiền) | test hạn mức, khung 6h–22h                   |
| **M6 Nhượng quyền**                           | FRA-01 | Vai trò đối tác giới hạn theo cửa hàng của mình; bộ chuẩn vận hành; audit cửa hàng đối tác; tài liệu chia sẻ                                                                   | RET-01                                    | test đối tác không thấy cửa hàng khác        |
| **M7 Nhân sự** (**sensitive**, chỉ owner bật) | HR-01  | Training: khoá học từ kho tri thức, bài kiểm tra                                                                                                                               | MOD-01                                    | eval                                         |
|                                               | HR-02  | HR Operation: hồ sơ nhân sự (mã hoá trường căn cước/tài khoản ngân hàng), đơn từ, hỏi đáp nội quy                                                                              | cập nhật DPIA                             | test mã hoá, log không lộ                    |
|                                               | HR-03  | Recruitment: tin tuyển, ứng viên; AI tóm tắt theo tiêu chí người đặt, **không** chấm điểm/xếp hạng/loại                                                                        | đối chiếu QĐ 33/2026 (**cần người**)      | test không có trường điểm số                 |
|                                               | HR-04  | Payroll Support: bảng lương nháp từ chấm công CSV, quy tắc BHXH/thuế có phiên bản, duyệt hai bước, xuất cho kế toán                                                            | kế toán xác nhận quy tắc (**cần người**)  | test số nguyên, quy tắc theo ngày hiệu lực   |

Đợt M1–M2 mang giá trị lớn nhất (đúng câu "dùng AI để vận hành chuỗi") và gần như không cần quyền bên ngoài nhờ CSV. M3 và CRM-02 phụ thuộc app sàn/OA nên làm khi chủ dự án có tài khoản. M7 làm sau cùng vì rủi ro pháp lý cao nhất.

## 5. Không làm

- Chấm điểm, xếp hạng hoặc tự loại ứng viên bằng AI; giám sát hành vi cá nhân nhân viên ngoài số liệu công việc đã công bố cho họ.
- Cào dữ liệu sàn, Seller Center, hoặc tài khoản cá nhân Zalo; bot giao diện.
- Tự phát hành hoá đơn, tự chi tiền, tự gửi ZNS không qua duyệt.
- Coi số liệu do AI tổng hợp là số kế toán chính thức.

## 6. Việc cần chủ dự án

1. Mặc định triển khai M0 → M1 → M2 theo phụ thuộc dữ liệu. Chọn module thực sự bật cho pilot khi có môi trường và dữ liệu thử được ủy quyền; không cần chờ xác nhận thứ tự để chuẩn bị nền.
2. Khoá KiotViet hoặc Haravan của một cửa hàng thử; nếu không có, một bộ CSV mẫu thật (đã ẩn danh).
3. Khi tới M3/M5/M7: tài khoản Partner Shopee/TikTok Shop, Zalo OA, kế toán/nhân sự xác nhận quy tắc lương, tư vấn pháp lý về QĐ 33/2026 và DPIA.

## 7. Bước tiếp theo

Lát MOD-00: viết spec `F-006-workspace-modules.md`, thêm dòng `SCOPE.md`, chuyển ADR-0009 sang "đã chấp nhận", rồi triển khai theo §3 bằng TDD.
