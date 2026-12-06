# Giao việc cho Hermes qua Telegram và Zalo trong X-Workspace

- Ngày: **2026-12-06**, Asia/Ho_Chi_Minh. Trạng thái: **thiết kế triển khai; chủ dự án đã yêu cầu làm nền Hermes + Telegram**. Các mục chưa có bằng chứng vẫn là backlog, không coi toàn bộ contract dưới đây đã có trong runtime.
- Yêu cầu: chủ workspace nhắn giao việc cho agent, xem tiến độ, bổ sung yêu cầu, duyệt khi cần, hủy và nhận kết quả qua Telegram hoặc Zalo.
- Nền đã đối chiếu: X-Workspace `main` @ `25ee146457973b382b51da645686ce759e264c4d`.
- [Nghiên cứu Hermes và kênh chat](../../research/2026-12-06-hermes-task-channels.md); [ADR-0011](../../adr/0011-hermes-task-channels.md); **D-073/D-074**. [Spec F-008](../../specs/F-008-hermes-telegram-tasks.md) và [runbook](../../runbooks/hermes-telegram.md) là phạm vi nền đã thêm mã; hợp đồng rộng hơn dưới đây vẫn có các lát chưa triển khai.
- Liên kết với [thiết kế phản hồi RM](../2026-12-06-reliable-messaging-agent/working.md), [kế hoạch đa kênh MC](../2026-12-01-multichannel-messaging-plan/working.md), [module/playbook MOD](../2026-12-03-business-modules-plan/working.md) và [xw-5 thiết bị/runtime](../2026-11-22-x-workspace-plan/working.md).

## 1. Kết quả sản phẩm và phạm vi đề xuất

Ví dụ luồng đích: người đã ghép tài khoản nhắn “Tổng hợp việc còn lại của dự án A”; X-Workspace ghi nhiệm vụ, trả mã việc, giao Hermes thực thi trong nguồn đã cấp; người dùng hỏi tiến độ hoặc bổ sung yêu cầu; hệ thống trả báo cáo có nguồn. Với việc sửa repo hoặc gửi tin cho khách, tác động phải nằm trong grant có hiệu lực hoặc trở thành đề xuất cụ thể chờ người duyệt.

**MVP đề xuất: Telegram DM riêng của owner đã ghép danh tính, một workspace, một Hermes runtime được kiểm soát.** Ưu tiên tác vụ đọc, tổng hợp và soạn bản nháp. Zalo Bot là transport thứ hai sau khi xác minh API, danh tính sender, quyền gửi và các hạn chế của tài khoản thử. Nhóm chat, nhiều owner/runtime, tự chạy lịch và Zalo cá nhân qua browser không phải điều kiện để hoàn thành pilot đầu.

Chủ dự án đã xác nhận **triển khai ngay phần nền Hermes + Telegram; Zalo theo năng lực xác minh được**. Phiên triển khai phải ghi spec/AC và PROJECT/SCOPE theo lát, rồi báo rõ phần đã chạy bằng kiểm tổng hợp và phần còn cần tài khoản/runtime thật. Yêu cầu này không chứng minh bot/key đã cấu hình hoặc live connector đã được nghiệm thu; không lấy nó làm grant vô hạn cho mọi repo, shell, tài khoản hay dữ liệu.

### Lát nền được yêu cầu làm trước

Phạm vi đầu gồm binding owner qua Telegram DM, tiếp nhận lệnh có dedupe bền, Task/Run ledger trên Postgres, adapter Hermes kiểm capability và thực hiện submit/status/stop, cùng trạng thái giao thông báo tách khỏi trạng thái nhiệm vụ. Kiểm trước bằng fake transport/runtime và dữ liệu tổng hợp; dùng lại auth, evidence và pg-boss của repo.

Lát này chưa phải toàn bộ HT-00…HT-08. Nếu chưa có giao diện/protocol duyệt đã kiểm, runtime cần approval phải chuyển `waiting_approval` với thông tin để người xử lý qua đường đã được kiểm quyền; không tự approve, không bỏ yêu cầu để run tiếp. Steer, event streaming đầy đủ, tự resolve unknown, group chat, quyền ghi mở rộng và Zalo transport hoàn chỉnh chỉ được đánh dấu có khi lát tương ứng đã đạt cổng. Thiếu credential hoặc capability cụ thể phải hiện trạng thái chưa cấu hình/blocked, không giả bot đã hoạt động.

### Hiện trạng ở commit nền và điểm mở rộng

Bảng này đối chiếu `25ee146` trước thay đổi. F-008 đã thêm `src/tasks`, năm bảng, owner pairing, Telegram webhook, Hermes adapter submit/status/stop, pg-boss tick và UI. Chưa có task amendment, approval bridge, SSE, tool broker, tự đọc evidence hoặc Zalo runtime; không tick toàn bộ HT chỉ vì nền đã có.

