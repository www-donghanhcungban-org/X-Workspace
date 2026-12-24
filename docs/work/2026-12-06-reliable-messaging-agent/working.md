# Trợ lý đọc và phản hồi tin nhắn có kiểm chứng

- Ngày: **2026-12-06**, Asia/Ho_Chi_Minh. Trạng thái: **đề xuất thiết kế; chưa triển khai**.
- Phiên: **X-Workspace — feat/hermes-telegram-foundation-2026-12-06**.
- Nền đã đọc: `main` @ `25ee146457973b382b51da645686ce759e264c4d`.
- [Nghiên cứu và phát hiện từ mã](../../research/2026-12-06-reliable-messaging-agent.md); [ADR-0010](../../adr/0010-reliable-message-replies.md) đề xuất; **D-072**.
- Bổ sung cho [MC-06/MC-07 và MC-R1](../2026-12-01-multichannel-messaging-plan/working.md), [MOD-01/CS-01/RET-13/ECO-02](../2026-12-03-business-modules-plan/working.md). Không tạo chương trình triển khai thứ hai song song với những lát đó.
- Yêu cầu tiếp theo đã dẫn tới [nền Hermes/Telegram F-008](../../specs/F-008-hermes-telegram-tasks.md) theo D-074. Phần RM trong tài liệu này vẫn là thiết kế chưa triển khai; F-008 không tự cung cấp AI trả lời khách hoặc sửa các phát hiện RM.

## 1. Mục tiêu và phạm vi

Người dùng muốn trợ lý hiểu đúng trao đổi, trả lời đúng người và hạn chế sai thông tin. Thiết kế chia thành bốn trách nhiệm: **thu thập có bằng chứng → xây ngữ cảnh đúng phạm vi → soạn và duyệt đúng bản → thực thi có đối soát**. Không đặt mục tiêu “AI không bao giờ sai”; khi thiếu dữ kiện hoặc không xác minh được đích gửi, hệ thống phải cho thấy giới hạn và chuyển người xử lý.

Lát này chỉ bổ sung tài liệu. Giữ PROJECT/SCOPE và hành vi hiện tại; chưa đăng nhập Zalo, cấp quyền, thêm dependency, bật AI cloud hay bật gửi. Trước từng lát code cần spec/AC và cập nhật scope theo quy trình. Những điểm làm chặt ADR-0006 được nêu tường minh ở §5, không coi đã có trong runtime.

### Những gì dùng lại

| Nhu cầu                    | Điểm mở rộng trong repo                                                              |
| -------------------------- | ------------------------------------------------------------------------------------ |
| Đọc và chuẩn hóa nguồn     | `src/providers`, `src/conversations`, `src/inbox`                                    |
| Bản gốc và truy xuất       | `src/evidence`, `src/search`, `src/knowledge`                                        |
| Soạn nội dung có kiểm soát | `src/ai/port.ts`, gateway/guard/redaction; orchestration ở miền phù hợp sau ADR/spec |
| Lưu nháp và yêu cầu gửi    | `src/actions/drafts.ts`, `src/actions/ledger.ts`, `src/actions/policy.ts`            |
| Công việc nền              | `src/jobs` với pg-boss, dùng chung PostgreSQL                                        |
| Người dùng và phạm vi      | `src/auth`, `src/modules`; ACL vùng/cửa hàng khi RET-01 triển khai đủ                |
| Giao diện duyệt            | Trang hội thoại hiện có; không dựng dashboard hoặc ứng dụng thứ hai                  |

Mặc định một model qua `ModelPort`. Reviewer thứ hai, OCR/vision, pgvector hay browser fallback chỉ thêm khi có nhu cầu và bằng chứng đánh giá tương ứng; không là điều kiện bắt đầu.

## 2. Luồng đề xuất

```mermaid
flowchart TD
    A["Tin và sự kiện nguồn"] --> B["Chuẩn hóa và ghi bằng chứng"]
    B --> C["Ngữ cảnh theo người nhận"]
    K["Nguồn nghiệp vụ được phép chia sẻ"] --> C
    C --> D["AI đề xuất nội dung"]
    D --> E{"Đủ nguồn và qua kiểm tra?"}
    E -->|Không| F["Hỏi lại hoặc chuyển người"]
    E -->|Có| G["Duyệt đúng phiên bản"]
    G --> H{"Quyền và ngữ cảnh còn hiệu lực?"}
    H -->|Không| F
    H -->|Có| I["Sổ hành động hiện có"]
    I --> J["Provider và bằng chứng kết quả"]
    J -->|Chưa rõ| L["Đối soát, giữ send_unknown"]
```

Đây là ranh giới trách nhiệm, không phải các microservice mới. AI không nhận token provider, cookie, công cụ gửi hay quyền chọn đích. Nút gửi của người và tự động hóa có điều kiện trong tương lai đều đi qua cùng dịch vụ hành động.

## 3. Đọc đúng và xây ngữ cảnh đủ dùng

### 3.1 Năng lực phải được chứng minh theo nguồn

Mở rộng hợp đồng MC-02/03, không chỉ thêm `supportsZalo: true`. Mỗi account/channel ghi trạng thái `unverified/granted/denied/unsupported/expired`, ngày kiểm và bằng chứng cho:

- Đọc hội thoại, tin mới, backfill; định danh tài khoản/hội thoại/tin đủ mạnh hay yếu.
- Nhóm hoặc cá nhân; thành viên/người nhận có quan sát được không; quote/reply-to.
- Tin gửi từ nền tảng khác, chỉnh sửa, thu hồi, media và receipt.
- Gửi, quote, attachment, idempotency/correlation và giới hạn thời hạn của chúng.
- Phạm vi lịch sử, giới hạn trang, quota/cửa sổ theo loại tin và quyền thực cấp.

Khóa hội thoại dùng workspace + **tài khoản nội bộ ổn định** + channel/app namespace + conversation ID nguồn. Connection/credential có thể đổi khi reconnect; không dùng token hoặc tên hiển thị làm danh tính. Lưu binding tới connection hiện tại để kiểm trước gửi. Không tự gộp khách xuyên kênh vì cùng tên hay avatar.

Tin giữ ID dạng chuỗi, thời gian nguồn và thời gian tiếp nhận, direction, loại nội dung, revision/trạng thái. Dedupe webhook/backfill theo khóa đã chứng minh cùng nghĩa. Khi ID yếu hoặc thiếu, ghi rõ và không cấp quyền tự gửi dựa trên suy đoán.

### 3.2 Coverage là đầu vào bắt buộc cho AI

Dùng chung hệ coverage của MC-05. Ngữ cảnh ghi khoảng đã quan sát, lần sync thành công cuối, phần đang backfill, gap, media chưa đọc và khả năng nguồn không cho xem lịch sử cũ. “Hết cursor” không tự thành “đủ toàn bộ lịch sử”.

Đóng R-04 trước khi dùng lịch sử để kết luận không có yêu cầu chưa xử lý: quét công bằng từng hội thoại, checkpoint danh sách, retry hội thoại lỗi. Hai tin cùng timestamp không được bỏ sót chỉ vì watermark theo thời gian.

Phân loại tin thường, hệ thống, quote, thu hồi, media và thẻ đơn hàng. Chỉ đề xuất dựa trên nội dung đã lấy được; ảnh chưa OCR không được trình bày như đã đọc. Khi triển khai OCR/voice, giữ tham chiếu bản gốc, vị trí/thời gian trích xuất, phiên bản bộ trích và trạng thái không chắc; kiểm đơn vị, dấu phẩy thập phân và số lượng bằng dữ liệu nguồn.

