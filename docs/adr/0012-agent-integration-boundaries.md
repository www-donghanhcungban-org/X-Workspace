---
status: proposed
implementation-status: not-started
date: 2026-12-06
decision-makers: phiên chính (AGENTS.md §5, D-075)
consulted: docs/adr/0002-x-workspace-direction.md, docs/adr/0005-ai-gateway.md, docs/adr/0006-outbound-actions.md, docs/adr/0007-modular-monolith.md, docs/adr/0009-workspace-feature-toggles.md, docs/adr/0010-reliable-message-replies.md, docs/adr/0011-hermes-task-channels.md
informed: chủ dự án qua yêu cầu tích hợp vào kế hoạch hiện có
---

# ADR-0012: Ranh giới tích hợp agent và công cụ thực thi

## Bối cảnh

Chủ dự án yêu cầu so sánh Hermes, OpenClaw, JAVIS OS và công cụ desktop, chọn cách kết hợp cho X-Workspace rồi tích hợp vào kế hoạch đang có. Nghiên cứu ban đầu đối chiếu `25ee146457973b382b51da645686ce759e264c4d`; phần hòa nhập tiếp tục đọc nền F-008 tại `56eb14213ade9b151d9483d12ea190aa96764a77` của PR #92. F-008 đã có Telegram owner DM, binding/consent, TaskService, AgentRuntimePort cho Hermes Runs API, ledger thông báo và UI; mặc định tắt, chưa nghiệm thu bot/runtime thật. Browser/Companion và profile đọc dữ liệu workspace vẫn cần triển khai và kiểm chứng.

Một nền agent thường có bộ nhớ, lịch chạy, công cụ và kênh gửi riêng. Nếu dùng các phần đó như nguồn quyền ngang hàng với hub, cùng một yêu cầu có thể được chạy/gửi nhiều lần hoặc dữ liệu đã thu hồi vẫn được dùng ở memory phụ. Ngoài ra, một proxy chạy trên máy không chứng minh toàn bộ quá trình suy luận diễn ra cục bộ.

## Các phương án đã cân nhắc

1. **Giữ hub, tích hợp từng vai trò qua hợp đồng hẹp.** API/ModelPort là nền; browser/desktop là executor theo workflow; mở rộng TaskService/AgentRuntimePort của F-008 cho Hermes; OpenClaw là ứng viên edge; JAVIS là tham khảo UX.
2. **Thay hub bằng một nền agent.** Chuyển bộ nhớ, lịch và connector sang nền mới, rồi tái xây quyền workspace, retention, bằng chứng và đối soát.
3. **Chạy nhiều nền ngang hàng.** Mỗi nền giữ scheduler/memory/kênh gửi, đồng bộ kết quả về X-Workspace sau.

## Quyết định đề xuất cho kế hoạch

D-075 chọn phương án 1 để hòa nhập backlog. ADR này vẫn **đề xuất**, `not-started` chỉ phần bổ sung AG; giữ nền F-008/ADR-0011 và các quyết định D-072–074. Không thay ADR-0005/0006 bằng một câu đồng ý tích hợp, không tuyên bố runtime đã đáp ứng profile chỉ đọc. Chấp nhận và cập nhật spec theo từng lát AG/RM/HT trước khi thêm dependency hoặc cấp dữ liệu/quyền mới.

### 1. Quyền sở hữu của hub

X-Workspace sở hữu workspace/actor/module policy, kho bằng chứng, tri thức có nguồn, việc định kỳ và trạng thái được chấp nhận. Dùng Postgres/Drizzle/pg-boss hiện có. Gửi trả lời khách qua `action_ledger` và `OUTBOUND_LIVE`; nhiệm vụ qua TaskService/các bảng `agent_*`; thông báo task qua `agent_deliveries` theo `AGENT_TASKS_ENABLED`. Không ép ba miền vào một bảng hoặc tạo ledger/scheduler ngang hàng ngoài hub. Tắt `AGENT_TASKS_ENABLED` không tự dừng Hermes đang chạy. Bộ nhớ/index/summary ở worker là dữ liệu phụ có phạm vi và vòng đời, không thay dữ liệu gốc.

Bật module/playbook không cấp quyền nguồn, cửa hàng hoặc tài khoản nhắn tin. Cả đường trực tiếp lẫn worker/edge phải kiểm quyền ở server khi nhận task, đọc nguồn, thực thi và nhận kết quả. Không cho kết quả đến muộn vượt qua lần thu hồi quyền hoặc tắt module.

