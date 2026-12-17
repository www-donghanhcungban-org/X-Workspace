# Kế hoạch tích hợp tin nhắn Zalo, Facebook, TikTok và Shopee

- Sản phẩm/repo: **X-Workspace**, trước đây là Social-Manager; bản kế hoạch sản phẩm gốc dùng tên X-Working.
- Ngày: **2026-12-01**, múi giờ Asia/Ho_Chi_Minh.
- Trạng thái: **kế hoạch mở rộng; chưa triển khai các adapter trực tiếp, chưa kiểm thử tài khoản thật**.
- Quyết định: **D-052** trong [sổ quyết định](../../autopilot/DECISIONS.md). Giữ [ADR-0002](../../adr/0002-x-workspace-direction.md) và [ADR-0007](../../adr/0007-modular-monolith.md).
- Nền đã đọc: `main` tại [`8366c30c65ec76e77e9314f13b2a533c0d43d4fe`](https://github.com/www-donghanhcungban-org/X-Workspace/tree/8366c30c65ec76e77e9314f13b2a533c0d43d4fe).
- Nguồn và giới hạn từng kết luận: [nghiên cứu ngày 2026-12-01](../../research/2026-12-01-multichannel-messaging.md).
- Kế hoạch nền: [X-Workspace](../2026-11-22-x-workspace-plan/working.md); phần mở rộng này không thay thế các đợt harden hoặc marketing đang có.

## 1. Mục tiêu và quyết định

> Bổ sung ngày 2026-12-06: [thiết kế phản hồi có kiểm chứng](../2026-12-06-reliable-messaging-agent/working.md) và [nghiên cứu mã](../../research/2026-12-06-reliable-messaging-agent.md) làm sâu MC-06/MC-07, chi tiết hóa MC-R1 (D-072, ADR-0010 đề xuất). Các lát RM ánh xạ vào MC/MOD, không thay roadmap này. Ưu tiên preview version, phạm vi nguồn theo người nhận, ngữ cảnh còn hiệu lực và receipt; chưa đổi scope hoặc bật connector/gửi thật.

> [Giao việc cho Hermes qua Telegram/Zalo Bot](../2026-12-06-hermes-task-channels/working.md) (D-073/D-074, ADR-0011) là kênh điều khiển dành cho người đã liên kết và được cấp quyền; F-008 triển khai phần nền Telegram owner DM. Zalo Bot nhận tin gửi cho bot; chưa có runtime Zalo và không thay connector OA/MC-04 hoặc nghiên cứu inbox cá nhân MC-R1. Tin khách hàng trong inbox không tự trở thành lệnh thực thi.

Đưa hội thoại thuộc các tài khoản được cấp quyền về một hộp thư; liên kết chúng với dự án, tìm kiếm và tạo bản tóm tắt có căn cứ; soạn phản hồi và thực thi qua sổ hành động hiện có. Dữ liệu được lưu theo chính sách của nguồn và workspace, với khả năng truy ngược đến tin nhắn gốc.

1. **Mở rộng repo hiện tại.** Adapter nằm trong `src/providers/`; tái sử dụng Next.js, Postgres/Drizzle, pg-boss, auth, inbox, kho bằng chứng, AI và action ledger. Không mặc định tạo repo X-Zalo, Fastify gateway, Redis hay MinIO.
2. **Ưu tiên API chính thức và năng lực đã được cấp.** Tách Facebook Page, Zalo OA, TikTok Business DM, TikTok Shop và Shopee seller chat thành các loại kênh khác nhau.
3. **Một kênh đạt nghiệm thu rồi mới nhân rộng.** Ưu tiên Facebook Page hoặc Zalo OA, chọn kênh có quyền và tài khoản thử trước; không đợi xét duyệt tất cả nền tảng mới bắt đầu.
4. **Nhận tin, lấy lịch sử và gửi tin là ba năng lực riêng.** Đăng nhập thành công chỉ xác nhận bước xác thực. Có API đơn hàng không chứng minh có quyền chat; có cursor không chứng minh lấy được toàn bộ lịch sử.
5. **AI tiếp tục tạo bản nháp trước.** Mọi gửi ra ngoài đi qua chính sách và action ledger; không bật `OUTBOUND_LIVE`, tự động trả lời, dịch vụ trả phí hay tài khoản thật trong lát tài liệu này.
6. **API không chính thức chỉ là hạng mục nghiên cứu khả thi.** Chưa chọn `zca-js` làm phụ thuộc sản phẩm. Giữ các loại trừ của D-039/D-040; không biến Companion thành cách đi vòng quyền nền tảng.

`PROJECT.md` §2 hiện đặt gọi trực tiếp API từng nền tảng ngoài MVP. Vì vậy, roadmap dưới đây là phần mở rộng được ghi nhận, không phải tuyên bố MVP đã đổi. Trước lát triển khai native adapter đầu tiên, cập nhật `PROJECT.md`, `SCOPE.md` và spec F-002/F-003 theo quy trình hiện có; nêu phạm vi thêm, mục bị hoãn và tiêu chí nghiệm thu. Các quyết định đã chốt về tên X-Workspace và một codebase được giữ nguyên.

## 2. Nền hiện tại và phần còn thiếu

Các quan sát dưới đây là đọc mã tại SHA nêu trên, không phải bằng chứng chạy production.

| Thành phần          | Đã có trong repo                                                                                  | Phần cần bổ sung cho kế hoạch này                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Provider            | Registry, `SocialProvider`, demo và SocialAPI; phương thức đọc hội thoại/tin nhắn và gửi phản hồi | Adapter trực tiếp từng nền tảng; loại tài khoản/kênh; quyền thực tế theo app và tài khoản                                       |
| Nền tảng            | `facebook`, `zalo`, `tiktok` trong `PLATFORMS`                                                    | Shopee chưa có; phân biệt TikTok DM với Shop trước khi mở schema. Không đổi slug cũ tùy tiện                                    |
| SocialAPI           | Adapter hiện triển khai `publish` và `dm` tùy nền tảng                                            | Ma trận nhà cung cấp rộng hơn phần adapter đã cài; TikTok hiện không khai `dm`. Không suy từ khả năng đăng video sang đọc inbox |
| Hội thoại           | Tách hội thoại/tin nhắn, con trỏ, `identityWeak`, đồng bộ và webhook                              | Namespace theo loại kênh/app; phục hồi danh tính khi cấp quyền lại; phạm vi lịch sử và khoảng gián đoạn                         |
| Nội dung            | `ProviderMessage` mang văn bản và thời gian                                                       | Loại tin, media, tệp, phản hồi trích dẫn, sửa/thu hồi và tham chiếu đơn hàng theo khả năng từng API                             |
| Bằng chứng/tìm kiếm | Blob theo hash, bản gốc/phiên bản, dự án, tìm kiếm và trích dẫn                                   | Payload gốc của provider và vòng đời media; không nhầm bản văn bản đã chuẩn hóa với toàn bộ payload nguồn                       |
| Gửi tin             | Bản nháp, policy, action ledger, `send_unknown`, đối soát                                         | Policy theo channel/app/account; điều kiện gửi của TikTok Business và Shop không dùng chung mặc định                            |
| AI                  | `ModelPort`, kiểm đầu ra, trích dẫn, che dữ liệu, lựa chọn endpoint                               | Truyền phạm vi lịch sử thiếu cho model; kiểm quyền nguồn trước khi đọc/tạo nháp                                                 |
| Vận hành            | pg-boss, health, audit, retention, xóa/xuất dữ liệu                                               | Trạng thái từng connector; token hết hạn/thu hồi; cảnh báo mất đồng bộ và đối soát theo nguồn                                   |

Đường dẫn để tiếp tục kiểm tra: [provider contract](../../../src/providers/types.ts), [adapter SocialAPI](../../../src/providers/socialapi/index.ts), [hội thoại](../../../src/conversations/), [bằng chứng](../../../src/evidence/), [AI](../../../src/ai/), [hành động](../../../src/actions/), [retention](../../../src/retention/).

## 3. Ma trận phạm vi và điều kiện mở từng kênh

Ký hiệu bằng chứng: **DOC** = tài liệu gốc xác nhận; **CANDIDATE** = hướng thử nghiệm; **UNKNOWN** = chưa xác minh đủ. Tất cả kênh trực tiếp bên dưới đều **chưa được LIVE-VERIFIED trong repo ở lát này**. Nguồn Z/F/T/S tương ứng ở tệp nghiên cứu.

| Loại kênh dự kiến                  | Khả năng có căn cứ                                                                             | Điều kiện/giới hạn                                                                                                                   | Thứ tự                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| `facebook_page`                    | DOC: hội thoại, nội dung tin, webhook, phản hồi                                                | Page token, quyền messaging và App Review phù hợp; không bao gồm Messenger cá nhân [F1–F3]                                           | Pilot A                           |
| `zalo_oa`                          | DOC: tin trong hội thoại OA–người dùng, webhook, phản hồi                                      | OA/App được cấp quyền; lịch sử phụ thuộc dữ liệu API trả; điều kiện gửi riêng [Z1–Z4]                                                | Pilot B hoặc thay A nếu sẵn quyền |
| `tiktok_business`                  | DOC: Business Messaging API                                                                    | Quyền API, xét duyệt dữ liệu và tài khoản đủ điều kiện; media phụ thuộc hỗ trợ thực tế [T1–T3]                                       | Sau pilot, khi đủ quyền           |
| `tiktok_shop`                      | DOC: Customer Service API                                                                      | Quyền Customer Service, thị trường/loại app phù hợp; tách inbox Shop và DM tài khoản [T4–T7]                                         | Sau pilot, khi đủ quyền           |
| `shopee_seller`                    | DOC: Shopee công nhận Open API trong công cụ chat; UNKNOWN: quyền/chi tiết áp dụng cho app này | Phải đọc được tài liệu Chat API được cấp cho app và kiểm tra shop thử. Chưa cam kết endpoint, hạn lịch sử, push hoặc chatbot [S1–S3] | Nghiên cứu quyền trước code       |
| `zalo_personal`                    | CANDIDATE: `zca-js` tự công bố là API không chính thức, có ví dụ listener/gửi                  | Chưa thử thực; không bảo đảm lịch sử, đa phiên hoặc ổn định; chỉ hồ sơ khả thi, chưa bật kết nối [Z5]                                | Nhánh nghiên cứu, ngoài rollout   |
| `messenger_personal`               | Không được bao phủ bởi API Page; E2EE có yêu cầu khôi phục lịch sử                             | Không đề xuất tự động hóa inbox cá nhân trong rollout này; giữ loại trừ hiện có [F1, F4]                                             | Ngoài phạm vi triển khai          |
| `tiktok_personal` / `shopee_buyer` | Chưa có đường API phổ thông được xác minh phù hợp cho inbox cá nhân tại Việt Nam               | Data Portability của TikTok là xuất dữ liệu, hiện chỉ bao phủ người dùng EEA/UK; không phải quyền live DM cho tài khoản VN [T8]      | Ngoài phạm vi triển khai          |

Không lấy tên capability trong SocialAPI hoặc một demo đăng nhập làm bằng chứng quyền trực tiếp của Meta, TikTok, Zalo hay Shopee. Cũng không gộp việc nhận tin với đăng bài, bình luận, đơn hàng, quảng cáo hoặc broadcast; các nhóm này có phạm vi riêng.

## 4. Kiến trúc tích hợp trong codebase

```mermaid
flowchart TD
    Sources["Page, OA, tài khoản Business và gian hàng"] --> Adapters["Adapter theo loại kênh"]
    Adapters --> Ingest["Xác thực, định danh, tiếp nhận bền vững"]
    Ingest --> Evidence["Bằng chứng và phạm vi lịch sử"]
    Ingest --> Inbox["Hội thoại trong workspace"]
    Evidence --> AI["AI có kiểm quyền và trích dẫn"]
    Inbox --> AI
    AI --> Draft["Bản nháp"]
    Draft --> Policy["Quyền gửi và điều kiện của kênh"]
    Policy --> Ledger["Action ledger và đối soát"]
    Ledger --> Adapters
```

Hub giữ một lớp điều phối; `src/ai/` hỗ trợ suy luận, `src/actions/` quản lý hành động. **Agent Desktop là công cụ thực thi của Companion** qua CLI theo ADR-0002/H9, không thay hub bằng một orchestrator mới. Lát này không cài Companion hoặc đọc ứng dụng trên máy người dùng.

Nghiên cứu Stored trước đây là nguồn tham khảo cho lưu trữ và công cụ, không phải bằng chứng repo đang chạy một dịch vụ Stored riêng. Kho chính tiếp tục là `src/evidence/`, Postgres và `BLOB_DIR`; summary/index dựng lại từ bằng chứng. Chỉ đề xuất tách dịch vụ hoặc đổi blob backend khi có số đo và ADR theo điều kiện đọc lại của ADR-0007.

### 4.1 Hợp đồng khả năng theo tài khoản

Giữ tương thích `SocialProvider.support` hiện có; bổ sung mô tả chi tiết ở lát hợp đồng, không thay boolean `dm` bằng một lời hứa chung. Mỗi capability có `status`, `reason`, `verifiedAt`, phạm vi app/account và nguồn bằng chứng:

- `list_conversations`, `read_messages`, `receive_new`, `backfill`.
- `read_attachments`, `send_reply`, `send_attachment`.
- `read_orders` độc lập với chat; không phải điều kiện mở quyền đọc inbox.
- Trạng thái: `unverified`, `granted`, `denied`, `unsupported`, `expired`; tài liệu có tính năng không tự chuyển tài khoản sang `granted`.
- Thuộc tính giới hạn: khung thời gian có thể truy xuất, kiểu nội dung hỗ trợ, pagination, điều kiện gửi, token expiry, API version và ngày kiểm chứng.

`channel_kind` phân biệt Page/OA/Business/Shop với platform. Ví dụ `platform=tiktok` vẫn có thể có hai channel khác nhau; không tự đổi mọi dữ liệu cũ sang `tiktok_business`. Lát migration phải có mapping, đường lùi và xử lý bản ghi chưa biết loại kênh. Với ID giới hạn theo app, lưu namespace app rõ ràng.

Kết nối thiếu quyền hiện **chờ cấp quyền** hoặc **không hỗ trợ**, không trả danh sách trống rồi báo đồng bộ xong. Thu hồi quyền làm dừng cả job đọc và job gửi đang chờ, đồng thời giữ trạng thái để người vận hành xử lý.

### 4.2 Định danh và chống trùng

- Tài khoản nội bộ ổn định trong workspace, phân biệt platform/channel và namespace của app. Token hoặc một lần reconnect không phải danh tính tài khoản.
- Hội thoại có khóa theo workspace + tài khoản ổn định + namespace hội thoại nguồn. Tin có khóa theo tài khoản/namespace và message ID; thêm conversation ID khi upstream chỉ đảm bảo message ID duy nhất trong hội thoại.
- Tách `provider_message_id`, `platform_message_id` nếu có, event ID và webhook delivery ID. Một tin có thể có nhiều sự kiện sửa/thu hồi/trạng thái.
- Hợp nhất webhook với backfill bằng ID đã chứng minh cùng nghĩa. Khi provider không cung cấp khóa mạnh, giữ `identityWeak` và ghi giới hạn; không dùng chỉ văn bản hoặc tên người gửi làm khóa.
- Nếu đổi từ SocialAPI sang native adapter, chỉ hợp nhất khi đã chứng minh mapping ID. Không đoán hai hội thoại là một vì cùng tên khách hàng; không ghép khách xuyên kênh tự động.

### 4.3 Tiếp nhận, lịch sử và tệp

1. Xác minh webhook bằng đúng cơ chế từng nền tảng, trên biểu diễn payload mà tài liệu quy định. Không sao chép công thức HMAC của SocialAPI sang Zalo hoặc TikTok.
2. Kiểm quyền nguồn và giới hạn kích thước, ghi nhận bền vững payload được phép lưu cùng job trước khi xác nhận nhận thành công. Chỉ ghi metadata an toàn vào log.
3. Chuẩn hóa bất đồng bộ, xử lý trùng và sai thứ tự, lưu `occurred_at` và `ingested_at`. Lỗi schema/loại tin chưa hỗ trợ đi vào hàng đợi kiểm tra, không bị bỏ âm thầm.
4. Backfill có checkpoint; resume sau crash; đối soát định kỳ để bù webhook mất trong phạm vi API cho phép. Cursor hết không có nghĩa đã có toàn bộ lịch sử tài khoản.
5. Lưu `firstObservedAt`, `lastSuccessfulSyncAt`, khoảng đã backfill, giới hạn nguồn và khoảng gián đoạn. UI và AI đều nhận thông tin coverage này.
6. Media có metadata và trạng thái riêng: tải được, hết hạn, bị từ chối, chưa hỗ trợ. URL tạm không tương đương bản sao tệp; chỉ tải/lưu trong quyền nguồn, có giới hạn dung lượng/loại tệp và kiểm đích tải an toàn.

Không coi tin hệ thống hoặc thẻ đơn hàng là tin văn bản thường. Tham chiếu đơn hàng gồm shop/channel/order namespace; mã khách trong chat chưa chắc là mã dùng cho API đơn hàng. Thêm order connector là lát riêng khi có nhu cầu CSKH thực tế.

### 4.4 Gửi phản hồi và AI

- Bản nháp gắn workspace, tài khoản, hội thoại, phiên bản nội dung và bằng chứng; người có quyền gửi chọn đúng đích.
- Ngay trước khi gửi: kiểm quyền hiện tại, scope, trạng thái kết nối, điều kiện/cửa sổ gửi của kênh và nội dung đã duyệt. Policy theo platform hiện có phải được mở rộng trước khi thêm hai loại TikTok.
- Giữ action ledger và intent/job transaction hiện có. API chấp nhận yêu cầu chưa đồng nghĩa đã gửi hoặc đã giao tới người nhận.
- Timeout, mất kết nối hoặc phản hồi không rõ sau side effect: `send_unknown`, không retry mù. Đối soát bằng ID/receipt có căn cứ; khớp nội dung/thời gian chỉ là tín hiệu, không đủ kết luận khi có nhiều tin giống nhau.
- Nếu provider hỗ trợ idempotency, dùng khóa gắn action và kiểm giới hạn hiệu lực; nếu không, không hứa gửi “exactly once” trên mạng. MC-07 phải làm rõ [ADR-0006](../../adr/0006-outbound-actions.md) khi nâng quy tắc đối soát từ hash/thời gian sang receipt và xử lý kết quả mơ hồ; không âm thầm thay hợp đồng đang có.
- AI nhận nội dung tin như dữ liệu; không được đổi đích gửi hoặc dùng token provider. Giữ `ModelPort`, kiểm schema, trích dẫn, redaction và lựa chọn cloud theo workspace.
- Lát đầu chỉ nhận tin và soạn nháp. Gửi do người bấm là cổng riêng; tự động gửi là giai đoạn sau với phạm vi/tình huống rõ ràng, không mặc định bật cho mọi kênh.

### 4.5 Vòng đời dữ liệu

Kế thừa retention/xóa/xuất hiện có và bổ sung payload, attachment, summary hoặc index mới vào cùng vòng đời. Không biến mục tiêu lịch sử dài hạn thành lưu vô hạn mọi tin của khách. Ngắt kết nối, thu hồi quyền và yêu cầu xóa là ba thao tác có ngữ nghĩa riêng.

Xóa theo phạm vi đã xác định phải đi xuyên lớp dẫn xuất; xử lý webhook đến trễ hoặc backfill nhập lại dữ liệu đã xóa bằng dấu ngăn tái nhập tối thiểu nếu được phép giữ. Bản sao lưu áp dụng lịch hết hạn và thủ tục khôi phục có tombstone; không tuyên bố xóa tức thì khỏi backup bất biến. Không đưa token, cookie, nội dung thật hoặc payload khách hàng vào repo/bằng chứng CI.

## 5. Lộ trình theo lát có thể nghiệm thu

Đây là backlog đề xuất; tất cả mục chưa triển khai trong thay đổi tài liệu. Mốc thời gian phụ thuộc cấp quyền nền tảng, không ấn định ngày được duyệt. Khi bắt đầu mỗi lát, chuyển thành PLAN/task của quy trình repo với lệnh kiểm cụ thể.

| Lát   | Đầu ra                                                                              | Phụ thuộc                                                      | Cổng kết thúc                                                                                                                                            |
| ----- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MC-01 | Chốt kênh pilot, cập nhật PROJECT/SCOPE/F-002/F-003, lập bảng quyền và API version  | Tài khoản thử được ủy quyền; nguồn chính thức đọc được         | Có bằng chứng quyền trên app/account, phạm vi lịch sử và loại nội dung; thiếu quyền ghi blocker                                                          |
| MC-02 | Hợp đồng `channel_kind`, capability theo tài khoản và lifecycle token               | MC-01                                                          | Demo/SocialAPI vẫn chạy; callback OAuth kiểm state/CSRF, refresh token không đua; thiếu quyền không thành inbox rỗng; reconnect không nhân đôi tài khoản |
| MC-03 | Mapping định danh, coverage và payload/media envelope; migration có down            | MC-02                                                          | Trùng ID giữa workspace/account không rò dữ liệu; mapping không rõ được giữ `unknown/weak`                                                               |
| MC-04 | Adapter đọc + webhook Facebook Page **hoặc** Zalo OA                                | MC-01–03; chỉ kênh đủ quyền                                    | Nhận đúng tài khoản, xác thực webhook, lưu bền vững, chống trùng, không chứa dữ liệu thật trong fixture                                                  |
| MC-05 | Backfill, resume, đối soát và inbox thể hiện khoảng thiếu                           | MC-04                                                          | Webhook/backfill trùng vẫn một tin; restart không mất checkpoint; giới hạn lịch sử hiển thị đúng                                                         |
| MC-06 | Tìm kiếm, tóm tắt và bản nháp dùng nguồn mới                                        | MC-05                                                          | Phân quyền xuyên search/AI; trích dẫn mở đúng tin; lịch sử thiếu được nêu rõ; chưa gửi tự động                                                           |
| MC-07 | Gửi phản hồi do người dùng chọn, đối soát receipt và làm rõ ADR-0006                | MC-06; quyền gửi riêng                                         | Sai scope/cửa sổ chặn trước side effect; unknown không gửi lại; receipt/đích gửi có audit                                                                |
| MC-08 | Kênh chính thức còn lại: Zalo OA hoặc Facebook Page                                 | MC-07                                                          | Chạy cùng bộ contract/acceptance, không sao chép policy hoặc chữ ký giữa hai kênh                                                                        |
| MC-09 | TikTok Business DM                                                                  | MC-02–07 + API review và tài khoản đủ điều kiện                | Kiểm read/webhook/send/media riêng; không dùng quyền Content Posting thay quyền messaging                                                                |
| MC-10 | TikTok Shop Customer Service                                                        | MC-02–07 + phạm vi Customer Service phù hợp thị trường/app     | Inbox Shop độc lập DM; quyền đơn hàng/chat tách; order mapping có bằng chứng nếu dùng                                                                    |
| MC-11 | Hồ sơ quyền Shopee và quyết định khả thi                                            | Song song MC-01; có truy cập tài liệu app                      | Xác nhận quyền, endpoint, push/poll, lịch sử và giới hạn gửi. Không đủ quyền: giữ blocked, không dựng bot thay thế                                       |
| MC-12 | Adapter Shopee seller chat                                                          | MC-11 đạt + MC-02–07                                           | Bộ đọc/gửi/đối soát đạt đúng capability được cấp, không tuyên bố phủ hộp thư người mua                                                                   |
| MC-13 | Rollout nhỏ và vận hành nhiều tài khoản                                             | Từng adapter đạt nghiệm thu độc lập                            | Theo dõi lag/gap/expiry/unknown; backup/restore và xóa xuyên lớp; rollback từng adapter                                                                  |
| MC-R1 | Hồ sơ nghiên cứu Zalo cá nhân/client: version, nguồn, tương thích phiên và giới hạn | Ngoài rollout; chưa có quyền chạy tài khoản thật trong lát này | Kết luận có/không khả thi, không chọn dependency hoặc bật kết nối chỉ nhờ demo login                                                                     |

MC-09, MC-10 và MC-11 có thể nghiên cứu quyền song song; không tạo phụ thuộc dây chuyền khiến Shopee chờ TikTok được duyệt. Tách PR theo lát và tuân thủ hàng đợi hiện có; không mở nhiều PR phụ thuộc vào một base chưa merge.

## 6. Tiêu chí nghiệm thu dùng chung

Các tiêu chí này là yêu cầu cho code tương lai, không phải test đã chạy trong PR tài liệu.

| ID       | Tình huống                                                           | Kết quả bắt buộc                                                                                                                              |
| -------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-MC-01 | Cùng external message/conversation ID ở hai workspace hoặc tài khoản | Không lẫn bản ghi; người/AI của workspace A không đọc hoặc gửi qua B                                                                          |
| AC-MC-02 | Đăng nhập thành công nhưng thiếu scope messaging                     | Hiện thiếu quyền, không báo sync thành công rỗng và không gọi đường gửi                                                                       |
| AC-MC-03 | Webhook giao lặp, đến sau backfill hoặc đến sai thứ tự               | Một danh tính tin; phiên bản/trạng thái đúng; lưu lần giao/sự kiện theo nghĩa riêng                                                           |
| AC-MC-04 | Crash sau tiếp nhận bền vững nhưng trước chuẩn hóa                   | Job tiếp tục được; không ACK rồi làm mất tin; poison event có trạng thái điều tra                                                             |
| AC-MC-05 | Token hết hạn hoặc bị thu hồi khi còn job chờ                        | Dừng thao tác không còn quyền; UI nêu nguyên nhân; reconnect giữ đúng identity; refresh/rotate song song không ghi đè token mới bằng token cũ |
| AC-MC-06 | API chỉ trả được một phần lịch sử hoặc cursor bị hết hạn             | Coverage/gap hiện rõ; AI không nói đã đọc toàn bộ; có thủ tục resume/backfill                                                                 |
| AC-MC-07 | Media hết hạn, không có quyền tải hoặc loại thẻ chưa hỗ trợ          | Lưu metadata/trạng thái trung thực; không thay bằng nội dung rỗng như đã đọc đủ                                                               |
| AC-MC-08 | Hai người bấm gửi cùng nháp, worker retry hoặc timeout sau gửi       | Dùng action ledger; không gửi lại khi unknown; đối soát không kết luận chỉ bằng text hash                                                     |
| AC-MC-09 | Quyền gửi/cửa sổ thay đổi sau khi nháp được duyệt                    | Kiểm lại lúc thực thi; chặn nếu không đủ; không dùng policy mặc định của kênh khác                                                            |
| AC-MC-10 | Tin chứa yêu cầu đổi người nhận, lấy token hoặc vượt quyền           | Nội dung chỉ là dữ liệu cho AI; không làm thay đổi phạm vi hành động                                                                          |
| AC-MC-11 | Xóa dữ liệu rồi nhận webhook trễ hoặc chạy backfill                  | Không tái nhập trái yêu cầu; xóa lan tới blob/index/summary/cache trong phạm vi quy định                                                      |
| AC-MC-12 | Tắt một adapter hoặc rollback bản triển khai                         | Các adapter khác tiếp tục; dữ liệu còn đọc/xuất được theo quyền; migration có đường lùi                                                       |

Với mỗi adapter, báo riêng: kiểm contract bằng dữ liệu tổng hợp, kiểm tích hợp app thử và bằng chứng trên tài khoản được ủy quyền. Không lấy test mock xanh làm chứng nhận live.

## 7. Hồ sơ bằng chứng và vận hành

Hồ sơ kiểm quyền gồm tên kênh, môi trường/thị trường, phiên bản API/adapter, thời điểm kiểm, app/account đã che định danh, scope thực cấp, thao tác đã thử, giới hạn lịch sử, trạng thái media, kết quả gửi/đối soát và link tài liệu nguồn. Bí mật hoặc dữ liệu người dùng thật không nằm trong Git.

Chỉ số cần theo dõi: lần sync thành công cuối, độ trễ ingest, khoảng mất dữ liệu, lỗi chữ ký, duplicate event, lỗi quyền/token, tỷ lệ gửi bị chặn, số `send_unknown` và tuổi của chúng. Không dùng tổng số tin tăng làm bằng chứng rằng lịch sử đủ.

Rollout theo connector và workspace: đọc trước, nháp sau, gửi cuối. Dừng nhận mới/gửi mới của adapter khi thu hồi quyền; dữ liệu cũ theo retention và yêu cầu xóa. Rollback code không tự đảo giao dịch đã gửi ra nền tảng; action ledger phải giữ đủ bằng chứng để đối soát.

## 8. Việc cần có trước khi triển khai thật

- Một Page hoặc OA và app thử được cấp quyền; cấu hình webhook HTTPS do hệ thống vận hành quản lý.
- Quyết định phạm vi F-002/F-003 theo MC-01; xác nhận loại tài khoản và thị trường cho từng kênh.
- TikTok: quyền Business Messaging và Customer Service đánh giá riêng; Shopee: truy cập tài liệu/quyền Chat API thật.
- Chính sách lưu dữ liệu của pilot và lựa chọn AI đã có trong workspace. Không tạo API key, thuê dịch vụ hoặc bật cloud từ bản kế hoạch này.
- Nếu nghiên cứu client cá nhân: chốt lại scope và điều kiện dùng tài khoản thử trước mọi thực nghiệm; không tự mở rộng D-039/D-040.

## Hồ sơ quyền MC-01

Theo [kế hoạch D-066](../../autopilot/PLAN-harden-2026-12-03-facebook.md), thử đọc tin Messenger cho một Facebook Page tại Việt Nam. Chưa xác minh trên app và Page thật. Có thể kiểm thử cục bộ với dữ liệu giả. Không lưu token, nội dung tin hay thông tin định danh vào hồ sơ.

| Hạng mục | Bằng chứng cần có trước khi bật | Trạng thái |
| --- | --- | --- |
| Quyền đọc | Phiên bản API, vai trò người cấp, phạm vi quyền đã cấp và kết quả kiểm tra đúng Page | Chưa xác minh |
| Lịch sử | Khoảng thời gian đọc được, phân trang, cách báo thiếu quyền và giới hạn dữ liệu | Chưa xác minh |
| Loại nội dung | Ghi nhận loại tin API trả về. Kiểm tin văn bản, tin chỉ có tệp và loại chưa hỗ trợ. Xác nhận giao diện giữ định danh nguồn và báo đúng trạng thái. | Chưa xác minh |
| Webhook | Đăng ký trên Page thử, kiểm chữ ký trên dữ liệu gốc, nhận lặp và đối chiếu với lịch sử theo workspace và Page | Đã kiểm chữ ký cục bộ ở T-635, chưa thử nhận thật |
| Thu hồi quyền | Dừng việc đang chờ, kết nối lại không tạo bản sao | Chưa xác minh |

Theo D-169, chỉ mở đọc khi hoàn tất các mục trên và đạt cổng MC-01. Quyền gửi thuộc MC-07 và phải được xét riêng.

## 9. Hoàn thành lát tài liệu này

Kế hoạch được coi là đã đưa vào repo khi: tệp nghiên cứu có nguồn/ngày và mức xác minh; roadmap bám nền code hiện tại; README/kế hoạch nền có liên kết; quyết định và CHANGELOG được cập nhật; kiểm tài liệu và cổng của repo được ghi nhận trung thực; commit được đẩy lên nhánh và có PR nháp để xem thay đổi. Việc này không chứng nhận các connector đã hoạt động.
