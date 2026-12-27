---
version: 9
updated: 2026-12-27
owner: chủ dự án
---

# THREAT-MODEL — X-Workspace · phiên bản 9 · 2026-12-27

> Chủ: chủ dự án · Duyệt: chưa có người duyệt riêng (phiên chính tự soạn theo ADR-0008 của khung; cần người chịu trách nhiệm bảo mật xem lại trước khi chạy thật) · Phạm vi: web app, CSDL, hàng đợi nền, kho bằng chứng, cổng AI, sổ hành động gửi tin, tích hợp nhà cung cấp mạng xã hội và GitHub · Ngoài phạm vi: hạ tầng host/reverse proxy của người triển khai, bảo mật phía nhà cung cấp (SocialAPI, GitHub, nhà cung cấp mô hình).

## 1. Tài sản

| ID   | Tài sản                                          | Phân loại | Ảnh hưởng nếu lộ / sửa / mất                                                   |
| ---- | ------------------------------------------------ | --------- | ------------------------------------------------------------------------------ |
| A-01 | Khoá API nhà cung cấp (`provider_connections`)   | bí mật    | Kẻ khác đăng bài, đọc tin nhắn khách hàng bằng danh nghĩa trang của người dùng |
| A-02 | Mật khẩu và phiên đăng nhập                      | bí mật    | Chiếm tài khoản, truy cập mọi workspace của nạn nhân                           |
| A-03 | Hộp thư (tin nhắn, bình luận của khách hàng)     | nhạy cảm  | Lộ dữ liệu cá nhân của bên thứ ba, rủi ro pháp lý                              |
| A-04 | Bài đăng và lịch đăng                            | toàn vẹn  | Đăng sai nội dung lên trang thật, mất uy tín                                   |
| A-05 | `APP_SECRET_KEY`, `BETTER_AUTH_SECRET`           | bí mật    | Giải mã mọi khoá API đã lưu, giả mạo phiên                                     |
| A-06 | Quyền thành viên workspace (`members`)           | toàn vẹn  | Leo quyền, xem/sửa dữ liệu workspace khác                                      |
| A-07 | Kho bằng chứng (bản gốc theo hash, `evidence_*`) | nhạy cảm  | Lộ nội dung issue/PR/tin của dự án; sửa bản gốc làm sai dòng thời gian         |
| A-08 | Sổ hành động gửi tin (`action_ledger`, `drafts`) | toàn vẹn  | Gửi trùng/trái phép tới khách hàng, mất dấu vết người nhận                     |
| A-09 | Nhật ký công bố AI (`ai_disclosures`)            | toàn vẹn  | Không chứng minh được dữ liệu nào đã rời máy                                   |

## 2. Thành phần, ranh giới tin cậy, luồng dữ liệu

```mermaid
flowchart LR
  subgraph TB1["Ngoài tin cậy: Internet"]
    B["Trình duyệt"]
    C["Companion cục bộ"]
    D["Dock Windows"]
    C -->|trạng thái và số tổng| D
    D -->|lệnh theo phiên| C
    C -->|qua phiên Chrome| B
    NCC["SocialAPI (nhà cung cấp kênh)"]
    GH["GitHub"]
    LLM["Mô hình AI (AI_BASE_URL)"]
  end
  subgraph APP["Tin cậy một phần: đơn vị triển khai (ADR-0007)"]
    P["proxy.ts: CSRF, CSP nonce, Cache-Control"]
    W["Next.js app: Server Action, route API"]
    Q["Worker pg-boss (cùng tiến trình)"]
    AIG["Cổng AI: tắt mặc định, nhật ký trước khi gửi"]
    L["Sổ hành động gửi tin: hai khoá, idempotency"]
  end
  subgraph TB2["Tin cậy: mạng nội bộ compose"]
    DB[("PostgreSQL 16")]
    BL[("Volume blobdata: bản gốc theo hash")]
  end
  B -- "1 HTTPS, cookie phiên" --> P --> W
  W -- "2 SQL tham số" --> DB
  Q -- "2" --> DB
  W -- "3 HTTPS, khoá API" --> NCC
  Q -- "4 đồng bộ, đăng hẹn giờ" --> NCC
  NCC -- "5 webhook HMAC" --> P
  W -- "6 HTTPS, token chỉ đọc" --> GH
  W -- "8 ghi/đọc theo hash" --> BL
  W -- "7 trích đoạn nội dung ngoài" --> AIG -- "HTTPS" --> LLM
  W --> L --> Q
```

Ranh giới tin cậy: **TB1** = Internet ↔ app (client↔server, bên thứ ba↔server) · **TB2** = app ↔ CSDL/kho tệp · **TB3** = app ↔ nhà cung cấp/GitHub · **TB4** = nội dung ngoài ↔ mô hình (cổng AI: luồng 7). Ranh giới **agent↔tool** của hỏi đáp vẫn chỉ nhận/trả chữ (ADR-0005); F-008 thêm runtime Hermes có tool nên không được áp giả định này cho toàn sản phẩm. Chính sách công cụ bên Hermes chưa được X-Workspace kiểm từng hành động.

Luồng F-008 bổ sung, tắt mặc định theo D-074:

```mermaid
flowchart TD
  TG["Telegram: sender và nội dung ngoài"] -->|"Secret header, body có hạn"| IN["Ingress và owner binding"]
  UI["Owner đã đăng nhập"] -->|"Nonce và consent"| IN
  IN --> DBT["Task, receipt, event trong Postgres"]
  DBT --> WORK["Worker kiểm quyền và consent"]
  WORK -->|"Bearer, session và key riêng"| H["Hermes: ranh giới runtime có tool"]
  H -->|"Trạng thái được báo"| DBT
  DBT --> OUT["Notification có claim và receipt"]
  OUT -->|"Đúng DM đã ghép"| TG
```

`HERMES_BASE_URL` và `HERMES_API_KEY` trỏ một deployment/profile chuyên dụng cho `HERMES_WORKSPACE_ID`; `TELEGRAM_BOT_TOKEN`/`TELEGRAM_WEBHOOK_SECRET` nằm ở server. Hostname loopback không chứng minh provider model là local. Consent agent theo owner, AI cloud consent và che PII chỉ áp nội dung lệnh X-Workspace chuyển đi; không chứng nhận toàn bộ tool/model egress của Hermes đã qua gateway. X-Workspace không đưa inbox/evidence/credential vào runtime tự động. Bản sao memory/transcript ở Hermes và tin ở Telegram có vòng đời ngoài DB của ứng dụng.

Các hàng TM-19/20/27 và bảng hành vi phía dưới mô tả Q&A hiện hữu; với Hermes phải áp thêm các rủi ro F-008 sau và nghiệm thu deployment trước rollout. Kết quả fixture không thay việc kiểm tool scope, ngân sách, giám sát và dừng runtime thật.

Mỗi tích hợp bên ngoài trong cấu hình môi trường nằm trên sơ đồ: `SOCIALAPI_BASE_URL` (SocialAPI), `AI_BASE_URL` (mô hình AI), `BLOB_DIR` (volume blobdata), `DATABASE_URL` (PostgreSQL), GitHub (hằng số `GITHUB_API_BASE`, token do người gọi cấp).

| Luồng | Từ → Đến                | Dữ liệu                                          | Qua ranh giới | Xác thực / mã hoá                                                                     |
| ----- | ----------------------- | ------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------- |
| 1     | Trình duyệt → app       | đăng nhập, form, Server Action                   | TB1           | TLS (do reverse proxy), cookie phiên, kiểm Origin                                     |
| 2     | app → CSDL              | mọi dữ liệu; khoá API đã mã hoá                  | TB2           | mạng nội bộ compose, mật khẩu CSDL, truy vấn tham số                                  |
| 3     | app → nhà cung cấp      | khoá API, nội dung bài/tin gửi, truy vấn hộp thư | TB3           | chỉ https, khoá giải mã tại lúc dùng, timeout, không tự gửi lại khi chưa chắc         |
| 4     | worker → CSDL/NCC       | bài đến hạn, đồng bộ hộp thư, gửi tin            | TB2, TB3      | cùng cơ chế luồng 2 và 3                                                              |
| 5     | nhà cung cấp → app      | webhook tin đến                                  | TB1           | HMAC-SHA256 trên thân thô + timestamp, secret theo kết nối                            |
| 6     | app → GitHub            | issue/PR/review (đọc)                            | TB3           | token người gọi cấp mỗi lần (không lưu), chỉ theo trang cùng origin                   |
| 7     | app → cổng AI → mô hình | trích đoạn tin/bằng chứng                        | TB4           | tắt mặc định; đám mây chỉ khi owner bật; nhật ký ghi TRƯỚC khi gửi; trần 200.000 byte |
| 8     | app → volume blob       | bản gốc bằng chứng theo sha256                   | TB2           | khoá là hash đã kiểm định dạng, không đường phục vụ trực tiếp; kiểm hash khi đọc      |
| 9 | Dock ↔ Companion → Chrome | trạng thái, lệnh điều khiển, tổng theo quyền | TB1 | ống cha/con riêng, mã phiên và số thứ tự. Chrome đọc cùng nguồn, không phát cookie cho Dock |

## 3. Kẻ tấn công giả định

| Ai                          | Năng lực                                    | Mục tiêu                                                       |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| Người lạ trên Internet      | gửi request tuỳ ý, tự động, dò mật khẩu     | chiếm tài khoản, lấy dữ liệu, làm sập dịch vụ                  |
| Thành viên workspace khác   | tài khoản hợp lệ, biết/đoán ID tài nguyên   | xem/sửa dữ liệu của workspace không thuộc về mình              |
| Thành viên cấp thấp         | tài khoản `member` trong cùng workspace     | làm việc của admin (xoá kết nối, xem khoá)                     |
| Trang web độc hại           | lừa người dùng đang đăng nhập bấm/gửi form  | thực hiện hành động thay nạn nhân (CSRF, XSS)                  |
| Nhà cung cấp/nội dung ngoài | trả dữ liệu sai hình, nội dung chứa mã/lệnh | tiêm script, tiêm lệnh vào mô hình, làm app lỗi, lộ lỗi nội bộ |

## 4. Mối đe doạ theo luồng (STRIDE)