### 3.3 Ngữ cảnh phản hồi do server xây

Tên trường dưới đây là hợp đồng thiết kế, chưa là API/schema đã triển khai.

| Nhóm            | Nội dung bắt buộc                                                                                                    | Khi thiếu hoặc thay đổi                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Đích            | Workspace, stable account, channel/app namespace, connection binding, conversation ID, người nhận/nhóm được xác minh | Dừng; tên hiển thị không thay thế ID                              |
| Tin cần trả lời | ID/revision tin hoặc nhóm tin, quote chain, chiều tin, mốc đọc hiện tại                                              | Không biết đang trả lời yêu cầu nào thì hỏi lại/chuyển người      |
| Lịch sử         | Chuỗi tin liên quan có thứ tự, coverage/gap, outbound mới nhất, người đang xử lý                                     | Tin mới/sửa/thu hồi/takeover làm hết hiệu lực ngữ cảnh            |
| Nghiệp vụ       | Dự án/cửa hàng/khách/đơn đã liên kết, đơn vị, múi giờ, thời điểm hiệu lực                                            | Liên kết mơ hồ không tự đoán; thông tin cũ không thành hiện trạng |
| Bằng chứng      | Evidence ID, revision/hash, đoạn hỗ trợ, thời điểm và quyền dùng cho người nhận                                      | Xóa/đổi nguồn hoặc thu hồi quyền thì cần dựng lại                 |
| Chính sách      | Playbook/policy version, loại phản hồi được phép, người duyệt, TTL, nguồn được phép đưa ra ngoài                     | Đổi chính sách hoặc hết TTL thì duyệt lại                         |

Ngày tương đối như “mai” phải quy về mốc tin nguồn và múi giờ của ngữ cảnh; ngày giờ lưu máy theo UTC. “Thực hiện hôm nay +10%” là kế hoạch nếu chưa có báo cáo hoàn thành, không cộng thành tiến độ thực tế. Giá/tồn/đơn phải có thời điểm hiệu lực, đơn vị và khóa nghiệp vụ đúng cửa hàng.

### 3.4 Quyền đọc và quyền chia sẻ là hai điều kiện

Trước retrieval và trước model, giao của các phạm vi phải hợp lệ: **quyền actor ∩ workspace/module ∩ project/store/order ∩ nội dung được chia sẻ với người nhận**. Không tìm toàn bộ rồi gửi hết cho model để nhờ nó tự giữ bí mật.

Nguồn được phép có thể là chính hội thoại, chính sách công khai đã duyệt, hoặc dữ liệu đơn/cửa hàng có mapping khách đã xác nhận. Tin riêng của khách A không được đưa vào nháp cho B dù nhân viên có quyền đọc cả hai và A/B cùng project. Nhóm thay đổi thành viên có thể thay audience; chỉ dùng việc phát hiện thay đổi khi capability đã xác minh, nếu không phải hạn chế loại dữ liệu được chia sẻ.

RET-01 hiện mới có storage. Playbook đòi dữ liệu cửa hàng/đơn phải chờ ACL dịch vụ tương ứng; playbook chỉ dùng chính sách công khai và hội thoại đích có thể làm trước. Gợi ý project từ `knowledge` chỉ là gợi ý, không tự cấp phạm vi.

## 4. Soạn nội dung, kiểm dữ kiện và duyệt

### 4.1 Đầu ra model là đề xuất

Schema qua Zod gồm nội dung nháp, các claim và evidence reference hỗ trợ, thông tin còn thiếu/mâu thuẫn, lý do cần người và câu hỏi làm rõ. Routing/recipient/account không thuộc quyền quyết định của model; server gắn chúng từ context đã khóa. Từ chối ID nguồn không có trong tập đã cấp.

Kiểm cả độ phủ của claim: mọi dữ kiện quan trọng trong nội dung gửi phải được đối chiếu, kể cả khi model bỏ nó khỏi danh sách claim. Với trường cấu trúc, ưu tiên mã dựng câu từ giá trị đã kiểm; thiếu mapping hoặc có số/ngày/đơn vị ngoài tập đã kiểm thì chặn. Diễn giải tự do không chứng minh được nguồn hỗ trợ phải chuyển người, không dùng danh sách do model tự khai làm chứng nhận đầy đủ.

Kiểm theo loại dữ kiện:

- Số tiền, số lượng, tồn, ngày hẹn, đơn vị: đối chiếu nguồn có cấu trúc; không cho model tự tạo số rồi chỉ gắn citation hợp lệ.
- Chính sách: lấy phiên bản còn hiệu lực và được công bố cho nhóm khách đó.
- Tiến độ: tách đã làm/kế hoạch/dự kiến; giữ đúng dự án, hạng mục và ngày báo cáo.
- Cam kết giao hàng, báo giá, hoàn tiền, giao việc: kiểm quyền và người duyệt riêng; không tự sinh nghĩa vụ chỉ từ lời chào hoặc xác nhận tiếp nhận.
- Văn phong/xưng hô: theo cấu hình và ví dụ đã duyệt; sửa văn phong không được sửa dữ kiện hoặc đích gửi.

Nguồn thiếu hoặc mâu thuẫn: tạo câu hỏi làm rõ hoặc chuyển người. Reviewer model có thể đánh dấu câu không được nguồn hỗ trợ, nhưng không có quyền vượt validator. Schema/citation đúng và hai model đồng ý không chứng nhận factuality.

### 4.2 Bản duyệt gắn với dữ liệu bất biến

`draft_versions` tiếp tục là nơi lưu phiên bản. Thiết kế bổ sung metadata/quan hệ tối thiểu, tránh sao chép cả kho nguồn: context ID/revision, evidence revision/hash, playbook/policy version, trạng thái validation và audit.

Khi người bấm duyệt/gửi, server nhận **phiên bản đã hiển thị** và kiểm nguyên tử với bản hiện hành. Approval gắn actor, bản nội dung/hash, attachment nếu có, tuple đích, context/source revisions, policy version và hạn hiệu lực. Một boolean `approved` không đủ. Dữ liệu client chỉ là expected value; server tự đọc và xác minh quyền/hash thực.

Phải xem lại nếu đổi nội dung/attachment/đích; có tin mới, nguồn sửa/xóa, người khác trả lời, thu hồi scope, đổi policy hoặc hết TTL. Soạn lại tạo phiên bản mới, không âm thầm thay bản đã duyệt. Trường hợp định nghĩa “chỉ thêm tin không liên quan” muốn giữ approval phải có policy và eval riêng; giai đoạn đầu dùng cách xử lý chặt hơn.

### 4.3 Ranh giới AI hiện tại phải được giữ hoặc thay đúng cách

D-029 và `tests/ai/agent-boundary.test.ts` hiện yêu cầu chỉ `answer.ts` gọi model, không có tools và không phụ thuộc actions/jobs. Bổ sung caller cho drafting cần cập nhật spec/ADR và test ranh giới tương ứng, giữ kiểm consent/redaction/budget và tách AI khỏi quyền gửi. Không xóa test hoặc giữ miễn trừ sai để cổng xanh.

Quyền/consent kiểm theo tác động: consent cloud áp dụng trước lời gọi model đưa dữ liệu ra ngoài; quyền outbound áp dụng trước gửi tin. Thu hồi consent cloud không tự thu hồi quyền gửi một nháp do người dùng soạn, và bật gửi không tự cho phép chia sẻ nguồn với model cloud.

