# Nghiên cứu khả năng đọc và xử lý tin nhắn đa nền tảng

- Kiểm tra: **2026-12-01** (Asia/Ho_Chi_Minh).
- Phạm vi: Zalo, Facebook/Messenger, TikTok/TikTok Shop và Shopee, phục vụ [kế hoạch mở rộng X-Workspace](../work/2026-12-01-multichannel-messaging-plan/working.md).
- Phương pháp: đối chiếu tài liệu chính thức và mã repo; không đăng nhập tài khoản người dùng, không chạy API có credential thật, không gửi tin thử.
- Mức bằng chứng: **DOC** = tài liệu nền tảng; **MAINTAINER** = tác giả thư viện tự công bố; **CODE** = đọc mã X-Workspace; **UNKNOWN** = chưa xác minh đủ. Chưa có mức **LIVE** cho các adapter trực tiếp trong đợt này.
- Quyết định áp dụng: D-052; giữ ADR-0002/0007, D-039/D-040. Tên X-Working trong cuộc trao đổi là tên cũ của sản phẩm; repo hiện tại là `www-donghanhcungban-org/X-Workspace`.

## 1. Các kết luận cần sửa hoặc thu hẹp

| Nhận định dễ gây hiểu nhầm                                              | Kết luận dùng trong kế hoạch                                                                                                      |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Viết lại ứng dụng và đăng nhập được thì đọc được tất cả tin             | Xác thực, nhận tin mới, lấy lịch sử, giải mã/khôi phục dữ liệu và gửi phản hồi là các kiểm tra riêng                              |
| Mọi nền tảng có API thì đều đọc được inbox cá nhân                      | Phải phân biệt Page/OA, Business DM, Shop và personal; không dùng quyền của loại này cho loại khác                                |
| TikTok không có API nhắn tin                                            | Có Business Messaging API và TikTok Shop Customer Service API; cả hai cần quyền phù hợp [T1–T7]                                   |
| Có API đơn hàng thì có quyền chat Shopee/TikTok Shop                    | Không có bằng chứng cho phép suy như vậy; TikTok Shop có scope Customer Service riêng [T5]; Shopee cần xác minh quyền cụ thể [S3] |
| Một gateway mới với Redis/MinIO/Fastify là phương án mặc định           | Repo đã có provider/inbox/evidence/AI/actions và ADR giữ một monolith; dùng nền đó trước [C1–C4]                                  |
| Stored là kho dữ liệu đang chạy, Agent Desktop là bộ điều phối hiện tại | Kho bằng chứng nằm trong X-Workspace; Agent Desktop là công cụ của Companion dự kiến, hub giữ điều phối [C3–C4]                   |

Các dòng về thiết kế/kiểm thử là suy luận và quyết định kỹ thuật của dự án, không phải cam kết năng lực của nền tảng.

## 2. Zalo

### 2.1 Zalo OA — DOC

OA OpenAPI phục vụ tài khoản doanh nghiệp; cần App và quyền của OA. Token này không cấp quyền vào inbox Zalo cá nhân của quản trị viên [Z1].

Tài liệu lấy tin hội thoại mô tả `GET /v2.0/oa/conversation`, yêu cầu quyền quản lý tin nhắn người dùng và phân trang; mỗi request tối đa 10 tin. Đây là hội thoại giữa OA và một người dùng cụ thể, không phải bằng chứng lấy vô hạn mọi lịch sử [Z2].

Webhook tin đến có `msg_id`, người gửi/nhận, thời gian và loại sự kiện; chữ ký ở `X-ZEvent-Signature`. Adapter phải triển khai đúng công thức/biểu diễn dữ liệu được Zalo chỉ định và kiểm bằng fixture; không thay bằng công thức HMAC của provider khác [Z3].

Hướng dẫn Tin Tư vấn hiện phân biệt: OA OpenAPI gửi trong **7 ngày** từ tương tác đủ điều kiện; mốc **48 giờ** liên quan cửa sổ miễn phí/tính phí, không phải toàn bộ thời hạn gửi. Thời hạn UI OA Manager khác API. Không hardcode giá hoặc quota từ bài cũ vào kế hoạch; kiểm chính sách tại thời điểm triển khai [Z4].

### 2.2 Zalo cá nhân — MAINTAINER, chưa LIVE

`zca-js` tự mô tả là API không chính thức dựa trên mô phỏng Zalo Web. README có QR login, listener cho tin trực tiếp/nhóm và gửi tin; cũng nêu rủi ro hạn chế tài khoản và giới hạn một web listener mỗi tài khoản, mở Zalo trên trình duyệt có thể ngắt listener [Z5].

