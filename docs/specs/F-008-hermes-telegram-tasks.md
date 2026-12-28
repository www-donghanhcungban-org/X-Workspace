---
status: approved
approved_by: chủ dự án xác nhận triển khai nền; phiên chính D-074
approved_at: 2026-12-06
feature: F-008
requirements: [R-009]
---

# SPEC F-008 — Nền giao việc cho Hermes qua Telegram

Trạng thái: Approved for implementation

## 1. User story và phạm vi

Là owner, tôi muốn liên kết Telegram DM với workspace của mình để giao việc bằng văn bản, xem trạng thái/kết quả và yêu cầu dừng, với lịch sử công việc còn nguyên khi ứng dụng hoặc đường truyền bị gián đoạn.

Owner của **một workspace được cấu hình** liên kết Telegram DM rồi giao việc bằng text. X-Workspace lưu task, gọi Hermes Runs API, theo dõi trạng thái, gửi thông báo và nhận yêu cầu dừng. Task chỉ có một instruction bất biến và tối đa một admission; bản nền không có sửa/rerun/steer/approve. Zalo Bot, group, file, repository tool broker và quyền công cụ theo từng task thuộc các lát HT sau.

`AGENT_TASKS_ENABLED=false` mặc định. Cấu hình đủ không tự liên kết tài khoản; owner phải tạo nonce, gửi vào bot, kiểm đúng sender/chat và xác nhận trong UI. Một runtime/profile chuyên dụng cho workspace giữ dữ liệu tách khỏi workspace khác; không dùng shared personal profile có sẵn mail/chat credentials. Endpoint Hermes ở loopback có thể gọi model cloud, nên trước submit vẫn kiểm cờ và consent `ai_cloud`, cùng consent riêng `agent_tasks` của actor.

**Giới hạn:** API Hermes đã kiểm không cho đặt tool allowlist cho từng run. Bản nền không phải sandbox, không kiểm chứng kết quả công việc bằng lời model và không tự phê duyệt tác động của Hermes. Deployment phải cấu hình quyền ở runtime; các yêu cầu blueprint agent được mở lại. [ADR-0011](../adr/0011-hermes-task-channels.md), [nghiên cứu](../research/2026-12-06-hermes-task-channels.md) và [runbook](../runbooks/hermes-telegram.md) ghi phạm vi này. Trạng thái Approved xác nhận phạm vi được triển khai; không chứng nhận đã chạy trên tài khoản thật hoặc mọi AC đã nghiệm thu.

## 2. Tiêu chí chấp nhận

Các ID AC-01 đến AC-18 giữ nguyên phạm vi của lát nền. Fixture/fake transport kiểm hành vi ứng dụng; không thay thế live acceptance, kiểm trình duyệt thật hoặc kiểm chính sách của deployment Hermes.

### AC-01 — Tắt mặc định và cấu hình an toàn (ca lỗi)

- Given ứng dụng chưa bật giao việc, hoặc operator bật nhưng thiếu cấu hình bắt buộc hay đặt endpoint Hermes không hợp lệ
- When nạp cấu hình và khởi tạo kênh giao việc
- Then tính năng mặc định tắt; cấu hình thiếu/sai bị từ chối mà không in giá trị bí mật, endpoint ngoài loopback phải dùng TLS, và tính năng tắt không gọi Hermes/Telegram để thực thi task.

### AC-02 — Chỉ owner trong workspace đã cấu hình (ca lỗi)

- Given member, admin, người ngoài, owner của workspace khác hoặc actor không sở hữu task/binding đang yêu cầu
- When gọi trực tiếp pairing/confirm, đọc trạng thái/kết quả hoặc cancel qua dịch vụ, Server Action hay trang task
- Then server từ chối trước khi cấp quyền hoặc lộ dữ liệu; actor lấy từ phiên/binding đã xác thực, không từ tên hiển thị hoặc trường giả trong form; `inbox.reply` không cấp quyền giao việc.

### AC-03 — Nonce một lần và quan sát danh tính trước xác nhận