Mức = khả năng × tác động (Cao/TB/Thấp). Quyết định: mitigate / eliminate / transfer / accept. Mọi hàng **Cao** trỏ biện pháp cụ thể (test, cấu hình hoặc ID checklist); không hàng Cao nào ở quyết định accept.

| ID    | Luồng | STRIDE                   | Mối đe doạ cụ thể                                                                                                                     | Mức | Quyết định | Biện pháp                                                                                                                                                                                                                                                                      | Bằng chứng                                                                                                                                 | Trạng thái |
| ----- | ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| TM-01 | 1     | S Spoofing               | đánh cắp/đoán phiên                                                                                                                   | Cao | mitigate   | cookie HttpOnly + SameSite=Lax, `__Host-` + Secure trên https, token ≥ 128 bit, logout xoá phiên (BE-AUTH-004, FE-SEC-005)                                                                                                                                                     | `tests/auth-integration/auth.test.ts`, `tests/security/web-security.test.ts`                                                               | đã giảm    |
| TM-02 | 1     | S Spoofing               | dò mật khẩu hàng loạt                                                                                                                 | Cao | mitigate   | Argon2id, giới hạn theo IP và khoá theo tài khoản (trần 15 phút), phản hồi đồng nhất                                                                                                                                                                                           | `tests/auth/password.test.ts`, `tests/auth/throttle.test.ts`, `tests/auth-integration/auth.test.ts`                                        | đã giảm    |
| TM-03 | 1     | S Spoofing               | lộ tài khoản nào đã đăng ký                                                                                                           | TB  | mitigate   | đăng ký trùng email trả cùng phản hồi, đăng nhập sai báo chung, khoá không phân biệt email                                                                                                                                                                                     | `tests/auth-integration/auth.test.ts`                                                                                                      | đã giảm    |
| TM-04 | 1     | T Tampering              | CSRF: trang ngoài POST bằng cookie nạn nhân                                                                                           | Cao | mitigate   | từ chối cross-site theo `Sec-Fetch-Site`/`Origin` ở proxy cho mọi request đổi trạng thái, SameSite=Lax, không GET đổi trạng thái (FE-FORM-010)                                                                                                                                 | `tests/security/csrf.test.ts`, `e2e/security-headers.spec.ts`                                                                              | đã giảm    |
| TM-05 | 1     | T Tampering              | XSS đánh cắp phiên/đổi hành động                                                                                                      | Cao | mitigate   | CSP nonce + strict-dynamic không `unsafe-inline`, `base-uri 'none'`, escape mặc định của React, không DOM sink, URL ngoài qua `safeUrl()` (FE-SEC-001/002/003)                                                                                                                 | `tests/security/headers.test.ts`, `tests/security/web-security.test.ts`, `tests/security/safe-url.test.ts`, `e2e/security-headers.spec.ts` | đã giảm    |
| TM-06 | 1     | T Tampering              | payload sai hình vượt validate phía client                                                                                            | Cao | mitigate   | kiểm ở server bằng hàm kiểm có kiểu (`ValidationError`; Zod cho cấu hình), từ chối giá trị lạ, chuẩn hoá NFC (BE-API-003)                                                                                                                                                      | `tests/posts/service.test.ts`, `tests/accounts/service.test.ts`, `tests/security/web-security.test.ts`                                     | đã giảm    |
| TM-07 | 2     | I Information disclosure | IDOR: dùng ID của workspace khác                                                                                                      | Cao | mitigate   | mọi truy vấn kèm điều kiện workspace; sai workspace → NotFound, người ngoài → Forbidden                                                                                                                                                                                        | `tests/auth/idor.test.ts`                                                                                                                  | đã giảm    |
| TM-08 | 2     | E Elevation of privilege | thành viên cấp thấp làm việc của admin                                                                                                | Cao | mitigate   | ma trận quyền kiểm ở server cho từng hành động; mọi Server Action qua `requireWorkspace`/`requireUser` (PRF-WEB-004)                                                                                                                                                           | `tests/auth/permissions.test.ts`, `tests/security/web-security.test.ts`                                                                    | đã giảm    |
| TM-09 | 2     | I Information disclosure | lộ khoá API qua DB/log/phản hồi                                                                                                       | Cao | mitigate   | AES-256-GCM, khoá chỉ giải mã lúc gọi nhà cung cấp, không trả về UI, logger che bí mật (kể cả query string URL) (SEC-SECRET-007)                                                                                                                                               | `tests/security/secret-box.test.ts`, `tests/connections/service.test.ts`, `tests/log/logger.test.ts`                                       | đã giảm    |
| TM-10 | 2     | T Tampering              | SQL injection                                                                                                                         | Cao | mitigate   | truy vấn tham số qua Drizzle; test cấm `sql.raw` ngoài schema, cấm nối chuỗi vào câu SQL và chạy lệnh hệ thống (SEC-WEB-001)                                                                                                                                                   | `tests/security/web-security.test.ts`, `tests/config/web-hygiene.test.ts` (quét SAST CodeQL ở CI)                                          | đã giảm    |
| TM-11 | 3     | I Information disclosure | khoá API gửi qua kênh không mã hoá                                                                                                    | Cao | mitigate   | `SOCIALAPI_BASE_URL` chỉ nhận https, không có cờ tắt xác minh TLS                                                                                                                                                                                                              | `tests/config/deploy.test.ts`                                                                                                              | đã giảm    |
| TM-12 | 3, 4  | T Tampering              | phản hồi nhà cung cấp sai hình/độc hại                                                                                                | TB  | mitigate   | parse và kiểm schema từng phản hồi, lỗi nhà cung cấp quy về mã chung không lộ chi tiết                                                                                                                                                                                         | `tests/providers/`, `tests/http/errors.test.ts`                                                                                            | đã giảm    |
| TM-13 | 4     | T Tampering              | đăng trùng bài khi retry/worker chạy song song                                                                                        | Cao | mitigate   | khoá idempotency, nhận bài bằng `SKIP LOCKED`, bài kẹt/mất kết nối giữa chừng/quá hạn xác nhận → `send_unknown` (không tự đăng lại); `publishing` của nhà cung cấp chỉ là `submitted`, xác nhận lại bằng `GET /posts/{id}`                                                     | `tests/posts/service.test.ts`, `tests/jobs/runner.test.ts`                                                                                 | đã giảm    |
| TM-14 | 1     | D Denial of service      | spam đăng nhập/endpoint, truy vấn nặng                                                                                                | TB  | mitigate   | giới hạn tần suất theo IP, timeout DB và nhà cung cấp, trần số dòng, phân trang keyset                                                                                                                                                                                         | `tests/auth-integration/auth.test.ts`, `tests/db/client.test.ts`, `tests/http/resilience.test.ts`                                          | một phần   |
| TM-15 | 1     | R Repudiation            | không biết ai đăng/xử lý tin                                                                                                          | TB  | mitigate   | ghi `created_by` cho bài, `handled_by` cho tin                                                                                                                                                                                                                                 | `tests/posts/service.test.ts`, `tests/inbox/service.test.ts`                                                                               | một phần   |
| TM-16 | 1, 2  | D Denial of service      | khoá tài khoản cố ý (kẻ khác dò sai mật khẩu để khoá nạn nhân)                                                                        | TB  | accept     | trần khoá 15 phút, tự đặt lại sau 24 giờ; vẫn còn giới hạn theo IP                                                                                                                                                                                                             | `tests/auth/throttle.test.ts`                                                                                                              | chấp nhận  |
| TM-17 | —     | I Information disclosure | bí mật nằm trong repo/image                                                                                                           | Cao | mitigate   | `.dockerignore` loại `.env`/khoá, không giá trị mặc định, gitleaks toàn lịch sử ở CI (BASE-SEC-002), che bí mật trong log                                                                                                                                                      | `tests/config/deploy.test.ts`, `tests/config/secrets.test.ts`, `.github/workflows/secret-scan.yml`                                         | một phần   |
| TM-18 | 5     | S Spoofing               | giả mạo webhook để chèn tin giả vào hộp thư, hoặc phát lại bản cũ                                                                     | Cao | mitigate   | HMAC-SHA256 V2 trên `<timestamp>.<thân thô>`, so sánh thời gian hằng, timestamp ±5 phút, secret mã hoá theo kết nối, mọi lý do từ chối cùng 401, chèn lũy đẳng theo (tài khoản, loại, id), trần thân 256 KB                                                                    | `tests/providers/socialapi-webhook.test.ts`, `tests/inbox/webhook.test.ts`, `e2e/webhook.spec.ts`                                          | một phần   |
| TM-19 | 7     | I Information disclosure | nội dung tin của khách bị gửi ra mô hình đám mây ngoài ý chủ                                                                          | Cao | mitigate   | AI tắt khi `AI_BASE_URL` trống; điểm cuối đám mây chỉ chạy khi owner bật `ai_cloud_enabled`; `ai_disclosures` ghi TRƯỚC khi gửi (không ghi được thì không gửi); trần 200.000 byte (ADR-0005)                                                                                   | `tests/ai/gateway.test.ts`, `tests/ai/model.test.ts`                                                                                       | đã giảm    |
| TM-20 | 7     | T Tampering              | prompt injection từ nội dung hộp thư/bằng chứng khiến mô hình “ra lệnh”                                                               | Cao | mitigate   | mô hình không có công cụ ghi (chỉ nhận/trả chữ); hành động ghi qua chính sách bằng mã và nháp do người duyệt; đầu ra hiển thị là văn bản thuần                                                                                                                                 | `tests/ai/answer.test.ts`, `tests/ai/labels.test.ts`, `tests/actions/policy.test.ts`                                                       | đã giảm    |
| TM-21 | 8     | T Tampering              | bản gốc bằng chứng bị sửa/hỏng trong kho                                                                                              | TB  | mitigate   | khoá là sha256 nội dung, kiểm hash khi đọc (`IntegrityError`), không trả nội dung sai                                                                                                                                                                                          | `tests/evidence/service.test.ts`                                                                                                           | đã giảm    |
| TM-22 | 8     | I Information disclosure | đọc bằng chứng của workspace khác hoặc qua đường tệp trực tiếp                                                                        | Cao | mitigate   | quyền theo dòng DB của workspace; blob nằm ngoài webroot, không route phục vụ trực tiếp; khoá đã kiểm định dạng chặn `..` (BE-FILE-003/004)                                                                                                                                    | `tests/evidence/service.test.ts`, `tests/security/web-security.test.ts`                                                                    | đã giảm    |
| TM-23 | 3     | T Tampering              | gửi tin trùng hoặc trái phép tới khách hàng                                                                                           | Cao | mitigate   | sổ hành động (ADR-0006): hai khoá `OUTBOUND_LIVE` + workspace, idempotency, chính sách thuần kiểm lại lúc gửi, kết quả không chắc → `send_unknown` không tự gửi lại, đối soát chỉ đọc                                                                                          | `tests/actions/ledger.test.ts`, `tests/actions/policy.test.ts`, `tests/actions/unknown.test.ts`                                            | đã giảm    |
| TM-24 | 6     | I Information disclosure | lộ token GitHub hoặc gửi token sang máy chủ khác                                                                                      | TB  | mitigate   | token do người gọi cấp mỗi lần, không lưu DB; chỉ theo trang `Link` cùng origin; log che bí mật                                                                                                                                                                                | `tests/connectors/github.test.ts`                                                                                                          | đã giảm    |
| TM-25 | 4     | D Denial of service      | job lỗi vĩnh viễn gây mất việc im lặng hoặc retry vô hạn                                                                              | TB  | mitigate   | retry hữu hạn có backoff, lỗi vĩnh viễn vào hàng chết `.dlq`, payload job tối thiểu có schema (cảnh báo DLQ chưa có)                                                                                                                                                           | `tests/jobs/runner.test.ts`, `tests/jobs/policy.test.ts`                                                                                   | một phần   |
| TM-26 | 1, 2  | I Information disclosure | trang theo người dùng bị cache dùng chung rồi trả cho người khác                                                                      | Cao | mitigate   | mọi route giao diện render động (ADR-0008), `Cache-Control: private, no-store` ở proxy, cấm `use cache`/`unstable_cache`/ISR/cacheComponents bằng test; bảng route ở `docs/ROUTES.md`                                                                                          | `tests/config/render-perf.test.ts`, `e2e/auth-flow.spec.ts`, `e2e/security-headers.spec.ts`                                                | đã giảm    |
| TM-27 | 7     | S Spoofing               | người dùng tưởng đang nói chuyện với người, hoặc AI bị dùng cho hành vi bị cấm                                                        | TB  | mitigate   | thông báo AI bằng chữ trước khi hỏi, nhãn "Do AI tạo" và `generatedBy: "ai"` trên mỗi câu trả lời; guard tất định từ chối yêu cầu thao túng/chấm điểm xã hội/nhận diện cảm xúc/deepfake/giả làm người/che giám sát; mô hình không có công cụ (xem mục hành vi bị cấm bên dưới) | `tests/ai/transparency.test.ts`, `tests/ai/agent-boundary.test.ts`, `e2e/search.spec.ts`                                                   | đã giảm    |
| TM-28 | 4, 8  | I Information disclosure | dữ liệu cá nhân còn lại sau khi người dùng xoá tài khoản hoặc rút đồng ý (tệp nội dung mồ côi, bản ghi đồng ý cũ, dữ liệu vẫn gửi AI) | Cao | mitigate   | xoá tài khoản tự phục vụ đòi nhập lại mật khẩu, xoá workspace chỉ có mình cùng tệp nội dung không còn nơi dùng; bản ghi đồng ý chỉ ghi thêm và cổng AI đòi bản ghi đang hiệu lực nên rút là dừng ngay                                                                          | `tests/retention/rights.test.ts`, `e2e/rights.spec.ts`                                                                                     | đã giảm    |
| TM-29 | F-008 | S Spoofing | người gửi chat tự nhận owner hoặc update bị replay | Cao | mitigate | secret trước body; DM sender/chat; nonce một lần; confirm ở UI; dedupe transaction và kiểm owner hiện hành | `tests/tasks/telegram.test.ts`, `tests/tasks/service.test.ts`, `tests/tasks/flow.test.ts` | đã giảm |
| TM-30 | F-008 | T Tampering | timeout/crash làm chạy task lại hoặc báo dừng giả | Cao | mitigate | một admission; unknown không replay; stop retry cùng run; late receipt; giữ mapping và chặn xoá tài khoản còn việc | `tests/tasks/service.test.ts`, `tests/tasks/account-lifecycle.test.ts` | đã giảm |
| TM-31 | F-008 | E Elevation of privilege | Hermes tool hoặc memory vượt phạm vi task hay vượt consent gateway | Cao | mitigate | tắt mặc định; một workspace/runtime chuyên dụng; owner consent có giới hạn rõ; chưa có tool broker per task hoặc kiểm toàn bộ model egress | `docs/specs/F-008-hermes-telegram-tasks.md`, `docs/runbooks/hermes-telegram.md`; các mục blueprint agent mở lại | một phần |
| TM-32 | F-008 | I Information disclosure | prompt/output/token vào log hoặc kết quả gửi sai người | Cao | mitigate | lỗi persistence được thay bằng mã an toàn; output text trong UI owner; notification chỉ ID/status/link; receipt đúng chat; config secret được che | `tests/tasks/service.test.ts`, `tests/tasks/telegram.test.ts`, `tests/tasks/hermes.test.ts`, `tests/config/env.test.ts` | đã giảm |
| TM-34 | F-010 | T Tampering, I Information disclosure | Companion bấm nhầm nút gửi, bị nội dung khách dẫn ra ngoài workspace, hoặc hồ sơ Chrome trên máy lộ phiên đăng nhập | Cao | mitigate | danh sách nút cho phép và chốt trong trang huỷ cú bấm lệch; khoá địa chỉ; agent không có hàm gõ phím và không theo chỉ dẫn trong nội dung; người chạm là dừng; hồ sơ riêng quyền 0700, không lưu mật khẩu, log không có nội dung khách; tệp tuỳ chọn quyền 0600 bỏ mật khẩu proxy và tham số địa chỉ; kênh cục bộ chỉ nhận lệnh gọi cửa sổ lên; máy chủ vẫn kiểm quyền | `tests/companion/companion.test.ts`, `e2e/companion.spec.ts` | đã giảm |
| TM-36 | F-012 | T Tampering, I Information disclosure | Lệnh tới muộn chọn sai cửa sổ, tiến trình con nhận bí mật hoặc đếm dữ liệu ngoài workspace | Cao | mitigate | giới hạn 16 KiB, kiểm phiên và phiên bản, chờ dừng an toàn, không cho lệnh gửi. Chỉ truyền biến hệ thống cần thiết, kiểm vai cùng truy vấn tổng, từ chối vai đã đổi | `tests/companion/dock.test.ts`, `e2e/companion.spec.ts`, `src/dock/summary.ts` | một phần |
| TM-35 | F-011 | I Information disclosure, D Denial of service | Kết nối mạng xã hội lách khỏi proxy/VPN làm lộ địa chỉ mạng thật; hoặc proxy hỏng làm tin bị gửi trùng | Cao | mitigate | một đường ra duy nhất, thiếu hoặc hỏng proxy là chặn; DNS do proxy phân giải; lỗi trước khi mở đường ghi là chưa gửi, lỗi sau đó ghi chưa rõ; mật khẩu proxy bị che | `tests/security/social-fetch.test.ts`, `e2e/companion.spec.ts` | đã giảm |