Đây là bằng chứng có hướng kỹ thuật để nghiên cứu, không xác nhận phiên bản hiện tại chạy ổn với tài khoản của chủ dự án. Chưa xác minh lịch sử cũ, coverage tệp, phục hồi phiên, xung đột đa thiết bị hoặc vận hành dài hạn. Kế hoạch chỉ ghi hồ sơ thử nghiệm tiềm năng, chưa thêm dependency hay đăng nhập.

## 3. Facebook/Messenger

### 3.1 Facebook Page — DOC

Meta có endpoint lấy hội thoại của Page, lấy tin trong hội thoại và đọc chi tiết Message. Page access token và quyền messaging là điều kiện; từng endpoint/khâu thiết lập có thể yêu cầu thêm quyền. App Review áp dụng khi truy cập dữ liệu của người không có vai trò thử nghiệm trong app [F1–F3].

Webhook/Send API là những phần riêng của Messenger Platform; việc đọc được không tự cho phép gửi ở mọi thời điểm. Khi triển khai, đối chiếu chính sách gửi hiện hành theo loại tương tác; không lấy policy của một provider trung gian làm toàn bộ policy native [F3].

### 3.2 Messenger cá nhân — không suy rộng API Page

Các API đã kiểm chứng nói trên phục vụ hội thoại với Page/tài khoản chuyên nghiệp, không phải API phổ thông để đọc toàn bộ inbox cá nhân [F1–F2]. Meta mô tả E2EE và secure storage dùng PIN/khóa để truy cập lịch sử trên thiết bị khác [F4]. Suy luận kỹ thuật: login mới chưa chứng minh đã có lịch sử được giải mã/khôi phục.

Không khẳng định mọi cách đọc qua endpoint hợp lệ đều bất khả thi; cũng không chọn một thư viện unofficial chưa kiểm chứng. Rollout của kế hoạch giữ phạm vi Page và các loại trừ D-039/D-040. Bản xuất dữ liệu được ủy quyền, nếu cần, theo luồng import riêng; không đổi nó thành webhook thời gian thực.

## 4. TikTok

### 4.1 Business Messaging — DOC

TikTok có API hội thoại/tin nhắn và Business Messaging webhook [T1–T2]. Tài liệu gửi yêu cầu developer có quyền Business Messaging, hoàn tất đánh giá dữ liệu/quyền riêng tư và tài khoản có Advanced Access hoặc Verified Business Account theo điều kiện tài liệu [T3].

Khả năng text, ảnh và các loại tin khác phải kiểm theo tài khoản/thị trường; không lấy quyền Content Posting hoặc TikTok Login làm quyền inbox. Read, webhook, backfill và send được xác minh riêng trên account. Không đưa quota gửi thành số cố định chung cho mọi kênh.

### 4.2 TikTok Shop — DOC, quyền theo app/thị trường

Customer Service API có liệt kê hội thoại, lấy tin, gửi và sự kiện tin mới [T4]. API gửi yêu cầu `seller.customer_service` cùng seller access token [T5]. Khả năng cấp API phụ thuộc category, loại app và thị trường [T6].

Tài liệu overview truy cập được nằm trên Partner Center thị trường US; dùng để xác nhận sản phẩm/capability tồn tại. **Không áp dụng ngưỡng số shop hoặc số API call ở tài liệu US thành điều kiện phổ quát cho Việt Nam.** Quyền thực tế phải kiểm trong Partner Center của app. Tài liệu Shop cũng phân biệt chat khách mua với DM của tài khoản TikTok marketing liên kết [T7].

### 4.3 Tài khoản cá nhân và Data Portability — DOC giới hạn vùng

Data Portability có dữ liệu lịch sử tin nhắn, cho chuyển dữ liệu một lần hoặc tiếp diễn khi được cho phép, nhưng tài liệu hiện chỉ bao phủ người dùng EEA/UK [T8]. Đây không phải bằng chứng về quyền vận hành inbox cá nhân tại Việt Nam. Không ghi “TikTok hoàn toàn không có API dữ liệu tin nhắn”, cũng không hứa live personal DM cho dự án.

## 5. Shopee

### 5.1 Điều xác minh được — DOC

Shopee Việt Nam nêu Open API cùng các công cụ Shopee Chat chính thức [S1]. Nguồn này xác nhận đường tích hợp chính thức tồn tại, **không** chứng minh mọi app/shop được cấp quyền đọc, lịch sử đầy đủ, push, gửi hoặc chatbot.

Shopee có hướng dẫn không cho phép phần mềm giả lập, bot hoặc phần mềm/phiên bản không được cấp phép truy cập ứng dụng, với khả năng hạn chế/khóa tài khoản [S2]. Do đó kế hoạch không chọn viết lại app hay bot giao diện làm phương án thay thế khi thiếu quyền Chat API.