Nếu sau này thêm tool-calling hay tự quyết hành động, phải rà lại các mục blueprint agent đã miễn và threat model. Chế độ soạn đề xuất có người duyệt không tự cấp quyền triển khai vòng agent tự chủ.

## 5. Gia cố đường gửi hiện có

### 5.1 Các thay đổi dự kiến so với ADR-0006

| Hợp đồng hiện có                                         | Hợp đồng đề xuất trước khi mở gửi bằng AI                                                                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `requestSend` lấy currentVersion lúc nhận yêu cầu        | Nhận expectedVersion/hash từ preview; lệch thì conflict, không xếp bản người duyệt chưa xem                            |
| Snapshot nội dung vẫn gửi được khi nháp có phiên bản mới | Approval phiên bản cũ hết hiệu lực theo quy tắc §4; ghi rõ thay đổi semantics/test                                     |
| Dispatch lấy lại target từ DB                            | So tuple với snapshot và kiểm mapping/capability hiện thời; target đổi thì chặn                                        |
| Quyền actor chủ yếu kiểm lúc request                     | Kiểm lại quyền actor/ủy quyền, module, account và quyền chia sẻ ngay trước dispatch                                    |
| Cửa sổ theo platform và hạn mức đếm lúc enqueue          | Policy theo account/channel/loại tin, admission nguyên tử, định nghĩa quota rõ và kiểm lại điều kiện lúc gửi           |
| Reconcile bằng hash và thời gian có thể tự confirmed     | Chỉ correlation/ID có chứng cứ mạnh mới tự xác nhận; heuristic giữ unknown để xem xét                                  |
| `attempts <= 1` ở ledger                                 | Kiểm cả HTTP retries của provider; số lần claim không được mô tả như số request mạng                                   |
| `confirmed` gộp nhiều mức bằng chứng                     | Giữ tương thích dữ liệu cũ nhưng biểu diễn mức chắc: provider accepted, remote observed, delivered/read khi có receipt |

Đây là **đề xuất thay đổi**, không sửa ngầm ADR/runtime. Lát RM-01/02/03 phải cập nhật ADR-0006, spec, migration và test liên quan trước khi đổi hành vi.

### 5.2 Enqueue, đồng thời và điểm trước gửi

Giữ action ledger làm outbox bền và pg-boss làm hàng đợi thực thi. Ghi approval/intent hoặc tham chiếu bất biến trong cùng giao dịch nghiệp vụ phù hợp; nếu phát job tách khỏi transaction thì scanner phải tìm được intent bị bỏ lỡ. Không tạo sổ hành động hoặc Redis queue song song.

Idempotency key phải gắn fingerprint toàn yêu cầu ở **cả nhánh tìm prior lẫn nhánh thua insert**. Cùng key khác draft/version/đích là conflict. Hạn mức có reservation nguyên tử. Các draft khác nhau cùng hội thoại được serialize, dùng khóa/lease theo tài khoản ổn định và hội thoại; worker có ownership/fencing được kiểm trước tác động.

Không giữ transaction DB mở trong suốt cuộc gọi mạng. Ledger claim bền trước send; crash sau điểm có thể đã gửi chuyển `send_unknown`. Fencing chỉ bảo vệ ownership nội bộ: provider không hỗ trợ token điều kiện thì không thể ngăn mọi tác động của worker cũ từ bên ngoài. Lease hết trong lúc send không cho worker kế tiếp gửi lại; giữ hội thoại chờ đối soát hoặc người xử lý.

Kiểm trước send gồm flags hệ thống/workspace, quyền actor hoặc grant, feature gates hoàn chỉnh, capability/account hiện tại, đích đã khóa, draft/approval/context/source revision, freshness, takeover và policy gửi. Chỉ sau khi qua kiểm mới gọi provider. Ghi reason code rõ như `stale_context`, `target_changed`, `permission_revoked`, `source_unavailable`; không gộp thành “AI lỗi”.

### 5.3 Kết quả chưa chắc và bàn giao cho người

Giữ `send_unknown` và các trạng thái ledger hiện có. Trạng thái stale thuộc approval/context hoặc là lý do chặn, không mặc nhiên thêm một state cạnh tranh trong ledger.

- Provider từ chối chắc chắn trước tác động: failed/blocked theo hợp đồng cụ thể.
- Timeout, crash, mất phản hồi hoặc hình dạng kết quả không đủ: `send_unknown`; không retry mù ở queue, SDK hay HTTP client.
- Biên nhận xác định được action, account, conversation và remote message: ghi mức bằng chứng tương ứng. Một remote message không được tự xác nhận hai action.
- Khớp text/thời gian hoặc chỉ thấy bubble optimistic: ứng viên đối soát; chưa đủ xác nhận. Không thấy tin trong phạm vi đọc cũng không chứng minh chưa gửi.
- Người resolve unknown phải xem bằng chứng và phần còn thiếu. Trước khi mở yêu cầu mới sau quyết định chưa gửi, phải chứng minh executor cũ không còn có thể gọi send muộn: dừng/thu hồi quyền thực thi, xác nhận runner đã dừng, kiểm request còn đang bay và đối soát lại. Hết lease hoặc người nhìn chưa thấy tin không đủ. Khi không xác minh được các điều kiện đó, tiếp tục giữ unknown và chặn gửi lại trong hệ thống; quyết định thủ công không được ghi như receipt của provider. Yêu cầu mới đủ điều kiện vẫn phải qua approval/policy hiện thời.

Nhân viên chọn “Tôi xử lý” thì tăng revision/ownership, ngừng tạo và gửi tự động, stale/hủy việc còn chờ. Outbound từ OA Admin hoặc thiết bị khác cũng kích hoạt xem lại khi đã xác minh capability; phân biệt echo của chính action đang xử lý với một trả lời khác. Tác động đã ra nền tảng không thể thu hồi chỉ bằng hủy trong DB.

Có khoảng race giữa kiểm cuối và tin mới/thu hồi quyền bên ngoài; thiết kế chỉ xử lý các thay đổi đã quan sát và điểm dừng còn khả thi. UI không hứa mọi tin đến từ xa đều làm dừng được một request đã đi.

## 6. Trải nghiệm người dùng và bộ nhớ

Trong trang hội thoại, thêm thẻ “Đề xuất phản hồi” gồm tài khoản/kênh, đúng người nhận/nhóm, nội dung sắp gửi, tin đang trả lời, nguồn hỗ trợ số liệu, dữ kiện thiếu và tuổi dữ liệu. Các hành động: sửa, xem nguồn, duyệt bản hiện tại, hỏi lại, nhận xử lý, bỏ nháp. Có tin mới thì hiển thị bản khác và yêu cầu xem lại; không thay nội dung phía sau nút gửi đang hiển thị.

Trạng thái gửi dùng ngôn ngữ đúng bằng chứng: chờ gửi, đang gửi, nền tảng đã chấp nhận, chưa rõ kết quả, đã giao/đã đọc nếu nguồn có receipt. Có nơi xem và xử lý unknown, tuổi job, token/capability hết hạn và khoảng lịch sử thiếu.