| TM-33 | Công cụ phát triển | T Tampering, E Elevation of privilege | Lệnh lồng hoặc chính sách merge cũ vượt guard, đưa thay đổi tài khoản hoặc dữ liệu thật qua CI mà thiếu review | Cao | mitigate | Guard kiểm đầu vào lệnh và nhánh đích; đường dẫn và nhãn quan trọng cần review đúng head; CI kiểm hồi quy chính sách và guard. Thay đổi guard/CI phải được review độc lập trước khi merge | `.xtemplates/tests/test_important_review.py`, `.claude/hooks/guard.py`, `docs/adr/0012-xtemplates-review-scope.md` | một phần |

### Hành vi bị cấm (CMP-AI-002)

Đối chiếu danh mục hành vi AI bị cấm với các tính năng hiện có (cập nhật 2026-11-24, phiên chính; **chưa có chữ ký người chịu trách nhiệm** — ký ở `GO-NO-GO.md` §5):

| Hành vi bị cấm                                     | Có trong sản phẩm? | Căn cứ                                                                                                      |
| -------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| Thao túng/lừa dối người dùng                       | Không              | AI chỉ trả lời có trích dẫn nguồn cho người hỏi; không gửi tin cho khách (gửi tin do người duyệt, ADR-0006) |
| Khai thác trẻ em, người cao tuổi, người khuyết tật | Không              | chủ đề trẻ em chuyển người (`guard.ts`); không nhắm nhóm đối tượng nào                                      |
| Chấm điểm xã hội                                   | Không              | không có điểm/xếp hạng người dùng hay khách (`tests/ai/agent-boundary.test.ts`)                             |
| Nhận diện cảm xúc nơi làm việc/trường học          | Không              | không xử lý ảnh/âm thanh/sinh trắc; yêu cầu loại này bị guard từ chối                                       |
| Deepfake gây hại                                   | Không              | chỉ sinh văn bản; yêu cầu bị guard từ chối                                                                  |
| Che giấu giám sát của con người                    | Không              | mọi lời gọi AI có nhật ký công bố (`ai_disclosures`), hành động ghi do người duyệt                          |