- Given owner tạo mã ghép có entropy ngẫu nhiên, chỉ hash được lưu trong DB và mã có hạn 10 phút
- When Telegram gửi `/start <mã>`, phát lại mã, dùng mã hết hạn hoặc hai principal cùng tranh một mã
- Then tối đa một principal được ghi nhận cho mã; sender/chat đã quan sát không bị thay bởi lần dùng sau; nonce rõ không được lưu và trạng thái observed chưa cho phép tạo task cho đến khi owner xác nhận trong UI.

### AC-04 — Consent theo actor và thu hồi đúng binding

- Given owner đang xem sender/chat bất biến của binding observed chưa hết hạn
- When xác nhận bằng `consent=yes`, hoặc thu hồi một binding của mình
- Then xác nhận kích hoạt đúng binding và ghi consent `agent_tasks` cho actor; thu hồi chặn lệnh mới và yêu cầu hủy task của binding đó; thu hồi pairing chưa dùng không rút consent đang có, và consent chỉ bị rút khi actor không còn binding active khác; task/consent của owner khác không bị thu hồi theo.

### AC-05 — Webhook secret, body, deadline và ID không hợp lệ (ca lỗi)

- Given request Telegram thiếu/sai secret, thân JSON/UTF-8 lỗi, stream quá 32 KiB hoặc quá hạn đọc 5 giây, hoặc ID không phải số nguyên an toàn đúng namespace
- When route xác thực và đọc/parse update
- Then secret được kiểm trước body; lỗi secret trả 401, lỗi JSON/stream trả 400, quá trần trả 413 và đọc quá hạn trả 408; JSON đúng nhưng ID/cấu trúc không được hỗ trợ bị ignored, không tạo task hoặc gọi runtime; secret hợp lệ nhưng tính năng tắt trả 503 trước khi ingest.

### AC-06 — Nội dung ngoài subset không trở thành command

- Given update từ bot, group/channel, anonymous sender, forward/reply/quote, edit, file/media, business/guest hoặc callback, kể cả nội dung có lệnh hợp lệ
- When parser nhận update qua webhook đã xác thực
- Then update không tạo command/task mới; bản nền chỉ nhận message văn bản mới trong private DM từ người thật với sender ID bằng chat ID, không chuyển nguồn trích dẫn hoặc nội dung file thành quyền thực thi.

### AC-07 — Dedupe update và tin gốc bền sau restart

- Given receipt/task đã được ghi cho một update và tin gốc, hoặc hai delivery đang cạnh tranh
- When cùng update được gửi lại, cùng ID mang hash khác hoặc update khác tham chiếu lại cùng message
- Then cùng update/hash không tạo receipt/task/notification intent thứ hai; hash khác bị xung đột mà không sửa dữ liệu; cùng tin gốc không tạo task mới hoặc thay instruction; ghi receipt/task/event/notification intent lỗi thì toàn bộ transaction rollback.

### AC-08 — Prompt hữu hạn và consent trước gửi

- Given task của owner đã ghép với prompt văn bản và các cờ/consent hiện hành
- When nhận prompt hoặc chuẩn bị submit tới Hermes, kể cả consent/binding/quyền đổi trong lúc probe capability
- Then prompt rỗng/quá 8.000 ký tự không được nhận, không tự lấy thêm inbox/evidence/context, PII theo mẫu được che trước khi gửi; chỉ submit khi binding active, owner hiện hành, consent `agent_tasks` của actor, cờ AI cloud và consent `ai_cloud` còn hiệu lực tại checkpoint kiểm quyền.

### AC-09 — Một admission với key và session riêng

- Given một task queued có submission key và runtime scope đã lưu trong ledger
- When hai worker cạnh tranh claim và adapter tạo request Hermes
- Then chỉ một worker được POST admission cho task; request dùng key đã lưu và session API riêng theo task, không gắn vào session do Hermes Telegram-native gateway sở hữu; không có lời gọi mạng trong transaction DB.

### AC-10 — Capability và response contract không được suy đoán (ca lỗi)