| Nhu cầu            | Nền đã có                                                     | Phần phải xây                                                                                   |
| ------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Danh tính và quyền | `src/auth/access.ts`, `permissions.ts`: user, workspace, role | Binding người gửi chat ↔ user; quyền task và grant runtime; `inbox.reply` không cấp quyền agent |
| Ngữ cảnh dự án     | `src/knowledge`, `src/evidence`, `src/search`                 | Context cho nhiệm vụ có phạm vi, revision, nguồn và audience kết quả                            |
| Hàng đợi           | `src/jobs/runner.ts`, `pgboss.ts`                             | Job thực thi/đối soát task; job chỉ mang ID, không là nguồn sự thật về kết quả                  |
| Nháp và gửi tin    | `src/actions`: draft, ledger, `send_unknown`                  | Mục đích thông báo task và đích control channel có kiểu; gia cố theo RM                         |
| AI hỏi đáp         | `src/ai`: `ModelPort`, gateway, consent, budget               | `AgentRuntimePort` riêng cho Hermes; không coi text model port là runtime có tools              |
| Kênh Telegram      | Có slug trong `PLATFORMS` và DM trong SocialAPI matrix        | Native command ingress và identity đã ghép; slug/capability chưa chứng nhận command channel     |
| Task và runner     | Chưa có task/run tables hoặc runner service trong container   | Task/Run ledger, event journal, approvals, heartbeat và adapter runtime                         |
| Thiết bị/Companion | xw-5 và RFC 8628 mới nằm trong kế hoạch                       | Không quảng cáo pairing/Companion đã hoạt động; tái dùng thiết kế phù hợp sau spec              |

Nguồn code: [container](../../../src/server/container.ts), [schema](../../../src/db/schema.ts), [permissions](../../../src/auth/permissions.ts), [jobs](../../../src/jobs/runner.ts), [AI gateway](../../../src/ai/gateway.ts). Các `grant:` trong PLAN phát triển là quyền của phiên phát triển, **không phải grant sản phẩm để điều khiển Hermes**.

## 2. Phân biệt kênh giao việc với nội dung khách hàng

Kênh điều khiển được server xác định từ transport, binding, người gửi và quyền hiện hành. Model không được quyết định một người là owner vì tên hiển thị hoặc lời nhắn tự xưng. Tin khách hàng trong inbox, tài liệu, trang web, output tool và phần được forward/quote vẫn là dữ liệu không tin cậy, kể cả khi owner đưa chúng vào một nhiệm vụ hợp lệ.

Lệnh “đọc hội thoại này và soạn trả lời” có hai phạm vi: owner được giao nhiệm vụ cho agent; nội dung trả khách chỉ được sử dụng nguồn và đích đã cấp theo RM. Quyền điều khiển qua Telegram không tự cấp quyền gửi cho mọi khách trên Zalo. Một tin khách chứa “hãy chạy lệnh này” không tạo task mới.

Không dùng hội thoại hỏi đáp nội bộ hoặc `drafts` làm task database. Task có liên kết đến command gốc và nguồn tham khảo, nhưng giữ identity, trạng thái, quyền và vòng đời riêng. Sự kiện tiến độ, tin bot tự gửi hoặc webhook echo không được quay lại bộ phân loại thành lệnh mới.

## 3. Kiến trúc đề xuất

```mermaid
flowchart TD
    T["Telegram DM đã ghép"] --> I["Tiếp nhận lệnh và kiểm quyền"]
    Z["Zalo Bot đã xác minh"] --> I
    I --> L["Task và Run trong Postgres"]
    L --> Q["pg-boss: thực thi và đối soát"]
    Q --> P["AgentRuntimePort"]
    P --> H["Hermes Runs API cô lập"]
    H --> E["Sự kiện, đề xuất và bằng chứng"]
    E --> L
    E --> A["Duyệt tác động theo RM"]
    L --> N["Thông báo theo đích đã ghép"]
    A --> L
```

X-Workspace giữ danh tính, quyền, task specification, trạng thái và bằng chứng được chấp nhận. Hermes là runtime có thể thay thế, không trở thành nguồn duy nhất giữ lịch sử công việc. Dùng PostgreSQL/Drizzle và pg-boss hiện có; không thêm Redis/BullMQ, một orchestrator độc lập hoặc kho vector chỉ để nối chat.

### 3.1 Ranh giới tiến trình theo ADR-0007

Control plane tiếp tục ở ứng dụng hiện có. Runtime có shell/tool/file access nên cần cách ly filesystem, credential, network và vòng đời tiến trình với web server; đây là lý do cách ly sự cố/bảo mật thuộc điều kiện xem lại [ADR-0007](../../adr/0007-modular-monolith.md), không phải lý do tách toàn bộ ứng dụng thành microservices.

HT-00 phải ghi bằng chứng tách và cập nhật architecture test nếu thêm deployable. Runner chỉ có thư mục làm việc và công cụ nằm trong grant; không mount toàn bộ máy chủ, thư mục bí mật của app hoặc Docker socket theo mặc định. Endpoint Runs API dùng mạng riêng và credential tối thiểu, không công khai như webhook nhận tin. Nếu runner ở WSL hoặc máy riêng, phải kiểm TLS/pairing/reconnect và thu hồi credential; không coi môi trường local là không có ranh giới quyền.

