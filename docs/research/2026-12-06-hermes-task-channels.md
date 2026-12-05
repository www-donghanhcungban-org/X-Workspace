# Nghiên cứu Hermes và giao việc qua Telegram/Zalo

- Ngày đối chiếu: **2026-12-06, Asia/Saigon**.
- Nền X-Workspace: [`25ee146457973b382b51da645686ce759e264c4d`](https://github.com/www-donghanhcungban-org/X-Workspace/tree/25ee146457973b382b51da645686ce759e264c4d).
- Phạm vi: người vận hành nhắn Telegram hoặc Zalo để giao việc, xem tiến độ, bổ sung yêu cầu và nhận kết quả từ agent. Trợ lý đọc/trả lời khách hàng được nghiên cứu trong [tài liệu riêng](2026-12-06-reliable-messaging-agent.md).
- Đầu ra liên quan: [kế hoạch triển khai](../work/2026-12-06-hermes-task-channels/working.md), [ADR-0011](../adr/0011-hermes-task-channels.md), [nền F-008 được yêu cầu triển khai ngay](../specs/F-008-hermes-telegram-tasks.md). Các bảng hiện trạng dưới đây mô tả commit nền; mã nền và test fixture thêm sau nghiên cứu không phải nghiệm thu upstream/live.
- **Mức bằng chứng:** đã đọc mã nguồn, manifest, release và tài liệu công khai. Chưa cài/chạy Hermes hoặc plugin, chưa nhập token, chưa nối tài khoản, chưa nhận/gửi tin thật, chưa kiểm chứng tải hay các tình huống lỗi bằng runtime. “Có trong mã” không đồng nghĩa “đã nghiệm thu trong X-Workspace”.

## 1. Kết luận đề xuất

Hermes phù hợp làm **tiến trình thực thi agent** phía sau X-Workspace. X-Workspace nên giữ quyền quản lý người giao việc, phạm vi được cấp, task, phê duyệt, bằng chứng và thông báo. Telegram/Zalo là cửa vào và cửa trả kết quả; tên tài khoản chat hoặc nội dung tin nhắn tự nó không cấp quyền công cụ.

Ưu tiên **Telegram DM → X-Workspace → Hermes Runs API → X-Workspace trả kết quả**. Sau khi hợp đồng task/recovery hoạt động bằng fixture và runtime giả, thử Zalo Bot qua adapter có kiểm chứng. Chưa có cơ sở bật nguyên trạng plugin Zalo cộng đồng được khảo sát, hoặc coi Zalo Bot là quyền đọc toàn bộ hộp thư Zalo cá nhân.

Không cấu hình Hermes vào `AI_BASE_URL` của ModelPort hiện hữu. Hermes cung cấp HTTP tương thích OpenAI nhưng có thể chạy công cụ trong quá trình trả lời. ModelPort của X-Workspace đang có hợp đồng chỉ nhận/trả chữ. F-008 đã thêm `AgentRuntimePort` riêng cho submit, poll và stop; quản lý quyền công cụ theo task, approval bridge và phục hồi đầy đủ vẫn thuộc lộ trình dưới đây. Mã nền được kiểm bằng fixture, chưa được nghiệm thu với Hermes/Telegram thật. Căn cứ: [ModelPort](../../src/ai/port.ts), [port giao việc](../../src/tasks/port.ts), [ADR-0005](../adr/0005-ai-gateway.md), [Hermes API tại stable][H-API-DOC].

## 2. X-Workspace đang có gì tại commit nền

| Thành phần                   | Bằng chứng trong repo                                                                                                               | Hàm ý cho tích hợp                                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Model chỉ sinh chữ           | [port](../../src/ai/port.ts), [gateway](../../src/ai/gateway.ts), [OpenAI adapter](../../src/ai/openai-compat.ts)                   | Không có task lifecycle, tool capability hay đối tượng approval của agent trong ModelPort                                             |
| Provider đa nền tảng         | [types](../../src/providers/types.ts), [registry](../../src/providers/registry.ts), [container](../../src/server/container.ts)      | Có slug `telegram`/`zalo`; runtime hiện đăng ký demo/SocialAPI. Slug hoặc ma trận capability không chứng minh native bot đã hoạt động |
| Hội thoại, đồng bộ, evidence | [sync](../../src/conversations/sync.ts), [schema](../../src/db/schema.ts), [evidence](../../src/evidence/service.ts)                | Có nền lưu nguồn; còn thiếu envelope riêng cho lệnh, binding sender/chat/topic và quyền giao việc                                     |
| Gửi tin có sổ hành động      | [ledger](../../src/actions/ledger.ts), [policy](../../src/actions/policy.ts), [ADR-0006](../adr/0006-outbound-actions.md)           | Tái dùng nguyên tắc idempotency, claim, audit và `send_unknown`; không ép task vào action vốn gắn draft/hội thoại và `send_message`   |
| Hàng đợi bền                 | [pg-boss](../../src/jobs/pgboss.ts), [runner](../../src/jobs/runner.ts)                                                             | Dùng Postgres/Drizzle/pg-boss hiện có; job retry phải tiếp tục từ ledger, không mặc định tạo một Hermes run mới                       |
| Quyền và module              | [auth schema](../../src/db/auth-schema.ts), [F-006](../specs/F-006-workspace-modules.md), [F-007](../specs/F-007-retail-storage.md) | Bật module hoặc có ID workspace chưa thay cho quyền đối với từng task/resource/tool                                                   |
| Giới hạn agent hiện hành     | [agent boundary test](../../tests/ai/agent-boundary.test.ts), D-029 trong [PROGRESS](../../PROGRESS.md)                             | Có công cụ thực thi sẽ mở lại các miễn trừ agent có điều kiện; không thể chỉ đổi URL rồi giữ nguyên kết luận kiểm soát cũ             |

Mã gửi hiện có là nền để nâng cấp, không phải chứng nhận đúng người nhận hay exactly-once trên nền tảng. Các thiếu hụt về phiên bản nháp, đối soát bằng text/hash, cạnh tranh và phạm vi chia sẻ nguồn đã ghi trong [nghiên cứu reliable messaging](2026-12-06-reliable-messaging-agent.md). Tích hợp Hermes phải tiếp tục các hợp đồng đó khi task có tác động gửi tin khách hàng.

## 3. Xác định đúng Hermes và phiên bản

Hermes được khảo sát là **Nous Research / hermes-agent**. Trang [official domains][H-DOMAINS] liên kết repo chính chủ. Không suy ra mọi sản phẩm có tên Hermes hoặc mọi plugin trong catalog đều do Nous phát triển.

| Đối tượng                 | Snapshot đã đối chiếu                                                                                      | Mức xác nhận                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Hermes stable             | [`v0.23.6`][H-RELEASE], commit `a6d60eda2aa6d0bf59189a79647ca8e35600a141`; release ghi ngày 2026-12-02 UTC | Đã đọc tài liệu API và các file thực thi dưới đúng commit; không chỉ đọc `main` rồi gán tính năng cho release             |
| Hermes `main`             | [`a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563`][H-MAIN]                                                       | Dùng cho catalog, Telegram, security, session và WSL được khảo sát; không mặc định mọi chi tiết này giống stable          |
| Trạng thái/license Hermes | Repo công khai, chưa archive tại thời điểm tra cứu; [MIT license][H-LICENSE]                               | Chưa audit toàn bộ dependency, installer, telemetry hoặc lịch sử license; không có benchmark tái lập trong nghiên cứu này |
| Zalo community plugin     | Catalog `zalo-platform` trỏ commit `5a989368d0877c930e76fcc75ea125e7af7ea872`                              | Đã đọc mã tại pin, chưa chạy; “production-tested” là lời maintainer                                                       |
| Zalodesk MCP              | Catalog trỏ repo/pin riêng, mô tả dịch vụ SaaS                                                             | Chưa audit repo, license, máy chủ hoặc điều kiện dịch vụ; không coi catalog là chứng nhận quyền truy cập Zalo cá nhân     |

`v0.23.6` là **bản stable được đối chiếu trong snapshot này**. Trước triển khai phải đọc release/security notes lúc đó, pin artifact/commit và probe runtime thật. Một tag không chứng minh cấu hình triển khai có session authority, backend công cụ, model hay các capability tùy chọn.

## 4. Runs API: phần đã thấy trong stable và điều kiện sử dụng

### 4.1. Chọn giao diện cho một ứng dụng TypeScript

Stable có `GET /v1/capabilities`, `POST /v1/runs`, poll run, SSE events và các route approval/steer/stop. `resolve-unknown` phụ thuộc canonical session authority. Nguồn: [router và handler stable][H-API-CODE], [authority handler stable][H-AUTHORITY].

Runs phù hợp hơn việc đọc stdout của CLI hoặc chỉ chờ một HTTP chat completion: X-Workspace cần một run ID để nối tác vụ dài, tiến độ và phục hồi. Hermes cũng có ACP, Python API và gateway WebSocket; [tài liệu tích hợp][H-INTEGRATION] mô tả các lựa chọn. Những giao diện này không tự giải quyết quyền workspace hoặc trạng thái nghiệp vụ.

API mặc định nghe loopback `127.0.0.1:8642`; xác thực bearer vẫn cần thiết. Code stable từ chối API key thiếu/không đạt kiểm tra tối thiểu. Không đưa key vào frontend hoặc dùng “đang chạy local” làm bằng chứng người gọi đáng tin. Profile API sử dụng toolset được cấu hình; system prompt bổ sung không loại bỏ công cụ. Nguồn: [API stable][H-API-CODE].

**Đề xuất:** adapter server riêng, cấu hình endpoint/key theo môi trường, mặc định tắt admission. Khi khởi động, lưu phiên bản runtime, profile và capability probe; fail closed nếu thiếu capability bắt buộc. Không lấy URL từ tin nhắn rồi gửi key tới URL đó.

### 4.2. Idempotency không có nghĩa tác động bên ngoài đúng một lần

`POST /v1/runs` có ledger SQLite riêng cho `Idempotency-Key`. Stable kiểm key, dành chỗ trong ledger trước khi khởi chạy và phân biệt retry cùng payload với xung đột. Retry hợp lệ lấy lại run ID; payload khác với cùng key trả conflict. Retention mặc định được tài liệu mô tả là 24 giờ. Nguồn: [run idempotency store][H-IDEMPOTENCY], [Runs handler][H-API-CODE].

Namespace phụ thuộc profile/credential; đổi key có thể đổi scope. Cơ chế này khác dedup của `/chat/completions` giữa canonical và legacy mode. Không suy ra mọi endpoint hoặc deployment đều có cùng bảo đảm từ nhãn “OpenAI-compatible”. Nguồn: [API contract stable][H-API-DOC].

Hệ quả thiết kế:

1. X-Workspace lưu submission intent, request fingerprint, runtime/profile, key và trạng thái trước lời gọi mạng.
2. Timeout sau submit là **chưa biết Hermes đã nhận hay chưa**. Thử phục hồi bằng cùng identity/payload trong điều kiện hợp lệ; không cấp key mới để “thử lại cho chắc”.
3. Giữ ledger X-Workspace đủ lâu cho chính sách lưu task. Khi vượt retention, đổi credential hoặc mất store, chặn replay mù và yêu cầu đối soát.
4. Run không bị tạo trùng vẫn có thể chứa một tool gửi trùng hoặc tác động chưa rõ. Mỗi tác động quan trọng cần effect identity, fencing và bằng chứng riêng tại broker/provider.

### 4.3. Approval phải gắn với lượt thực thi đang chờ

Canonical approval dùng `request_id`, `execution_generation` và `choice`; code kiểm đối tượng control đang chờ và generation, từ chối request không còn khớp. X-Workspace phải dùng đúng choice mà runtime trả, không tự giả định mọi prompt đều có cùng nút duyệt. Nguồn: [authority approval handler stable][H-AUTHORITY].

**Đề xuất:** bản ghi approval còn gắn actor, task/run, tool/đích, hash nội dung hoặc artifact, grant/revision và hạn dùng. Tin “ok” không gắn callback/request cụ thể không đủ duyệt. Khi sửa nội dung, đổi đích, thu hồi grant, đổi generation hoặc xuất hiện thông tin làm thay đổi quyết định, vô hiệu hóa bản duyệt cũ. Chỉ một nơi làm chủ quyết định duyệt; không để gateway và UI X-Workspace cùng chấp nhận hai trạng thái độc lập.

### 4.4. Session, dừng và trạng thái chưa rõ

API-owned session khác session của Telegram/CLI/TUI/Desktop/ACP. Stable từ chối bind tùy ý `/v1/runs` vào session thuộc surface khác. `conversation_history` không rỗng còn có thể trở thành lịch sử authoritative dù có `session_id`. Nguồn: [session admission trong API stable][H-API-CODE], [API contract][H-API-DOC].

**Đề xuất:** X-Workspace có mapping task/run/API session riêng. Source Telegram message ID chỉ là correlation, không phải session ID để nối cưỡng bức. Không gửi lại transcript cũ như toàn bộ lịch sử khi muốn runtime tiếp tục một session. `X-Hermes-Session-Key` phục vụ memory scope không phải credential hay quyền truy cập.

Canonical owner restart giữa turn có thể tạo `unknown`, chặn lượt sau trong cùng session. `resolve-unknown` yêu cầu identity của admission/generation; đó là xác nhận xử lý lượt mất chủ để giải phóng hàng đợi, không phải replay hay chứng minh tác động đã rollback. `stop` có tính hợp tác; `steer` được nhận chưa có nghĩa đã được agent áp dụng. Nguồn: [authority handler][H-AUTHORITY], [API implementation][H-API-CODE].

Vì vậy X-Workspace cần phân biệt “đã yêu cầu dừng”, “worker đã dừng”, “tác động đang bay” và “kết quả chưa rõ”. Lease hết hạn không chứng minh worker chết. Trước khi giao lại một tác động, phải ngăn worker cũ tiếp tục qua fencing/quiescence hoặc chuyển xử lý thủ công. `run.completed` chỉ chứng minh agent kết thúc turn; task chỉ đạt khi output contract, artifact hoặc kiểm tra nghiệp vụ tương ứng đã đạt.

### 4.5. Persistence và vận hành

Hermes có store session SQLite trong phạm vi home/profile và cơ chế lưu transcript/history. Có persistence không đồng nghĩa store đó thay task ledger nghiệp vụ của X-Workspace. SSE là luồng vận chuyển có giới hạn lưu đệm; phải có poll/recovery, không coi mất kết nối là task thất bại. Nguồn: [session storage][H-SESSION], [API stable][H-API-DOC].

Giữ Postgres của X-Workspace làm nơi lưu task, mapping run, approvals, effect/notification và audit. Không sửa trực tiếp SQLite của Hermes hoặc ghi toàn bộ một bản task thứ hai vào cả hai hệ thống. Transcript/memory là dữ liệu cần scope và retention; không tự học tin khách hàng thành skill dùng chung.

Tài liệu Nous có [hướng dẫn Windows/WSL][H-WSL]. WSL có thể phục vụ thử nghiệm local, nhưng Windows sleep hoặc WSL dừng sẽ ngắt worker; một service tự khởi động chưa chứng minh luôn online. Profile tách config/state không thay container/OS boundary khi chạy công cụ cho nhiều miền tin cậy. Chọn host chạy bền chỉ sau khi đã có recovery và chính sách tài nguyên; nghiên cứu này chưa đo khả năng vận hành.

### 4.6. Đối chiếu handler trước triển khai nền: giới hạn không được bỏ qua

Đọc tiếp đúng stable commit xác nhận hợp đồng tối thiểu: `POST /v1/runs` nhận `input` dạng chuỗi và `session_id` tùy chọn; trả HTTP 202 với `run_id`, `status` và `replayed`. Poll canonical trả `run_id`, `status`, `session_id`, `admission_id`, `execution_generation`, `pending_controls`, `output`, `usage`; không bắt buộc có `object` hoặc timestamps của legacy store. `POST /v1/runs/{run_id}/stop` không đọc JSON body; phản hồi `stopping` chỉ là nhận yêu cầu. Nguồn: [Runs handler stable][H-RUNS], [canonical authority][H-AUTHORITY].

Các giới hạn quyền được xác minh thêm:

- Request Runs thông thường **không có `allowed_tools`/`allowed_toolsets`**. `_create_agent` lấy toolsets từ cấu hình platform `api_server`. Các field `_room_execution_policy`/`hosted_room_dispatch` thuộc RoomLink có grant đã xác thực; tự gửi chúng bằng API key thường bị từ chối, không phải cách đặt sandbox cho task. Nguồn: [API server][H-API-CODE], [RoomLink normalization][H-ROOM].
- `platform_toolsets.api_server: []` có nhánh tắt core/default MCP/context-engine, nhưng resolver vẫn có plugin auto-enable và fallback `x_search` theo credential. Không dùng YAML rỗng làm chứng cứ độc lập rằng runtime không còn công cụ. Nguồn: [toolset resolver stable][H-TOOLS].
- `GET /v1/toolsets` dùng `include_default_mcp_servers=False` và liệt kê configurable toolsets; `_create_agent` dùng resolver mặc định khác. Endpoint này hữu ích để quan sát, chưa chứng nhận đầy đủ tool surface hoặc sandbox. Nguồn: [API server][H-API-CODE].
- Khởi tạo memory độc lập với việc bỏ toolset memory. Python agent có `skip_memory`/`skip_background_review`, nhưng đường Runs đã đọc không cung cấp hai tùy chọn đó cho caller. Vì vậy một request text-only/session mới không chứng minh không có shared memory hoặc background effects. Nguồn: [agent initialization stable][H-INIT], [API server][H-API-CODE].

Lát nền triển khai có thể cung cấp client/ledger và giữ runtime mặc định tắt, chỉ nối một workspace với người vận hành đã xác nhận cấu hình runtime riêng. Không được quảng bá “không công cụ”, “không bộ nhớ” hoặc “mọi quyền được X-Workspace cưỡng chế” khi chỉ mới có adapter HTTP. Trước mở tác vụ rộng cần enforcement/broker và kiểm runtime tương ứng. Capability probe nên yêu cầu `run_submission`, `run_status`, `run_stop` cùng `runs_idempotency.supported`, `durable` và retention dương; điều này kiểm giao thức phục hồi, không kiểm quyền công cụ.

## 5. Telegram: native adapter có thật, quyền tác vụ vẫn phải thiết kế

Nguồn đã đọc: [Telegram manifest][H-TG-MANIFEST], [environment/policy][H-TG-ENV], [adapter][H-TG-CODE] tại main snapshot, cùng [tài liệu Telegram][H-TG-DOC]. Adapter khai báo text, media, nhóm/topic, slash commands và cơ chế polling/webhook. Đây là bằng chứng mã/tài liệu, chưa phải test bot thật dưới stable pin.

Các khác biệt quyền cần giữ:

- `TELEGRAM_ALLOWED_USERS` xét sender được phép; `TELEGRAM_GROUP_ALLOWED_USERS` dành cho sender trong nhóm. `TELEGRAM_GROUP_ALLOWED_CHATS` có thể cho phép mọi thành viên trong chat, nên không tương đương danh sách người có quyền giao việc.
- Allow-all là mở admission rộng; username/tên hiển thị và việc vào nhóm không thay binding user của X-Workspace.
- Webhook cần xác thực secret theo cấu hình. Xác thực webhook chứng minh đường nhận event, chưa chứng minh sender có quyền chạy một task cụ thể.
- Native gateway có thể đưa tin từ người đã được phép vào agent rồi gửi phản hồi. Không có cơ sở coi mọi phản hồi là draft đang chờ người duyệt.

Hermes có command approval/security controls, nhưng chúng không tự trở thành policy cho mọi hành động nghiệp vụ. Trang [security][H-SECURITY] mô tả nhiều mode, command permissions, approvers và khác biệt tác vụ unattended. Cần kiểm actual toolset/profile và đường công cụ thực thi; không dùng một system prompt “chỉ đọc” để cấp terminal rồi tuyên bố đã chặn ghi.

### Hai cách ghép và lựa chọn đề xuất

| Cách ghép                                                                          | Điểm thuận                                                              | Chi phí/giới hạn                                                                                                      | Đánh giá                       |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| X-Workspace nhận bot updates; Hermes chỉ thực thi Runs                             | Admission, identity, task và thông báo cùng policy; dễ dùng runtime giả | Cần adapter command channel riêng                                                                                     | **Đề xuất cho MVP**            |
| Hermes native gateway nhận tin, chỉ có công cụ hẹp để gọi task API của X-Workspace | Tận dụng UX gateway/media đã có                                         | Phải bảo toàn sender identity ngoài prompt, chặn tác động trước admission, quản lý session ownership và một đường gửi | Phương án sau, cần spike riêng |
| Cả hai cùng nhận bot updates hoặc cùng tự trả kết quả                              | Không có lợi ích rõ cho tính đúng                                       | Cạnh tranh consumer, task trùng, trả lời kép, hai nguồn policy                                                        | Không chọn                     |

Mỗi bot/connection chỉ có một chủ nhận updates. MVP chỉ cho DM từ người đã liên kết; mở nhóm/topic sau khi kiểm audience, mention/reply routing và các thành viên không có quyền. Lỗi gửi thông báo tiến độ chỉ retry notification theo hợp đồng của kênh, không chạy lại task đã hoàn thành.

## 6. Zalo: bốn phạm vi khác nhau

| Phạm vi                       | Điều đã được nguồn hỗ trợ                                                                                                                                  | Điều không thể suy ra                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Zalo Bot**                  | Bài viết trên `www.zalo.me` xác nhận Zalo cung cấp Bot API và phát triển plugin OpenClaw; tài liệu nền tảng mô tả bot token, polling/webhook, chat với bot | Không chứng minh Hermes plugin là plugin do Zalo phát hành; không cấp toàn bộ inbox cá nhân                                 |
| **Zalo OA**                   | Tài liệu OA có webhook, lịch sử hội thoại và gửi trong phạm vi OA; nguồn chi tiết đã ghi ở nghiên cứu reliable messaging                                   | Không biến OA thành tài khoản Zalo cá nhân; không kế thừa chính sách OA sang Bot                                            |
| **Zalo cá nhân/Web**          | Giao diện có thể hiển thị dữ liệu người dùng được truy cập trong phiên                                                                                     | Đăng nhập không chứng minh agent đọc đủ lịch sử, nhóm, attachment, tin sửa/thu hồi hoặc có API gửi được nhà cung cấp hỗ trợ |
| **Dịch vụ/plugin bên thứ ba** | Có community catalog/plugin và SaaS tự công bố tích hợp                                                                                                    | Sự xuất hiện trong catalog không xác nhận quyền/độ đầy đủ của dữ liệu, điều kiện dịch vụ hay bảo đảm gửi đúng               |

Nguồn chính chủ xác nhận sự tồn tại Bot API: [bài Zalo về kết nối OpenClaw][Z-FIRSTPARTY]. Bài này không chứng nhận hai repository cộng đồng dưới đây. OA dùng các nguồn được phân loại mức chứng cứ tại [nghiên cứu reliable messaging, mục nguồn chính thức](2026-12-06-reliable-messaging-agent.md#4-nguồn-chính-thức-và-mức-xác-minh-bên-ngoài); một số trang OA chỉ đọc được bản được chỉ mục, chưa phải đã tải toàn văn hoặc live-test.

### 6.1. Độ chắc của tên miền Bot API/docs

Đã đọc được nội dung các trang tại `docs.zaloplatforms.com`: [tạo bot][Z-CREATE], [getUpdates][Z-UPDATES], [sendMessage][Z-SEND], [setWebhook][Z-SETWEBHOOK], [webhook event][Z-WEBHOOK]. Các trang này mô tả `bot-api.zaloplatforms.com` và có đủ payload để đối chiếu tĩnh plugin.

Chuỗi provenance đã xác minh **một phần**: trang [`miniforbusiness.zalo.me`][Z-MINI-FIRSTPARTY] liên kết sang `miniapp.zaloplatforms.com`; trang [Mini App][Z-MINI] và [Bot platform][Z-BOT-SITE] có thông tin tổ chức Zalo Platforms trùng khớp. Bài Zalo chính chủ xác nhận sản phẩm Bot API. Tuy nhiên nghiên cứu **chưa tìm được liên kết trực tiếp từ `zalo.me`/`developers.zalo.me`/`oa.zalo.me` tới đúng hai hostname `docs.zaloplatforms.com` và `bot-api.zaloplatforms.com`**.

Không diễn giải giới hạn đó thành kết luận tên miền giả. Trước nhập token/live traffic, cần hoàn tất xác minh từ dashboard/tài liệu được Zalo chính chủ dẫn tới hoặc xác nhận của nhà cung cấp, cùng entitlement thực tế của bot. Trong tài liệu này, các trang trên là **tài liệu nền tảng đã đọc, còn giới hạn xác minh hostname**, không được gọi là bằng chứng phê chuẩn plugin Hermes.

### 6.2. Các chi tiết hợp đồng phải kiểm trước adapter

Theo các trang nền tảng đã đọc, polling và webhook loại trừ nhau; payload webhook có `event_name` và `message` ở gốc, gồm provider message ID, thời gian, sender và chat. `sendMessage` dùng chat ID, text giới hạn 2.000 ký tự và trả receipt có message ID. `setWebhook` có secret header; thành công lưu URL không tự chứng minh bước xác minh endpoint thành công. Nguồn: [getUpdates][Z-UPDATES], [webhook][Z-WEBHOOK], [sendMessage][Z-SEND], [setWebhook][Z-SETWEBHOOK].

Đây là đầu vào cho contract test, chưa phải xác nhận hành vi với tài khoản thật. Không giả định có lịch sử vô hạn, thứ tự event tuyệt đối, retry/delivery guarantee hoặc idempotency gửi nếu chưa có tài liệu xác nhận. `GROUP` được tài liệu đánh dấu Beta; không đồng nhất nhóm Bot với nhóm OA GMF hoặc mọi nhóm cá nhân.

## 7. Review tĩnh plugin Zalo cộng đồng

### 7.1. Pin, license và mức tin cậy

Catalog Nous tại [snapshot main][Z-CATALOG] ghi `tier: community`, repo `moken627-hub/hermes-plugin-zalo`, pin `5a989368d0877c930e76fcc75ea125e7af7ea872`, version 2.1.3 và yêu cầu Hermes `>=0.19`. Repo công khai/chưa archive tại thời điểm tra cứu; [LICENSE tại pin][Z-PLUGIN-LICENSE] là MIT và có notice bên thứ ba.

[Manifest bên trong][Z-PLUGIN-MANIFEST] còn ghi 2.1.0; [README][Z-PLUGIN-README] có yêu cầu phiên bản khác catalog. Do đó pin bằng commit và đọc source, không dựa vào badge/version name để kết luận tương thích. MIT cho mã không tự cấp quyền sử dụng dữ liệu hoặc dịch vụ Zalo. Chưa audit toàn bộ dependency, hook, code tải động hoặc telemetry; chưa cài/chạy plugin.

### 7.2. Những điểm cần chặn trước pilot

Các nhận định dưới đây là **suy luận từ mã đã đọc** trong [adapter tại pin][Z-PLUGIN-CODE]. Chưa có ca tái hiện runtime và chưa gửi báo cáo lỗi ra ngoài.

| Điểm đọc được                                                                                   | Hệ quả có thể xảy ra                                                                             | Kiểm chứng/sửa cần có                                                                        |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Webhook chỉ dispatch khi `body.ok`, rồi lấy `body.result`; mẫu tài liệu nền tảng là event ở gốc | Mẫu flat event có thể được trả HTTP 200 nhưng không vào agent                                    | Fixture nguyên payload và header theo tài liệu; xác minh contract thật trước sửa parser      |
| `_dispatch_message` đặt `message_id` bằng thời gian local và timestamp hiện tại                 | Bỏ ID/thời gian gốc; khó dedup replay và truy vết task tới tin ban đầu                           | Giữ provider message/update/revision ID và timestamp; dedup bền trước task admission         |
| Poll loop có biến `last_update_id` nhưng không dùng nó làm request cursor/dedup                 | Không có bằng chứng plugin tự chống replay qua restart bằng biến này                             | Xác nhận semantics của `getUpdates`; thêm receipt ledger ở phía ứng dụng                     |
| Đường nhận media đọc trường khác mẫu `photo_url`; tham số media chưa được đưa đầy đủ vào event  | Có thể mất ảnh/ngữ cảnh dù người dùng thấy đã gửi                                                | Test attachment contract và chỉ báo khả năng thực tế; không tự trả lời dựa trên ảnh chưa đọc |
| Gửi nhiều chunk nhưng chỉ kết luận từ kết quả cuối; exception trả lỗi tổng quát                 | Gửi một phần có thể bị báo như thất bại toàn bộ hoặc thiếu receipt; timeout không tách “chưa rõ” | Receipt/effect cho từng chunk, không retry toàn bộ mù; kiểm kết quả từng lần gửi             |
| `reply_to` được nhận nhưng không được áp dụng ở đường gửi đã đọc                                | Giao diện gọi có thể tưởng reply đúng tin trong khi chỉ gửi vào chat                             | Chỉ khai báo capability khi provider/adapter thực sự hỗ trợ và có test                       |

Xác thực đầu vào không hoàn toàn vắng: adapter đọc sender từ `message.from.id`, chat từ `message.chat.id`, có allowlist/allow-all, pairing và secret webhook. Khi danh sách adapter rỗng, có nhánh giao tiếp cho core policy; không được rút gọn thành “ai cũng được chạy” từ một mô tả trong manifest. Ngược lại, pairing/allowlist đó vẫn chưa bind người dùng, workspace, grant và audience của X-Workspace. Tin hợp lệ được dispatch vào core có thể mở lượt agent và phản hồi; các lệnh nhóm/moderation còn là tác động riêng cần review. Nguồn: [adapter][Z-PLUGIN-CODE], [manifest][Z-PLUGIN-MANIFEST], [security notes][Z-PLUGIN-SECURITY].

Khuyến nghị hiện tại: dùng mã này làm tài liệu tham khảo hoặc ứng viên cần gia cố, chưa enable nguyên trạng. Có thể viết adapter Zalo Bot nhỏ trực tiếp theo contract đã xác minh, hoặc góp bản sửa upstream sau khi có fixture và sự đồng ý gửi trao đổi; nghiên cứu này chưa thực hiện cả hai.

### 7.3. Zalodesk là một lựa chọn khác

[Catalog Zalodesk][Z-DESK-CATALOG] trỏ `zalodesk/zalodesk-mcp` tại `ddb81049ef4b92dc14d36b3d44ccd19ed93d35ec`, tier community. Entry mô tả hosted MCP, OAuth qua `mcp-remote` và quyền nhóm/staff/admin, kể cả dữ liệu personal/OA theo lời dịch vụ.

Pin package không pin hành vi máy chủ SaaS. Chưa audit source/license của repo này, phạm vi OAuth, điều kiện truy cập cá nhân, cơ chế xác nhận gửi, data retention hoặc nội dung server thực trả. Vì vậy chưa chọn làm đường mặc định. Cần đánh giá riêng nếu người dùng chọn dùng dịch vụ này; không gộp nó với Zalo Bot hoặc OA API chính chủ.

## 8. Kiến trúc đề xuất: một nơi quản lý task, một runtime thực thi

Giữ modular monolith theo [ADR-0007](../adr/0007-modular-monolith.md). Tách Hermes process vì có vòng đời và quyền thực thi khác web app; chưa có lý do tách thêm nhiều service nghiệp vụ hoặc thêm Redis/vector DB.

```mermaid
flowchart TD
  C["Telegram / Zalo Bot"] --> I["Command channel + identity"]
  I --> T["X-Workspace task + policy"]
  T --> D["Postgres + pg-boss"]
  T --> R["Hermes Runs adapter"]
  R --> H["Runtime được giới hạn"]
  H --> B["Tool/effect broker"]
  B --> T
  R --> T
  T --> N["Notification outbox"]
  N --> C
```

Sơ đồ mô tả kiến trúc đích. F-008 đã có Telegram transport, `TaskService`, `AgentRuntimePort` và notification outbox trong [mô-đun tasks](../../src/tasks/); Zalo, tool/effect broker và các hợp đồng nâng cao dưới đây vẫn là **đề xuất**, chưa được triển khai.

### 8.1. Identity và nhận lệnh

Người đã đăng nhập X-Workspace tạo liên kết một lần, ngắn hạn; hệ thống xác nhận sender/chat/bot quan sát được rồi gắn user/workspace/grant. Không đặt bí mật dùng lâu dài trong tin nhắn. Mỗi envelope giữ connection, provider, sender, chat/topic, message/update/revision ID, event type và correlation. Lưu receipt/dedup trước khi tạo task; giữ ID dưới dạng chuỗi để tránh mất chính xác số lớn.

Quyền được kiểm từ dữ liệu ứng dụng, không lấy từ câu “tôi là admin”, username, forwarded message, attachment hoặc output tool. Tin khách hàng là dữ liệu của nhiệm vụ, không phải lệnh cấp quyền. Tác vụ mơ hồ phải trả câu hỏi gắn task cụ thể; “hủy”, “duyệt” hoặc “làm tiếp” phải xác định được đối tượng, không đoán task gần nhất ở một hội thoại khác.

### 8.2. Task, run và effect có quan hệ nhưng không cùng trạng thái

Task giữ mục tiêu, actor, scope/resources, acceptance criteria, budget và revision. Run/attempt giữ runtime, session, admission key, generation và trạng thái quan sát. Effect giữ tác động cụ thể, target, payload hash, approval và receipt. Notification giữ audience, nội dung được phép công bố và delivery state.

Phân biệt này giải quyết ba lỗi phổ biến: gửi lại thông báo không chạy lại task; Hermes trả lời cuối chưa làm task tự đạt; task bị hủy không làm một tin đã gửi biến mất. Hợp đồng effect gửi khách hàng tiếp tục [ADR-0010](../adr/0010-reliable-message-replies.md); quyền giao việc không phải quyền gửi mọi thông tin cho mọi người nhận.

### 8.3. Công cụ, model egress và artifacts

Hermes profile chỉ thấy công cụ/resource được cấp; credential ở broker hoặc secret store, không ở prompt. Runtime cần giới hạn filesystem, network, thời gian, token/chi phí và concurrency được cưỡng chế bằng mã/môi trường. Không dùng profile/home chung cho workspace không cùng miền tin cậy. Các plugin/skill mới có thể mở rộng quyền nên cần pin và review trước bật.

Consent cloud, redaction, budget và audit của AI gateway X-Workspace **không tự áp dụng** khi Hermes process gọi model riêng. Phải có enforcement tương đương trong cấu hình/proxy/runner và test egress trước pilot. Loopback API chỉ mô tả kết nối X-Workspace → Hermes, chưa chứng minh Hermes → model/tools vẫn ở local.

Artifacts cần provenance, hash, quyền đọc và đường trả về được kiểm soát. API có khả năng ảnh ở một số giao diện, nhưng tài liệu đã khảo sát không chứng minh một đường upload arbitrary file/PDF chuẩn đáp ứng nhu cầu này. Spike artifact staging/read-only mounts hoặc broker riêng; chưa hứa bot đọc được mọi file chỉ vì Telegram nhận được attachment.

## 9. Lộ trình thực tế và tiêu chí quyết định

| Lát                          | Kết quả review được                                                                              | Điều kiện trước khi sang lát sau                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Contract + runtime giả       | Identity envelope, task/run/effect states, adapter mock; task nhận lệnh và trả trạng thái nội bộ | Replay không tạo task/run mới; quyền/revoke/approval stale bị chặn bằng mã                                                    |
| Telegram thử nghiệm giới hạn | DM người vận hành đã liên kết, lệnh đọc/tóm tắt/tạo nháp, thông báo có task ID                   | Một consumer; sender spoof, chat mismatch, mất mạng/SSE và notification failure được kiểm                                     |
| Hermes pin stable            | Dedicated profile, capabilities recorded, admission/recovery/approval/stop qua Runs              | Đo thực tế mode canonical/legacy; timeout sau submit, key rotation/retention, restart unknown, worker cũ và budget được xử lý |
| Zalo Bot contract spike      | Provenance endpoint/entitlement, fixture thật đã làm sạch, inbound/outbound receipt              | Xử lý flat event, secret, provider IDs, polling/webhook, chunk/partial-send và uncertainty đúng                               |
| Tác vụ có tác động           | Preview và grant phù hợp; broker/policy/evidence đầy đủ                                          | Không bypass ADR-0010, không tự gửi khi đích hoặc dữ kiện chưa chắc; chấp nhận rủi ro cụ thể trước pilot                      |

Không cần nối tài khoản thật để bắt đầu phần contract và runtime giả. Các ca đủ giá trị trước pilot gồm: cùng update đến hai lần; “duyệt” từ sai sender/topic; grant bị thu hồi trong lúc run đang chờ; POST đã nhận nhưng client timeout; restart làm run `unknown`; stop khi tool đã bắt đầu; SSE đứt; worker lease cũ tiếp tục; một chunk đã gửi rồi chunk sau timeout; notification lỗi sau task hoàn thành; tài liệu chứa lệnh giả mạo; output có dữ liệu không được chia sẻ cho audience.

Những câu hỏi còn mở, không điền bằng giả định:

1. Hermes deployment thực tế có canonical authority và capability nào, có đảm bảo broker giữ quyền duy nhất đối với mọi tác động được cấp không?
2. Ai được tạo task và phê duyệt trong workspace; grant nào đủ để làm tiếp tự động, grant nào cần preview theo hành động?
3. Task đầu tiên cụ thể là đọc/tóm tắt, sửa file trong repo, hay tác vụ trình duyệt? Mỗi loại có scope và bằng chứng hoàn thành khác nhau.
4. Zalo Bot có entitlement, lịch sử, delivery/retry/rate limit và group support nào trên tài khoản chọn thử? Hai hostname API/docs được xác nhận từ đường chính chủ nào?
5. Run và artifact phải lưu bao lâu; dữ liệu nào được vào memory/skill; export/delete được thực hiện qua giao diện nào?
6. Runtime chạy trên máy thường xuyên online hay WSL cá nhân; chi phí và thời gian phục hồi chấp nhận được bao nhiêu?

Quyết định triển khai thuộc phiên chính/chủ dự án theo quy trình repo. Nghiên cứu này cung cấp bằng chứng và khuyến nghị cho [ADR-0011](../adr/0011-hermes-task-channels.md), không tự đánh dấu tích hợp đã hoạt động hoặc cấp quyền chạy/gửi tin thật.

## 10. Nguồn và cách đọc

Tất cả nguồn được đối chiếu ngày **2026-12-06, Asia/Saigon**. Link GitHub có SHA là snapshot tái đọc được; website động có thể đổi. Nguồn catalog/plugin là primary source cho **mã và tuyên bố của maintainer**, không phải chứng nhận dịch vụ Zalo. Những điểm suy luận và runtime chưa kiểm đã ghi ở từng mục.

### Hermes chính chủ

- [Official domains][H-DOMAINS] và [release v0.23.6][H-RELEASE]. [Tag object][H-TAG] giải tham chiếu tới commit stable đã ghi.
- Stable: [API documentation][H-API-DOC], [API server/router][H-API-CODE], [run idempotency ledger][H-IDEMPOTENCY], [canonical run authority][H-AUTHORITY].
- Main snapshot: [programmatic integration][H-INTEGRATION], [session storage][H-SESSION], [security][H-SECURITY], [Windows/WSL][H-WSL], [MIT license][H-LICENSE].
- Telegram: [docs][H-TG-DOC], [manifest][H-TG-MANIFEST], [environment/policy][H-TG-ENV], [adapter][H-TG-CODE].

### Zalo và cộng đồng

- Provenance: [bài Zalo chính chủ][Z-FIRSTPARTY], [Mini for Business trên zalo.me][Z-MINI-FIRSTPARTY], [Mini App platform][Z-MINI], [Bot platform][Z-BOT-SITE].
- Tài liệu nền tảng, với giới hạn xác minh hostname tại mục 6.1: [create bot][Z-CREATE], [getUpdates][Z-UPDATES], [sendMessage][Z-SEND], [setWebhook][Z-SETWEBHOOK], [webhook schema][Z-WEBHOOK].
- Catalog Nous: [Zalo community entry][Z-CATALOG], [Zalodesk community entry][Z-DESK-CATALOG].
- Community plugin tại pin: [adapter][Z-PLUGIN-CODE], [manifest][Z-PLUGIN-MANIFEST], [README][Z-PLUGIN-README], [LICENSE][Z-PLUGIN-LICENSE], [security notes][Z-PLUGIN-SECURITY].

[H-DOMAINS]: https://hermes-agent.nousresearch.com/docs/getting-started/official-domains
[H-RELEASE]: https://github.com/NousResearch/hermes-agent/releases/tag/v0.23.6
[H-TAG]: https://api.github.com/repos/NousResearch/hermes-agent/git/tags/da946250c0b2007b2a0b04efe51815849fa63ed3
[H-MAIN]: https://github.com/NousResearch/hermes-agent/tree/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563
[H-LICENSE]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/LICENSE
[H-API-DOC]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/website/docs/user-guide/features/api-server.md
[H-API-CODE]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/gateway/platforms/api_server.py
[H-IDEMPOTENCY]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/gateway/platforms/api_server_run_idempotency.py
[H-AUTHORITY]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/gateway/platforms/api_server_authority_runs.py
[H-RUNS]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/gateway/platforms/api_server_runs.py
[H-ROOM]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/gateway/platforms/api_server_room_dispatch.py
[H-TOOLS]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/tools/toolsets.py
[H-INIT]: https://github.com/NousResearch/hermes-agent/blob/a6d60eda2aa6d0bf59189a79647ca8e35600a141/agent/agent_init.py
[H-INTEGRATION]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/website/docs/developer-guide/programmatic-integration.md
[H-SESSION]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/website/docs/developer-guide/session-storage.md
[H-SECURITY]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/website/docs/user-guide/security.md
[H-WSL]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/website/docs/user-guide/windows-wsl-quickstart.md
[H-TG-DOC]: https://hermes-agent.nousresearch.com/docs/user-guide/messaging/telegram
[H-TG-MANIFEST]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/plugins/platforms/telegram/plugin.yaml
[H-TG-ENV]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/plugins/platforms/telegram/gateway_env.py
[H-TG-CODE]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/plugins/platforms/telegram/adapter.py
[Z-FIRSTPARTY]: https://www.zalo.me/vi/blog/zalo-cap-nhat-phuong-thuc-ket-noi-den-openclaw-don-gian-hoa-trai-nghiem-voi-agentic-ai
[Z-MINI-FIRSTPARTY]: https://miniforbusiness.zalo.me/home
[Z-MINI]: https://miniapp.zaloplatforms.com
[Z-BOT-SITE]: https://bot.zaloplatforms.com
[Z-CREATE]: https://docs.zaloplatforms.com/docs/BOT/create_bot
[Z-UPDATES]: https://docs.zaloplatforms.com/docs/BOT/apis/getUpdates
[Z-SEND]: https://docs.zaloplatforms.com/docs/BOT/apis/sendMessage
[Z-SETWEBHOOK]: https://docs.zaloplatforms.com/docs/BOT/apis/setWebhook
[Z-WEBHOOK]: https://docs.zaloplatforms.com/docs/BOT/webhook
[Z-CATALOG]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/plugin-catalog/zalo-platform.yaml
[Z-DESK-CATALOG]: https://github.com/NousResearch/hermes-agent/blob/a5180cfb73b4385ceb1f1efeb1ee6bc0243ac563/plugin-catalog/zalodesk.yaml
[Z-PLUGIN-CODE]: https://github.com/moken627-hub/hermes-plugin-zalo/blob/5a989368d0877c930e76fcc75ea125e7af7ea872/zalo/adapter.py
[Z-PLUGIN-MANIFEST]: https://github.com/moken627-hub/hermes-plugin-zalo/blob/5a989368d0877c930e76fcc75ea125e7af7ea872/zalo/plugin.yaml
[Z-PLUGIN-README]: https://github.com/moken627-hub/hermes-plugin-zalo/blob/5a989368d0877c930e76fcc75ea125e7af7ea872/README.md
[Z-PLUGIN-LICENSE]: https://github.com/moken627-hub/hermes-plugin-zalo/blob/5a989368d0877c930e76fcc75ea125e7af7ea872/LICENSE
[Z-PLUGIN-SECURITY]: https://github.com/moken627-hub/hermes-plugin-zalo/blob/5a989368d0877c930e76fcc75ea125e7af7ea872/SECURITY.md