### 2. Hai loại hợp đồng AI

- **`ModelPort` hiện có:** nhận prompt, trả văn bản/usage; không có công cụ ghi. AI Gateway tiếp tục kiểm nguồn, output, consent, disclosure, redaction và ngân sách.
- **TaskService + `AgentRuntimePort` hiện có:** F-008 đã có capabilities, submit, snapshot và stop. AG-04 bổ sung contract/policy cho context có workspace/actor, nguồn được phép, công cụ được cấp, policy version, deadline/budget; output có schema, provenance, trạng thái, usage và đề xuất. Dùng lại task/run mapping và khóa chống chạy trùng. Chưa có port thứ hai; không mặc định API Hermes/OpenClaw đã hỗ trợ mọi trường hoặc enforcement tương ứng.

Profile AG-04 để Hermes đọc dữ liệu workspace phải được nghiệm thu riêng qua API hub. Nền F-008 chưa tự đọc inbox/evidence và chưa phải sandbox chỉ đọc; Runs API không có tool allowlist theo request, tên profile hoặc `HERMES_RUNTIME_ID` không chứng minh cách ly. Profile AG-04 không cấp shell, browser chạy mã tùy ý, DB, token connector, cron hoặc công cụ gửi; cần broker/API, quyền thực và môi trường cưỡng chế. Hub kiểm schema và nguồn; citation hợp lệ vẫn cần kiểm mức hỗ trợ kết luận.

Dùng vòng đời task/run của F-008/HT; không đưa vào một bộ trạng thái song song. Các giới hạn bổ sung phải chặn lượt đọc/gọi mới khi hết deadline hoặc thu hồi task và không dùng kết quả muộn để tiếp tục công việc. Receipt đến muộn của hành động đã thực hiện vẫn được kiểm và ghi vào ledger đúng miền để đối soát, không khôi phục quyền task hoặc tạo hành động mới. Chỉ công bố đã dừng sau khi xác minh; thông báo hủy hoặc tắt module chưa chứng minh công việc ngoài tiến trình đã dừng.

### 3. Nơi xử lý dữ liệu và chi phí

Phân loại theo nơi model/tool thực sự nhận dữ liệu, kể cả lượt gọi con. Localhost hoặc IP riêng của proxy/worker không miễn consent/redaction/cloud policy. Mỗi adapter khai đích xử lý, cách cưỡng chế phạm vi mạng, usage và giới hạn ngân sách; không xác định được đích hoặc usage thì biểu diễn unknown và chưa bật đường mới với dữ liệu công việc thật.

F-008 đã kiểm consent `agent_tasks` và `ai_cloud`, che PII của lệnh trước submit kể cả endpoint Hermes loopback; các guard đó không chứng nhận egress hoặc budget của tool/model bên trong runtime. AG-01 nối HT-00, cập nhật ADR-0005/spec và kiểm proxy local chuyển tiếp cloud trước khi mở đường dữ liệu mới. `isLocalEndpoint` của model adapter hiện tại chưa tự chứng minh được đích phía sau proxy.

### 4. Một đường có thẩm quyền cho side effect

Chọn API, browser hoặc desktop theo quyền và workflow trước khi tác động. API không hỗ trợ hoặc thiếu scope không tự cấp quyền thao tác UI. Thay đổi route được phép chỉ khi phạm vi của route mới đã được cấp và không có lần gửi mơ hồ trước đó.

Action gắn workspace, actor, draft/version/hash, account/channel/conversation, context/policy version và adapter/workflow. Hub kiểm lại tại dispatch; không dùng sự duyệt của nội dung/đích cũ cho nội dung/đích mới. Receipt phải có ý nghĩa rõ: đã tiếp nhận, đã gửi hoặc đã giao là các mức khác nhau.

Timeout hoặc `delivered_unverified` giữ `send_unknown`, không tự gửi lại qua công cụ khác. Hash/thời gian chỉ giúp tìm ứng viên đối soát; cần receipt/ID mạnh gắn đúng action và đích hoặc sự kiểm tra có thẩm quyền. MC-07 phải sửa đặc tả ADR-0006 trước khi đổi hành vi hiện có; không hứa exactly-once nếu upstream không bảo đảm.

### 5. Vai trò công cụ và kênh