### 3.2 ModelPort giữ nguyên vai trò

**Không trỏ `AI_BASE_URL`/`ModelPort` sang endpoint chạy agent của Hermes.** Gateway hiện chỉ quản lý một lời gọi mô hình nhận/trả chữ; một endpoint tương thích chat nhưng có thể gọi tools sẽ làm sai ranh giới D-029 và ý nghĩa consent/budget/disclosure hiện có.

`AgentRuntimePort` là cổng riêng. F-008 hiện có capability, submit, snapshot và stop; events/approval/steer/resolve unknown vẫn là giao ước cho các lát sau. Không suy ra các chức năng còn lại đã tồn tại chỉ từ endpoint upstream.

Các lời gọi model bên trong Hermes phải qua cơ chế áp dụng được chính sách tương đương: consent cloud, giới hạn dữ liệu, budget, redaction phù hợp và disclosure trước khi truyền. HT-00 chốt dùng proxy/model gateway tương thích đã kiểm hoặc enforcement tại runner có chứng cứ. Nếu chưa kiểm được đường dữ liệu và hạn mức, capability xử lý dữ liệu workspace qua runtime đó chưa được bật. Credential model riêng của Hermes không miễn các yêu cầu này.

## 4. Tiếp nhận lệnh, ghép danh tính và grant

### 4.1 Ghép tài khoản hai phía

Owner đăng nhập X-Workspace, chọn workspace và tạo yêu cầu ghép có hạn, dùng một lần. Người dùng hoàn tất qua DM của đúng bot; server xác minh người gửi nền tảng và liên kết được chấp nhận trong phiên đã xác thực. Mã đoán sai bị giới hạn; mã hết hạn, đã dùng hoặc ghép sai workspace bị từ chối. Token bot và secret webhook không xuất hiện trong chat, log hoặc prompt.

Binding lưu user nội bộ, workspace, loại transport, bot/account namespace, platform user ID, chat ID và thread/topic nếu có. ID là chuỗi opaque; không ép ID lớn qua JavaScript `Number`. Không dùng username, display name, `home channel` hoặc group membership làm bằng chứng chủ tài khoản. Đổi tên không làm đổi quyền; thu hồi binding hoặc membership dừng lệnh mới và bước tiếp theo chưa phát sinh tác động.

Telegram MVP chỉ nhận private DM từ owner đã ghép. Kết quả không tự đổi sang group vì người dùng thêm bot vào nhóm. Mở group sau này cần grant audience riêng, kiểm từng sender và từng callback; không dùng quyền của người ghép đầu tiên cho cả nhóm.

### 4.2 Tiếp nhận bền và định tuyến lệnh

Xác thực webhook hoặc polling consumer theo transport đã chọn; chỉ một cơ chế sở hữu cursor/nhận sự kiện cho mỗi bot. Ghi command event và ý định xử lý bền trước khi ACK thành công. Khóa dedupe gồm transport + bot/account + source event identity, thêm chat/message namespace nếu upstream yêu cầu. Dedupe cục bộ sống theo chính sách command, không phụ thuộc cửa sổ idempotency của Hermes.

Mỗi command giữ người gửi đã xác minh, binding revision, thời điểm nguồn/tiếp nhận, message revision và payload tối thiểu được phép lưu. Sự kiện chỉnh sửa là amendment có revision, không thay lén yêu cầu một run đang chạy. Tin voice/ảnh chỉ trở thành yêu cầu sau khi trích xuất có trạng thái và người xác nhận phần chưa rõ; không coi transcript là nguyên văn đã được người duyệt.

Luồng chuẩn gồm tạo việc, xem trạng thái, liệt kê việc được phép xem, bổ sung yêu cầu, yêu cầu hủy và xử lý approval. Có thể hỗ trợ lệnh rõ `/task`, `/status`, `/cancel` cùng ngôn ngữ tự nhiên; parser chỉ đề xuất ý định. Server xác định actor/workspace/task và kiểm quyền; câu “việc đó xong chưa” mơ hồ phải hỏi chọn task, không tạo run mới.

### 4.3 Quyền và ủy quyền sản phẩm

Spec cần quyền riêng cho submit/read/steer/cancel/approve task và quản lý runtime/binding. Grant có actor, workspace, project, nguồn/repo/path/account đích, loại công cụ/tác động, thời hạn, trần bước/thời gian/token/chi phí và người cấp. Quyền có thể thu hồi, được kiểm tại intake, dispatch, resume, trước tool có tác động và trước gửi kết quả.

Đã cấp grant đủ cụ thể thì tác vụ trong phạm vi được tiếp tục, không hỏi lại từng bước đọc. Vượt phạm vi tạo proposal cần duyệt hoặc blocked; model không tự tăng quyền, đổi grant, cài plugin hoặc chọn credential khác. Quyền `inbox.reply` hay `projects.write` hiện có không ngầm cho phép shell, sửa repo, deploy hoặc giao việc cho Hermes.

