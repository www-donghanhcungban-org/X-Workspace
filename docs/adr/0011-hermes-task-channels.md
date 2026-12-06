---
status: accepted
implementation-status: partial
date: 2026-12-06
decision-makers: chủ dự án chọn triển khai nền; phiên chính D-073/D-074
consulted: docs/research/2026-12-06-hermes-task-channels.md, docs/adr/0005-ai-gateway.md, docs/adr/0007-modular-monolith.md, docs/adr/0010-reliable-message-replies.md
informed: chủ dự án
---

# ADR-0011: Giao việc qua Telegram và Zalo Bot, thực thi bằng Hermes

## Bối cảnh

Chủ dự án muốn nhắn Telegram hoặc Zalo để giao việc trực tiếp cho agent. X-Workspace tại `25ee146` đã có auth, inbox, evidence, AI hỏi đáp và sổ gửi tin, nhưng chưa có binding danh tính chat, task/run ledger hoặc quyền thực thi công cụ. Loại kênh `telegram` trong provider không phải bằng chứng đã có kênh điều khiển agent. D-029 hiện giới hạn model ở nhận/trả chữ.

Hermes của Nous Research có Runs API và Telegram adapter. Nghiên cứu đã đối chiếu stable `v0.23.6` tại `a6d60eda2aa6d0bf59189a79647ca8e35600a141`; chưa chạy Hermes hoặc nối tài khoản thật. Catalog có plugin Zalo cộng đồng, với các điểm cần sửa/kiểm chứng về message ID, webhook và kết quả gửi. [Nghiên cứu](../research/2026-12-06-hermes-task-channels.md) ghi nguồn, phiên bản và mức bằng chứng; [kế hoạch](../work/2026-12-06-hermes-task-channels/working.md) ghi hợp đồng, lát triển khai và nghiệm thu.

Chủ dự án đã xác nhận **triển khai nền ngay**. D-074 và [F-008](../specs/F-008-hermes-telegram-tasks.md) chấp nhận lát Telegram DM, task ledger và Runs API. Phần thiết kế đầy đủ dưới đây còn nhiều lát sau; `implementation-status: partial` không chứng nhận chạy trên tài khoản thật. Các miễn trừ agent dựa vào D-029 được mở lại, chưa được coi là đạt chỉ vì có adapter.

## Tiêu chí

- Nhận đúng người giao việc, đúng workspace và phạm vi được cấp; nội dung khách hàng không trở thành lệnh có quyền.
- Công việc có trạng thái, bằng chứng, giới hạn và khả năng yêu cầu dừng; lỗi thông báo không làm chạy lại công việc.
- Một nơi quản lý task và một chủ thể tiếp nhận update cho mỗi bot.
- Dùng Postgres/Drizzle/pg-boss/auth/audit hiện hữu; cô lập tiến trình thực thi khi cần công cụ có tác động.
- Có thể kiểm bằng fixture và runtime giả trước khi cần token hoặc dữ liệu thật.

## Các phương án đã cân nhắc

1. **X-Workspace sở hữu kênh giao việc và task; Hermes thực thi qua Runs API** — được chọn cho nền F-008 theo D-074.
2. Hermes native gateway nhận Telegram/Zalo rồi bridge vào X-Workspace — có thể làm sau, nhưng cần admission trước mọi tác động, bảo toàn identity và chỉ một bên consume update; thêm một lớp cần kiểm chứng.
3. Cấu hình Hermes làm endpoint của ModelPort hiện có — loại vì HTTP tương thích không có nghĩa chỉ sinh chữ; Hermes có thể chạy tool, bỏ qua giả định và policy của gateway hiện tại.
4. Tự viết toàn bộ agent loop trong X-Workspace — giữ làm phương án thay runtime nếu Hermes không đạt hợp đồng; chưa có lý do nhân đôi năng lực đã có.

## Quyết định và phạm vi triển khai