## 4b. OWASP Top 10:2025 → biện pháp

Tên hạng mục theo bản OWASP Top 10:2025 (chưa đối chiếu lại nguồn sống trong phiên này — xác minh trước phát hành).

| Hạng mục | Tên                                    | Biện pháp trong dự án hoặc “không áp dụng + lý do”                                                                               | Mối đe doạ                                                  |
| -------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| A01:2025 | Broken Access Control                  | quyền kiểm ở server theo workspace/vai trò, IDOR → NotFound, CSRF ở proxy, route công khai liệt kê ở `docs/ARCHITECTURE.md`      | TM-04, TM-07, TM-08, TM-22                                  |
| A02:2025 | Security Misconfiguration              | cấu hình đọc và kiểm lúc khởi động, không giá trị mặc định, CSP/HSTS/nosniff, không cổng CSDL ra ngoài, không tài khoản mặc định | TM-17                                                       |
| A03:2025 | Software Supply Chain Failures         | `npm ci` + lockfile, SBOM CycloneDX, action ghim SHA, image ghim digest, Dependabot, chính sách giấy phép, dep-audit             | (không có mục STRIDE riêng; xem `docs/ops/supply-chain.md`) |
| A04:2025 | Cryptographic Failures                 | AES-256-GCM cho khoá API, Argon2id cho mật khẩu, TLS bắt buộc tới nhà cung cấp, HMAC cho webhook                                 | TM-09, TM-11, TM-18                                         |
| A05:2025 | Injection                              | truy vấn tham số, không `sql.raw` ngoài schema, không lệnh hệ thống, không DOM sink, escape mặc định                             | TM-05, TM-10                                                |
| A06:2025 | Insecure Design                        | mô hình đe doạ này, ADR-0005/0006 (cổng AI, sổ gửi tin), khoá kép cho gửi thật, không tự gửi lại khi chưa chắc                   | TM-13, TM-19, TM-20, TM-23                                  |
| A07:2025 | Authentication Failures                | Argon2id, khoá luỹ tiến theo tài khoản, giới hạn IP, phản hồi đồng nhất, cookie `__Host-`                                        | TM-01, TM-02, TM-03, TM-16                                  |
| A08:2025 | Software or Data Integrity Failures    | webhook ký HMAC, kiểm hash bản gốc, migration có đường lùi, CI ghim SHA                                                          | TM-18, TM-21                                                |
| A09:2025 | Security Logging and Alerting Failures | log JSON che bí mật, ghi người thao tác; **chưa có cảnh báo tự động** (RUNBOOK §2) — việc mở mục 6                               | TM-15                                                       |
| A10:2025 | Mishandling of Exceptional Conditions  | lỗi nhà cung cấp quy về mã chung, timeout mọi client, retry hữu hạn, `send_unknown` thay vì đoán, tắt êm                         | TM-12, TM-13, TM-25                                         |