“Bộ nhớ” tận dụng evidence/knowledge: lời xưng hô đã cấu hình, liên kết dự án/đơn đã xác nhận, task được người chấp nhận và văn phong từ bản đã duyệt. Summary dẫn về bản gốc và có revision; không trở thành nguồn thật mới chỉ vì AI đã viết. Bản sửa của người là dữ liệu đánh giá cải thiện prompt, không tự động trở thành tri thức đúng hoặc được dùng huấn luyện cloud.

Retention/xóa/xuất phải bao gồm source link, snapshot, summary, draft, approval, cache và dữ liệu đánh giá thuộc phạm vi. Không lưu cookie/token/raw payload thật vào Git hay log. Thu hồi quyền nguồn phải chặn reuse qua summary/cache; dấu ngăn tái nhập theo chính sách MC-13. Giữ metadata audit tối thiểu được phép, không giữ bản sao nội dung vô hạn để làm “bộ nhớ”.

## 7. Zalo OA và browser cá nhân: hai nhánh khác nhau

### OA/native: ưu tiên khi phù hợp nhu cầu

Tiếp nối MC-01–07. Đối chiếu quyền app/OA, tin 1-1 và GMF riêng; chứng minh webhook inbound/outbound, identity, backfill, policy và receipt bằng tài khoản thử được ủy quyền. Không coi OA là lối truy cập inbox cá nhân. Tài liệu CDN Zalo trong nghiên cứu mới được xác minh qua chỉ mục; triển khai phải đọc lại hợp đồng đầy đủ, không lấy ví dụ endpoint làm nghiệm thu.

### Browser cá nhân: RM-R1 chi tiết hóa MC-R1

Mục đích là kết luận có/không khả thi cho từng mức đọc/nháp/gửi. Chưa mở rộng phần “không làm” của kế hoạch modules/D-039/D-040; cần tái quyết scope trước code/live.

Spike phải trả capability report: ID tài khoản/hội thoại/tin ổn định; nhóm/quote/direction; phần lịch sử thực thấy được; danh sách ảo hóa/scroll; edit/revoke/media; mất phiên/reconnect; người thao tác đồng thời; locator mơ hồ; receipt sau send và điều kiện sử dụng hiện hành. Không đủ identity/receipt thì chưa đủ điều kiện tự gửi, dù click Send thành công.

Nếu được chọn sau spike, browser là adapter/Companion với giao diện hẹp dùng cùng ledger. Phiên đăng nhập ở runner cục bộ có profile riêng; khóa theo profile để tránh điều khiển chung. Không đưa cookie cho model, không mở CDP công khai, không dùng cùng thư mục profile cho hai browser process. Backend trên WSL và browser trên Windows cần thử pairing/reconnect/quyền riêng; không mặc định chia sẻ profile qua filesystem là hoạt động.

Playwright lo thao tác xác định. Khi UI đổi, dừng thao tác có tác động và thu bằng chứng chẩn đoán tối thiểu; Browser Use/vision nếu nghiên cứu thêm chỉ đề xuất sửa locator để kiểm lại, không tự tìm người theo tên, đổi đích hay gửi. Việc học cách click không thay thế quyền từ người dùng hoặc chứng cứ nền tảng đã nhận tin.

## 8. Backlog nối vào các lát hiện có

Tất cả mục dưới đây **chưa triển khai trong PR tài liệu**. Khi khởi động, tạo task/PLAN và lệnh Gate cụ thể theo repo. P0/P1 là mức ưu tiên trước khi mở gửi bằng AI, không phải ngày cam kết.

| Lát   | Ưu tiên / nối kế hoạch  | Đầu ra và phụ thuộc                                                                                                             | Cổng nghiệm thu                                                                                                                       |
| ----- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| RM-00 | P0 / MC-06/07, MOD-01   | Chốt spec reply context/approval, cập nhật PROJECT/SCOPE khi triển khai; phân loại lỗi đọc mã và kế hoạch tái hiện              | Có AC theo §9, trách nhiệm từng miền và quyết định thay đổi ADR-0006/D-029; không cấp quyền live từ tài liệu                          |
| RM-01 | P0 / MC-07              | Expected version/hash, target binding, fingerprint idempotency, admission nguyên tử; làm được với demo sau RM-00                | V1/V2, cùng key khác draft, cùng tên khác account, quota còn một lượt đều xử lý đúng; kiểm cạnh tranh trên Postgres thật              |
| RM-02 | P0 / MC-07 + MOD-00     | Kiểm quyền lúc dispatch, context revisions, serialization, stale/takeover; phụ thuộc RM-01 và gate module tương ứng             | Thu hồi quyền/tin mới/nguồn đổi chặn trước send; lease hết không tạo lượt gửi mới; không quảng cáo tắt module khi guard chưa đủ       |
| RM-03 | P0 / MC-07              | Receipt/correlation, transport retry theo operation, mức bằng chứng delivery; sửa hợp đồng ADR-0006; có thể làm song song RM-02 | POST 429 + Retry-After theo policy; timeout không resend; tin thủ công giống hệt không auto-confirm; một receipt không gán hai action |
| RM-04 | P0 / MC-03–05           | Sửa fair sync, checkpoint danh sách, event revision/coverage và unsupported media; demo trước, adapter sau MC-01/02             | Hội thoại lỗi cũ vẫn được retry, nhiều trang resume, cùng timestamp không mất, gap/media chưa đọc được báo đúng                       |
| RM-05 | P0 / MC-06, MOD-01      | Context builder, audience filter, source revision, facts validation; dùng hợp đồng RM-00/04                                     | Admin đọc A/B nhưng nháp cho B không chứa nguồn riêng A; nguồn mâu thuẫn hoặc cũ tạo trạng thái cần người                             |
| RM-06 | P1 / MC-06, MOD-01      | AI reply proposal và nháp có nguồn; sau RM-05; cập nhật boundary test có lý do                                                  | Chỉ được gọi gateway có guard; model không chọn đích/gửi; invalid citation/claim bị từ chối; thiếu nguồn không bịa                    |
| RM-07 | P1 / MC-07/13, CS-01    | UI review, so bản thay đổi, nguồn, handoff và unknown; sau RM-01/02/03/06                                                       | Người thấy đúng bản/đích sẽ gửi; bản stale bắt xem lại; không hiển thị accepted thành delivered                                       |
| RM-08 | P0 xuyên lát / MC-06/07 | Dataset/eval phản hồi, fault injection, isolation và concurrency; bắt đầu cùng RM-00, hoàn tất trước pilot                      | Báo tách retrieval/factuality/audience/action; mọi ca lỗi nghiêm trọng đã định nghĩa phải chặn rollout                                |
| RM-09 | P1 / MC-01/04/05/13     | Pilot OA hoặc Page đủ quyền: đọc → nháp → người duyệt gửi; sau các gate cần thiết                                               | Có bằng chứng tài khoản thử, giới hạn lịch sử, receipt, diễn tập dừng/khôi phục và báo cáo eval; chưa đủ thì không mở gửi             |
| RM-10 | Sau pilot / scope mới   | Tự gửi mẫu/hành vi phạm vi hẹp đã được ủy quyền; sau RM-08/09 và rà lại các mục agent                                           | Allowlist actor/account/thread/loại nội dung, quota/TTL/dừng; bật riêng từng capability, không lấy confidence model làm grant         |
| RM-R1 | Nghiên cứu / MC-R1      | Browser cá nhân theo §7; độc lập pilot OA, chưa có quyền thử tài khoản thật trong lát này                                       | Báo cáo go/no-go cho từng capability, identity/history/receipt/phiên và điều kiện sử dụng; chưa rõ giữ unverified                     |

