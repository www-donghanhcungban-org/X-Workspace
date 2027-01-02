# X-Workspace

X-Workspace là ứng dụng tự host để nhóm quản lý hộp thư, soạn phản hồi, lên lịch đăng bài và tra cứu quyết định theo dự án. Mỗi workspace có thành viên, quyền truy cập và nguồn dữ liệu riêng.

Nguồn dữ liệu **cắm được nhiều nhà cung cấp** (`src/providers/`): SocialAPI, demo, và nhà cung cấp tự viết thêm. Mỗi nhà cung cấp khai báo nền tảng × tính năng nó hỗ trợ; tính năng chưa có trả lỗi rõ ràng, không giả vờ chạy.

> Khi bật AI, nhóm có thể hỏi đáp theo nguồn và tạo nháp để người dùng kiểm tra trước khi gửi. Để nhận webhook SocialAPI, đặt secret trong màn hình Kết nối và trỏ nhà cung cấp tới địa chỉ hiển thị. Xem [tiến độ và các bước cần kiểm trước khi chạy thật](PROGRESS.md).

## Yêu cầu môi trường

- Node.js 22 hoặc 24 LTS (`.nvmrc`)
- PostgreSQL 15+
- Python 3.15 (chỉ cho công cụ quy trình `.xtemplates/`)
- `flock` tương thích util-linux trong `PATH` khi chạy cổng `.xtemplates/`; trên hệ thiếu lệnh này cần cài trước.

## Cài và chạy

```bash
npm ci
npm run dev
```

Trên Windows, `npm ci` còn quét ngầm các ổ cứng và USB để tìm file Excel/CSV có đường dẫn quá 259 ký tự (Excel không mở được) rồi tạo lối tắt ngắn trong `C:\XL`; mở file qua lối tắt đó. Bước tự động không đổi tên, không xoá và không gửi dữ liệu ra ngoài.

- Rút ngắn tên file để bấm đúp mở được tại chỗ (có xem trước và hỏi xác nhận): `npm run excel:fix`.
- Hoàn tác lần sửa gần nhất: `npm run excel:undo`.
- Tắt bước tự động: đặt `XW_SKIP_EXCEL_PATHS=1` trước khi cài. Bước này cũng không chạy ở CI, Linux, macOS hay trong Docker.

## Chạy test

```bash
npm test
```

Cổng đầy đủ: `npm run format:check && npm run lint && npm run type-check && npm test && npm run build`.

## Kế hoạch phát triển

- [Kế hoạch nền X-Workspace](docs/work/2026-11-22-x-workspace-plan/working.md).
- [Kế hoạch tích hợp tin nhắn Zalo, Facebook, TikTok và Shopee](docs/work/2026-12-01-multichannel-messaging-plan/working.md) — lộ trình adapter, quyền từng loại hộp thư, lịch sử, bản nháp AI và tiêu chí nghiệm thu; chưa triển khai các kết nối trực tiếp trong lát tài liệu này.
- [Nguồn và giới hạn đã kiểm chứng ngày 2026-12-01](docs/research/2026-12-01-multichannel-messaging.md).
- [Thiết kế trợ lý đọc và phản hồi tin nhắn có kiểm chứng](docs/work/2026-12-06-reliable-messaging-agent/working.md) — bổ sung MC-06/MC-07 và MOD-01: nguồn theo người nhận, duyệt đúng phiên bản, kiểm trước gửi và đối soát; Zalo cá nhân qua browser chỉ là nhánh nghiên cứu.
- [Nghiên cứu mã và nguồn ngày 2026-12-06](docs/research/2026-12-06-reliable-messaging-agent.md), [ADR-0010 đề xuất](docs/adr/0010-reliable-message-replies.md) — chưa triển khai AI soạn/gửi hoặc browser connector.
- [Nền giao việc cho Hermes qua Telegram](docs/specs/F-008-hermes-telegram-tasks.md) — đã có binding owner DM, task/run bền, Runs API, xem trạng thái/yêu cầu dừng và trang kết quả; tắt mặc định, một workspace/runtime chuyên dụng. [Cấu hình và thử bot](docs/runbooks/hermes-telegram.md).
- [Kế hoạch Hermes và Zalo Bot](docs/work/2026-12-06-hermes-task-channels/working.md), [nghiên cứu tích hợp](docs/research/2026-12-06-hermes-task-channels.md), [ADR-0011](docs/adr/0011-hermes-task-channels.md) — Zalo, approval bridge và quyền tool theo task còn các lát sau; chưa nghiệm thu trên bot/runtime thật.