### 5.2 Điều chưa xác minh — UNKNOWN

FAQ cấp quyền và tài liệu kỹ thuật Chat API trên Open Platform không đọc được đầy đủ trong lần kiểm tra này [S3]. Chưa xác nhận điều kiện app mới, thị trường Việt Nam, quyền dành cho seller in-house, phạm vi lịch sử, push, hạn mức gửi, loại media hoặc chính sách chatbot cụ thể của app.

Một số bản sao/SDK bên ngoài có nhắc nhóm `v2.sellerchat`, ngày ngừng nhận hồ sơ hoặc giới hạn gửi. **Không dùng các bản sao đó làm căn cứ chốt endpoint hay quyền hiện hành.** MC-11 phải đọc tài liệu được cấp và thử đúng app/shop trước MC-12. Cũng chưa có tài liệu chính thức phù hợp để hứa đọc inbox tổng quát của tài khoản người mua.

## 6. Bằng chứng từ repo và hệ quả thiết kế

Nền kiểm tra là `8366c30c65ec76e77e9314f13b2a533c0d43d4fe`. PR nền #18 đã merge; Social-Manager chuyển hướng tới X-Workspace. Các kết luận về mã không dựa vào trạng thái nhánh PR cũ.

| ID  | Nguồn mã/tài liệu                                                                                                                                                                                                                 | Quan sát và hệ quả                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | [`src/providers/types.ts`](../../src/providers/types.ts), [`socialapi/index.ts`](../../src/providers/socialapi/index.ts), [`matrix.ts`](../../src/providers/socialapi/matrix.ts), [`container.ts`](../../src/server/container.ts) | Registry dùng demo/SocialAPI; hợp đồng `dm` còn gộp; message là văn bản; TikTok không có dm; Shopee chưa có trong enum. Cần native adapter và mở rộng contract          |
| C2  | [`src/db/schema.ts`](../../src/db/schema.ts), [`src/conversations/`](../../src/conversations/), [`src/actions/`](../../src/actions/)                                                                                              | Khóa tài khoản hiện theo connection/platform/external ID; có identity yếu, cursor, coverage, nháp và ledger. Cần mapping khi đổi provider/reconnect, giữ `send_unknown` |
| C3  | [`ADR-0002`](../adr/0002-x-workspace-direction.md), [`ADR-0007`](../adr/0007-modular-monolith.md), [`working.md`](../work/2026-11-22-x-workspace-plan/working.md)                                                                 | Một hub/monolith; Agent Desktop qua Companion CLI; không tạo thêm orchestrator hoặc dịch vụ gateway mặc định                                                            |
| C4  | [`ADR-0004`](../adr/0004-evidence-store.md), [`ADR-0005`](../adr/0005-ai-gateway.md), [`src/evidence/`](../../src/evidence/), [`src/retention/`](../../src/retention/)                                                            | Kho bằng chứng local blob/Postgres và AI port đã có. Bổ sung raw envelope/media và coverage; giữ quyền, retention và xóa xuyên lớp                                      |
| C5  | [`PROJECT.md`](../../PROJECT.md), [`SCOPE.md`](../../SCOPE.md), [`D-039/D-040`](../autopilot/DECISIONS.md)                                                                                                                        | Native direct API chưa thuộc MVP hiện tại; cần scope/spec trước code; các loại trừ không bị roadmap này âm thầm đảo ngược                                               |

## 7. Danh mục nguồn nền tảng

Tất cả truy cập/đối chiếu ngày **2026-12-01**. Một số trang tài liệu JavaScript được đọc qua nội dung lập chỉ mục của chính URL chính thức; điều đó không thay cho quyền thực tế của app. Các URL S3 chỉ là địa chỉ để kiểm tiếp, không được coi là tài liệu đã đọc thành công.

