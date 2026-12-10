# PROGRESS.md — X-Workspace

## Đang làm

### Tích hợp X-Templates — 2026-12-10 (chưa hoàn tất)

- Nhánh `work/xtemplates-update-20261210`, nền `main` `c0a0b5f`; chi tiết và bằng chứng ở [bàn giao](docs/work/2026-12-10-xt-integration/handover.md), ADR-0012 đề xuất. Tích hợp nguồn upstream sau 3.39.0, giữ review các vùng quan trọng; chưa commit/merge.
- Blueprint mới mở 93 MUST; 25 mục thay đổi/mất ghi chú đã giữ bằng chứng cũ để rà. Chưa nghiệm thu bot/runtime thật. `gate-fast` đạt; review độc lập và CI còn chờ.

### Sửa cảnh báo Edge khi build — 2026-12-10 (nhánh riêng, chưa merge)

- Worktree `/workspace/scratch/xw-edge`, nhánh `work/fix-edge-startup-20261210` trên `main` `c0a0b5f`. `register` chỉ nạp module khởi động Node khi `NEXT_RUNTIME=nodejs`; thêm test Edge không nạp module Node.
- Kiểm: 5 ca `tests/config/instrumentation-edge.test.ts` và `tests/config/startup.test.ts` đạt; `npm run build` đạt, không còn 17 cảnh báo Node API ở Edge so với build nền. Chưa chạy cổng đầy đủ, chưa commit/PR.

### Nền giao việc Hermes + Telegram — 2026-12-06

- Chủ dự án đã chọn triển khai nền ngay sau nghiên cứu. Nhánh `feat/hermes-telegram-foundation-2026-12-06`, nền `main` @ `25ee146457973b382b51da645686ce759e264c4d`. [F-008](docs/specs/F-008-hermes-telegram-tasks.md), [ADR-0011](docs/adr/0011-hermes-task-channels.md), **D-073/D-074**, [runbook](docs/runbooks/hermes-telegram.md).
- Đã thêm mã: Telegram webhook xác thực trước body; owner DM pairing có xác nhận/consent; năm bảng và migration 0029; task admission một lần, poll/cancel, unknown không replay; Hermes Runs adapter; outbox thông báo; worker pg-boss; UI Giao việc; helper getMe/setWebhook. Không thay ModelPort hỏi đáp.
- Tắt mặc định, một workspace/runtime; chưa có Zalo, group/file, amendment, approval bridge hay tool broker. Runs API không có allowlist tool theo request; profile/prompt không phải sandbox. Các yêu cầu agent liên quan D-029 chưa đạt.
- Rà chéo đã sửa stop retry cùng run, fairness khi có unknown, consent theo actor, revoke đúng binding, lỗi DB không lộ SQL/params, body deadline và giữ mapping khi xoá tài khoản còn task. Các suite transport/service/storage/flow/UI có bằng chứng riêng; kết quả cổng cuối và CI ghi ở PR. Chưa chạy bot/Hermes thật.

### Nghiên cứu đọc và trả lời tin nhắn

- [Nghiên cứu mã](docs/research/2026-12-06-reliable-messaging-agent.md), [thiết kế RM và 24 AC](docs/work/2026-12-06-reliable-messaging-agent/working.md), [ADR-0010 đề xuất](docs/adr/0010-reliable-message-replies.md), **D-072**. Phát hiện version duyệt, audience nguồn, receipt/retry, fair sync và race vẫn là backlog, chưa sửa runtime trả lời khách trong F-008.
- [Nghiên cứu Hermes/Zalo](docs/research/2026-12-06-hermes-task-channels.md), [kế hoạch HT](docs/work/2026-12-06-hermes-task-channels/working.md). Plugin Zalo cộng đồng chưa được chọn nguyên trạng; cần xác minh contract/endpoint/entitlement và lỗi ID/webhook/partial send trước token thật.

## Tiếp theo

1. Nghiệm thu F-008 trên runtime/bot thử có quyền: cấu hình theo runbook, webhook, owner pairing, task/status/cancel, restart/timeout. Có key không tự chứng nhận tool scope hoặc policy production.
2. HT: broker công cụ và resource grant, budget/model egress, approval có version/hash, retention ngoài runtime; hoàn tất các mục agent mở lại trước rollout quyền rộng. Zalo Bot qua HT-07 sau kiểm chứng; inbox Zalo cá nhân vẫn MC-R1.
3. RM-00 rồi RM-01/03/04/08: spec và test tái hiện trên Postgres trước sửa hợp đồng duyệt/gửi/đối soát; RM-05/06/07 cho nguồn theo người nhận và AI nháp.
4. [Đa kênh](docs/work/2026-12-01-multichannel-messaging-plan/working.md) và [module vận hành chuỗi](docs/work/2026-12-03-business-modules-plan/working.md) giữ roadmap. D-068 chưa cho tắt module hiện hữu; F-007/D-071 mới là storage cửa hàng/vùng.
5. Harden cũ: [PLAN 2026-11-30](docs/autopilot/PLAN-harden-2026-11-30.md), T-614 còn một phần, XC-DX-006 còn nợ; tài khoản/hạ tầng/pháp lý thật theo D-033/D-045. Đối chiếu trạng thái hiện tại, không dùng PR chờ trong bản lịch sử làm chỉ thị.

## Quyết định

- [Sổ quyết định](docs/autopilot/DECISIONS.md): D-001…074. D-072 thêm thiết kế RM; D-073 chọn X-Workspace giữ task/quyền, Hermes thực thi; **D-074** ghi user chọn code nền F-008 và giới hạn được triển khai.
- ADR-0010 vẫn proposed. ADR-0011 accepted, implementation partial; không sửa nội dung ADR-0006 đã chấp nhận. Giữ modular monolith và Postgres/pg-boss, runtime bên ngoài có ranh giới riêng.
- D-029 vẫn giữ ModelPort Q&A chỉ sinh chữ; không còn miễn trừ agent cho toàn sản phẩm. Boundary tests Q&A được giữ và thêm tests hành vi task; không nới gate/coverage.

## Bàn giao phiên

- Commit nền nghiên cứu: `25ee146457973b382b51da645686ce759e264c4d`; SHA triển khai và bằng chứng cổng gắn với head của PR nền Hermes + Telegram.
- Lệnh kiểm trước commit/push: `bash .xtemplates/scripts/dev-task.sh gate-fast`, Python 3.15 trên PATH. Kiểm build và contrast cho UI; các test PostgreSQL thật cần TEST_DATABASE_URL, không coi skip local là pass. Kết quả chính xác ghi ở PR.
- Chưa xác minh: nghiệm thu runtime/bot thật; credential chưa cấu hình, chưa gửi Telegram/Zalo. Không tự đọc toàn bộ inbox cá nhân, không claim trả lời đúng 100%, không có auto-approve tool. Tắt AGENT_TASKS_ENABLED không tự dừng Hermes; dừng/đối soát trước bảo trì hay migration down.
- [Bản bàn giao trước nghiên cứu tại commit nền](https://github.com/www-donghanhcungban-org/X-Workspace/blob/25ee146457973b382b51da645686ce759e264c4d/PROGRESS.md) giữ đầy đủ lịch sử harden và giới hạn môi trường cũ. Giữ bản hiện tại gọn theo giới hạn SessionStart.