### Ngữ cảnh gửi tin theo ADR-0013

Tin khách commit muộn hoặc thay đổi ánh xạ người nhận có thể làm nội dung đã duyệt không còn phù hợp. Phiên bản tin đến được tăng trong giao dịch ghi tin. Dấu đích và phiên bản được đối chiếu lúc yêu cầu và tại lần đọc cuối trước khi gửi. Action cũ thiếu dấu phải duyệt lại. Các test `tests/actions/dispatch-stale.test.ts` và `tests/actions/request-send.integration.test.ts` kiểm trường hợp này trên dữ liệu thử.

Điểm kiểm không đồng bộ nguyên tử với nhà cung cấp. Thay đổi sau lần đọc cuối vẫn có thể xảy ra khi yêu cầu đang đi. Dọn tin hết hạn khóa hội thoại trước tin để tránh deadlock với xóa hội thoại. Thứ tự khóa theo từng câu lệnh chưa loại trừ mọi deadlock giữa nhiều câu lệnh trong hai giao dịch. Cần giữ outbound tắt khi rollback sang mã cũ và đối soát trạng thái không rõ. ADR-0014 bổ sung dấu tình trạng đồng bộ, tên hiển thị và phạm vi lịch sử tại lần đọc cuối. Thiếu dấu hoặc sai lệch thì yêu cầu duyệt lại. Nhận biết nhân viên tiếp quản còn thuộc kế hoạch RM-02.