- Given runtime thiếu capability cần thiết, response/body/header không đúng contract đã kiểm hoặc transport trả lỗi
- When adapter probe/submit/poll/stop và diễn giải kết quả
- Then capability không đạt hoặc response không hợp lệ không được xem là thành công hợp lệ; lỗi chỉ có mã an toàn, không mang token, URL có bí mật, raw body hay SQL/params của prompt/output ra exception/log/response công khai.

### AC-11 — Admission unknown và late receipt

- Given POST submit có thể đã được Hermes nhận nhưng response mất, worker crash hoặc DB chưa ghi được kết quả cuối
- When job chạy lại, claim cũ bị phát hiện quá hạn hoặc response hợp lệ của claim cũ đến muộn
- Then task giữ `admission_unknown` thay vì tự về queued hoặc POST lần nữa; late receipt đúng claim gắn đúng run/task và giữ cancel intent; lease hết hạn không được dùng làm bằng chứng worker cũ đã dừng.

### AC-12 — Không điều khiển run cũ bằng scope mới

- Given task đã ghim fingerprint endpoint/credential/runtime identity của lần admission
- When cấu hình runtime identity, endpoint hoặc credential thay đổi
- Then service chặn submit/control/poll dưới scope mới cho task cũ, giữ mapping và trạng thái cần đối soát; không tạo key/run mới hoặc tự chuyển task sang profile/session khác.

### AC-13 — Kết quả reported, văn bản thuần và trạng thái trung thực

- Given snapshot runtime báo completed hoặc trả trạng thái/error/budget chưa được hiểu, và output có thể chứa HTML hay câu giống command
- When adapter ánh xạ snapshot và UI hiển thị kết quả
- Then completed chỉ được ghi/hiển thị như runtime reported với nhãn chưa nghiệm thu; output không được thực thi, render HTML hay quay lại ingress làm lệnh; preview tối đa 24.000 ký tự có marker khi rút gọn; trạng thái/error/budget không rõ không được ánh xạ thành thành công.

### AC-14 — Cancel và deadline không giả lập terminal

- Given task queued, submitting/running hoặc admission/runtime còn unknown
- When owner yêu cầu cancel, runtime vượt mốc 10 phút, hoặc stop request/worker bị gián đoạn
- Then queued chưa admission có thể hủy nguyên tử; run đã biết chỉ được yêu cầu stop và có thể gửi lại yêu cầu stop cùng run sau backoff, không tạo run mới; task chưa có bằng chứng terminal không được báo cancelled, admission unknown vẫn giữ uncertainty và receipt đến muộn vẫn được xử lý; dừng không có nghĩa hoàn tác effect đã xảy ra.

### AC-15 — Delivery độc lập và receipt đúng người nhận

- Given task đã được ghi/chạy và có notification intent chỉ chứa mã việc, trạng thái, link UI
- When gửi Telegram lỗi, timeout/crash, hoặc provider trả receipt sai chat/message ID
- Then delivery giữ failed/`send_unknown` phù hợp và không được đánh dấu sent bằng receipt sai; không tự gửi lại delivery chưa rõ và không replay task/admission; người có quyền vẫn đọc trạng thái task trong UI, prompt/output không xuất hiện trong notification.

### AC-16 — Storage, migration và retention không mất dấu vết

- Given năm bảng task có constraints/FK/index, snapshot migration và dữ liệu tổng hợp; một số prompt/output/nonce đã quá hạn
- When kiểm lưu trữ chéo workspace, chạy migration tiến/lùi/tiến hoặc worker dọn nội dung theo hạn
- Then DB chặn liên kết/giá trị sai, rollback không xóa nhầm dữ liệu cũ, snapshot khớp schema; nonce hết hạn và prompt/output hết hạn được dọn nhưng IDs/hash/run mapping/trạng thái unknown phục vụ chống trùng/đối soát được giữ; không coi retention trong X-Workspace là xóa các bản sao tại Hermes/Telegram.

### AC-17 — UI ghép, consent, trạng thái và dừng dùng được