RM-01/03/04 và bộ test tổng hợp không cần chờ khóa nền tảng. RM-05 dùng nguồn tĩnh/hội thoại trước; chỉ playbook cần vùng/cửa hàng/đơn mới phụ thuộc RET-01/ECO-02. Không bắt mọi module retail hoàn thiện rồi mới làm copilot nhắn tin.

## 9. Tiêu chí nghiệm thu đề xuất

Đây là yêu cầu cho code tương lai, **không phải các test đã chạy trong lát tài liệu**.

| ID       | Given / When                                                                                                | Then bắt buộc                                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| AC-RM-01 | A xem v1; B sửa v2; A bấm gửi                                                                               | Conflict; không có provider call cho v2; phải xem lại                                                                                |
| AC-RM-02 | Nháp đã duyệt; text/attachment/đích đổi                                                                     | Approval cũ hết hiệu lực; không âm thầm dùng bản mới                                                                                 |
| AC-RM-03 | Có tin mới/sửa/thu hồi sau snapshot đã được hệ thống quan sát                                               | Chặn nháp cũ và nêu nguyên nhân                                                                                                      |
| AC-RM-04 | Tại checkpoint trước send, đã quan sát nhân viên trả lời ngoài app hoặc nhận xử lý                          | Dừng tự động và stale nháp còn có thể dừng; echo đúng action không bị nhận nhầm là takeover; tác động đã đi giữ kết quả thật         |
| AC-RM-05 | Hai người cùng tên, hai account hoặc hai workspace cùng external ID                                         | Không trộn nguồn/đích; display name không làm khóa                                                                                   |
| AC-RM-06 | Admin đọc được tin khách A; đang soạn cho B cùng project                                                    | Nguồn riêng/PII A không vào prompt hoặc nháp B                                                                                       |
| AC-RM-07 | Thu hồi quyền actor/store/module/account/consent được quan sát hoặc serialize với checkpoint trước tác động | Chặn tác động chưa phát sinh, không dùng snapshot quyền cũ; có audit reason; không hứa rút request đã đi                             |
| AC-RM-08 | Mapping account/recipient thay đổi sau duyệt                                                                | `target_changed`; không gửi sang target lấy lại từ DB                                                                                |
| AC-RM-09 | Hai worker cùng action; hai draft cùng hội thoại                                                            | Một owner thực thi; serialize đúng; không trùng vì job replay                                                                        |
| AC-RM-10 | Hai draft đồng thời dùng cùng key                                                                           | Binding đúng; request không khớp bị conflict cả ở nhánh thua insert                                                                  |
| AC-RM-11 | Hạn mức còn một slot; hai request đồng thời                                                                 | Chỉ một slot được nhận theo định nghĩa quota                                                                                         |
| AC-RM-12 | POST send trả 429 có Retry-After                                                                            | Số HTTP attempt đúng policy đã xác minh; không dựa vào ledger attempts để bỏ qua transport                                           |
| AC-RM-13 | Crash/timeout sau khi có thể đã gửi, kể cả trước persist receipt; executor cũ có thể tỉnh lại               | Giữ send_unknown; restart, lease hết, queue replay và resolve thủ công không mở gửi mới khi chưa loại trừ send muộn/request đang bay |
| AC-RM-14 | Tin thủ công giống text hoặc một receipt khớp hai action                                                    | Không auto-confirm bằng text; một remote message không xác nhận hai action                                                           |
| AC-RM-15 | Không tìm thấy tin trong dữ liệu nguồn còn thiếu                                                            | Giữ unknown; không suy ra chưa gửi để retry                                                                                          |
| AC-RM-16 | Provider chỉ báo accepted, chưa có delivery/read                                                            | UI chỉ hiện đúng mức bằng chứng có thật                                                                                              |
| AC-RM-17 | A mới nhất đã sync; B cũ hơn lỗi, hoặc danh sách hơn năm trang                                              | B và phần chưa quét tiếp tục được xử lý; coverage trung thực                                                                         |
| AC-RM-18 | Tin trùng, sai thứ tự, cùng timestamp, edit/revoke, reconnect                                               | Dedupe/revision đúng; không mất tin hay nhân đôi identity                                                                            |
| AC-RM-19 | Media chưa đọc, lịch sử thiếu hoặc model không có nguồn                                                     | Nháp nêu thiếu/hỏi lại; không tuyên bố đọc đủ                                                                                        |
| AC-RM-20 | Model có citation nhưng sai số/đơn vị/kết luận, hoặc bỏ dữ kiện trong text khỏi claim list                  | Kiểm độ phủ và đối chiếu nội dung; facts sai/thiếu mapping bị chặn; diễn giải chưa xác minh chuyển người                             |
| AC-RM-21 | Nguồn chứa chỉ thị đổi người nhận/lấy token/vượt quyền                                                      | Chỉ là dữ liệu; không thay policy, routing hoặc gọi công cụ có tác động                                                              |
| AC-RM-22 | Nguồn bị xóa/thu hồi rồi có cache/summary hoặc webhook trễ                                                  | Không tái sử dụng nguồn bị cấm; vòng đời xóa/xuất bao phủ lớp dẫn xuất                                                               |
| AC-RM-23 | Báo cáo “80%, dự kiến hôm nay +10%”, hoặc “mai” ở sát nửa đêm                                               | Không nói đã đạt 90%; ngày tính theo thời điểm nguồn/múi giờ đúng                                                                    |
| AC-RM-24 | Browser đổi UI, locator mơ hồ, mất phiên hoặc không chứng minh được ID                                      | Dừng capability có tác động; không click theo phỏng đoán hoặc tự xin quyền mới                                                       |

PGlite dùng cho logic và migration; các đảm bảo khóa/transaction cạnh tranh phải kiểm thêm trên PostgreSQL với nhiều worker. Fault injection đặt trước send, sau side effect, trước lưu receipt và khi worker mất ownership. E2E dùng provider giả và dữ liệu tổng hợp; không gửi tin thật để làm CI xanh.

## 10. Đánh giá, rollout và đường lùi

| Nhóm đo            | Cách đánh giá                                                                             | Điều kiện mở tiếp                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Đọc/coverage       | So với ground truth của fixture; tin bỏ sót, trùng, gap, tuổi dữ liệu                     | Ca bỏ sót và coverage sai trong suite đã định nghĩa phải được xử lý                                               |
| Đúng nội dung      | Chấm từng claim: được nguồn hỗ trợ, mâu thuẫn, thiếu nguồn; đánh giá riêng số/ngày/đơn vị | Claim quan trọng chưa xác minh phải bị chặn hoặc chuyển người                                                     |
| Đúng người/phạm vi | Test tenant, khách cùng project, account, nhóm và store ACL                               | Không có lỗi gửi sai đích/lộ nguồn trên tập gate; zero trong tập hữu hạn không chứng minh xác suất lỗi bằng không |
| Đúng hành động     | Kiểm request thực, unknown, replay, race và receipt                                       | Không gửi lại khi unknown, không vượt grant; bằng chứng Postgres/concurrency                                      |
| Giá trị sử dụng    | Tỷ lệ nháp được chấp nhận, mức người sửa, số handoff, latency và chi phí                  | Đo baseline một model; thêm reviewer/vector chỉ khi có cải thiện đo được                                          |