## Cấu hình

Cấu hình bằng biến môi trường, kiểm lúc khởi động (thiếu/sai thì dừng, mã thoát 1, chỉ nêu tên biến, không in giá trị):

| Biến                             | Ý nghĩa                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                   | Chuỗi kết nối PostgreSQL                                                                    |
| `BETTER_AUTH_SECRET`             | Bí mật phiên đăng nhập, ≥ 32 ký tự                                                          |
| `BETTER_AUTH_URL`                | URL công khai của app                                                                       |
| `APP_SECRET_KEY`                 | Khoá mã hoá khoá nhà cung cấp, base64 của 32 byte                                           |
| `NODE_ENV`, `SOCIALAPI_BASE_URL` | Tuỳ chọn, có giá trị mặc định; URL phải là https                                            |
| `RUN_WORKERS`                    | `true` (mặc định) bật worker nền trong tiến trình                                           |
| `OUTBOUND_LIVE`                  | `false` (mặc định): khoá gửi trả lời khách qua action ledger; còn cần owner bật workspace   |
| `BLOB_DIR`                       | Thư mục lưu bản gốc tài liệu theo hash (mặc định `./.data/blobs`; sao lưu cùng CSDL)        |
| `AI_BASE_URL`                    | Điểm cuối AI tương thích OpenAI; trống = tắt AI (điểm cuối ngoài máy cần owner bật)         |
| `AI_MODEL`                       | Tên mô hình. Bắt buộc khi đặt `AI_BASE_URL`.                                               |
| `AI_API_KEY`                     | Khoá bí mật của điểm cuối AI. Có thể bỏ trống nếu mô hình cục bộ không yêu cầu khoá.       |
| `CLIENT_IP_HEADER`               | Header do reverse proxy đặt chứa IP client                                                  |
| `AUTH_RATE_LIMIT_PER_MIN`        | Hạn mức đăng nhập mỗi IP mỗi phút (mặc định 10)                                             |
| `AGENT_TASKS_ENABLED`            | `false` (mặc định); bật kênh giao việc Hermes + Telegram khi đã cấu hình đầy đủ             |
| `HERMES_WORKSPACE_ID`            | UUID workspace duy nhất được phép giao việc; giữ lại khi tắt kênh để đọc lịch sử            |
| `HERMES_BASE_URL`                | URL API của runtime Hermes chuyên dụng; HTTPS ngoài loopback                                |
| `HERMES_API_KEY`                 | Bearer key của runtime, tối thiểu 32 ký tự; chỉ ở server                                    |
| `HERMES_RUNTIME_ID`              | Nhãn deployment/profile/version để phát hiện thay đổi runtime; không chứng nhận quyền tool  |
| `TELEGRAM_BOT_ID`                | ID bot đã xác minh bằng getMe, khớp phần ID của token                                       |
| `TELEGRAM_BOT_TOKEN`             | Token bot riêng do X-Workspace nhận webhook; không dùng đồng thời cho Hermes native gateway |
| `TELEGRAM_WEBHOOK_SECRET`        | Secret ngẫu nhiên 32–256 ký tự cho header webhook Telegram                                  |

Sao chép `.env.example` thành `.env`, điền các bí mật riêng trước khi chạy; không commit `.env`.

## Triển khai tự host (Docker Compose)