- Given owner mở trang Giao việc hoặc trang chi tiết task trong các trạng thái chờ, hết hạn, lỗi, unknown và completed
- When tạo mã, kiểm tra danh tính, xác nhận checkbox, thu hồi binding, cập nhật trạng thái hoặc yêu cầu dừng trên desktop/mobile và bằng bàn phím
- Then UI có nhãn và lỗi dễ hiểu, không giữ nonce cũ khi tạo mã thất bại, yêu cầu checkbox chủ động, hiển thị reported/unknown đúng nghĩa và không có nút rerun unknown; focus/labels và bố cục mobile theo token sẵn có phải được kiểm trên trình duyệt, không suy từ test service.

### AC-18 — Kiểm đường xuyên lớp và công bố giới hạn bằng chứng

- Given cấu hình thử, DB được migrate, Telegram webhook/parser thật trong ứng dụng và Hermes adapter dùng fake fetch
- When kiểm luồng ghép/xác nhận/consent/giao việc/trạng thái/notification, restart/redelivery và chạy các gate tương ứng
- Then test chứng minh đường Telegram → DB → Hermes giả → trạng thái/notification có liên kết đúng và không replay admission; báo cáo phân biệt test tổng hợp, kiểm PostgreSQL thực, kiểm trình duyệt và phần chưa chạy live; các policy agent/tool scope còn mở không được đánh dấu đạt chỉ vì fixture xanh.

## 3. Ca biên

| Nhóm                  | Ca cụ thể                                                                        | Hành vi mong đợi                                                                                                             | AC                                       |
| --------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Rỗng/null             | Secret, nonce, body, prompt rỗng hoặc thiếu; run/message receipt thiếu ID        | Không cấp binding/task/sent giả; trả lỗi hoặc ignored đúng lớp                                                               | AC-01, AC-03, AC-05, AC-08, AC-10, AC-15 |
| Cực đại/độ dài        | Body 32 KiB, prompt 8.000 ký tự, output 24.000 ký tự; đúng trần và vượt trần     | Chặn request vượt trần; preview output dài có marker; không đọc stream vô hạn                                                | AC-05, AC-08, AC-10, AC-13               |
| Trùng lặp/idempotency | Replay update, source message, confirmation/cancel hoặc notification receipt     | Một intent/admission; conflict không sửa yêu cầu; unknown không tự replay                                                    | AC-03, AC-04, AC-07, AC-09, AC-11, AC-15 |
| Song song             | Hai principal tranh nonce; hai ingress/worker; cancel trong khi submit đang bay  | Principal quan sát bất biến, claim nguyên tử, giữ cancel intent và late receipt                                              | AC-03, AC-07, AC-09, AC-11, AC-14        |
| Mất mạng giữa chừng   | Submit đã nhận nhưng response mất; poll/stop/notification timeout                | Giữ trạng thái chưa rõ, retry chỉ ở thao tác cho phép và cùng run; không POST admission mới                                  | AC-10, AC-11, AC-14, AC-15               |
| Thời gian/múi giờ     | Nonce 10 phút; stop sau mốc chạy 10 phút; claim/backoff; nội dung 30 ngày        | So thời điểm UTC, không dùng TTL/lease làm bằng chứng chưa chạy hoặc đã dừng; chỉ xóa nội dung hết hạn                       | AC-03, AC-11, AC-14, AC-16               |
| Quyền                 | Sai actor/workspace/bot/chat; mất owner, binding hoặc consent; scope runtime đổi | Fail closed ở server/checkpoint, không rò kết quả hay cấp quyền từ nội dung                                                  | AC-02, AC-04, AC-06, AC-08, AC-12        |
| Tiền/đơn vị           | Không có giao dịch tiền; trần byte khác trần chuỗi                               | Không áp dụng — lát nền không tính phí/giới hạn chi phí tiền; byte/chuỗi vẫn kiểm theo AC, budget tiền/token đầy đủ còn ở HT | AC-05, AC-08, AC-13                      |

## 4. Dữ liệu và hợp đồng trạng thái