| ID  | Tài liệu gốc                                                                                                                                                          | Mức và phạm vi                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Z1  | [Zalo OA: Khởi tạo ứng dụng và cấp quyền](https://oa.zalo.me/home/documents/guides/Khoi-tao-ung-dung-va-cap-quyen_117071366476220195)                                 | DOC: OA/App và ủy quyền                                                                  |
| Z2  | [Zalo: Lấy tin nhắn trong một hội thoại](https://stc-developers.zdn.vn/docs/v2/official-account/tin-nhan/quan-ly-tin-nhan/lay-thong-tin-tin-nhan-trong-mot-hoi-thoai) | DOC: endpoint/phân trang; không chứng minh toàn bộ lịch sử                               |
| Z3  | [Zalo: Sự kiện người dùng gửi tin nhắn](https://stc-developers.zdn.vn/docs/v2/official-account/webhook/tin-nhan/su-kien-nguoi-dung-gui-tin-nhan)                      | DOC: loại sự kiện, ID, chữ ký                                                            |
| Z4  | [Zalo OA: Tin Tư vấn](https://oa.zalo.me/home/documents/guides/tin-tu-van)                                                                                            | DOC: điều kiện và khung thời gian API/UI                                                 |
| Z5  | [RFS-ADRENO/zca-js](https://github.com/RFS-ADRENO/zca-js)                                                                                                             | MAINTAINER: unofficial, ví dụ và giới hạn phiên; chưa LIVE                               |
| F1  | [Meta: Page Conversations](https://developers.facebook.com/docs/graph-api/reference/page/conversations/)                                                              | DOC: Page token/quyền, hội thoại                                                         |
| F2  | [Meta: Conversation Messages](https://developers.facebook.com/docs/graph-api/reference/conversation/messages/)                                                        | DOC: tin trong hội thoại với Page/professional account                                   |
| F3  | [Meta: Message](https://developers.facebook.com/docs/graph-api/reference/message)                                                                                     | DOC: trường nội dung, webhook tham chiếu và App Review                                   |
| F4  | [Meta: End-to-End Encryption on Messenger Explained](https://about.fb.com/news/2024/03/end-to-end-encryption-on-messenger-explained/)                                 | DOC: E2EE và khôi phục lịch sử                                                           |
| T1  | [TikTok: Business Messaging Overview](https://business-api.tiktok.com/portal/docs/business-messaging-api-overview/v1.3)                                               | DOC: sản phẩm Business Messaging                                                         |
| T2  | [TikTok: Get started with Business Messaging API](https://business-api.tiktok.com/portal/docs/business-messaging-api-get-started/v1.3)                                | DOC: app/quyền/webhook/authentication                                                    |
| T3  | [TikTok: Send a message to a conversation](https://business-api.tiktok.com/portal/docs/send-a-message-to-a-conversation/v1.3)                                         | DOC: điều kiện tài khoản/review, tham chiếu API danh sách tin và hội thoại               |
| T4  | [TikTok Shop: Customer Service API overview](https://partner.us.tiktokshop.com/docv2/page/659645f9a46cdd02bc8aeacf)                                                   | DOC US: khả năng sản phẩm; không suy rộng ngưỡng cấp quyền sang VN                       |
| T5  | [TikTok Shop: Send Message](https://partner.tiktokshop.com/docv2/page/send-message)                                                                                   | DOC: scope `seller.customer_service` và seller token                                     |
| T6  | [TikTok Shop: App Category](https://partner.tiktokshop.com/docv2/page/hulvi36o)                                                                                       | DOC: quyền phụ thuộc market/category/app type                                            |
| T7  | [TikTok Shop: Zendesk integration FAQ](https://seller-it.tiktok.com/university/essay?knowledge_id=7217205536179969&lang=en-GB)                                        | DOC: phân biệt chat Shop và DM tài khoản; không chứng nhận connector này khả dụng cho VN |
| T8  | [TikTok: Data Portability API](https://developers.tiktok.com/products/data-portability-api/)                                                                          | DOC: xuất dữ liệu, phạm vi EEA/UK                                                        |
| S1  | [Shopee VN: Quy định Shopee Chat](https://help.shopee.vn/portal/4/article/182273)                                                                                     | DOC: Open API thuộc nhóm công cụ chat chính thức                                         |
| S2  | [Shopee VN: Phần mềm giả lập/không được cấp phép](https://help.shopee.vn/portal/4/article/79263)                                                                      | DOC: giới hạn truy cập qua phần mềm không được cấp phép                                  |
| S3  | [Shopee: Chat API permission FAQ](https://open.shopee.com/faq/56), [Chat API best practices](https://open.shopee.com/developer-guide/38)                              | UNKNOWN: không đọc được đầy đủ; phải kiểm lại trong app được cấp quyền                   |

## 8. Cách cập nhật nghiên cứu khi bắt đầu mỗi adapter

Đọc lại nguồn chính thức, ghi ngày/API version/thị trường; tách thay đổi của nền tảng với giả định của dự án. Đối chiếu scopes của app và account thay vì chỉ chụp màn hình login. Nếu tài liệu yêu cầu đăng nhập hoặc quyền đối tác, ghi blocker cụ thể; không dùng nguồn mirror để đánh dấu verified. Cập nhật kế hoạch khi quyền hoặc giới hạn thay đổi, giữ lịch sử quyết định qua Git.