### TM-23 — Phản hồi muộn và thử lại khi bị giới hạn gửi

Nếu lần gửi đầu đã có tác động, một POST tiếp theo có thể gửi trùng. Theo [ADR-0015](adr/0015-outbound-rate-limit.md), worker chỉ thử lại POST khi có mã 429 xác nhận chưa gửi, thời gian chờ hợp lệ và còn lượt thử. Sau khi thu hồi tác vụ kẹt, chỉ một phản hồi từ chối chắc chắn của chính lượt gửi mới có thể giải phóng nháp. Mã thiếu, sai kiểu hoặc chưa rõ tác động giữ hành động ở `send_unknown`. Một phản hồi muộn không được thay đổi quyết định cuối cùng.

Kiểm bằng `tests/actions/ledger-stuck.test.ts` và `tests/providers/socialapi/post-retry.test.ts`. Vẫn cần kiểm việc gửi nháp khác trong cùng hội thoại và phân biệt tin thủ công trùng nội dung trước khi bật gửi thật.

## 5. Giả định và chấp nhận rủi ro

- Reverse proxy do người triển khai đặt và chịu trách nhiệm TLS, ghi đè header IP client — kiểm: README mục triển khai, `CLIENT_IP_HEADER`.
- CSDL chỉ nối được từ mạng nội bộ compose — kiểm: `tests/config/deploy.test.ts`.
- Chấp nhận TM-16: kẻ tấn công có thể khoá một email tối đa 15 phút mỗi đợt; đánh đổi để dò mật khẩu bị hạn chế mạnh — người chấp nhận: phiên chính (D-007 liên quan) — xem lại khi có xác thực nhiều lớp (MFA). **Chấp nhận rủi ro chính thức (SEC-TM-007) là việc của chủ dự án**, chưa ký.