Năm bảng: `agent_bindings`, `agent_command_receipts`, `agent_tasks`, `agent_task_events`, `agent_deliveries`. Task giữ run mapping trong cùng bản ghi vì bản nền không rerun. Migration: `drizzle/0029_agent_tasks.sql`, đường lùi tương ứng và `drizzle/meta/0029_snapshot.json`. Token bot/Hermes/webhook nằm trong server env, không ở task, URL UI, audit hoặc prompt. Audit chỉ loại hành động, ID và mã lý do. Consent dùng sổ `consents` hiện hữu với mục đích `agent_tasks` theo actor.

Receipt, task/event và thông báo accepted được commit cùng giao dịch. API Hermes/Telegram gọi ngoài giao dịch. `queued → submitting` là claim nguyên tử; key/scope đã lưu trước HTTP. Timeout/crash không tự chuyển về queued. Poll cùng run có thể tiếp tục đọc trạng thái, còn unknown không có run hoặc scope không khớp phải được giữ để đối soát và không chiếm lượt của task có thể xử lý.

Cancel queued có thể hoàn tất nguyên tử. Cancel submitting/running chỉ là yêu cầu; runtime xác nhận terminal mới kết thúc. Thu hồi binding, mất owner hoặc consent chặn submit mới tại checkpoint; với run đã biết, hệ thống yêu cầu stop. Không hứa thu hồi một effect đã bắt đầu. Notification có trạng thái riêng, receipt đúng chat mới đủ đánh dấu sent; timeout/crash không tự gửi lại hoặc làm chạy lại task.

## 5. Giao diện và API

1. Trang **Giao việc** hiển thị cấu hình và giới hạn; owner tạo nonce một lần, hạn 10 phút.
2. Owner nhắn `/start <mã>` vào bot riêng. UI hiển thị Telegram sender/chat ID đã quan sát; chưa chạy lệnh.
3. Owner xác nhận danh tính và văn bản đồng ý bằng checkbox; binding active mới nhận lệnh.
4. `/task <nội dung>` hoặc text thường tạo ý định task; `/status <id>` xem trạng thái; `/cancel <id>` yêu cầu dừng; `/help` hoặc slash chưa hỗ trợ chỉ hướng dẫn.
5. Bot gửi mã task/trạng thái/link; UI có kiểm quyền hiển thị preview văn bản thuần, nhãn rút gọn và **Hermes báo hoàn tất, chưa nghiệm thu**. Xem bản đầy đủ ở runtime đúng task/run nếu preview bị rút gọn.

Hợp đồng HTTP và bốn Server Action nằm ở [API-CONTRACT](../API-CONTRACT.md), máy đọc ở [OpenAPI](../openapi.yaml). Parser không hỗ trợ update thì ACK `ignored`; command parse được nhưng principal chưa có quyền/binding có thể ACK `ok` mà không tạo receipt/task. `ok` không chứng nhận đã tạo task hoặc Hermes đã chạy. Khi có ghi bền, ACK chỉ sau commit. Cùng update đã ghi nhưng khác payload là conflict, không sửa task.

## 6. Lỗi và phản hồi

| Tình huống                                           | Phản hồi/trạng thái quan sát được                                                                  | AC                  |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------- |
| Secret sai hoặc chưa cấu hình                        | HTTP 401 trước đọc body                                                                            | AC-05               |
| Secret đúng, tính năng tắt                           | HTTP 503 `disabled`; không ingest                                                                  | AC-01, AC-05        |
| JSON/UTF-8/stream lỗi, stream quá hạn, quá trần byte | HTTP 400 / 408 / 413 tương ứng                                                                     | AC-05               |
| Update/media/principal chưa thuộc subset             | Parser `ignored` hoặc service không tạo task; không cấp quyền dựa vào text                         | AC-02, AC-06        |
| Ingest/storage ném lỗi                               | HTTP 500 chung; không log SQL, params hay nonce/prompt; Server Action nhận lỗi đã làm sạch         | AC-07, AC-10        |
| Admission hoặc trạng thái runtime không chắc         | `admission_unknown` / `runtime_unknown`; giữ mapping và hướng dẫn đối soát, không có rerun tự động | AC-11, AC-12, AC-13 |
| Stop chưa được xác nhận terminal                     | Cancel intent vẫn hiện; không báo cancelled giả                                                    | AC-14               |
| Notification chưa chắc đã gửi                        | `send_unknown` riêng; task giữ vòng đời độc lập                                                    | AC-15               |