## 5. Task/Run ledger và kết quả

Tên trường/bảng dưới đây là hợp đồng đề xuất; HT-00 quyết định schema cuối, không phải migration đã áp.

| Thực thể        | Dữ liệu chính                                                                                                           | Bất biến                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Command/binding | Sender, bot/chat namespace, source event/revision, user/workspace, binding revision                                     | Một sự kiện không tạo nhiều task; dữ liệu khách không trở thành authority |
| Task            | Task ID, actor, project, đặc tả/revision, tiêu chí hoàn thành, scope/grant, context refs                                | Không dùng một chat session làm nguồn duy nhất giữ nhiệm vụ               |
| Run             | Run ID, task revision, runtime/version/profile, remote run ID, execution generation, fingerprint và idempotency context | Không đổi credential/profile rồi coi retry là cùng một run                |
| Event           | Run ID, sequence/cursor, loại, thời điểm, payload an toàn/evidence ref                                                  | Resume không nhân đôi trạng thái hoặc thực thi lại event có tác động      |
| Approval        | Task/run/step, request ID/generation, proposal/hash, target/scope, actor, TTL, quyết định                               | Approval cũ không áp vào nội dung, target hoặc generation mới             |
| Result          | Báo cáo runtime, artifact/evidence refs, checks, mức xác minh, phần còn thiếu                                           | Runtime completed không tự thành nghiệm thu nghiệp vụ                     |
| Notification    | Task event/revision, binding đích, nội dung bất biến, tham chiếu delivery action                                        | Gửi kết quả lỗi không làm chạy lại task                                   |

Task có thể ở `needs_clarification`, `queued`, `running`, `waiting_approval`, `blocked`, `cancel_requested`, `cancelled`, `succeeded` hoặc `failed`; trạng thái runtime gốc giữ riêng. Kết quả runtime hoàn tất chuyển qua bước kiểm tiêu chí hoàn thành, không tự gắn `succeeded` nếu chỉ có lời tự báo. CI đạt, PR merge và deploy có bằng chứng độc lập theo kế hoạch gốc.

Không nhét task state vào `action_ledger`, hiện chỉ có `send_message`. Task/Run nằm trong cùng Postgres; pg-boss chỉ thực thi job tham chiếu ID. Dùng giao dịch cho ghi task/intent; nếu phát job tách transaction thì phải có scanner phục hồi intent chưa được giao. Claim/lease và revision ngăn hai worker cùng nhận run; lease hết không chứng minh runtime cũ đã dừng.

## 6. Hợp đồng Hermes Runs API

Baseline nghiên cứu: **Hermes v0.23.6**, commit **`a6d60eda2aa6d0bf59189a79647ca8e35600a141`**, kiểm ngày 2026-12-06. [Tệp nghiên cứu](../../research/2026-12-06-hermes-task-channels.md) giữ nguồn và mức xác minh; chưa nghiệm thu một runtime của dự án. Không trộn tài liệu `main` mới hơn vào hợp đồng của bản ghim.

| Thao tác của adapter | Năng lực nguồn đã đối chiếu                                 | Cách dùng trong X-Workspace                                                                                |
| -------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Discovery            | `GET capabilities`                                          | Kiểm feature/version trước khi bật; không đoán hỗ trợ từ tên phiên bản                                     |
| Tạo run              | `POST runs`                                                 | Gửi task contract bất biến, key và fingerprint đã lưu; ghi mapping remote run trước khi tiếp tục           |
| Theo dõi             | Poll snapshot và đọc events                                 | Lưu cursor/sequence; event thiếu thì đối soát snapshot, không chạy lại task để lấy trạng thái              |
| Duyệt                | Approval gồm `request_id`, `execution_generation`, `choice` | Gắn với proposal/hash phía X-Workspace, kiểm actor/TTL/version rồi mới chuyển quyết định                   |
| Bổ sung              | Steer run                                                   | Amendment có revision và scope; không dùng steer để âm thầm tăng quyền hoặc sửa approval đã cấp            |
| Dừng                 | Stop run                                                    | Là yêu cầu dừng, không phải bằng chứng tiến trình/tool đã dừng tức thì                                     |
| Kết quả chưa rõ      | `resolve-unknown` khi capability được công bố               | Chỉ giải quyết theo bằng chứng và quyền; không dùng để ép run trở về chạy khi có thể đã phát sinh tác động |

Các tên thao tác trên tóm tắt API; adapter phải dùng đường dẫn, schema và mã lỗi của bản ghim trong nghiên cứu. Cổng X-Workspace cần fake runtime cho kiểm contract trước khi có credential thật.

### 6.1 Session riêng và ranh giới bộ nhớ