## 6. Hành động còn mở

- **TM-36 / ADR-0018.** Kiểm chứng tiếp quản, mất phiên, crash và thay đổi quyền trên Windows 11 và staging. Ký và xác minh EXE trước phân phối. Người có quyền thay tệp cục bộ có thể thay tiến trình con. Không dùng profile dùng chung hoặc máy không tin cậy.

- **TM-33 / ADR-0012:** hoàn thành cổng đầy đủ, review độc lập và kiểm CI trên head trước khi merge thay đổi guard/chính sách.

- **TM-31 / F-008:** nghiệm thu runtime chuyên dụng, tool broker/grant theo task, model egress/budget, approval và retention bên Hermes trước rollout quyền thực thi rộng. Bản nền chưa giải quyết các mục này; không tick blueprint theo lời runtime.


| Mối đe doạ | Việc                                                                                                                                                                                                                                                                                                                                       | Task/PR                 | Hạn                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ---------------------- |
| TM-14      | bộ đếm giới hạn tần suất đang ở bộ nhớ tiến trình (DEBT trong `auth.ts`), chuyển sang CSDL khi chạy nhiều bản sao                                                                                                                                                                                                                          | BE-REL-006 (loop defer) | trước khi nhân bản     |
| TM-15      | chưa có nhật ký kiểm toán chung cho mọi hành động (xoá kết nối, đổi vai trò)                                                                                                                                                                                                                                                               | chưa có                 | đợt 2                  |
| TM-17      | gitleaks toàn lịch sử chỉ chạy ở CI (`secret-scan.yml`), chưa chạy được trong phiên cục bộ                                                                                                                                                                                                                                                 | CI                      | mỗi PR                 |
| TM-18      | `data.account_id` của SocialAPI được giả định trùng `social_accounts.external_id`; chưa thử với dịch vụ thật (tài liệu chỉ nói "ID của tài khoản đã kết nối")                                                                                                                                                                              | chưa có                 | trước phát hành        |
| TM-18      | màn hình Kết nối chưa có ô nhập secret webhook (hiện chỉ đặt qua dịch vụ); chưa nhận 2 secret khi xoay                                                                                                                                                                                                                                     | T-034, BE-INT-002       | đợt 2                  |
| TM-25      | cảnh báo khi hàng chết có việc và quy trình đưa lại hàng đợi (redrive)                                                                                                                                                                                                                                                                     | BE-JOB-004 (loop defer) | đợt 2                  |
| A09        | hệ thống cảnh báo tự động (log/metric) chưa có                                                                                                                                                                                                                                                                                             | chưa có                 | đợt 2                  |
| ADR-0009   | bật/tắt module (đề xuất, chưa có mã): khi làm MOD-00 thêm vào §4 các mối đe doạ — leo quyền bật module nhạy cảm (E: `modules.manageSensitive` chỉ owner, kiểm ở server), module tắt vẫn lộ dữ liệu qua route/job/tìm kiếm/AI (I: `requireFeature` + lọc trước khi trả), đổi cờ không dấu vết (R: `audit_events`) — kèm test làm bằng chứng | MOD-00                  | trước khi merge MOD-00 |

## Lịch sử

| Phiên bản | Ngày       | Thay đổi                                                                                                         | Lý do                                       |
| --------- | ---------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1         | 2026-11-22 | bản đầu tiên                                                                                                     | MUST BASE-SEC-011, sau đợt 1 xong           |
| 2         | 2026-11-23 | DFD Mermaid có ranh giới tin cậy, cột Quyết định, thêm kho bằng chứng/cổng AI/sổ gửi tin/GitHub, bảng OWASP 2025 | T-562 (SEC-TM-001/003/005/006, STD-SEC-003) |
| 3         | 2026-11-24 | thêm TM-26 (cache dùng chung làm lộ dữ liệu người dùng)                                                          | T-526, ADR-0008 (SEC-TM-001)                |
| 4         | 2026-12-03 | rà theo ADR-0009 (đề xuất): chưa có mã nên chưa thêm dòng §4; ghi việc mở ở §6                                   | ADR-0009, D-062 (SEC-TM-001)                |
| 5 | 2026-12-10 | bổ sung TM-33 cho guard và review vùng quan trọng | ADR-0012 |
| 6 | 2026-12-16 | rà tin commit muộn, đổi đích và giới hạn checkpoint | ADR-0013, D-151, D-152 |
| 7 | 2026-12-17 | rà thử lại HTTP 429, xử lý từ chối muộn và rủi ro còn lại của TM-23 | ADR-0015, D-162, D-165 |
| 8 | 2026-12-24 | bổ sung TM-34 cho Companion chạy trên máy người dùng, TM-35 cho đường ra mạng xã hội qua proxy | ADR-0016, ADR-0017, D-178, D-180 |
| 9 | 2026-12-27 | bổ sung luồng 9 và TM-36 cho Dock, quyền đọc số tổng và giới hạn tiến trình con | ADR-0018, D-185 |