## 7. Giới hạn phi chức năng

Giới hạn nền là 10 task mỗi giờ mỗi owner, tối đa 3 task chưa kết thúc; sau mốc chạy 10 phút thì yêu cầu stop run đã biết. Đây chưa phải hard kill runtime hoặc budget đầy đủ theo token/tiền/bước/agent con. Giới hạn request, prompt và preview ở AC-05/08/13; mọi lỗi mạng có timeout và không giữ worker chờ vô hạn. Bản nền tái dùng Postgres/Drizzle/pg-boss, không thêm Redis hoặc một task orchestrator riêng.

## 8. Hành vi AI

X-Workspace chỉ chuyển prompt owner đã xác thực sau che PII theo mẫu; không tự đưa inbox/evidence/secret vào runtime. ModelPort hỏi đáp giữ ranh giới nhận/trả chữ; Hermes đi qua AgentRuntimePort riêng. Nội dung prompt/output, tài liệu hoặc dữ liệu bên ngoài không cấp thêm quyền cho actor và không tự tạo command mới.

`completed` là runtime reported, chưa nghiệm thu tác động. `waiting_approval` chờ xử lý qua đường có quyền, không được tự approve. Chưa có tool broker hay allowlist cưỡng chế theo từng run; operator phải cấu hình/cách ly runtime chuyên dụng. Các yêu cầu blueprint agent về quyền công cụ, effect approval, ngân sách và vòng đời dữ liệu ngoài ứng dụng vẫn có mục mở; không dùng prompt hoặc tên profile thay cho sandbox.

## 9. Vận hành, dữ liệu cá nhân và đường lùi

Worker `agents.tick` dùng pg-boss kiểm ledger theo lô; payload không mang prompt/token. Audit giữ ID và mã trạng thái/lý do; log không chứa raw lỗi có dữ liệu nhạy cảm. Nội dung lệnh/kết quả trong X-Workspace được dọn sau 30 ngày; nonce hết hạn bị dọn; IDs/hash/run mapping/trạng thái còn lại phục vụ chống lặp và đối soát. Unknown chưa xử lý không bị xóa chỉ vì TTL.

**Tệp tài khoản và giới hạn HT-06.** `POST /app/account/export` trả về công việc (`agentTasks`) và ghép nối (`agentBindings`) của chính người đăng nhập tại các workspace họ đang làm chủ. Mỗi danh sách giữ tối đa 10.000 dòng mới nhất theo thời điểm tạo. Nếu một trong hai danh sách bị cắt, `agentHistoryTruncated` bằng `true`. Hai danh sách chỉ chứa mã nội bộ, trạng thái và mốc thời gian. Chúng không chứa lệnh, kết quả, mã Telegram hay bí mật ghép nối. Việc xuất, xoá và rút đồng ý trên cả Hermes và Telegram vẫn cần nghiệm thu.

Xoá dữ liệu tại X-Workspace không xác nhận các bản sao bên ngoài đã bị xoá. Hệ thống chặn xoá tài khoản khi còn công việc chưa kết thúc để giữ dấu vết đối soát.

Tắt tính năng chặn intake mới và mạng của module; trước bảo trì phải yêu cầu dừng các run đã biết rồi chờ/đối soát, bởi tắt ứng dụng không tự dừng Hermes. Trước migration down, xuất phần cần giữ bằng quy trình vận hành phù hợp và xác nhận không còn run/effect đang bay; không coi export tài khoản hiện tại là bản sao đầy đủ của ledger. Rollback không retry task hoặc xóa unknown để làm sạch UI.

## 10. Câu hỏi mở