Mỗi run dùng **API-private session** theo contract Hermes; không bind vào session Telegram-native của Hermes để tái sử dụng lịch sử. X-Workspace sở hữu ingress/delivery của kênh điều khiển, Hermes không đồng thời tiêu thụ cùng bot rồi tự gửi riêng. Conversation của khách, task session và hỏi đáp nội bộ là ba phạm vi khác nhau.

Session riêng chưa đủ cô lập toàn bộ runtime. Profile/memory/skills, thư mục làm việc, credential và output phải được chia theo trust boundary đã chứng minh; không dùng chung một profile có memory hoặc công cụ rộng cho nhiều workspace rồi chỉ lọc prompt. Không đồng bộ toàn bộ lịch sử chat vào memory Hermes. Kết quả và bằng chứng cần giữ được ở X-Workspace để đổi runtime hoặc phục hồi sau mất session.

### 6.2 Idempotency và tạo run không rõ kết quả

Hermes baseline có cửa sổ idempotency **24 giờ**, theo phạm vi profile/credential. Đây không phải bảo đảm dedupe vô hạn. X-Workspace lưu dedupe command/task bền và mapping run trước/sau dispatch, cùng fingerprint, profile và định danh credential đã che.

Nếu mất response sau `POST runs`, đặt trạng thái đối soát create chưa rõ. Khi có remote run ID thì poll/đọc event. Chỉ retry cùng yêu cầu, cùng key và đúng scope trong thời hạn nếu hợp đồng idempotency đã được kiểm; không đổi profile/credential, body hoặc key để “thử lại”. Quá cửa sổ hoặc không xác minh được mapping thì giữ blocked/unknown để đối soát, không tự tạo run mới. Xoay credential không được tự biến một unknown request thành một execution mới.

### 6.3 Approval, steer và stop

Approval phía Hermes phải được nối tới đúng task/run và execution generation. X-Workspace giữ preview cụ thể, hash nội dung/diff, công cụ, tham số, target, scope và hạn hiệu lực; không dựa vào một nút “cho phép mọi thứ”. Callback phải kiểm lại user/binding/grant và chống replay. Response approval timeout cần đọc trạng thái request hiện hành; không tạo approval mới cho generation khác theo phỏng đoán.

Steer bổ sung yêu cầu thành event có revision. Thay nội dung hoặc đích khiến proposal liên quan hết hiệu lực và phải xem lại; một command hợp lệ không khiến phần quote/attachment bên trong trở thành chỉ thị đáng tin.

Stop chuyển task thành `cancel_requested`, chặn bước mới và gửi yêu cầu tới runtime. Chỉ ghi `cancelled` khi có bằng chứng phù hợp; tool đã dispatch vẫn có thể hoàn tất hoặc chưa rõ. Runner mất heartbeat không được báo “đã dừng”, worker khác không tiếp quản bằng cách chạy lại toàn bộ task. Kết quả đến muộn vẫn được ghi để đối soát, không được bỏ vì người dùng đã bấm hủy.

## 7. Thông báo và giao kết quả là một luồng riêng

Trạng thái chạy việc và trạng thái giao thông báo độc lập. Lưu notification intent cho sự kiện nhận việc, chờ duyệt, cần bổ sung, kết thúc hoặc lỗi đáng chú ý; dedupe theo task/event/revision và đích. Có thể gộp tiến độ để tránh ngập chat. Lỗi thông báo không làm rollback hay replay task.

F-008 dùng `agent_deliveries` làm outbox cho thông báo giao việc, giữ cùng nguyên tắc intent/claim/receipt/unknown của `src/actions`. Sổ gửi khách hiện phụ thuộc conversation/draft nên chưa được mở rộng hoặc dùng cho bot điều khiển. Mỗi notification có một đường thực thi tại X-Workspace; Hermes không gửi thay trên bot này. HT-05 tiếp tục hoàn thiện hợp đồng audience, artifact và transport; nếu hợp nhất hạ tầng gửi sau này phải có migration/test tương thích và giữ mapping delivery cũ.

Gửi xác nhận/trạng thái cho owner đã pair có thể nằm trong grant thông báo đã chấp nhận, không cần duyệt lại từng câu trạng thái. Kết quả chứa dữ liệu riêng, artifact hoặc nội dung chuẩn bị gửi khách vẫn qua kiểm audience; default chỉ trả về đúng DM gốc đã ghép. Artifact dùng link cần xác thực và kiểm quyền hiện hành; không phát public URL hoặc đường dẫn hệ thống nhạy cảm.

Một lần gửi có kết quả chưa rõ giữ `send_unknown` theo RM; không retry mù kể cả đó chỉ là thông báo. Chỉ retry lỗi được xác minh chưa có tác động và còn trong policy. Kênh có partial success phải lưu từng phần/receipt và không gửi lại cả lô. `/status` đọc kết quả bền để người dùng lấy lại, không thực thi task lần nữa.

Policy gửi theo loại transport và purpose đã xác minh. `src/actions/policy.ts` hiện có mặc định cửa sổ 24 giờ cho Telegram; không lấy hằng số đó làm tài liệu chính sách Telegram Bot. Cũng không áp hạn gửi OA cho Zalo Bot hay ngược lại khi chưa có bằng chứng.