- **`agent-browser`:** workflow web được allowlist, session và dữ liệu riêng theo phạm vi; observations có provenance. Không cấp browser không giới hạn cho worker chỉ đọc.
- **Windows Companion + `agent-desktop` CLI:** giữ lựa chọn xw-5/ADR-0002. Kiểm pairing, thu hồi thiết bị, đúng app/account/target và observation sau thao tác. Dừng khi desktop không tương tác được hoặc danh tính/đích mơ hồ.
- **OpenClaw:** thử một edge nhận yêu cầu, ánh xạ caller sang actor/workspace và đưa vào TaskService/command contract hiện có. Không coi session là cách ly tenant; gateway/profile phải có trust boundary phù hợp. Không có cron, tự trả lời hoặc đường gửi song song với hub; dùng delivery contract/ledger phù hợp với thông báo owner hoặc trả lời khách. Không để OpenClaw và ingress hiện có cùng consume update của một bot.
- **JAVIS OS:** chọn lọc ý tưởng màn hình vai trò, workflow và memory có nguồn thành UX/playbook của module hiện có. Không cài thêm toàn bộ nền để thực hiện các phần đã có ở hub.

Zalo Bot/OA/personal là ba phạm vi khác nhau. Plugin của bất kỳ nền nào không tự mở quyền OA, inbox cá nhân hoặc toàn bộ lịch sử. MC-R1 vẫn là nghiên cứu khả thi; D-039/D-040 và điều kiện cấp quyền nguồn vẫn giữ.

## Bằng chứng tách

Thay đổi này không thêm service hoặc deployment. ADR-0011 đã biện minh runtime Hermes tách tiến trình để cách ly; dùng lại topology đó. Companion là tiến trình thiết bị trong kế hoạch gốc. Nếu browser/OpenClaw hoặc profile mới cần thêm process/container/service ngoài topology đã có, lát triển khai phải nêu rủi ro, mạng/credential, chi phí vận hành và đường tắt theo ADR-0007 trước thay compose. Không dùng lựa chọn một sản phẩm làm bằng chứng cần microservice.

## Lộ trình và nghiệm thu

Giữ xw-1–xw-6, MC-01–13/MC-R1, RM và HT. Các lát **AG-01–05**, năm khoảng thiếu và **AC-MC-13–23** ở [kế hoạch đa kênh §5–6](../work/2026-12-01-multichannel-messaging-plan/working.md#5-lộ-trình-theo-lát-có-thể-nghiệm-thu). AG-01 nối HT-00; AG-04 mở rộng HT-03/06/08; các cổng duyệt/gửi/coverage dùng RM-01–06. Không tạo một PLAN song song hoặc đánh dấu các lát đã hoàn thành.

Với dữ liệu nghiệp vụ: một kênh API có quyền → đọc/backfill/coverage → nháp → người chọn gửi có đối soát → một workflow web/desktop khi cần → đánh giá profile AG-04 hoặc edge theo nhu cầu. Thứ tự này không hoãn hay phủ nhận nền F-008 đã có. OpenClaw không phụ thuộc AG-04; có thể không chọn OpenClaw hoặc profile bổ sung. So sánh mỗi pilot với baseline trực tiếp trên cùng dữ liệu/quyền, đo chất lượng, độ trễ, chi phí/usage và số lần cần người can thiệp; chưa có benchmark của repo để xếp hạng chung.

## Hệ quả và đường lùi

- Giữ quyền, dữ liệu và side effect nhất quán; tận dụng hạ tầng đã có, thay được runtime sau này.
- Phải viết và kiểm adapter; không có tích hợp turnkey được bảo đảm chỉ nhờ thay URL hoặc cài plugin. Profile công cụ bị thu hẹp nên không dùng hết tính năng mỗi nền.
- Thay đổi hiện tại chỉ tài liệu: đường lùi là revert. Khi triển khai, mỗi adapter phải tắt độc lập, dừng task mới, xử lý kết quả đến muộn và xóa dữ liệu phụ theo chính sách; không tự đảo một tin đã gửi hoặc retry unknown.

## Nguồn và trạng thái xác minh

Danh sách nguồn A1–A10, URL và ngày đọc **2026-12-06** ở [kế hoạch đa kênh §10](../work/2026-12-01-multichannel-messaging-plan/working.md#10-nguồn-cho-phần-agent-và-giới-hạn-xác-minh--2026-12-06). Các nguồn mô tả sản phẩm; việc ghép chúng vào các lớp trên là thiết kế của X-Workspace. Mốc mã đối chiếu và giới hạn đọc mã không thay cho bằng chứng chạy integration/live.