- [x] Phạm vi nền có bao gồm gateway toàn quyền, nhiều workspace, Zalo và quyền công cụ theo từng task không? — Đã quyết: D-074. Chỉ owner Telegram DM của một workspace/runtime chuyên dụng; Zalo giữ spike, không có auto-approve hoặc per-run tool sandbox trong lát này.
- [x] Có được dùng lại miễn trừ không có agent hoặc coi cấu hình model hỏi đáp là consent cho Hermes không? — Đã quyết: D-074. Mở lại các yêu cầu agent, dùng consent riêng và giữ ranh giới ModelPort; không suy bằng chứng production từ fixture.
- [x] Có tự chạy lại task khi admission không rõ để hoàn thành giao việc không? — Đã quyết: D-074. Một task tối đa một run; giữ unknown và đối soát trước rollback.
- [ ] Kiểm live trên bot/runtime chuyên dụng, focus/bố cục mobile trên trình duyệt và enforcement deployment đã có đủ bằng chứng chưa? — [không chặn] triển khai nền; vẫn là điều kiện cho pilot/claim tương ứng, theo runbook và các mục HT còn mở.
- [ ] Export/erase/withdraw dữ liệu task qua X-Workspace, Hermes và Telegram được thực hiện thế nào? — [không chặn] lát nền; theo HT-06, không đánh dấu hoàn tất quyền dữ liệu khi chưa có implementation/bằng chứng.

## 11. DoR / DoD

DoR: phạm vi và quyết định D-074 đã được duyệt, AC có ID ổn định, dependencies/giới hạn đã nêu. Không bổ sung capability ngoài phạm vi để làm tiêu chí dễ đạt.

DoD của lát code: từng AC có test thực trỏ đúng `F-008/AC-xx`, migration/permission/transport/service/integration tests và gate tương ứng đạt; công bố rõ ca PostgreSQL thực hoặc browser chưa chạy và phần live/policy ngoài ứng dụng còn mở. AC-17 giữ yêu cầu nghiệm thu focus/mobile; test DOM hoặc Server Action chỉ là một phần bằng chứng. Bảng truy vết không tự chứng nhận các test đã chạy xanh hoặc đủ nghiệm thu toàn bộ.

## 12. Truy vết