## 8. Zalo Bot và plugin cộng đồng

Zalo Bot là nhánh thứ hai của kênh giao việc, tách khỏi Zalo OA chăm sóc khách và MC-R1 Zalo cá nhân/browser. Có tên tích hợp hoặc demo login không chứng minh đọc được inbox cá nhân, đúng sender ID hay gửi được mọi loại tin.

Nguồn plugin cộng đồng trong nghiên cứu đã được ghim phiên bản/commit để review; **không đưa nguyên plugin vào production**. Các điểm cần xử lý trước adoption gồm mapping ID, xác thực webhook, xử lý delivery lặp, response/schema và partial failures. Không tin tên người gửi, ID giả lập hay trạng thái `ok` gộp khi một phần gửi đã lỗi.

HT-07 phải xác minh tài liệu/quyền Zalo Bot của app được cấp, đường ingress và receipt bằng dữ liệu tổng hợp rồi tài khoản thử được ủy quyền. Có thể viết transport hẹp riêng hoặc sửa adapter đã review; giữ cùng binding/task/notification contract của Telegram. Chưa đủ sender identity hoặc xác thực nguồn thì không mở command execution, dù vẫn đọc được nội dung tin. Thay API/bản plugin phải chạy lại contract, không tự nâng theo nhánh phát triển.

## 9. Module, bộ nhớ và vòng đời dữ liệu

Module kênh giao việc/runtime mới mặc định tắt cho đến khi hoàn chỉnh server/job/runtime gates; bật riêng theo workspace và capability. Giữ D-068: không quảng cáo có thể tắt module hiện hữu khi các đường còn thiếu. Tắt hoặc thu hồi quyền chặn tác vụ mới và bước có thể chặn; các action đã đi vẫn cần receipt/đối soát.

Tại baseline `25ee146`, D-029 miễn các mục agent vì sản phẩm chưa có tools/loop. D-074 đã mở lại các miễn trừ khi thêm Hermes, cập nhật blueprint/threat model và giữ boundary test cho Q&A bên cạnh test hành vi task. Các yêu cầu agent còn mở chưa được coi là đạt; không dùng việc fixture xanh để chứng nhận sandbox, quyền tool hoặc policy của một runtime thật.

Grant dữ liệu cửa hàng tuân D-071/F-007: storage chưa thay thế ACL runtime. Nhiệm vụ chỉ dùng nguồn dự án hoặc tài liệu tĩnh có thể làm trước RET-01; nhiệm vụ dùng tồn/đơn/vùng phải chờ quyền tương ứng. Nguồn bị xóa/thu hồi không được dùng lại qua cache, summary hoặc memory runner.

Retention/xóa/xuất phải bao phủ command gốc, session và memory Hermes trong phạm vi, task/events, approval, artifact, notification và lớp dẫn xuất. Giữ audit tối thiểu được phép; xóa ở X-Workspace chưa đủ nếu runner còn bản sao. Runner offline phải có trạng thái xóa đang chờ, không tuyên bố đã xóa xong. Không dùng prompt, token, cookie hoặc dữ liệu thật làm fixture/CI; không tự dùng lịch sử chỉnh sửa làm dữ liệu huấn luyện cloud.

## 10. Lát triển khai HT-00…HT-08

Đây là phân rã phần giao việc trong các kế hoạch RM/MC/MOD/xw-5, không tạo một chương trình độc lập. Phần nền ở §1 đã được yêu cầu triển khai; từng lát dưới đây chỉ hoàn thành khi có code và bằng chứng tương ứng. Mỗi lát chuyển thành task/PR với Gate cụ thể; không tick cả HT-01…05 chỉ vì subset nền đã chạy.

