# Nghiên cứu trợ lý đọc và phản hồi tin nhắn đáng tin cậy

- Ngày đối chiếu: **2026-12-06**, Asia/Ho_Chi_Minh.
- Nền mã: [`main` tại `25ee146457973b382b51da645686ce759e264c4d`](https://github.com/www-donghanhcungban-org/X-Workspace/tree/25ee146457973b382b51da645686ce759e264c4d), package `x-workspace` 1.0.8. Đây là phiên bản đọc từ manifest, không phải khẳng định bản mới nhất của các thư viện.
- Yêu cầu: nghiên cứu sâu repo rồi bổ sung ý tưởng đọc, soạn và trả lời tin nhắn ít sai, nối cuộc trao đổi về Zalo và browser agent.
- Đầu ra: [thiết kế và backlog](../work/2026-12-06-reliable-messaging-agent/working.md), [ADR-0010 đề xuất](../adr/0010-reliable-message-replies.md), quyết định **D-072**.
- Mức bằng chứng: **đọc mã/test** khác **chạy kiểm thử**, **đọc tài liệu nhà cung cấp** khác **nghiệm thu tài khoản thật**. Các tình huống lỗi dưới đây là suy luận từ mã; chưa chạy ca tái hiện chuyên biệt hay gọi API nhắn tin thật trong lát nghiên cứu này. Kết quả cổng cho thay đổi tài liệu ghi trong PR.

## 1. Kết luận kiến trúc

X-Workspace đã có nền phù hợp: provider adapter, hội thoại, đồng bộ, kho bằng chứng, tìm kiếm, AI gateway, nháp có phiên bản, sổ hành động và pg-boss. Giá trị cần thêm nằm ở **ngữ cảnh đúng người nhận, phê duyệt đúng phiên bản, dữ kiện có nguồn và kiểm lại trước tác động ra ngoài**.

Giữ một ứng dụng Next.js/TypeScript, PostgreSQL + Drizzle + pg-boss theo ADR-0002/0007. Không thêm Redis/BullMQ, vector DB, framework nhiều agent hoặc browser điều khiển tự do chỉ để hoàn thiện luồng này. Mô hình soạn nội dung; mã xác định phạm vi, kiểm quyền và điều khiển hành động. Không có căn cứ cam kết trả lời đúng 100% hoặc đọc toàn bộ lịch sử chỉ nhờ đăng nhập Zalo Web.

Tài liệu này làm sâu **MC-06/MC-07**, **MOD-01**, cùng nhánh nghiên cứu **MC-R1**; không thay kế hoạch đa kênh hoặc phạm vi MVP. Các thay đổi hợp đồng cần được đưa vào PROJECT/SCOPE/spec và ADR khi triển khai.

Yêu cầu tiếp theo về nhắn tin giao việc được nghiên cứu riêng trong [Hermes và kênh task](2026-12-06-hermes-task-channels.md), với [kế hoạch HT](../work/2026-12-06-hermes-task-channels/working.md). Bot Telegram/Zalo nhận lệnh từ người đã liên kết là bài toán khác với đọc/trả lời inbox cá nhân. Hướng Hermes thêm execution runtime có quyền công cụ cần mở lại D-029; không ghép vào ModelPort chỉ sinh chữ hiện tại.

## 2. Nền đã có và giới hạn thực tế

Đường dẫn dưới đây được đối chiếu ở commit nền nêu trên; tên hàm giúp tìm lại khi số dòng thay đổi.

| Miền             | Đã thấy trong mã                                                                                                                           | Giới hạn cần giữ đúng                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack            | [package.json](../../package.json): Next.js 16.4.6, Drizzle 0.45.4, pg-boss 12.39.0, Zod 4.6.7                                             | Đây là dependency đang ghim; chưa đề xuất nâng phiên bản                                                                                     |
| Provider         | [types](../../src/providers/types.ts), [registry](../../src/providers/registry.ts), [container](../../src/server/container.ts)             | Runtime đăng ký demo/SocialAPI; chưa có native Zalo hay browser connector                                                                    |
| Tin và hội thoại | [schema](../../src/db/schema.ts), [sync](../../src/conversations/sync.ts), [webhook](../../src/inbox/webhook.ts)                           | Có ID nội bộ/nguồn, chiều tin, chống trùng theo tài khoản; `identityWeak` là giới hạn thực, không phải định danh mạnh                        |
| Lịch sử          | [sync](../../src/conversations/sync.ts), [coverage](../../src/conversations/coverage.ts)                                                   | Có checkpoint/backfill và tình trạng theo tài khoản; chưa đủ để chứng minh mọi khoảng lịch sử của một hội thoại đều có                       |
| Bằng chứng       | [evidence](../../src/evidence/service.ts), [search](../../src/search/service.ts)                                                           | Bản gốc theo hash, tìm kiếm theo workspace/project; chưa có quyền chia sẻ nguồn với từng người nhận bên ngoài                                |
| AI               | [answer](../../src/ai/answer.ts), [gateway](../../src/ai/gateway.ts), [guard](../../src/ai/guard.ts)                                       | Hỏi đáp nội bộ có schema/citation, consent cloud, che PII; chưa có luồng AI soạn phản hồi hội thoại                                          |
| Nháp             | [drafts](../../src/actions/drafts.ts), [UI actions](../../app/app/[workspaceId]/conversations/actions.ts)                                  | Có lịch sử phiên bản và khóa lạc quan; trường `source: ai` chưa chứng minh AI drafting đã hoạt động                                          |
| Gửi              | [ledger](../../src/actions/ledger.ts), [policy](../../src/actions/policy.ts), [runner](../../src/jobs/runner.ts)                           | Có intent bền, idempotency, claim có điều kiện, hai cờ gửi và `send_unknown`; cần gia cố hợp đồng, không xây sổ khác                         |
| Module/cửa hàng  | [F-006](../specs/F-006-workspace-modules.md), [F-007](../specs/F-007-retail-storage.md), [state-writer](../../src/modules/state-writer.ts) | D-068 chưa cho tắt module hiện hữu; F-007 mới có storage, chưa có ACL nghiệp vụ xuyên search/AI                                              |
| Đánh giá         | [qa.test](../../tests/eval/qa.test.ts), [agent-boundary](../../tests/ai/agent-boundary.test.ts)                                            | Bộ 50 câu đo retrieval; không chứng nhận factuality hay gửi đúng. D-029 đang miễn có điều kiện các yêu cầu agent vì mô hình chỉ nhận/trả chữ |

`ProviderMessage` hiện thiên về text/author/direction/time; chưa có hợp đồng đầy đủ cho thành viên nhóm, reply-to, ảnh/voice, sửa/thu hồi và receipt. Kho blob hiện giới hạn text/Markdown/JSON. Không mô tả sản phẩm hiện tại là đã đọc bản vẽ, ảnh, PDF hay mọi nhóm Zalo.

## 3. Phát hiện ưu tiên từ đọc mã

Ưu tiên dưới đây là **trước khi mở rộng gửi bằng AI**, không phải kết luận toàn bộ tính năng hiện có mất an toàn. Mỗi phát hiện cần ca tái hiện trong lát code tương ứng.

### R-01 — Người duyệt có thể chưa xem phiên bản được xếp hàng

`requestSend` nhận `draftId` và `idempotencyKey`, sau đó lấy `draft.currentVersion`. Form gửi và server action chưa truyền phiên bản người dùng đang xem. Nếu A xem v1, B sửa thành v2 rồi A bấm gửi, mã có thể xếp v2. Hash trong ledger bảo vệ snapshot **sau khi xếp hàng**, không kiểm bản A đã nhìn thấy.

Nguồn: [ledger: requestSend](../../src/actions/ledger.ts), [SendButton](../../app/app/[workspaceId]/conversations/[conversationId]/forms.tsx), [server action](../../app/app/[workspaceId]/conversations/actions.ts). [Test ledger](../../tests/actions/ledger.test.ts) hiện có ca sửa sau khi xếp hàng; chưa thay cho ca trên.

Đề xuất: kiểm `expectedDraftVersion`/hash từ preview bằng giao dịch trước khi tạo action; bất đồng trả conflict. Khi thêm AI, gắn cả snapshot nguồn, ngữ cảnh và đích gửi. Sửa nháp sau khi đã duyệt cần quy tắc vô hiệu hóa tường minh; đây là thay đổi so với semantics snapshot hiện có.

### R-02 — Nội dung giống nhau chưa đủ xác nhận một lần gửi

`reconcile` tìm outgoing có cùng `textHash` từ `dispatchedAt - 60 giây` và chuyển `confirmed`. Tin thủ công “Đã nhận” hoặc một action khác cùng nội dung có thể trở thành bằng chứng nhầm. Chưa có correlation mạnh, giới hạn trên hay ràng buộc một remote message chỉ đối soát cho một action.

Nguồn: [ledger: reconcile](../../src/actions/ledger.ts), [tests unknown](../../tests/actions/unknown.test.ts), [ADR-0006](../adr/0006-outbound-actions.md). Mã đang làm đúng ADR hiện hữu; đây là **hạn chế thiết kế cần nâng cấp**, không phải mã vi phạm ADR.

Đề xuất: ID/correlation được provider chứng minh mới cho phép xác nhận tự động; text/thời gian chỉ tạo ứng viên cho người xem. `not_found` không chứng minh chưa gửi. `confirmed` hiện cũng chấp nhận kết quả success không có message ID; không dùng nó để khẳng định khách đã nhận/đọc.

### R-03 — Một lần dispatch chưa chắc chỉ có một HTTP request

[SocialAPI client](../../src/providers/socialapi/client.ts), nhánh HTTP 429 + `Retry-After`, retry cả GET và POST với mặc định hai lần thử lại. [Test send](../../tests/providers/send.test.ts) kiểm 500 không retry và 429 không có `Retry-After`; chưa phủ tổ hợp POST + 429 + `Retry-After`.

Đề xuất: chính sách retry theo operation và chứng cứ của provider. Gửi không có idempotency mặc định không tự retry transport; ngoại lệ chỉ khi hợp đồng xác nhận chưa phát sinh tác động, còn thời hạn và còn quyền. `attempts <= 1` trong ledger chỉ chứng minh một lần claim ứng dụng. Không suy ra đã có gửi trùng thật từ nhánh retry này.

### R-04 — Một hội thoại cập nhật có thể làm hội thoại khác bị bỏ qua

[sync: vòng duyệt hội thoại](../../src/conversations/sync.ts) dùng `break pages` khi gặp hội thoại có `lastMessageAt <= syncedThrough`. Hội thoại A mới nhất đã sync không chứng minh B cũ hơn cũng đã sync, nhất là B lỗi ở lượt trước. Giới hạn trang danh sách còn cần checkpoint và lịch quét công bằng.

Nguồn bổ sung: [tests sync](../../tests/conversations/sync.test.ts), ca dừng sớm và lỗi một hội thoại. Đề xuất ca A đã xong/B cũ hơn lỗi, hơn năm trang hội thoại, tin cùng timestamp; không báo “đã đọc đủ” khi còn phần chưa quét.

### R-05 — Phạm vi đọc nội bộ chưa phải phạm vi trả lời bên ngoài

[search.search](../../src/search/service.ts) giới hạn workspace và project tùy chọn. [answer.ask](../../src/ai/answer.ts) dùng phạm vi đó cho hỏi đáp nội bộ. Hai khách cùng dự án có thể có nguồn riêng; admin đọc được cả hai không có nghĩa được đưa tin của A vào câu trả lời cho B.

Đề xuất: context builder lọc **trước lời gọi model** theo hội thoại đích, quyền của actor và quyền chia sẻ với người nhận. Chỉ nhận tài liệu đối ngoại hoặc dữ liệu nghiệp vụ có liên kết đã xác nhận. Giữ nhãn nguồn nội bộ/đối ngoại; che PII không thay cho ACL/audience.

### R-06 — Trích dẫn hợp lệ chưa chứng minh câu trả lời đúng

[answer](../../src/ai/answer.ts) kiểm JSON/schema, citation index thuộc nguồn và đầu ra qua [guard](../../src/ai/guard.ts). Chưa kiểm từng số tiền, ngày, đơn vị, phần trăm hay cam kết có được nguồn hỗ trợ. [drafts](../../src/actions/drafts.ts) chưa lưu liên kết claim–source, source revision hoặc context snapshot.

Đề xuất: dữ kiện có cấu trúc lấy và so bằng mã; câu diễn giải phải có đoạn nguồn để người duyệt đối chiếu. Reviewer model là kiểm bổ sung có đánh giá riêng. Hai model đồng ý và confidence tự báo không phải quyền gửi.

### R-07 — Kiểm lúc enqueue chưa thay cho kiểm lúc thực thi

[ledger: dispatch/precheck](../../src/actions/ledger.ts) kiểm lại cờ gửi, trạng thái nháp và cửa sổ nhưng chưa ghim đầy đủ tuple tài khoản/kênh/hội thoại, revision ngữ cảnh hoặc quyền hiện tại của người đã yêu cầu. `recipientRef` có lưu nhưng đích gửi được lấy lại qua `target()`; cần so với snapshot. Chưa có takeover theo hội thoại hay cơ chế stale khi có tin mới, nguồn sửa, nhân viên trả lời ngoài app.

Các rào module vẫn đang triển khai theo D-068; không gọi khoảng trống này là vượt qua một cơ chế tắt module đã nghiệm thu. Native channel phải có policy/capability riêng; không kế thừa mù các cửa sổ cố định trong [policy](../../src/actions/policy.ts).

### R-08 — Tính duy nhất theo draft chưa giải quyết mọi cạnh tranh

[ledger](../../src/actions/ledger.ts) và [schema](../../src/db/schema.ts) có một action hiệu lực mỗi draft và CAS cho cùng action. Còn các tình huống:

- Hai draft khác nhau của cùng hội thoại cùng gửi; cần serialization theo tài khoản/hội thoại.
- Hai draft đồng thời dùng cùng key: nhánh thua insert đọc `again` chưa kiểm lại binding draft như nhánh `prior`.
- Hạn mức còn một lượt, hai request cùng đếm rồi insert; cần admission/reservation nguyên tử và định nghĩa rõ hạn mức tính enqueue hay send.

Đề xuất ghi thành ca nghiệm thu, giữ recovery `send_unknown` hiện có; khóa/lease không cho phép retry mù hoặc hứa exactly-once ở phía nền tảng.

## 4. Nguồn chính thức và mức xác minh bên ngoài

Ngày kiểm tra của tất cả nguồn: **2026-12-06**. Chỉ dùng tài liệu nhà cung cấp cho các nhận định kỹ thuật dưới đây. Không sử dụng số sao GitHub, bảng xếp hạng browser hoặc benchmark model làm tiêu chí quyết định.

| Nguồn                                                                                                                                                                                   | Quan sát được                                                                             | Mức xác minh và hệ quả                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Zalo OA: khởi tạo ứng dụng và cấp quyền](https://oa.zalo.me/home/documents/guides/Khoi-tao-ung-dung-va-cap-quyen_117071366476220195)                                                   | App được cấp quyền quản lý OA, API theo nhóm quyền và sự kiện webhook                     | Nội dung chính thức truy xuất được. Quyền OA không đồng nghĩa quyền hộp thư cá nhân                                                                                      |
| [Zalo OA: tương tác](https://oa.zalo.me/home/function/interaction?tab=library&type=nhan-tin)                                                                                            | Phân biệt tin tư vấn, nhóm GMF, broadcast và template doanh nghiệp                        | Nội dung chính thức truy xuất được. GMF không phải mọi nhóm cá nhân đã tham gia                                                                                          |
| [Đọc tin một hội thoại OA](https://stc-developers.zdn.vn/docs/v2/official-account/tin-nhan/quan-ly-tin-nhan/lay-thong-tin-tin-nhan-trong-mot-hoi-thoai?lang=vi&ts=1773705600080)        | Tài liệu được chỉ mục mô tả hội thoại OA–người dùng, ID nguồn và phân trang               | **Chỉ đối chiếu nội dung chỉ mục**; mở trực tiếp SPA chỉ thấy khung trang. Cần đọc lại hợp đồng đầy đủ và thử app trước code/live                                        |
| [OA gửi tin và outbound webhook](https://stc-developers.zdn.vn/docs/v2/official-account/webhook/tin-nhan/su-kien-official-account-gui-tin-nhan-cho-nguoi-dung?lang=vi&ts=1786320000079) | Nội dung chỉ mục mô tả sự kiện khi gửi qua Open API hoặc OA Admin; có ID tin              | **Chỉ mục, chưa live**. Có cơ sở thiết kế phát hiện người đã trả lời; thứ tự sự kiện, echo, trường admin và mapping ID còn cần thử                                       |
| [Gửi tin tư vấn trích dẫn](https://stc-developers.zdn.vn/docs/v2/official-account/tin-nhan/tin-tu-van/gui-tin-tu-van-trich-dan?lang=vi&ts=1783296000075)                                | Nội dung chỉ mục mô tả POST `/v3.0/oa/message/cs`, quote và các trường receipt            | **Chỉ mục, chưa live**. Không suy ra idempotency, delivery/read hay mọi điều kiện quota từ response ví dụ                                                                |
| [Playwright actionability](https://playwright.dev/docs/actionability)                                                                                                                   | Click kiểm phần tử duy nhất, hiển thị, ổn định, nhận tương tác và enabled                 | Đọc được tài liệu. Đây là tính đúng của thao tác UI, không phải xác nhận danh tính hay server đã nhận tin                                                                |
| [Playwright authentication](https://playwright.dev/docs/auth)                                                                                                                           | Trạng thái đăng nhập chứa thông tin nhạy cảm; các cơ chế lưu trạng thái có giới hạn riêng | Đọc được tài liệu. Browser profile/cookie không được vào Git, log hoặc prompt; đăng nhập không chứng minh đầy đủ lịch sử                                                 |
| [pg-boss introduction](https://pgboss.io/introduction)                                                                                                                                  | Job có thể được thực thi lại sau crash/timeout, có thể gắn giao dịch DB                   | Đọc được tài liệu hiện hành. Giữ ledger chống tác động lặp; queue không bảo đảm exactly-once cho API ngoài. Không áp API mới từ tài liệu vào bản ghim khi chưa đối chiếu |

Nguồn bổ sung: [Playwright BrowserType / persistent context](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context), đối chiếu 2026-12-06, nêu giới hạn nhiều instance cùng user-data directory và khuyến nghị thư mục profile riêng. Đây là cơ sở cho yêu cầu cách ly runner/profile trong nhánh browser; chưa phải kiểm chứng Zalo Web trên Windows/WSL.

Trong các nguồn đã kiểm, chưa xác nhận được API chính thức cho đọc toàn bộ tin nhắn Zalo cá nhân. Đây là **giới hạn nghiên cứu**, không phải khẳng định mọi tích hợp cá nhân đều không tồn tại. Bản kế hoạch không chọn gói không chính thức hoặc tự mở phiên đăng nhập để lấp khoảng trống đó.

Không chép giá, quota hoặc cửa sổ gửi từ bài cũ thành hằng số mới. MC-01/02 phải kiểm quyền thực cấp, loại tài khoản, loại tin, API version và policy hiện hành. Định danh nguồn là chuỗi opaque theo namespace; không ép ID dài qua JavaScript `Number`.

## 5. So sánh phương án

Thứ tự tiêu chí: đúng và kiểm được → quyền/dữ liệu → đơn giản vận hành → trải nghiệm → chi phí/tốc độ.

| Phương án                              | Điểm phù hợp                                                   | Đánh đổi                                                                                                 | Kết luận                                                 |
| -------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Pipeline có kiểm soát trên nền hiện có | Tái dùng quyền, nguồn, nháp, ledger, queue; dễ tái hiện ca lỗi | Cần xây context, approval và eval cụ thể                                                                 | **Đề xuất mặc định**                                     |
| Browser agent trực tiếp đọc rồi gửi    | Có thể thao tác giao diện nếu phiên và website cho phép        | Identity, lịch sử, UI thay đổi, xác nhận gửi và tác động ngoài DB khó chứng minh                         | MC-R1 nghiên cứu; không là đường gửi production mặc định |
| Nhiều model đọc/viết/duyệt cố định     | Có thể hỗ trợ kiểm diễn giải                                   | Lỗi tương quan, tăng latency/chi phí, nhiều lần chia sẻ dữ liệu; không tự giải quyết đúng đích hay retry | Chỉ bổ sung reviewer sau khi eval chứng minh lợi ích     |
| Thêm Redis/BullMQ + vector ngay        | Có tính năng mở rộng                                           | Thêm hệ vận hành trong khi repo đã có queue/search                                                       | Chưa có số đo biện minh; giữ ADR-0002/0007               |

Một model qua `ModelPort` hiện hữu đủ cho lát soạn đề xuất đầu. AI cloud tiếp tục theo consent; local model không tự được coi là chính xác hoặc an toàn hơn. Phiên bản prompt/model phải nằm trong hồ sơ đánh giá. Chỉ thử vector trong cùng Postgres khi bộ retrieval chỉ ra giới hạn thực và có ADR.

## 6. Những điều chưa xác minh và điều kiện mở tiếp

- Chưa thử OA/native connector, Zalo Web, ảnh/voice hay gửi thật; chưa có bằng chứng quyền của tài khoản pilot.
- Chưa đo độ đúng của model sinh phản hồi, latency/chi phí hay tác dụng của reviewer; bộ retrieval hiện có không thay thế các phép đo này.
- Các phát hiện R-01–R-08 cần test hồi quy riêng trước khi gọi là đã sửa. CI xanh cho tài liệu không giải quyết chúng.
- Browser cá nhân cần kết luận khả thi và điều kiện sử dụng hiện hành, định danh ổn định, coverage, session, khả năng đối soát; không đủ thì giữ đọc/nháp hoặc no-go.
- Thêm dependency/Companion mới phải rà nguồn, giấy phép và cách giữ phiên tại lát đó; bản này không chọn hay cài browser-agent package.
- Thiết kế không thể bảo đảm nguyên tử giữa DB và một người đang nhắn trên ứng dụng ngoài. Phải nêu giới hạn race, điểm dừng gửi và thao tác giải quyết `send_unknown`.

## 7. Tài liệu liên quan

- [Kế hoạch đa kênh và MC-01…MC-13/MC-R1](../work/2026-12-01-multichannel-messaging-plan/working.md).
- [Kế hoạch module/playbook](../work/2026-12-03-business-modules-plan/working.md).
- [ADR-0002: hướng sản phẩm](../adr/0002-x-workspace-direction.md), [ADR-0005: AI gateway](../adr/0005-ai-gateway.md), [ADR-0006: gửi tin](../adr/0006-outbound-actions.md), [ADR-0007: modular monolith](../adr/0007-modular-monolith.md).
- [F-003: inbox](../specs/F-003-unified-inbox.md), [sổ quyết định](../autopilot/DECISIONS.md): D-029, D-039/D-040, D-052, D-068, D-071, D-072.
