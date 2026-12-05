# Kế hoạch tích hợp tin nhắn Zalo, Facebook, TikTok và Shopee

- Sản phẩm/repo: **X-Workspace**, trước đây là Social-Manager; bản kế hoạch sản phẩm gốc dùng tên X-Working.
- Ngày: **2026-12-01**, múi giờ Asia/Ho_Chi_Minh.
- Bổ sung **2026-12-06**: tích hợp công cụ agent theo **D-075** và [ADR-0012 (đề xuất)](../../adr/0012-agent-integration-boundaries.md), hòa nhập nền F-008 tại `56eb14213ade9b151d9483d12ea190aa96764a77` (PR #92); giữ các kế hoạch MC/RM/HT hiện có.
- Trạng thái: **kế hoạch mở rộng adapter nguồn khách hàng và profile AG; chưa nghiệm thu tài khoản/runtime thật**. Nền giao việc Hermes + Telegram của F-008 đã có mã, tắt mặc định; không đồng nghĩa các profile AG đã hoàn tất.
- Quyết định: **D-052** trong [sổ quyết định](../../autopilot/DECISIONS.md). Giữ [ADR-0002](../../adr/0002-x-workspace-direction.md) và [ADR-0007](../../adr/0007-modular-monolith.md).
- Nền đã đọc: `main` tại [`8366c30c65ec76e77e9314f13b2a533c0d43d4fe`](https://github.com/www-donghanhcungban-org/X-Workspace/tree/8366c30c65ec76e77e9314f13b2a533c0d43d4fe).
- Nền đối chiếu cho phần agent: `main` tại [`25ee146457973b382b51da645686ce759e264c4d`](https://github.com/www-donghanhcungban-org/X-Workspace/tree/25ee146457973b382b51da645686ce759e264c4d); các quan sát mã trong §2/§5.1 đã đọc lại ở mốc này. Nguồn công cụ và mức xác minh ở §10.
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
5. **AI tiếp tục tạo bản nháp trước.** Gửi trả lời khách đi qua policy và `action_ledger`/`OUTBOUND_LIVE`. Thông báo nhiệm vụ owner dùng `agent_deliveries`/`AGENT_TASKS_ENABLED` của F-008; không ép vào nháp khách hàng. Lát tài liệu này không bật công tắc, tự động trả lời, dịch vụ trả phí hoặc tài khoản thật.
6. **API không chính thức chỉ là hạng mục nghiên cứu khả thi.** Chưa chọn `zca-js` làm phụ thuộc sản phẩm. Giữ các loại trừ của D-039/D-040; không biến Companion thành cách đi vòng quyền nền tảng.
7. **Một nơi quản lý dữ liệu, quyền và điều phối.** X-Workspace giữ vai trò này; browser/Companion là công cụ theo workflow. Hermes đã có nền F-008; profile đọc dữ liệu workspace theo AG-04 còn cần nghiệm thu. OpenClaw là edge tùy chọn, JAVIS OS cung cấp ý tưởng UX/playbook. Chỉ thêm phần đáp ứng nhu cầu đã đo.

`PROJECT.md` §2 hiện đặt gọi trực tiếp API từng nền tảng ngoài MVP. Vì vậy, roadmap dưới đây là phần mở rộng được ghi nhận, không phải tuyên bố MVP đã đổi. Trước lát triển khai native adapter đầu tiên, cập nhật `PROJECT.md`, `SCOPE.md` và spec F-002/F-003 theo quy trình hiện có; nêu phạm vi thêm, mục bị hoãn và tiêu chí nghiệm thu. Các quyết định đã chốt về tên X-Workspace và một codebase được giữ nguyên.

## 2. Nền hiện tại và phần còn thiếu

Các quan sát dưới đây là đọc mã tại mốc đối chiếu 2026-12-06, không phải bằng chứng chạy production.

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
| Module và quyền     | `src/modules/`, registry và `requireFeature`; kiểm quyền server theo từng dịch vụ                | Worker/công cụ mới phải kiểm module và phạm vi actor ở cả lúc nhận lẫn lúc chạy; bật module không tự cấp quyền nguồn hoặc quyền cửa hàng |
| Agent/công cụ | `ModelPort` nhận/trả chữ; F-008 có TaskService/`AgentRuntimePort` và nền Hermes + Telegram | Chưa có profile đọc dữ liệu workspace theo AG-04 hoặc browser/Companion/OpenClaw được nghiệm thu; nền F-008 chưa nghiệm thu runtime/bot thật |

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
- Giữ action ledger bền vững và cơ chế worker quét hành động chờ hiện có (`src/actions/ledger.ts`, `src/jobs/runner.ts`). Chưa coi intent và một job pg-boss riêng đã được chèn cùng transaction; nếu chuyển sang enqueue theo action phải đặc tả và kiểm tính nguyên tử. API chấp nhận yêu cầu chưa đồng nghĩa đã gửi hoặc đã giao tới người nhận.
- Timeout, mất kết nối hoặc phản hồi không rõ sau side effect: `send_unknown`, không retry mù. Đối soát bằng ID/receipt có căn cứ; khớp nội dung/thời gian chỉ là tín hiệu, không đủ kết luận khi có nhiều tin giống nhau.
- Nếu provider hỗ trợ idempotency, dùng khóa gắn action và kiểm giới hạn hiệu lực; nếu không, không hứa gửi “exactly once” trên mạng. MC-07 phải làm rõ [ADR-0006](../../adr/0006-outbound-actions.md) khi nâng quy tắc đối soát từ hash/thời gian sang receipt và xử lý kết quả mơ hồ; không âm thầm thay hợp đồng đang có.
- AI nhận nội dung tin như dữ liệu; không được đổi đích gửi hoặc dùng token provider. Giữ `ModelPort`, kiểm schema, trích dẫn, redaction và lựa chọn cloud theo workspace.
- Lát đầu chỉ nhận tin và soạn nháp. Gửi do người bấm là cổng riêng; tự động gửi là giai đoạn sau với phạm vi/tình huống rõ ràng, không mặc định bật cho mọi kênh.

### 4.5 Vòng đời dữ liệu

Kế thừa retention/xóa/xuất hiện có và bổ sung payload, attachment, summary hoặc index mới vào cùng vòng đời. Không biến mục tiêu lịch sử dài hạn thành lưu vô hạn mọi tin của khách. Ngắt kết nối, thu hồi quyền và yêu cầu xóa là ba thao tác có ngữ nghĩa riêng.

Xóa theo phạm vi đã xác định phải đi xuyên lớp dẫn xuất; xử lý webhook đến trễ hoặc backfill nhập lại dữ liệu đã xóa bằng dấu ngăn tái nhập tối thiểu nếu được phép giữ. Bản sao lưu áp dụng lịch hết hạn và thủ tục khôi phục có tombstone; không tuyên bố xóa tức thì khỏi backup bất biến. Không đưa token, cookie, nội dung thật hoặc payload khách hàng vào repo/bằng chứng CI.

### 4.6 Vai trò của từng thành phần trong X-Workspace

Bảng phân công giữ một hub, Postgres/Drizzle, pg-boss và kho bằng chứng theo ADR-0002/0007. Nền Hermes/Telegram F-008 đã có mã; profile AG-04, browser/Companion và OpenClaw vẫn là phần bổ sung cần triển khai/nghiệm thu.

| Thành phần | Vai trò được chọn cho kế hoạch | Ranh giới và điều kiện sử dụng |
| --- | --- | --- |
| X-Workspace | Nguồn chính cho workspace, quyền, module, bằng chứng, tri thức và job | Gửi khách qua `action_ledger`, task qua TaskService, thông báo owner qua `agent_deliveries`; mọi tác vụ có actor/workspace, không tạo nguồn quyền ngoài hub |
| AI Gateway + `ModelPort` | Hỏi đáp, tóm tắt, soạn nháp, chọn model qua adapter hiện có | Giữ hợp đồng văn bản vào/ra; kiểm nguồn, schema, redaction, consent và ngân sách; không dùng `AI_BASE_URL` như cơ chế cắm một agent tùy ý |
| Adapter API | Đọc/đồng bộ/gửi trên capability đã được cấp | Ưu tiên đường có API và receipt kiểm được; xác minh từng channel/app/account |
| `agent-browser` | Workflow cần thao tác trên trang web đã được cấp quyền [A1] | Adapter theo workflow với danh sách đích/thao tác cho phép, session riêng; mọi ghi vẫn qua ledger; không coi thiếu scope API là quyền tự chuyển sang UI |
| Companion Windows + `agent-desktop` CLI | Workflow ứng dụng desktop mà API/browser không đáp ứng [A2–A3] | Kế thừa xw-5/H9, ghép nối và thu hồi thiết bị; kiểm đúng app/account/đích và observation sau thao tác; máy phải đáp ứng điều kiện interactive session |
| Hermes | Runtime của F-008; mở rộng TaskService/`AgentRuntimePort` cho profile AG-04 nhiều bước [A4–A6] | Profile đọc dữ liệu workspace cần enforcement và nghiệm thu riêng; không cấp token gửi, DB, shell/browser mã tùy ý, cron hoặc memory có thẩm quyền. Nền hiện có chưa phải sandbox chỉ đọc |
| OpenClaw | Edge tùy chọn nhận yêu cầu từ kênh hoặc thiết bị [A7–A9] | Ánh xạ caller vào command identity/TaskService, dùng delivery contract đúng miền; không thêm scheduler, consumer của cùng bot hoặc đường gửi thứ hai; cần cách ly trust boundary |
| JAVIS OS | Tham khảo cách trình bày agent theo vai trò, workflow, ghi nhớ và công việc định kỳ [A10] | Chuyển ý tưởng phù hợp thành playbook/UI của các module hiện có; không đưa toàn bộ nền, memory hay lịch chạy thứ hai vào sản phẩm |

"Javis" ở đây được hiểu là **JAVIS OS** đã khảo sát; nếu chọn một dự án trùng tên khác phải đọc lại nguồn trước khi chọn adapter. Plugin Zalo Bot của một nền agent không chứng minh quyền Zalo OA hoặc inbox cá nhân. Tích hợp Zalo cá nhân của OpenClaw/JAVIS dựa trên đường không chính thức vẫn thuộc **MC-R1**, không được nâng thành kênh rollout chỉ vì cài được plugin [A8–A10].

### 4.7 Hợp đồng công cụ, worker và kiểm quyền

**Chọn đường thực thi trước side effect.** Hub chọn API, browser hoặc desktop theo capability và workflow đã được phép. Ghi vào action loại adapter, phiên bản workflow, app/account/channel/conversation, phiên bản nháp và hash nội dung đã duyệt. Đổi đích/nội dung hoặc chuyển sang đường có quyền khác phải xét lại policy và sự duyệt. Nếu API/UI timeout sau khi có thể đã gửi, giữ cùng action ở `send_unknown`; không tự thử lại bằng đường còn lại. `ok: true` hoặc `delivered_unverified` của công cụ chưa đủ để xác nhận đã gửi [A2].

**Không biến `ModelPort` thành agent có toàn quyền.** Dùng lại TaskService và `AgentRuntimePort` của F-008, đã có capabilities/submit/snapshot/stop. AG-04 mở rộng contract/policy cho context có workspace/actor, mục đích, nguồn được phép, phiên bản policy, công cụ, budget/deadline và truy vết; tái dùng task/run/idempotency mapping. Output có schema, trạng thái, tham chiếu nguồn có phiên bản, usage và đề xuất. Hub kiểm quyền, schema và mức hỗ trợ của nguồn trước nhập kết quả; không tạo port hoặc task ledger song song.

**Profile AG-04 đọc dữ liệu workspace phải chỉ đọc.** F-008 chưa tự đưa inbox/evidence vào Hermes; Runs API không có tool allowlist theo request, tên profile/runtime ID không chứng minh sandbox. AG-04 chỉ cấp API đọc/tìm kiếm của hub đã kiểm quyền; không cấp shell, browser thực thi mã tùy ý, DB/token connector hoặc công cụ gửi. Delegation/structured output không thay enforcement bằng broker/môi trường hoặc kiểm schema/nguồn tại hub [A4–A5]. Memory/skill là dữ liệu phụ có scope, phiên bản và vòng đời xóa; không mở rộng quyền hoặc dùng chung giữa các workspace khác phạm vi tin cậy [A6].

F-008 đã kiểm consent `agent_tasks`/`ai_cloud` và che PII của lệnh trước submit, kể cả URL Hermes loopback. Chưa có bằng chứng các guard đó kiểm toàn bộ model/tool egress, usage hoặc nguồn workspace bên runtime; AG-01/HT-00 bổ sung phần này.

**Nơi xử lý dữ liệu được xác định xuyên các lượt gọi.** Endpoint ở localhost nhưng gọi model/tool cloud phải áp consent, che dữ liệu, disclosure và ngân sách như xử lý bên ngoài. Ghi provider/model/đích xử lý thực tế, usage của tác vụ cha và con; không tính phần usage thiếu là 0. Nếu không xác định được đích hoặc không cưỡng chế được ngân sách thì chưa mở đường đó cho dữ liệu công việc thật. AG-01 cập nhật hợp đồng của ADR-0005 trước khi dùng proxy hoặc worker mới.

**Một nơi điều phối task.** Dùng TaskService và vòng đời F-008/HT; hub giữ job, lease, retry, cancel và kết quả được chấp nhận. Worker không tự bật cron hoặc gửi báo cáo ngoài delivery contract của hub. Yêu cầu hủy hoặc tắt `AGENT_TASKS_ENABLED` chưa chứng minh Hermes đã dừng; thu hồi quyền có thể chặn, đối soát run/effect đang bay và không dùng kết quả hết quyền tạo hành động mới. Receipt muộn của hành động đã thực hiện vẫn được kiểm/ghi đúng ledger. Không chạy bản thay thế có thể nhân side effect. Dùng topology Hermes ở ADR-0011; tiến trình mới ngoài topology đó cần bằng chứng cách ly theo ADR-0007.

**Module và dữ liệu có phạm vi riêng.** Tái sử dụng registry/`requireFeature` và [kế hoạch module](../2026-12-03-business-modules-plan/working.md); kiểm module/playbook và quyền actor khi nhận task, khi đọc nguồn, khi chạy và khi nhập kết quả. Mỗi tool phải giữ phạm vi workspace, nguồn và cửa hàng/vùng nếu có; bật module không cấp thêm vai trò hoặc quyền của tài khoản kết nối. Thu hồi quyền hoặc tắt module phải chặn job đang chờ, kết quả đến muộn và memory được dùng lại.

## 5. Lộ trình theo lát có thể nghiệm thu

Đây là backlog mở rộng MC/AG; lát tài liệu này không triển khai các mục đó. Phần nền F-008 và tiến độ HT được giữ ở kế hoạch giao việc, không coi cả HT đã hoàn tất. Mốc thời gian phụ thuộc quyền nền tảng; mỗi lát chuyển thành PLAN/task với lệnh kiểm cụ thể.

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

### 5.1 Cổng nền trước khi tăng quyền tự chủ

Đây là các khoảng thiếu đọc từ mã ở mốc 2026-12-06; chưa phải lỗi đã sửa. Gắn vào lát hiện có để tránh làm lại nền theo một roadmap khác.

| Ưu tiên | Khoảng thiếu và bằng chứng mã | Lát chịu trách nhiệm | Điều kiện qua cổng |
| --- | --- | --- | --- |
| 1 | `openai-compat.ts` suy `local` từ hostname; `gateway.ts` dùng cờ này cho consent/redaction. Proxy local có upstream cloud cần hợp đồng bổ sung | AG-01/HT-00; xw-3/MC-06 | Đích xử lý và usage xuyên lượt gọi được kiểm; cloud không bypass consent/redaction chỉ vì URL local; không mở adapter chưa xác định được egress |
| 2 | `requestSend` trong `src/actions/ledger.ts` lấy `currentVersion`; yêu cầu duyệt phải khóa đúng phiên bản/đích người dùng đã xem | MC-07/RM-01/02, xw-4 | Duyệt gắn draft ID/version, content hash, account/channel/conversation, context/policy version; sửa hoặc đổi đích buộc xét lại; dispatch so với đích đã đóng băng |
| 3 | Đối soát hiện có so outgoing text hash và thời gian; có thể gặp nhiều tin giống nhau | MC-07/RM-03; cập nhật ADR-0006 | Receipt/message ID gắn đúng account/conversation/action và trạng thái nguồn; bằng chứng yếu chỉ là ứng viên, không tự `confirmed`; unknown không retry qua adapter khác |
| 4 | `src/conversations/coverage.ts` chủ yếu báo lần sync và số đếm; AI cần phạm vi thời gian, gap, lịch sử nguồn và media | MC-03/05/06; RM-04/05/06 | UI và context AI nhận cùng coverage; nêu rõ khoảng chưa đọc, media chưa xem và dữ liệu lỗi thời, không suy đủ lịch sử từ số lượng tin |
| 5 | Capability `dm`/platform và policy chung chưa đủ diễn tả từng app/account/channel | MC-01/02/07; RM-02 | Read/receive/backfill/send/media riêng; Bot/OA/personal và TikTok Business/Shop tách; kiểm lại quyền tại dispatch và khi thu hồi |

Năm cổng này dùng backlog RM/HT đã có, không tạo bộ sửa ledger/coverage thứ hai. MC-01 và việc làm rõ AG-01 có thể bắt đầu song song. MC-07 triển khai và kiểm các cổng 2/3/5; chỉ bật gửi hoặc rollout sau khi các cổng đạt. Browser/desktop có ghi cũng dùng đúng các điều kiện đó. Các tuyến model trực tiếp hiện có không bị thay thế bởi Hermes.

### 5.2 Lát bổ sung cho agent và công cụ

Các ID AG mở rộng MC và ánh xạ vào xw/RM/HT. Tất cả phần bổ sung AG còn **planned**; giữ phiên bản và code nền F-008, chưa chọn dependency hoặc bật kết nối mới trong lát này.

| Lát | Phần bổ sung và ánh xạ | Phụ thuộc | Cổng kết thúc |
| --- | --- | --- | --- |
| AG-01 | Nơi xử lý dữ liệu, consent/redaction và budget/usage xuyên lượt gọi; nối xw-3/MC-06, HT-00 và ADR-0005 | Đọc guard Q&A và F-008; spec trước code | Proxy local gọi cloud bị kiểm đúng; không suy guard đầu vào F-008 đã phủ model/tool trong Hermes; đích/usage chưa rõ chặn đường dữ liệu mới; AC-MC-13/23 |
| AG-02 | Execution adapter và một workflow web bằng `agent-browser`; xw-4 | API đã cấp quyền chưa đáp ứng; scope/workflow xác minh; ghi/gửi cần MC-07 và RM-01/02/03 | Đúng app/account/đích; observation/receipt có provenance; timeout không đổi tuyến gửi; AC-MC-14/15/16/22 |
| AG-03 | Companion Windows + `agent-desktop` CLI theo xw-5 | Spec thiết bị/pairing/thu hồi, máy thử phù hợp; có nhu cầu desktop; ghi/gửi cần MC-07 và RM-01/02/03 | Một workflow allowlist; desktop khóa/UAC/sai đích dừng đúng; receipt/unknown được đối soát; AC-MC-15/16/19/22 |
| AG-04 | Mở rộng TaskService/`AgentRuntimePort` cho Hermes đọc dữ liệu workspace; HT-00/03/06/08, xw-3/xw-5 | AG-01, baseline đọc/AI, nhu cầu và tập đánh giá; ADR-0012 được chấp nhận cho phần bổ sung | Enforcement chỉ đọc, context có quyền, schema/provenance, budget/deadline/cancel, retention/export/delete và eval đạt; không dựng port/ledger mới; AC-MC-17/18/19/20/21/23 |
| AG-05 | OpenClaw như edge cho một kênh/thiết bị, dùng lại command identity, TaskService/delivery contract | Nhu cầu ngoài ingress hiện có, danh tính/quyền kênh đã xác minh; AG-01 nếu có AI; gửi khách cần MC-07/RM, thông báo owner theo HT | Không có consumer bot/cron/đường gửi hoặc memory vượt hub; isolation/dedup đúng; AC-MC-16/19/20/21 |

Chọn **một** workflow API/web/desktop cho pilot nghiệp vụ; AG-02 và AG-03 không bắt buộc cùng làm. AG-05 không phụ thuộc profile AG-04; có thể không chọn cả hai phần mở rộng nếu nền trực tiếp đáp ứng. Không đảo ngược lựa chọn nền Hermes F-008. Ý tưởng JAVIS về vai trò, nguồn, duyệt nháp và lịch sử chạy nối MC-06/07/RM và playbook module, không cần cài JAVIS OS.

Thứ tự cho dữ liệu nghiệp vụ: **MC-01–06 → MC-07/RM → một workflow UI khi cần → profile AG-04 hoặc edge theo nhu cầu**. Đây không phải điều kiện trì hoãn nền F-008 đã có mã. AG-01/HT-00 chặn mở đường dữ liệu mới khi egress/budget chưa được kiểm; MC-R1 vẫn ngoài rollout.

Trước mỗi pilot công cụ/worker, chốt tập tình huống đại diện và ca lỗi, baseline hiện có, ngân sách, tiêu chí chất lượng và ngưỡng chấp nhận. Báo tỷ lệ hoàn thành có bằng chứng, độ trễ p50/p95, số bước cần người can thiệp, chi phí/usage mỗi task, tỷ lệ thiếu nguồn và unknown. Chỉ chọn thêm nền khi lợi ích đo được đáp ứng mục tiêu đã chốt và toàn bộ cổng quyền/dữ liệu đạt; chưa có benchmark X-Workspace để tuyên bố Hermes hoặc OpenClaw tốt hơn cho mọi việc.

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
| AC-MC-13 | Endpoint local chuyển tiếp nội dung sang model/tool cloud | Consent, redaction, disclosure và ngân sách theo đích thực; không xác định được đích thì chặn đường mới trước khi truyền dữ liệu |
| AC-MC-14 | Người duyệt phiên bản A rồi nháp/nội dung/context thay đổi trước khi gửi | Không gửi phiên bản B bằng sự duyệt A; kiểm phiên bản/hash và xét lại policy, yêu cầu duyệt lại khi nội dung/đích đã đổi |
| AC-MC-15 | Account/channel/conversation hoặc đích UI khác với action đã duyệt | Chặn trước side effect; không suy danh tính chỉ từ tên hiển thị; audit ghi nguyên nhân an toàn |
| AC-MC-16 | API hoặc UI timeout sau khi có thể đã gửi; agent đề xuất chuyển tuyến | Giữ action ở `send_unknown`, không gửi lại qua API/browser/desktop/kênh riêng; dùng receipt và đối soát đúng ngữ nghĩa |
| AC-MC-17 | Worker trả sai schema, nguồn không tồn tại/ngoài quyền hoặc citation không hỗ trợ kết luận | Hub từ chối hoặc đánh dấu cần kiểm, không nhập như kết quả đã xác minh; schema/citation hợp lệ không tự chứng minh nội dung đúng |
| AC-MC-18 | Deadline/cancel hết trong khi worker còn chạy hoặc nộp kết quả muộn | Thu hồi quyền task, không dùng kết quả muộn tạo hành động mới; receipt của hành động đã thực hiện vẫn được kiểm/ghi để đối soát; chỉ báo cancelled khi xác minh dừng, còn chưa rõ phải thể hiện trung thực |
| AC-MC-19 | Module bị tắt hoặc actor mất quyền workspace/nguồn/cửa hàng sau khi task xếp hàng | Kiểm lại ở server, chặn task/tool/kết quả không còn quyền; session thiết bị hoặc edge không mở rộng phạm vi |
| AC-MC-20 | Prompt hoặc skill trong profile chỉ đọc yêu cầu shell, gửi tin, lấy token hay tạo cron | Tool/môi trường từ chối bằng cơ chế thực, không chỉ prompt; không có credential hoặc đường side effect thay thế |
| AC-MC-21 | Nguồn bị xóa/thu hồi nhưng summary, memory, trace hoặc skill vẫn tham chiếu | Không dùng lại nội dung ngoài quyền; xóa/hết hạn dữ liệu dẫn xuất theo vòng đời và giữ provenance tối thiểu hợp lệ |
| AC-MC-22 | Tool báo `ok: true`/`delivered_unverified`, desktop khóa hoặc target mơ hồ | Không tự confirmed; đọc observation/receipt hoặc giữ unknown, dừng khi điều kiện thực thi không đạt |
| AC-MC-23 | Worker có nhiều lượt gọi con, usage thiếu hoặc vượt budget đã cấp | Gộp usage theo task, phần thiếu là unknown; dừng cấp lượt gọi mới tại giới hạn, không báo chi phí 0 hoặc tiếp tục vô hạn |

Với mỗi adapter, báo riêng: kiểm contract bằng dữ liệu tổng hợp, kiểm tích hợp app thử và bằng chứng trên tài khoản được ủy quyền. Không lấy test mock xanh làm chứng nhận live.

## 7. Hồ sơ bằng chứng và vận hành

Hồ sơ kiểm quyền gồm tên kênh, môi trường/thị trường, phiên bản API/adapter, thời điểm kiểm, app/account đã che định danh, scope thực cấp, thao tác đã thử, giới hạn lịch sử, trạng thái media, kết quả gửi/đối soát và link tài liệu nguồn. Bí mật hoặc dữ liệu người dùng thật không nằm trong Git.

Chỉ số cần theo dõi: lần sync thành công cuối, độ trễ ingest, khoảng mất dữ liệu, lỗi chữ ký, duplicate event, lỗi quyền/token, tỷ lệ gửi bị chặn, số `send_unknown` và tuổi của chúng. Không dùng tổng số tin tăng làm bằng chứng rằng lịch sử đủ.

Rollout theo connector và workspace: đọc trước, nháp sau, gửi cuối. Dừng nhận mới/gửi mới của adapter khi thu hồi quyền; dữ liệu cũ theo retention và yêu cầu xóa. Rollback code không tự đảo giao dịch đã gửi ra nền tảng; action ledger phải giữ đủ bằng chứng để đối soát.

Với agent/công cụ, bổ sung phiên bản binary/image/adapter/workflow, nguồn tải và xác minh artifact, profile quyền, nơi xử lý dữ liệu, budget, usage cha/con, lease/cancel, receipt và kết quả baseline. Không thu thập toàn bộ màn hình, cookie, lịch sử phiên hoặc nội dung prompt vào log vận hành; evidence cần thiết áp quyền và retention của workspace. Phiên bản sẽ được chọn và xác minh ở lát triển khai, không tự dùng tag `latest` từ nghiên cứu này.

## 8. Việc cần có trước khi triển khai thật

- Một Page hoặc OA và app thử được cấp quyền; cấu hình webhook HTTPS do hệ thống vận hành quản lý.
- Quyết định phạm vi F-002/F-003 theo MC-01; xác nhận loại tài khoản và thị trường cho từng kênh.
- TikTok: quyền Business Messaging và Customer Service đánh giá riêng; Shopee: truy cập tài liệu/quyền Chat API thật.
- Chính sách lưu dữ liệu của pilot và lựa chọn AI đã có trong workspace. Không tạo API key, thuê dịch vụ hoặc bật cloud từ bản kế hoạch này.
- Nếu nghiên cứu client cá nhân: chốt lại scope và điều kiện dùng tài khoản thử trước mọi thực nghiệm; không tự mở rộng D-039/D-040.
- Browser/Companion: một workflow và thiết bị/tài khoản được ủy quyền, phạm vi đọc/ghi rõ; Windows có interactive session đáp ứng điều kiện công cụ. Worker/edge: spec và hồ sơ cách ly/egress được kiểm trước cấp dữ liệu, không cấp token thật từ lát kế hoạch.

## 9. Hoàn thành lát tài liệu này

Kế hoạch được coi là đã đưa vào repo khi: tệp nghiên cứu có nguồn/ngày và mức xác minh; roadmap bám nền code hiện tại; README/kế hoạch nền có liên kết; quyết định và CHANGELOG được cập nhật; kiểm tài liệu và cổng của repo được ghi nhận trung thực; commit được đẩy lên nhánh và có PR nháp để xem thay đổi. Việc này không chứng nhận các connector đã hoạt động.

Với bổ sung ngày 2026-12-06: giữ ID MC/xw/RM/HT, code F-008 và D-072–074; thêm AG, AC-MC-13–23, D-075 và ADR-0012 đề xuất. Liên kết từ kế hoạch nền, tạo PR nháp theo FIFO; có PR đi trước thì giữ nhánh và lý do chờ, không báo đã merge hoặc CI đạt.

## 10. Nguồn cho phần agent và giới hạn xác minh — 2026-12-06

Các nguồn sau là tài liệu của dự án/nhà cung cấp, được đọc trong đợt khảo sát này. **DOC** chỉ xác nhận tài liệu mô tả khả năng; không phải kiểm tích hợp, benchmark hoặc bảo đảm chính sách của nền tảng nhắn tin.

| Mã | Nguồn chính thức | Kết luận dùng trong kế hoạch |
| --- | --- | --- |
| A1 | [agent-browser](https://agent-browser.dev/) | DOC: công cụ browser; adapter, allowlist và policy X-Workspace vẫn phải xây và kiểm |
| A2 | [agent-desktop: Observe, Act, Verify](https://agent-browser.dev/desktop/guides/observe-act-verify) | DOC: phải phân biệt kết quả lệnh với kết quả ứng dụng; quan sát và xác minh sau thao tác |
| A3 | [agent-desktop trên Windows](https://agent-browser.dev/desktop/platforms/windows) | DOC: điều kiện session Windows, giới hạn desktop khóa/UAC; không giả định máy chạy nền luôn điều khiển được |
| A4 | [Hermes delegation](https://hermes-agent.nousresearch.com/docs/user-guide/features/delegation) | DOC: giao việc con và structured output; hub phải kiểm kết quả, schema và quyền |
| A5 | [Hermes browser](https://hermes-agent.nousresearch.com/docs/user-guide/features/browser) | DOC: browser có công cụ thực thi mã; không mặc định coi toolset browser/terminal là chỉ đọc |
| A6 | [Hermes memory](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory), [skills](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills) | DOC: lưu nhớ và tạo/sửa skill; cần scope, vòng đời dữ liệu và kiểm thay đổi quyền tại hub |
| A7 | [OpenClaw trust model](https://docs.openclaw.ai/gateway/security/trust-model.md) | DOC: gateway có ranh giới tin cậy riêng; không coi session/agent là cô lập tenant mặc định |
| A8 | [OpenClaw Zalo bot](https://docs.openclaw.ai/channels/zalo.md), [Zalo personal](https://docs.openclaw.ai/channels/zalouser.md) | DOC: Bot và personal là hai đường khác nhau; personal thử nghiệm/không chính thức không chứng minh quyền OA hoặc toàn bộ lịch sử |
| A9 | [OpenClaw cron](https://docs.openclaw.ai/automation/cron-jobs.md), [sandboxing](https://docs.openclaw.ai/gateway/sandboxing.md) | DOC: có năng lực lịch chạy và sandbox cần cấu hình; profile edge phải chứng minh không vượt quyền hub |
| A10 | [JAVIS OS workflows](https://javisos.com/en/docs/agents-and-workflows/), [memory](https://javisos.com/en/docs/second-brain-memory-wiki/), [Zalo Agent MCP](https://javisos.com/en/docs/zalo-agent-mcp/) | DOC: tham khảo UX/workflow/memory; đường Zalo cá nhân không chính thức được giữ ở MC-R1 |

Phân công các công cụ vào những lớp nêu trên là **quyết định thiết kế của X-Workspace**, không phải tuyên bố nhà cung cấp đã hỗ trợ sẵn contract mở rộng của `AgentRuntimePort`, module policy, các ledger hoặc cơ chế xóa của dự án.