Tạo bốn bí mật rồi chạy; thiếu biến nào thì Compose dừng ngay và nêu tên biến:

```bash
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
export APP_SECRET_KEY="$(openssl rand -base64 32)"
export BETTER_AUTH_URL="https://social.example.com"
```

```bash
docker compose up -d --build
```

- PostgreSQL bắt buộc TLS và SCRAM. Compose tự tạo chứng chỉ nội bộ khi khởi tạo. Trước khi nâng cấp máy cũ, đọc [kiểm tra SCRAM và xoay chứng chỉ](docs/RUNBOOK.md).
- Container chạy bằng người dùng `node` (không root), tự chạy migration (`scripts/migrate.mjs`) trước khi nghe cổng.
- App publish ở `127.0.0.1:3000` và CSDL không publish ra host. Đặt reverse proxy có TLS (Caddy, nginx) phía trước rồi đặt `CLIENT_IP_HEADER` theo header mà proxy đó ghi đè.
- Ngoài container, `npm run dev` và `npm start` bind `127.0.0.1`; chỉ `CMD` của container bind `0.0.0.0` để Docker chuyển cổng được.
- Vận hành: [`docs/RUNBOOK.md`](docs/RUNBOOK.md) (deploy, smoke, rollback, sao lưu và khôi phục, xoay bí mật), xử lý sự cố ở [`docs/ops/incident-response.md`](docs/ops/incident-response.md) — người mới nhận trực đọc hai tệp này trước.

## Companion: nhiều cửa sổ agent trên máy bạn

`npm run companion -- --url https://may-chu/app/<mã workspace> --proxy http://may-proxy:8888` mở 4–8 cửa sổ Chrome chia đều màn hình; mỗi cửa sổ là một agent đọc hộp thư và soạn nháp theo nhịp giống người. Agent không gửi tin. Cách dùng: [companion/README.md](companion/README.md).

## Proxy/VPN cho mạng xã hội

Mặc định, máy chủ chỉ nối tới mạng xã hội (SocialAPI, Telegram) qua proxy bạn chỉ định. Chưa có proxy hoặc proxy hỏng thì phần này dừng, không đi thẳng. Trang Kết nối cho biết trạng thái hiện tại.

| Biến                   | Mặc định | Ý nghĩa                                                                                             |
| ---------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `SOCIAL_PROXY_URL`     | trống    | `http://`, `https://` hoặc `socks5://`, có thể kèm `tên:mật khẩu@` (ký tự đặc biệt viết dạng `%25`) |
| `SOCIAL_PROXY_ENABLED` | `true`   | `false` để tắt và nối thẳng                                                                         |

**Nâng cấp từ bản cũ:** đặt một trong hai biến trước khi nâng cấp, nếu không việc đồng bộ, đăng bài và gửi tin sẽ dừng.

**Dùng WireGuard:** đặt `WIREGUARD_ENDPOINT_IP`, `WIREGUARD_PUBLIC_KEY`, `WIREGUARD_PRIVATE_KEY`, `WIREGUARD_ADDRESSES` và dòng dưới trong tệp `.env` cạnh `docker-compose.yml`. Không cần đặt `SOCIAL_PROXY_URL`. Nếu đang có `SOCIAL_PROXY_ENABLED=false` thì xoá đi, rồi mở trang Kết nối kiểm lại trạng thái proxy.

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.vpn.yml
```

Nhờ dòng này, mọi lệnh `docker compose` đều kèm VPN. Thiếu nó, lần `docker compose up -d` kế tiếp sẽ dựng lại app không có proxy và mạng xã hội bị chặn.

VPN loại khác dùng được nếu nó có cổng HTTP hoặc SOCKS5. AI, GitHub và Hermes không đi qua proxy này.

## Đóng góp và liên hệ

Xem `CONTRIBUTING.md`. Báo lỗ hổng theo `SECURITY.md`. Luật làm việc cho AI agent: `AGENTS.md`.

## License

MIT — xem `LICENSE`.
