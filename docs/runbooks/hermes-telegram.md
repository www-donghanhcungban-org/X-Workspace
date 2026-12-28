# Chạy nền giao việc Hermes + Telegram

Ngày đối chiếu upstream: **2026-12-06**. Hợp đồng triển khai: [F-008](../specs/F-008-hermes-telegram-tasks.md), [ADR-0011](../adr/0011-hermes-task-channels.md). Phiên bản Hermes đã đọc mã: `v0.23.6`, commit `a6d60eda2aa6d0bf59189a79647ca8e35600a141`. Bộ test của X-Workspace dùng transport giả và migration thật; không thay nghiệm thu một deployment Hermes/Telegram thật.

## 1. Bản nền làm được gì

- Owner liên kết tài khoản Telegram DM bằng nonce một lần, kiểm sender/chat rồi xác nhận trong X-Workspace.
- Nhận `/task <nội dung>` hoặc văn bản thường; lưu task/event/receipt; một task có tối đa một admission vào Hermes.
- Gọi Runs API, poll trạng thái, giữ unknown khi thiếu bằng chứng, nhận `/status <id>` và `/cancel <id>`.
- Gửi mã việc, trạng thái và link kết quả qua bot. Trang kết quả kiểm owner, hiển thị text thuần và phân biệt “runtime báo hoàn tất” với “đã nghiệm thu”.
- Dùng PostgreSQL/Drizzle/pg-boss hiện hữu; không cần Redis, không đổi AI_BASE_URL của hỏi đáp.

Chưa có group, attachment, sửa task, rerun, approval bridge, Zalo live, cấp tool theo từng task hoặc broker kiểm từng tác động. Một instance chỉ nối **một workspace với một runtime/profile chuyên dụng**. Không trỏ vào profile cá nhân có sẵn toàn bộ email, browser session, SSH key hoặc các workspace khác.

## 2. Chuẩn bị runtime