1. **CommandChannel riêng cho giao việc.** Kênh chuyển envelope có connection/bot, sender, chat/topic, update/message/revision và loại sự kiện. Customer inbox tiếp tục làm dữ liệu; forwarded text, attachment, tool output và lời của model không cấp quyền.
2. **Liên kết danh tính có xác nhận.** Người đã đăng nhập X-Workspace tạo nonce một lần, ngắn hạn; xác nhận principal quan sát được. Binding giữ user/workspace/grant và khả năng thu hồi. Kiểm sender và chat/topic; không dùng tên hiển thị, username hay quyền vào nhóm làm quyền chạy agent. MVP dùng DM với người vận hành đã liên kết.
3. **TaskService là nguồn trạng thái nghiệp vụ.** Lưu command receipt, task revision, run/attempt, grant và event trong Postgres. pg-boss mang ID để tiếp tục từ trạng thái bền. Không ép task vào `action_ledger` vốn gắn nháp/hội thoại và `send_message`. Task, effect, approval và notification có trạng thái riêng, cùng correlation.
4. **AgentRuntimePort cho Hermes.** Pin phiên bản; probe capabilities; submit/poll/events/approval/steer/stop qua API riêng. Giữ mapping task/run/profile/session/idempotency. API session riêng, không gắn tùy ý vào session do Telegram gateway sở hữu. X-Workspace không sửa trực tiếp SQLite của Hermes.
5. **Admission không rõ phải được đối soát.** Idempotency của Hermes có thời hạn và scope theo credential/profile; ledger X-Workspace giữ lâu hơn cửa sổ retry. Timeout sau submit, restart hoặc đổi key không cho phép tạo run mới mù. Không có capability phục hồi thì block/handoff; không giả định `resolve-unknown` luôn hiện diện.
6. **Quyền công cụ do mã và môi trường cưỡng chế.** Runner chỉ thấy resource/tool được cấp; credential giữ ở broker, không đưa vào prompt. Giới hạn filesystem, network, runtime, budget và model egress phải thật sự được áp dụng. Consent/redaction/budget/audit của AI gateway không tự đi theo một Hermes process gọi model riêng. Dùng cấu hình/proxy/runner policy có kiểm thử tương đương trước khi bật.
7. **Approval nối đúng hành động.** X-Workspace bind actor, task/run, target, artifact hash, revision, grant, expiry và callback reference; chuyển đúng `request_id`, `execution_generation`, `choice` hiện hành sang Hermes. Duyệt công việc trong grant đã cấp không cần hỏi lại từng bước; mở rộng phạm vi hoặc hành động cần duyệt phải có bản xem cụ thể. Không dùng lời nhắn “đồng ý” không gắn request làm quyền tổng quát.
8. **Trạng thái trung thực.** `run.completed` chỉ là kết thúc turn; task cần output contract, artifact hoặc kết quả kiểm tra. `stop` là yêu cầu: chỉ báo đã dừng khi có bằng chứng worker đã dừng và các effect đang bay đã được ghi nhận. Lease hết hạn không chứng minh worker chết; cần fencing tại broker và quiesce runtime trước khi chạy lại tác động chưa rõ. `steer` đã nhận chưa chắc đã được áp dụng.
9. **Một đường thông báo.** X-Workspace định tuyến thông báo/kết quả theo binding và audience, tái dùng hạ tầng gửi với hợp đồng notification phù hợp. Lỗi gửi trạng thái chỉ tác động delivery, không chạy lại task. Không để Hermes gateway và X-Workspace cùng poll, cùng webhook hoặc cùng gửi kết quả cho một bot/task.
10. **Telegram trước, Zalo Bot tiếp theo.** Zalo Bot nhận lệnh người dùng nhắn cho bot; Zalo OA phục vụ phạm vi OA; Zalo Web cá nhân và SaaS bên thứ ba là các lựa chọn khác. Bot không có nghĩa được đọc toàn bộ inbox cá nhân. Zalo Bot cần xác minh endpoint/entitlement và test contract trước nối token; không enable nguyên trạng plugin cộng đồng đã thấy điểm bất nhất.

## Hệ quả và điều kiện triển khai

**Giới hạn thực tế của F-008:** một workspace/runtime chuyên dụng, chỉ owner, chỉ text DM, một task có tối đa một run, không tiếp nhận amendment/attachment/group, không auto-approve hoặc tự retry admission. X-Workspace không đưa inbox/evidence/secret vào runtime. Runs API không nhận allowlist công cụ theo từng request; `/v1/toolsets` không chứng minh mọi MCP/plugin/memory đã bị tắt. Quyền công cụ, network và bộ nhớ trong Hermes cần được cấu hình/cách ly ở deployment; nhãn `HERMES_RUNTIME_ID` chỉ chống lẫn cấu hình, không phải attestation hay sandbox. Vì chưa có broker kiểm từng effect, các yêu cầu agent về tool scope/approval/budget vẫn mở và chưa được phép tuyên bố production-ready. Owner thấy và xác nhận điều này khi liên kết; không suy ra consent AI hỏi đáp đã cấp quyền agent.

**Phạm vi công tắc gửi sau F-008:** `OUTBOUND_LIVE` trong [ADR-0006](0006-outbound-actions.md) tiếp tục điều khiển gửi trả lời khách qua `action_ledger`. Bot giao việc có outbox riêng `agent_deliveries`, do `AGENT_TASKS_ENABLED` điều khiển. Bản mở rộng này không có một cờ duy nhất dừng mọi tác động bên ngoài: tắt tính năng ngắt intake/mạng của module, không tự dừng Hermes; phải yêu cầu dừng và đối soát run trước bảo trì. Nội dung ADR-0006 được giữ nguyên như quyết định lịch sử.

- Giữ control plane là modular monolith. Hermes chạy tách tiến trình để cách ly execution/credential, có ADR này làm lý do theo ADR-0007; không tách các service nghiệp vụ không cần thiết.
- Mở scope/spec cho task execution, quyền và module tương ứng; mở lại các miễn trừ agent có điều kiện của D-029. Thay test “không có agent” bằng boundary tests thực sự khi runtime được thêm, không xóa test để cổng xanh.
- Dùng các lát HT nối xw-5, MC, MOD và RM; gửi tin khách hàng đi qua hợp đồng RM/ADR-0010, không suy ra từ quyền giao việc. Hermes không tự thay thế Companion hoặc chứng minh mọi tác vụ desktop đã chạy được.
- Bộ nhớ, transcript, cache và skill của Hermes phải được cách ly theo phạm vi, áp dụng retention/export/delete phù hợp. Không học tin khách hàng thành skill dùng chung một cách ngầm định.
- Thêm chi phí vận hành runner, capability drift và recovery. Phải có test replay, sai người duyệt, lease cũ, timeout, ngắt SSE, notification lỗi, revoke và model/tool egress trước pilot.

## Đường lùi

Tắt admission mới, yêu cầu dừng và đối soát run/effect đang bay trước khi tháo runner; giữ task/receipt/audit để tra cứu. Không xoá ledger hoặc chạy lại run chưa rõ chỉ để chuyển runtime. Chỉ chạy migration down sau khi xuất dữ liệu cần giữ và xác nhận runtime không còn việc đang bay. AgentRuntimePort cho phép thay executor sau khi đạt cùng hợp đồng.