| AC    | Test hiện có cần gắn ID đầy đủ                                                                                                                                                                            | Nội dung được kiểm và giới hạn                                                                                                       |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 | `tests/config/env.test.ts`; `tests/tasks/flow.test.ts`; `tests/tasks/telegram-setup.test.ts`                                                                                                              | Tắt mặc định, cấu hình/TLS/secret, disabled không gọi mạng và không thay webhook sai bot                                             |
| AC-02 | `tests/tasks/service.test.ts`; `tests/tasks/actions.test.ts`; `tests/tasks/ui.test.tsx`                                                                                                                   | Owner/workspace/actor, chống IDOR qua service/action và chặn trang member                                                            |
| AC-03 | `tests/tasks/service.test.ts`; `tests/tasks/actions.test.ts`; `tests/tasks/ui.test.tsx`                                                                                                                   | Nonce hash/hạn/tranh chấp/observed, không giữ token cũ khi lỗi                                                                       |
| AC-04 | `tests/tasks/service.test.ts`; `tests/tasks/actions.test.ts`                                                                                                                                              | Checkbox và actor phiên; consent/binding isolation, thu hồi đúng phạm vi                                                             |
| AC-05 | `tests/tasks/telegram.test.ts`                                                                                                                                                                            | Secret trước body, 32 KiB, 5 giây, JSON/UTF-8/ID và disabled                                                                         |
| AC-06 | `tests/tasks/telegram.test.ts`                                                                                                                                                                            | Group/bot/forward/edit/quote/media/callback và field ngoài subset không thành command                                                |
| AC-07 | `tests/tasks/service.test.ts`; `tests/tasks/telegram.test.ts`; `tests/tasks/flow.test.ts`                                                                                                                 | Canonical hash, replay, source message, rollback transaction và restart                                                              |
| AC-08 | `tests/tasks/service.test.ts`; `tests/tasks/telegram.test.ts`; `tests/tasks/hermes.test.ts`                                                                                                               | Prompt hữu hạn, PII, consent/checkpoint; payload submit chỉ có input và session riêng                                                |
| AC-09 | `tests/tasks/service.pg.test.ts`; `tests/tasks/hermes.test.ts`; `tests/inbox/integration-patterns.test.ts`                                                                                                | Hai connection PostgreSQL claim một admission, wire key/session, không I/O trong transaction; PG test cần `TEST_DATABASE_URL`        |
| AC-10 | `tests/tasks/hermes.test.ts`; `tests/tasks/service.test.ts`; `tests/tasks/telegram.test.ts`                                                                                                               | Capability/response/error contract và không thoát token/body/SQL/params                                                              |
| AC-11 | `tests/tasks/service.test.ts`; `tests/tasks/flow.test.ts`; `tests/tasks/hermes.test.ts`                                                                                                                   | Submit timeout, recovery/late receipt/cancel intent, không POST lại                                                                  |
| AC-12 | `tests/tasks/service.test.ts`; `tests/tasks/hermes.test.ts`                                                                                                                                               | Fingerprint ổn định, đổi endpoint/key/runtime scope chặn gọi cho task cũ                                                             |
| AC-13 | `tests/tasks/hermes.test.ts`; `tests/tasks/service.test.ts`; `tests/tasks/ui.test.tsx`                                                                                                                    | Projection reported/unknown, bounded preview có marker, output thuần và escape HTML                                                  |
| AC-14 | `tests/tasks/service.test.ts`; `tests/tasks/hermes.test.ts`; `tests/tasks/flow.test.ts`                                                                                                                   | Cancel queued/running/unknown, deadline, stop retry cùng run và xác nhận terminal                                                    |
| AC-15 | `tests/tasks/service.test.ts`; `tests/tasks/telegram.test.ts`; `tests/tasks/flow.test.ts`                                                                                                                 | Delivery unknown không replay task, receipt đúng chat/ID và thông báo không chứa full output                                         |
| AC-16 | `tests/tasks/storage.test.ts`; `tests/tasks/service.test.ts`; `tests/db/catalog.test.ts`; `tests/db/migration-data.test.ts`; `tests/db/drizzle-snapshot.test.ts`; `tests/tasks/account-lifecycle.test.ts` | Constraints/FK/index/up-down/snapshot, purge nội dung giữ unknown và guard account; không chứng minh export/erase bên ngoài đã có    |
| AC-17 | `tests/tasks/actions.test.ts`; `tests/tasks/ui.test.tsx`                                                                                                                                                  | Action auth/consent/state/revalidate và DOM labels/checkbox/error/unknown; focus/mobile thật còn cần bằng chứng browser              |
| AC-18 | `tests/tasks/flow.test.ts`; `tests/jobs/runner.test.ts`; `tests/ai/agent-boundary.test.ts`                                                                                                                | Đường xuyên lớp với fake fetch, job chỉ đánh thức ledger, runtime tách ModelPort và mở lại yêu cầu agent; không thay live acceptance |

Kiểm cấu trúc spec và tag truy vết: `npx vitest run tests/config/specs.test.ts`. Bộ kiểm hiện đọc test `.ts`; tag chỉ trong `.tsx` không đủ cho guard truy vết, nên AC-17 phải có tag ở test Server Action phù hợp, đồng thời vẫn giữ test UI và khoảng trống browser đã ghi. Không thêm tag vào ca không thực sự kiểm hành vi chỉ để qua gate.

## Thay đổi

| Phiên bản | Ngày       | Thay đổi                                                                                                          | Lý do/quyết định                                                                        |
| --------- | ---------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1         | 2026-12-06 | Chấp nhận nền Hermes + Telegram với 18 AC và các giới hạn runtime/pilot                                           | Chủ dự án chọn triển khai; D-074                                                        |
| 2         | 2026-12-06 | Chuyển 18 AC sang Given/When/Then, thêm 8 nhóm ca biên, câu hỏi mở và map test; làm rõ ACK và export/erase còn mở | Tuân thủ `docs/specs/README.md`, giữ phạm vi D-074, không nới rule hoặc thêm capability |