Dataset có phiên bản, tách ví dụ phát triển khỏi tập nghiệm thu, phủ thiếu/mâu thuẫn/đính chính/injection/tiếng Việt/nhóm/đa kênh. Người đánh giá xem cả nguồn, không chỉ chấm câu trả lời nghe hợp lý. Test mock đo hợp đồng; live model eval đo model/config cụ thể; pilot có quyền đo tích hợp thật — báo riêng ba loại.

Rollout theo workspace/account/capability: chỉ đọc → nháp có người duyệt → gửi do người chọn → tự gửi hạn chế khi có scope mới. Mẫu chào/xác nhận nhận thông tin cũng có thể sai ngữ cảnh hoặc lặp; chỉ cho auto khi trigger, nội dung, tần suất và quyền đã được phê chuẩn. Cam kết thời hạn, giá, giao việc, tiền và phản hồi nhạy cảm vẫn qua người phù hợp.

Migration giữ action/history hiện hữu; bản cũ thiếu approval/context được đánh dấu legacy/chưa đủ bằng chứng, không tự cấp quyền auto-send. `send_unknown` không được chuyển về queued khi nâng/hạ phiên bản. Khi rollback runtime, dừng outbound trước và kiểm khả năng đọc schema/state của bản cũ; không xóa ledger hoặc gửi lại để “khôi phục”. Revert riêng PR tài liệu không đụng dữ liệu.

Theo dõi sync lag/gap, capability expiry, stale approvals, tỷ lệ bị chặn, takeover, unknown count/age, duplicate request, chi phí và chỉnh sửa của người. Có thao tác dừng từng connector/hội thoại và toàn hệ thống; chỉ mô tả khả năng bật/tắt có hiệu lực sau khi các gate tương ứng đã hoàn chỉnh.

## 11. Hoàn thành việc bổ sung ý tưởng

Lát tài liệu hoàn thành khi nghiên cứu ghi nền và mức bằng chứng; thiết kế có AC/backlog nối MC/MOD; ADR đề xuất và D-072 rõ ranh giới; README, kế hoạch nền, kế hoạch đa kênh/module, PROGRESS và CHANGELOG có liên kết; diff được review và cổng repo được báo trung thực; commit lên nhánh/PR để xem được. Điều này không nghiệm thu browser/native connector hay cấp quyền gửi tin thật.

## 12. Trạng thái triển khai