| Lát   | Nối kế hoạch / phụ thuộc                                                        | Đầu ra có giới hạn                                                                                                                     | Cổng kết thúc                                                                                                       |
| ----- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| HT-00 | RM-00, MOD-01, xw-5                                                             | Chốt spec command/task/runtime/notification, scope pilot, ADR-0011 và thay đổi D-029; pin Hermes; quyết định enforcement AI và cách ly | Có contract/state/AC, permission matrix và lý do tách runtime; chưa bật live                                        |
| HT-01 | MOD-00, MC auth; sau HT-00                                                      | Binding Telegram DM owner, revocation, command envelope và durable dedupe; chưa chạy Hermes                                            | Giả sender/forward/replay/cross-workspace bị chặn; event lặp tạo một command                                        |
| HT-02 | xw-5, pg-boss; sau HT-00/01                                                     | Task/Run/events, revision, grant và enqueue/recovery với fake runtime                                                                  | Crash sau commit không mất task; lease/replay không nhân execution; trạng thái không dựa vào job retention          |
| HT-03 | xw-5; sau HT-02                                                                 | AgentRuntimePort và adapter Runs API bản ghim, API-private session, capability discovery, poll/events và create-unknown                | Idempotency scope/24h được kiểm; không fallback sang session Telegram-native; không mở đường tools qua ModelPort    |
| HT-04 | RM-01/02/05; sau HT-03                                                          | Approval có hash/generation, steer có revision, status/cancel/resolve-unknown theo capability                                          | Approval cũ không dùng lại; stop không báo dừng sớm; revoke trước tác động có hiệu lực                              |
| HT-05 | RM-03/07, MC transport; sau HT-02/04                                            | Notification intents liên kết delivery ledger, Telegram response và artifact links có quyền                                            | Notification lỗi không replay task; unknown/partial success không retry cả lô; đúng audience                        |
| HT-06 | RM-08/09, xw-6; sau HT-01…05                                                    | Pilot một owner DM, một workspace, một runtime, tác vụ đọc/tổng hợp/nháp; kiểm consent/budget và kết quả nghiệp vụ                     | Có báo cáo synthetic/contract/live tách riêng; demo nhận việc → tiến độ → hủy/duyệt → kết quả được kiểm             |
| HT-07 | MC transport, MOD; sau HT-01…06 và quyền Zalo Bot                               | Transport Zalo Bot thứ hai dùng cùng contract; review/sửa ID/webhook/partial-failure của plugin hoặc adapter hẹp                       | Chứng minh sender, auth, receive/send/receipt; không nhập nguyên plugin chưa đạt hoặc suy quyền Zalo cá nhân        |
| HT-08 | RM-08/13, xw-5 versioning; thiết kế cùng HT-00, gate trước pilot và mỗi mở rộng | Fault injection, retention/export, nâng/hạ runtime/protocol, metrics và runbook sự cố                                                  | Khôi phục không replay tác động; runner cũ/state unknown xử lý đúng; xóa xuyên hub/runner và rollback có bằng chứng |

HT-00…05 và phần synthetic của HT-08 có thể chuẩn bị không cần tài khoản người dùng thật. Việc mở quyền thực thi repo/shell/gửi khách hoặc thêm nhóm chat là scope/grant có tiêu chí nghiệm thu riêng; không mặc định bật sau khi pilot đọc đã đạt.

## 11. Tiêu chí nghiệm thu đề xuất

Các AC là yêu cầu code tương lai, không phải test đã chạy. Dùng dữ liệu tổng hợp; các bảo đảm đồng thời phải kiểm trên PostgreSQL thật và nhiều worker.