Dùng repo và tài liệu [Nous Research chính chủ](https://hermes-agent.nousresearch.com/docs/getting-started/official-domains), kiểm release/pin và hướng dẫn [API server](https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server). Không cần cài Hermes vào tiến trình Next.js; nó là executor bên ngoài.

Runtime phải có bearer key, `/v1/capabilities`, Runs submit/status/stop và idempotency bền. Adapter kiểm các capability được khai báo trước submit; nếu thiếu thì task bị blocked. HTTP chỉ được chấp nhận trên loopback; ngoài loopback phải dùng HTTPS. Khi X-Workspace chạy trong container, `127.0.0.1` là container đó: dùng một địa chỉ HTTPS mà container truy cập được nếu Hermes ở máy/tiến trình khác.

**Quyền tool và dữ liệu:** Runs API thường không nhận `allowed_tools`/`allowed_toolsets` theo request. Toolset của profile, plugin tự bật, MCP, memory và background review cần kiểm riêng. `platform_toolsets.api_server: []` hay kết quả `/v1/toolsets` không đủ chứng minh runtime không có tool hoặc bộ nhớ. Nhãn runtime trong X-Workspace chỉ giúp phát hiện đổi cấu hình, không chứng nhận sandbox.

Trước pilot, cấu hình một môi trường thử riêng, không mount secret/DB/blob của X-Workspace vào Hermes; cấp filesystem/network/tool và model budget phù hợp công việc thử. Bắt đầu bằng nhiệm vụ phân tích văn bản. Tool terminal/browser, thao tác repo/đăng tin và tài nguyên thật cần phạm vi cùng nghiệm thu tương ứng. Approval trong Hermes giữ theo cấu hình được kiểm; X-Workspace chưa trả lời approval tự động. Những khoảng trống này đang mở trong blueprint, không được coi adapter đã giải quyết thay runtime.

## 3. Cấu hình X-Workspace

Sao chép `.env.example` theo quy trình hiện có, điền giá trị thật ở máy chủ. Không dán token vào chat, issue, log hoặc nội dung task.

| Biến                      | Giá trị cần có                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `AGENT_TASKS_ENABLED`     | `true` khi đã chuẩn bị bot/runtime; mặc định `false`                                               |
| `HERMES_WORKSPACE_ID`     | UUID của đúng workspace được phép giao việc                                                        |
| `HERMES_BASE_URL`         | URL gốc API Hermes; adapter hỗ trợ cả URL có `/v1` và prefix profile                               |
| `HERMES_API_KEY`          | Bearer key ngẫu nhiên của API runtime, tối thiểu 32 ký tự; tương ứng key được cấu hình bên Hermes  |
| `HERMES_RUNTIME_ID`       | Nhãn deployment/profile/version do operator quản lý; đổi khi đổi danh tính hoặc chính sách runtime |
| `TELEGRAM_BOT_ID`         | ID bot được `getMe` xác nhận, phải khớp phần ID trong token                                        |
| `TELEGRAM_BOT_TOKEN`      | Token bot riêng từ quy trình Telegram BotFather                                                    |
| `TELEGRAM_WEBHOOK_SECRET` | Secret ngẫu nhiên 32–256 ký tự, chỉ `A-Z a-z 0-9 _ -`                                              |
| `BETTER_AUTH_URL`         | HTTPS công khai của X-Workspace; dùng để đăng ký webhook và tạo link kết quả                       |
| `RUN_WORKERS`             | `true` cho tiến trình chạy pg-boss; kiểm worker thực sự hoạt động                                  |

Compose đã truyền các biến agent vào app. `AGENT_TASKS_ENABLED` điều khiển kênh giao việc của owner; `OUTBOUND_LIVE` vẫn dành cho gửi trả lời khách qua action ledger. Không bật quyền gửi khách chỉ để bot báo trạng thái task.

Sinh bearer key và webhook secret bằng bộ sinh ngẫu nhiên mật mã; độ dài tối thiểu không làm một câu dễ đoán thành key mạnh. SHA-256 trong module chỉ dùng cho dấu cấu hình, nội dung/nonce và so sánh webhook secret cùng độ dài; đây không phải cơ chế lưu mật khẩu. Mật khẩu đăng nhập X-Workspace tiếp tục dùng Argon2id.

Chạy migration hiện hữu trước app, có backup và đường lùi như [RUNBOOK chung](../RUNBOOK.md). Migration `0029_agent_tasks` tạo năm bảng và thêm purpose consent; không sửa migration cũ.

## 4. Xác minh bot và đăng ký webhook

Nguồn Telegram: [Bot API](https://core.telegram.org/bots/api), [Bot Features](https://core.telegram.org/bots/features). Webhook và long polling không được chạy đồng thời cho cùng bot. **Không bật Hermes Telegram native gateway bằng token bot mà X-Workspace đang sở hữu.** Hermes nhận run nội bộ, không consume update của bot này.

Helper cần Node.js 22.18 trở lên và theo cùng luật proxy với ứng dụng: chưa có `SOCIAL_PROXY_URL` thì dừng, trừ khi `SOCIAL_PROXY_ENABLED=false`. Proxy trong mạng compose (`http://vpn:8888`) không gọi được từ máy chủ, nên đặt địa chỉ proxy mà máy này tới được. Helper chỉ kiểm bot/webhook khi không có `--apply`:

```bash
node --env-file=.env scripts/telegram-webhook.mjs
```

Sau khi app HTTPS nhận được `/api/webhooks/telegram` và cấu hình đầy đủ, đăng ký:

```bash
node --env-file=.env scripts/telegram-webhook.mjs --apply
```

Helper kiểm `getMe` đúng ID trước mutation, dùng secret header, chỉ nhận loại update `message`, và giữ `drop_pending_updates=false`. Nó không in token/secret/raw response. Nếu lỗi hoặc timeout ở setWebhook, đọc lại bằng chế độ kiểm trước khi thử thay đổi lần nữa. `webhookMatches=true` chỉ chứng minh URL đang đăng ký khớp; vẫn cần thử nhận tin để kiểm secret và đường reverse proxy.

Reverse proxy cần chuyển nguyên header `X-Telegram-Bot-Api-Secret-Token`; route kiểm secret trước đọc body, có trần dung lượng và deadline. Telegram giữ update có thời hạn; outage dài không cho phép khẳng định đã nhận toàn bộ tin. Không tự bỏ pending updates để làm trạng thái sạch.

## 5. Liên kết và thử một task

1. Đăng nhập X-Workspace bằng owner, vào **Giao việc**, bấm **Tạo mã liên kết Telegram**.
2. Nhắn `/start <mã>` vào DM của đúng bot. Mã có hiệu lực 10 phút, dùng một lần; chỉ hash được lưu.
3. Bấm **Cập nhật** trong X-Workspace, kiểm đúng Telegram user/chat ID. Xác nhận văn bản consent `agent_tasks`; chưa xác nhận thì bot không được giao việc thay owner.
4. Bật AI đám mây tại Tổng quan workspace nếu chưa có consent hiện hành. Foundation kiểm cả cờ và consent ngay cả khi Hermes API ở localhost, vì provider model của Hermes có thể nằm ngoài máy.
5. Nhắn thử `/task Đọc nội dung sau và lập ba mục cần kiểm tra: …`. Sau nhịp worker, bot báo mã việc và link.
6. Mở link để xem kết quả; thử `/status <mã-việc>`. Thử `/cancel <mã-việc>` với một việc đang chạy và đối chiếu runtime xác nhận dừng.

Ghi bằng chứng thử: phiên bản/runtime ID, task ID, run ID, provider message ID và trạng thái. Không chụp token hoặc ghi toàn bộ tin thật vào hồ sơ thử. Chưa thử xong thì không đánh dấu live acceptance.

## 6. Khi có lỗi hoặc thay cấu hình

| Trạng thái                  | Xử lý                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `blocked`                   | Xem mã lỗi: consent, quyền, capability hoặc nội dung hết hạn. Không có bằng chứng task đã được submit thành công. Bản nền không có nút rerun. |
| `admission_unknown`         | Submit có thể đã đến Hermes. Giữ nguyên task/key/scope, đối chiếu runtime và idempotency ledger trước bất kỳ lần chạy thay thế nào.           |
| `runtime_unknown`           | Có thể đã biết run nhưng không còn bằng chứng trạng thái/scope phù hợp. Poll chỉ với scope cũ hợp lệ; không đổi key rồi tạo task thay thế mù. |
| `waiting_approval`          | Mở đúng runtime/run để xem hành động; nền chưa hỗ trợ duyệt qua chat/UI X-Workspace. Có thể yêu cầu dừng.                                     |
| `cancel_requested`          | Chờ Hermes kết thúc. Stop có thể được thử lại cho **cùng run** sau backoff; điều này không tạo run mới.                                       |
| Notification `send_unknown` | Trạng thái task không thay đổi. Không chạy lại task hoặc gửi lại cả chuỗi vì chưa thấy tin thông báo. Xem UI và đối soát message receipt.     |

Key của Hermes có scope credential/profile và retention hữu hạn. Xoay `HERMES_API_KEY`, đổi URL/profile hoặc `HERMES_RUNTIME_ID` khiến scope adapter khác; task cũ không tự chạy/được điều khiển bằng scope mới. Trước thay đổi, dừng/đối soát work đang bay và lưu đủ mapping cũ. API session của mỗi task là riêng, không gắn vào session do Telegram/CLI của Hermes sở hữu.

`AGENT_TASKS_ENABLED=false` tắt intake và mạng module, **không tự dừng tiến trình Hermes**. Khi bảo trì, gửi yêu cầu dừng khi runtime còn kết nối, chờ terminal hoặc xác minh trực tiếp, rồi mới tắt. Giữ `HERMES_WORKSPACE_ID` để UI đọc được lịch sử. Nếu buộc ngắt ngay, kiểm run đang bay ở Hermes; không gọi việc đó là đã huỷ.

## 7. Lưu trữ, xoá và rollback

- Worker dọn prompt/output sau 30 ngày và nonce quá hạn. Receipt/ID/hash/trạng thái giữ để chống trùng và đối soát, kể cả unknown; dữ liệu không được biến thành task mới từ tombstone cũ.
- Thu hồi một binding chỉ ảnh hưởng binding đó. Consent giao việc được kiểm theo owner; rút liên kết chưa kích hoạt không huỷ công việc của người khác.
- Xoá tài khoản bị chặn khi còn task active/unknown liên quan để không cascade mất run mapping. Dừng/đối soát trước khi xoá.
- Transcript, memory, cache/skill của Hermes và tin tại Telegram có vòng đời riêng. Xoá nội dung X-Workspace không xác nhận các bản sao ngoài đã bị xoá.
- Trong tệp `du-lieu-cua-toi.json`, đối chiếu `agentTasks` và `agentBindings` với công việc và ghép nối của chính người tải tại các workspace họ đang làm chủ. Hai danh sách chỉ chứa mã nội bộ, trạng thái và mốc thời gian. Nếu `agentHistoryTruncated` bằng `true`, ít nhất một danh sách đã vượt 10.000 dòng và chỉ giữ 10.000 dòng mới nhất theo thời điểm tạo. Khi đó, thiếu một dòng trong tệp chưa đủ để kết luận dữ liệu đã bị xoá.
- HT-06 vẫn cần nghiệm thu quyền xuất, xoá và rút đồng ý trên cả Hermes và Telegram trước khi chạy thật.
- Migration down chỉ dùng khi đã export dữ liệu cần giữ và xác nhận không còn công việc ngoài đang bay. Không xoá ledger để bỏ trạng thái unknown.

## 8. Zalo

Port giao việc và task ledger dùng được cho kênh khác, nhưng bản nền này **chưa đăng ký Zalo runtime**. [Nghiên cứu Zalo/Hermes](../research/2026-12-06-hermes-task-channels.md) phân biệt Bot, OA, inbox cá nhân và SaaS trung gian. Plugin cộng đồng đã đọc có các điểm cần sửa về ID gốc, webhook và partial-send; endpoint/entitlement cần kiểm trước token thật. Lát HT-07 bổ sung connector trực tiếp hoặc phiên bản plugin đã kiểm, giữ nguyên identity/dedupe/unknown/consent contract. Nhắn cho bot không cấp quyền đọc toàn bộ hộp thư Zalo cá nhân.