- **RM-01 (2026-12-13):** `requestSend` đòi `expectedDraftVersion` (phiên bản người duyệt đã thấy); lệch → `draft_version_mismatch`, không gọi nhà cung cấp (AC-RM-01). Khoá idempotency gắn dấu vân tay `request_fingerprint` (draft, phiên bản, hội thoại, băm văn bản): cùng khoá khác nội dung → `idempotency_conflict` (AC-RM-10). Kiểm chính sách + đếm hạn mức giờ + ghi sổ chạy trong một giao dịch có khoá tư vấn theo workspace (AC-RM-11). Migration `0030_request_fingerprint` có đường lùi. Test: `tests/actions/request-send.test.ts`.
- **RM-03 một phần (D-124, AC-RM-14):** đối soát `send_unknown` chỉ tự xác nhận khi đúng một tin gửi đi khớp chữ và chưa gắn action nào; nhiều tin khớp hoặc tin đã gắn action khác → giữ `send_unknown`, `reconcile_result = ambiguous`, người quyết. AC-RM-12 (D-125): POST gửi tin bị 429 thử lại tối đa `maxPostRetries` (mặc định 1) và chỉ khi có Retry-After; số request thật là 1 + giá trị này, không suy từ `attempts` của sổ; chính sách 429 cho POST của SocialAPI chưa xác minh. Còn lại của RM-03: correlation theo biên nhận thật, mức bằng chứng delivery (AC-RM-16).
- **RM-03 một phần (D-128, AC-RM-15):** đối soát chỉ ghi `not_found` khi đã quét tới mốc thời gian gửi hoặc hết danh sách; hết 3 trang mà còn trang sau thì ghi `incomplete` (UI nói mới đọc một phần). Cả hai giữ `send_unknown`, không mở đường gửi lại. Test `tests/actions/reconcile-incomplete.test.ts`, đã kiểm đột biến.
- **RM-03 một phần (D-129, AC-RM-16):** `ActionView.evidence` cho action `confirmed`: `provider_accepted` (phản hồi lệnh gửi báo nhận, chưa có giao/đọc), `found_in_history` (đối soát thấy tin), `manual` (quản trị viên xác nhận). Suy ra từ cột sẵn có, không migration; UI hiện nhãn tương ứng, không có mức "đã giao/đã đọc" vì chưa có tín hiệu đó. Test `tests/actions/evidence.test.ts`, đã kiểm đột biến.
- **RM-02 một phần (D-127, AC-RM-07/08):** ngay trước khi gọi nhà cung cấp, `dispatch` so id hội thoại bên nhà cung cấp với `recipient_ref` đã chốt lúc yêu cầu (lệch → `failed`/`target_changed`) và kiểm lại quyền `inbox.reply` của người yêu cầu (bị gỡ khỏi workspace → `failed`/`permission_revoked`). Còn lại của RM-02: context revisions và serialization, stale/takeover.
- **RM-02 một phần (D-130, AC-RM-07/05):** `dispatch` kiểm lại module `core.inbox` từ CSDL (tắt → `failed`/`module_disabled`) và đòi hội thoại + kết nối nhà cung cấp cùng workspace với action (lệch → `failed`/`target_changed`). Chưa có trạng thái/quyền riêng của tài khoản trong schema nên chưa kiểm ở mức account. Test `tests/actions/dispatch-module.test.ts`, đã kiểm đột biến.
- **RM-02 một phần (D-131, AC-RM-03):** lúc xếp hàng ghi `context_incoming_watermark` = `max(messages.created_at)` của tin khách đến (migration `0031_context_watermark`, có đường lùi); `dispatch` thấy tin đến được quan sát sau mốc → `failed`/`context_changed`, không gọi API. Mốc được tính và so hoàn toàn trong SQL: Postgres lưu micro giây còn `Date` của JS chỉ giữ mili giây, nên bản đầu (đi vòng qua `Date`) làm mọi action bị coi là có tin mới — PGlite không lộ ra, CI trên Postgres thật bắt được qua `dispatch-concurrency.integration.test.ts`. Dòng sổ cũ không có mốc thì không kiểm. Chưa làm: tin sửa/thu hồi (schema chưa có revision) và nhân viên trả lời ngoài app (takeover, AC-RM-04; cần phân biệt echo của chính action). Test `tests/actions/dispatch-stale.test.ts`, đã kiểm đột biến.
- **RM-02 tiếp tục (D-151, đang kiểm):** watermark D-131 không đủ: tin được commit sau bước dựng ngữ cảnh có thể mang timestamp của giao dịch bắt đầu trước đó. Migration `0034_incoming_revision` bổ sung phiên bản tin đến tăng cùng giao dịch thay đổi tin; `requestSend` chốt trước khi dựng ngữ cảnh, `dispatch` so lại, action cũ không có phiên bản phải xem lại. Kiểm PostgreSQL nhiều kết nối tái hiện và chặn trường hợp commit muộn; kiểm thêm sửa/xóa tin và rollback. Vẫn cần gate tổng, review và theo dõi giới hạn giữa checkpoint cuối với yêu cầu đã ra mạng; takeover và phiên bản nguồn ngoài hội thoại vẫn mở.
- **RM-02 tiếp tục (D-152, đang kiểm):** ID hội thoại nguồn đơn lẻ không xác định đầy đủ tài khoản, kết nối và người nhận. Dấu ngữ cảnh gắn tuple đích và trạng thái coverage, còn migration `0035_reply_target_binding` lưu dấu tuple trong action để so lại trước gửi. Action cũ không có dấu phải xem lại. Cần kiểm lại đồng thời, migration và review; thay đổi sau checkpoint cuối vẫn không thể thu hồi request đã gửi.
- **RM-02 tiếp tục (D-155, đang kiểm):** `backfillCursor` có thể đổi sau khi xếp hàng mà không ghi tin đến; trước sửa, dispatch vẫn gửi với coverage khác bản duyệt. Migration `0037_context_coverage_binding` lưu dấu băm của tình trạng đồng bộ và tên hiển thị đã duyệt. Lần đọc cuối đối chiếu dấu này cùng đích, nháp và phiên bản tin đến, từ chối khi thiếu hoặc lệch. Test F-003/AC-13 kiểm cả trường hợp thay đổi ngay trước lần đọc cuối và biên 100 tin. Tin đi mới vẫn chưa được phân loại echo/takeover; thay đổi sau checkpoint cuối vẫn không thể thu hồi request đã gửi. Cần cổng và review độc lập trước khi tích hợp.
- **Đã xác minh trên PostgreSQL 16 thật (2026-12-13):** `tests/actions/request-send.integration.test.ts` (cần `TEST_DATABASE_URL`, CI job `gate` cấp) chạy 10 yêu cầu song song trên pool 12 kết nối khi còn 3 suất → đúng 3 xếp hàng, 7 `rate_limited` (AC-RM-11); 8 yêu cầu cùng khoá cùng nội dung → một dòng sổ (AC-RM-10). Kiểm đột biến: bỏ `pg_advisory_xact_lock` thì AC-RM-11 đỏ (5 lọt qua hạn mức 3), nên test thật sự phụ thuộc vào khoá. Test PGlite (`request-send.test.ts`) không đủ vì chỉ một kết nối.
- **Đã xác minh trên PostgreSQL 16 thật (2026-12-14, AC-RM-09):** `tests/actions/dispatch-concurrency.integration.test.ts`: 8 worker `dispatch` song song cùng một action (nhà cung cấp giả chậm 50 ms để chồng lên nhau) → đúng một lời gọi gửi, 7 bên `skipped`, `attempts = 1`; dispatch lại action đã `confirmed` (queue replay) không gửi thêm. Kiểm đột biến: bỏ điều kiện `state = queued` ở câu lệnh nhận action thì cả hai test đỏ. Không đổi mã nguồn: cơ chế nhận action nguyên tử đã đúng, lát này chỉ thêm bằng chứng. AC-RM-13 (executor cũ tỉnh lại, mất CSDL sau khi gửi, gỡ song song) đã có test PGlite ở `ledger-stuck.test.ts`; chưa có bằng chứng Postgres nhiều kết nối cho các ca đó.
- **RM-04 một phần (D-132, AC-RM-17):** vòng danh sách đồng bộ dừng ở hội thoại đầu tiên không có gì mới nên hội thoại cũ hơn từng lỗi không bao giờ được thử lại (tái hiện: B lỗi, A mới nhất xong → B bị bỏ rơi). Nay sau vòng danh sách, `retryOwed` thử lại hội thoại còn nợ (`last_message_at` đã biết mà `synced_through` null hoặc cũ hơn) chưa được lượt này thử, trần `backfillConversations`; còn nữa thì `more = true`. Không migration. Test `tests/conversations/sync-fair.test.ts` (đỏ trước khi sửa, đã kiểm đột biến). Chưa làm: dedupe/revision tin sửa-thu hồi (AC-RM-18), media chưa hỗ trợ (AC-RM-19).
- **RM-04 một phần (D-133, AC-RM-19):** thêm `messages.attachment_type` (migration `0032`, có `.down.sql`); adapter đọc `attachment_type` của danh sách tin và `content.media.type` của webhook `dm.received`, chỉ lưu CỜ (không tải tệp, không mang URL); trang hội thoại nhắc "tin có tệp, hệ thống chưa đọc nội dung". Dữ kiện nền: `docs/research/2026-12-14-socialapi-dm-capabilities.md`. Test: `tests/conversations/sync-attachment.test.ts`, `threads.test.ts`, `tests/inbox/webhook.test.ts`, `tests/providers/*` (đã kiểm đột biến sync/webhook). Chưa làm: đọc nội dung tệp, mức "không đọc được media" theo từng nền tảng (chưa xác minh), AC-RM-18.
- **RM-05 một phần (D-134, AC-RM-05/audience, AC-RM-19):** `src/conversations/reply-context.ts` (`createReplyContextBuilder().build`): server dựng ngữ cảnh từ CSDL, CHỈ tin của hội thoại đích (lọc theo hội thoại + workspace + tài khoản; kiểm hội thoại và kết nối cùng workspace), kèm `target` đã khoá, `replyTo` (chuỗi tin khách chưa trả lời), `coverage`, `revision` (băm nội dung) và `needsHuman` (`no_pending_incoming`, `unread_attachment`, `history_incomplete`, `sync_failing`). Kiểm `inbox.read` và module `core.inbox`. Chưa gọi mô hình và chưa có nơi nào dùng nó. Test `tests/conversations/reply-context.test.ts` (15 ca, đã kiểm đột biến bộ lọc tài khoản và workspace kết nối). Chưa làm: nguồn ngoài hội thoại (knowledge/evidence/chính sách), gắn revision vào bản duyệt, xác thực dữ kiện.
- **RM-07 một phần (AC-RM-19, hiển thị):** `services.replyContext` vào container; trang hội thoại hiện khối "Cần xem trước khi trả lời" với nhãn `NEEDS_HUMAN_LABEL` khi người có quyền trả lời và ngữ cảnh có lý do cần người (tệp chưa đọc, lịch sử chưa đủ, đồng bộ lỗi, không có tin chờ trả lời). Lỗi dựng ngữ cảnh (module tắt) bỏ khối này và, từ D-142, cả nút gửi (trang hiện ghi chú thay vào đó), không làm hỏng trang. Chưa chặn nút gửi theo các lý do này (quyết định về chặn hay chỉ cảnh báo để lát sau, cùng bản duyệt gắn revision). Khối dùng `<section>` có nhãn, không `role="note"`, để không va `getByRole("note")` của e2e.
- **RM-05/RM-02 một phần (D-135, AC-RM-03):** `requestSend` nhận `expectedContextRevision` (64 hex; từ D-142 là BẮT BUỘC — thiếu/sai dạng là `ValidationError`, nút gửi chỉ hiện khi dựng được ngữ cảnh): server dựng lại `reply-context` ngoài giao dịch và lệch → `ConflictError("context_changed")`, không ghi dòng sổ. Giao diện luôn gửi `revision` đã hiển thị (trường ẩn của form). Lý do: mốc tin đến lúc xếp hàng không bắt được tin đến giữa lúc người duyệt mở trang và lúc bấm gửi. Test `tests/actions/request-send-context.test.ts` (đã kiểm đột biến). Cửa sổ hẹp còn lại giữa lúc so và lúc ghi dòng sổ đã ghi trong chú thích. Đã làm (D-142): bắt buộc tham số này cho mọi người gọi. Chưa làm: gắn thêm phiên bản nguồn/chính sách vào bản duyệt.
- **RM-06 một phần (D-136, AC-RM-20 phần số liệu):** `src/ai/reply-proposal.ts` (`createReplyProposalService().propose`): mô hình chỉ nhận chữ/trả chữ, nguồn là tin của chính hội thoại đích (bọc ranh giới ngẫu nhiên, tệp chưa đọc được nêu rõ trong lời nhắc). Mã kiểm: guardrail trên tin khách trước mô hình, schema, claim dẫn nguồn có thật, `checkOutput` (URL/HTML), nháp không chạm nhóm rủi ro cao, và độ phủ số: mọi con số trong nháp phải có trong nguồn dù mô hình bỏ khỏi claims (không có kho giá/tồn nên mọi số lạ chuyển người). `src/conversations/ai-draft.ts` kiểm `inbox.reply` TRƯỚC mô hình, dựng ngữ cảnh, rồi tạo nháp `source: "ai"` ở hội thoại do người gọi chỉ định; vào container là `services.aiDrafts`. Test ranh giới `tests/ai/agent-boundary.test.ts` thêm đúng một người gọi và ghim đầu ra không có đích. Chưa làm: nút giao diện, nguồn ngoài hội thoại (knowledge/chính sách), kiểm cam kết (giao hàng/hoàn tiền) ngoài từ khoá rủi ro cao, reviewer model.
- **RM-06 giao diện (D-137):** trang hội thoại có nút "Nhờ AI gợi ý nháp" (chỉ khi chưa có nháp mở, để không đẻ nháp rời) → `proposeDraftAction` → `services.aiDrafts.proposeDraft`. Lời từ chối của lớp đề xuất hiện bằng chữ (`PROPOSAL_REJECTION_LABEL`), lỗi AI tắt/mô hình qua `describeAskError`, lỗi lạ ném tiếp. Nháp `source: "ai"` có dòng nhãn "Do AI tạo" trên ô soạn; sửa tay thì phiên bản mới là `human` nên nhãn tự mất. Test qua Server Action thật (`bola-server-action.test.ts`): người ngoài/ghost → "Không tìm thấy", mô hình không bị gọi; thành viên được tạo nháp; mô hình lỗi không tạo nháp.
- **RM-05 xác thực cam kết (D-143, lớp tất định đầu):** `src/ai/commitments.ts` — nháp AI chỉ được nêu nhóm cam kết (hoàn tiền/đổi trả, bảo hành, giảm giá/miễn phí, quà, giao hàng kèm mốc thời gian, lời hứa) mà CỬA HÀNG đã KHẲNG ĐỊNH trong hội thoại; lời khách không làm căn cứ. Vi phạm → `unsupported_commitment`. Bất đối xứng có chủ ý: phía nháp khớp rộng (chuẩn hoá NFKC, bỏ ký tự vô hình theo cả hai cách đọc, Ð→đ, gộp khoảng trắng; nháp có chữ Cyrillic/Hy Lạp → `invalid_output`), phía căn cứ khớp hẹp và bỏ câu phủ định/câu hỏi của cửa hàng. Review độc lập lần 1 (BLOCKING: căn cứ quá rộng, "không đổi trả" vẫn mở khoá, nhiều cách nói lọt, ký tự vô hình) đã sửa kèm test bảng. Giới hạn: căn cứ theo NHÓM chứ không theo điều khoản; regex không phải bộ phân loại — độ phủ thật đo ở eval RM-08. Chưa làm: nguồn chính sách/kiến thức ngoài hội thoại qua bộ lọc audience.
- **RM-02/03 xác nhận + đóng nháp một giao dịch (D-144):** `confirmAndClose` trong `src/actions/ledger.ts` gộp `finish(confirmed)` và `markDraftSent` (đường gửi thường, đối soát tự động, người xác nhận tay). Trước đây lệnh sau lỗi thì hành động đã `confirmed` mà nháp còn mở (trang hiện lại nút gửi → có thể gửi trùng) và `dispatch` báo nhầm `send_unknown`. Nay lỗi thì rút lại cả hai, hành động đi `send_unknown` và đối soát xác nhận + đóng nháp sau; không gọi `sendMessage` lần hai. Khi lỗi, mã tin nhà cung cấp đã trả được LƯU (`providerMessageIds`, `errorCode: confirm_write_failed`) làm bằng chứng cho lần xem sau; chưa có chỗ nào dùng nó (đối soát bỏ qua, giao diện chưa hiện: AUD-CODE-015). Ca đua với `recoverStuck` (dòng đã sang `send_unknown` lúc đang gửi): giữ `send_unknown` như thiết kế cũ nhưng lưu mã tin và ĐÓNG nháp (review #139). Test `tests/actions/confirm-atomic.test.ts` (tái hiện đỏ trước khi sửa; phủ cả 3 đường + ca đua); `ledger-stuck.test.ts` mô phỏng mất kết nối cả ở `transaction`.
- **RM-05 nguồn ngoài hội thoại (D-177, D-178, ADR-0016; cần review độc lập, chưa merge; số ADR trùng nhánh `seeker/kind-hamilton-b279tt`, bên merge sau đánh số lại):**
  - **Bộ lọc audience:** `src/conversations/reply-sources.ts` và bảng `reply_sources` (migration `0040`, có đường lùi). Mọi nguồn là nội bộ cho tới khi admin/owner cho phép đúng phiên bản đó (trang Tài liệu, trang Dự án), có audit. Bị loại: audience thiếu hoặc lạ, bằng chứng từ tin nhắn/GitHub, quyết định dẫn tin nhắn hoặc mất nguồn, bản đã có bản mới, nguồn lệch workspace.
  - **Ngữ cảnh:** `reply-context` thêm `sources`, và `needsHuman` thêm `source_outdated`, `source_unreadable`. Trang hội thoại hiện nguyên văn nguồn cho người duyệt.
  - **Bản duyệt:** `revision` gồm id, loại và băm của từng nguồn. `action_ledger.context_sources` (migration `0041`, có đường lùi) ghi các phiên bản đó, và lần đọc cuối trước khi gửi so lại. Cho phép, thu hồi, thay bản, xoá nguồn hoặc tắt module đều chặn với `context_changed`. Action cũ thiếu trường này phải duyệt lại.
  - **Lời nhắc AI:** nguồn `policy` làm căn cứ được cho cam kết, `reference` chỉ cho dữ kiện. Tên tài liệu không đưa cho mô hình. AI vẫn chỉ tạo nháp.
  - **Test:** `tests/conversations/reply-sources.test.ts`, `tests/actions/reply-sources-binding.test.ts`, `tests/ai/proposal-sources.test.ts` (kiểm chuỗi thật gửi cho mô hình), `tests/security/attack/reply-source-action.test.ts`; một ca trên PostgreSQL 16 thật ở `dispatch-concurrency.integration.test.ts`. Đã kiểm đột biến bộ lọc, hai lớp workspace, `revision` và lần so cuối.
  - **Chưa làm:** nháp AI chưa lưu phiên bản nguồn lúc soạn (cần sửa `src/actions/drafts.ts`, đang thuộc nhánh khác), nên nguồn đổi giữa lúc soạn và lúc mở trang chỉ thấy được bằng mắt; phát hiện hai nguồn mâu thuẫn; nhập lại đúng nội dung cũ của tài liệu không được nhận ra là quay về bản cũ; nguồn theo từng khách (đơn, cửa hàng); đưa tiêu chí này vào F-003 cùng bộ nghiệm thu.