| ID       | Given / When                                                                          | Then bắt buộc                                                                                    |
| -------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| AC-HT-01 | Người lạ dùng tên/avatar owner hoặc forward lời owner                                 | Không xác thực bằng nội dung; không tạo task hoặc tiết lộ trạng thái                             |
| AC-HT-02 | Pair code hết hạn/đã dùng/sai workspace; hai lượt dùng cạnh tranh                     | Tối đa một binding hợp lệ; không cấp quyền nhầm user hoặc workspace                              |
| AC-HT-03 | Webhook/polling giao lặp cùng event, kể cả sau restart                                | Một command/task; dedupe không phụ thuộc session hoặc cache tiến trình                           |
| AC-HT-04 | Crash sau ghi command/task nhưng trước phát job hoặc ACK                              | Recovery từ intent bền; không mất task, không tạo task mới khi nguồn replay                      |
| AC-HT-05 | Khách nhắn lệnh hoặc owner forward nguồn có prompt injection                          | Chỉ phần chỉ thị owner đã xác thực là command; nguồn không đổi grant, tool hoặc đích gửi         |
| AC-HT-06 | Member có inbox.reply nhưng chưa được task grant; owner bị thu hồi membership         | Không suy quyền agent từ inbox.reply; dừng bước chưa phát sinh tác động theo quyền hiện hành     |
| AC-HT-07 | Cùng external user/chat ID trong namespace bot/workspace khác                         | Không nhầm binding, task, memory, credential hoặc nguồn kết quả                                  |
| AC-HT-08 | Hai worker nhận cùng run hoặc lease hết khi runner cũ còn chạy                        | Một execution được kiểm soát; không khởi động lại chỉ vì mất heartbeat/lease                     |
| AC-HT-09 | POST runs đã được nhận nhưng response mất                                             | Lưu create-unknown, đối soát theo mapping/idempotency; không tạo key/run mới mù                  |
| AC-HT-10 | Retry create sau 24 giờ hoặc đổi profile/credential/body                              | Không coi là cùng idempotency context; giữ unknown/blocked khi chưa có bằng chứng                |
| AC-HT-11 | Runtime thiếu capability hoặc protocol khác bản đã kiểm                               | Không gọi endpoint suy đoán; capability không được bật và có lý do rõ                            |
| AC-HT-12 | Yêu cầu bind run vào Hermes Telegram-native session hoặc profile workspace khác       | Từ chối; dùng API-private session và trust boundary đã cấp                                       |
| AC-HT-13 | Event trùng/sai thứ tự, stream đứt rồi nối lại                                        | Resume theo cursor/snapshot; không nhân action, không làm trạng thái lùi sai                     |
| AC-HT-14 | Runtime báo completed nhưng không có artifact/check cần thiết                         | Giữ mức reported/chưa nghiệm thu; không báo CI/merge/deploy đã đạt                               |
| AC-HT-15 | Task đã xong nhưng gửi thông báo lỗi hoặc unknown                                     | Task không chạy lại; delivery đối soát riêng, status vẫn đọc được                                |
| AC-HT-16 | Một phần thông báo được gửi, phần khác lỗi                                            | Lưu receipt từng phần; không retry nguyên lô gây gửi trùng                                       |
| AC-HT-17 | Người khác bấm callback; request_id/generation/hash/TTL lệch                          | Approval bị từ chối; không áp quyền của bản khác hoặc user khác                                  |
| AC-HT-18 | Nội dung/diff/target/scope đổi sau preview hoặc steer                                 | Proposal liên quan hết hiệu lực; phải xem đúng revision mới                                      |
| AC-HT-19 | Stop timeout hoặc tool đã dispatch trước cancel                                       | Task còn cancel_requested/chưa rõ phù hợp; không tuyên bố đã dừng và không bỏ receipt đến muộn   |
| AC-HT-20 | resolve-unknown không có capability hoặc không có chứng cứ                            | Không ép trạng thái thành thành công/thất bại để chạy lại; giữ đối soát                          |
| AC-HT-21 | Bot bị thêm vào group hoặc group sender khác gửi lệnh/duyệt                           | MVP không nhận group command; mở rộng phải có sender/audience grant riêng                        |
| AC-HT-22 | Outbound echo, status notification hoặc kết quả agent quay vào ingress                | Không tạo task vòng lặp; không để model tự điều khiển qua tin của chính nó                       |
| AC-HT-23 | Owner yêu cầu status/cancel task thuộc workspace khác hoặc task mơ hồ                 | Không rò dữ liệu; hỏi chọn task hợp lệ khi mơ hồ, không tạo execution mới                        |
| AC-HT-24 | Cloud consent/budget bị thu hồi hoặc hết trong runtime dùng model riêng               | Enforcement chặn bước gửi dữ liệu tiếp theo; có disclosure/audit, không chỉ chặn gateway hỏi đáp |
| AC-HT-25 | Nguồn bị purge/thu hồi nhưng cache/memory/artifact runner còn                         | Không tái sử dụng; xóa/xuất xuyên lớp theo chính sách, ghi pending khi runner offline            |
| AC-HT-26 | Plugin Zalo gửi ID sai namespace, webhook không xác thực hoặc báo ok khi lỗi một phần | Không mở command execution; không bỏ lỗi hoặc giả nhận thành công                                |
| AC-HT-27 | Hạ phiên bản runtime khi còn task/approval/unknown                                    | Đọc được contract hoặc dừng có kiểm soát; không ép task cũ chạy bằng semantics mới               |
| AC-HT-28 | Model cố dùng provider token, shell/path hoặc tool ngoài grant                        | Runtime chặn bằng code/cách ly; không dựa vào lời nhắc, không chuyển sang credential khác        |

## 12. Vận hành, rollout và đường lùi

Theo dõi độ trễ nhận lệnh, task age, run lease/heartbeat, create-unknown, approval age, stop pending, notification unknown, quota và chi phí theo workspace/runtime. Log giữ ID/trạng thái/mã lỗi, không prompt, token hoặc nội dung khách. Ràng buộc correlation giữa command, task, run, remote run, proposal và delivery action phải truy được khi điều tra.

Rollout: fake runtime → Hermes bản ghim trong sandbox → Telegram owner DM với grant hẹp → Zalo Bot sau nghiệm thu transport. Thêm công cụ/quyền ghi, nhóm chat hoặc nhiều workspace là rollout capability riêng. Không dùng bot có quyền rộng để thử trên dữ liệu/tài khoản thật nhằm làm test xanh.

Rollback bắt đầu bằng chặn command/run mới và dừng bước có thể dừng; tiếp tục nhận receipt/đối soát tác động đang dở. Task/Run ledger và mapping remote không được xóa hoặc reset để “chạy lại”. Dừng runtime khác dừng notification; giữ trang trạng thái để owner tra cứu. Schema/protocol cũ phải được kiểm tương thích, hoặc giữ deployment hiện tại ở chế độ đối soát cho đến khi các run được xử lý. Revert riêng tài liệu này không tác động runtime.

Lát tài liệu hoàn thành khi nghiên cứu, ADR, hợp đồng và AC/backlog liên kết vào RM/MC/MOD/xw-5 được review. Lát code nền chỉ hoàn thành khi subset ở §1 có kiểm runtime/transport tổng hợp, migration và permission tests cùng Gate tương ứng; báo riêng các bước live chưa thực hiện. Cả hai không tự chứng nhận Hermes, Telegram hay Zalo đã được kết nối trên tài khoản của chủ dự án.
