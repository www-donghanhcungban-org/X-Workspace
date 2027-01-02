# RUNBOOK — X-Workspace · cập nhật 2026-12-29 · chủ: chủ dự án

> Mọi lệnh chạy ở thư mục gốc repo trên máy chủ chạy Docker Compose. Không ghi giá trị bí mật ở đây, chỉ ghi nơi đặt chúng. Chưa diễn tập: các mục ghi `chưa` ở bảng "Diễn tập và hạn", gồm rollback ứng dụng (image/tag cũ; phần lùi migration CSDL đã diễn tập 2026-11-24) (đánh dấu "chưa diễn tập" bên dưới) — diễn tập một lần trước khi chạy thật.

## 0. Thông tin nhanh

| Mục                     | Giá trị                                                                                                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Môi trường              | một môi trường do người triển khai tự đặt (không có staging dựng sẵn)                                                                                                                               |
| Repo / nhánh phát hành  | `www-donghanhcungban-org/X-Workspace` · `main` (xem `docs/ops/release-readiness.md`)                                                                                                                           |
| Hạ tầng                 | một máy chủ chạy `docker-compose.yml`: `app` (Next.js + worker nền) và `db` (PostgreSQL 16)                                                                                                         |
| Dashboard / log / trace | chưa có dashboard; log JSON ra stdout của container `app` (`docker compose logs app`)                                                                                                               |
| Kho bí mật              | biến môi trường của shell/CI chạy `docker compose` (`POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `APP_SECRET_KEY`, `BETTER_AUTH_URL`); khoá nhà cung cấp nằm mã hoá trong bảng `provider_connections` |
| Liên hệ trực            | chủ dự án (điền kênh liên lạc khi chạy thật); báo lỗ hổng theo `SECURITY.md`                                                                                                                        |

## Trước khi phát hành hoặc triển khai (PM-PLAN-005)

Chưa có đích phát hành hoặc triển khai được ủy quyền trong [PLAN](autopilot/PLAN.md). Chủ dự án thực hiện các bước này. Các lệnh bên dưới dùng để vận hành sau khi đủ điều kiện.

1. Đọc mục Ủy quyền production trên nhánh mặc định. Nếu giao cho tự động hóa, phải có ủy quyền do người merge, đúng hành động và đích. Quyền publish chỉ áp dụng cho kênh đã nêu. Production cần `grant: deploy` đúng môi trường.
2. Đối chiếu kết quả `release-check`, chữ ký của chủ dự án trong `GO-NO-GO.md` và digest của ứng viên với ảnh sắp triển khai. Dừng khi còn BLOCKER, thiếu chữ ký hoặc sai digest.
3. Xác nhận bản sao lưu và phiên bản có thể quay lại. Sau triển khai, lưu môi trường, digest, người thực hiện, giờ UTC và kết quả smoke test. Áp dụng ngưỡng lùi ở mục Smoke test sau deploy.

## 1. Lệnh vận hành (chép-chạy)

### TLS giữa app và PostgreSQL (DB-SEC-003)

Compose chạy dịch vụ một lần `db-certs` không có mạng. Lần đầu, OpenSSL tạo CA riêng và chứng chỉ cho DNS `db`. Khóa ký CA tạm nằm trong tmpfs và bị gỡ sau khi ký. PostgreSQL nhận hai volume dbkeys và dbtrust chỉ đọc. Phép kiểm sức khỏe chạy pg_isready và truy vấn SELECT 1 qua TLS có xác minh tên máy chủ. Nếu mật khẩu hoặc CA sai, app sẽ chờ DB. Ứng dụng, migrator và worker dùng cùng URL `sslmode=verify-full` và chỉ nhận chứng chỉ CA trong dbtrust. Không chia sẻ dbkeys cho ứng dụng. Công cụ bên ngoài cần DNS khớp chứng chỉ và bản CA tin cậy, không hạ chế độ kiểm chứng.

**Nâng cấp máy cũ.** Trước khi dừng, kiểm bản sao lưu, đường khôi phục và bảo đảm mật khẩu của vai trò social được lưu dạng SCRAM và trùng POSTGRES_PASSWORD. Nếu còn MD5, quản trị viên cần đổi sang SCRAM trước khi nâng cấp. Lên lịch bảo trì vì DB phải khởi động lại. Các lệnh qua socket cũng yêu cầu xác thực. Không đưa mật khẩu vào đối số lệnh hoặc lịch sử shell.

**Kiểm và xoay.** Kiểm hàng tháng bằng `docker compose exec -T db openssl x509 -in /keys/server/db.crt -noout -checkend 2592000`. Chứng chỉ máy chủ có hạn 365 ngày. Khi còn dưới 30 ngày, tạo cặp volume mới bằng cách đổi tên nguồn dbkeys và dbtrust đồng thời cho cả ba dịch vụ trong bản Compose riêng, khai báo hai volume mới và giữ nguyên dbdata, blobdata cùng tên project. Chạy db-certs, xác minh chứng chỉ, rồi tạo lại db và app trong cửa sổ bảo trì. Kiểm health và kết nối thật trước khi mở lưu lượng. Nếu lỗi, trả lại cặp volume cũ còn hạn và tạo lại db, app. Không xóa volume dữ liệu. Bộ tệp thiếu một phần, sai khóa hoặc hết hạn phải làm khởi tạo thất bại.

**Kiểm thử.** Chạy `bash tests/db/tls-compose.sh` trên Docker cục bộ có Node 24 và phụ thuộc dự án. Dùng project ngẫu nhiên không nạp .env, hủy riêng tài nguyên thử sau khi chạy. Thử cả chứng chỉ sai tên, thiếu CA và kết nối không mã hóa.

### Kiểm tra sức khoẻ

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

Trả `{"status":"ok"}` (HTTP 200) khi CSDL trả lời; `{"status":"degraded"}` (503) khi CSDL lỗi hoặc không trả lời trong 2 giây.

```bash
docker compose ps
```

### Deploy (lần đầu và nâng bản)

Đặt đủ bốn biến bí mật trong shell (thiếu biến nào Compose dừng và nêu tên), rồi:

```bash
git pull --ff-only
```

```bash
docker compose up -d --build
```

Dùng VPN cho mạng xã hội thì phải có `COMPOSE_FILE` như ở README, mục Proxy/VPN; nếu không, lệnh trên dựng lại app không có proxy.

Container `app` tự chạy migration (`scripts/migrate.mjs`) trước khi nghe cổng. Theo dõi:

```bash
docker compose logs -f app
```

Dấu hiệu thành công: dòng `migration xong` rồi `worker nền đã chạy`.

### Smoke test sau deploy (WF-REL-007, OPS-DEPLOY-004)

Chạy ngay sau `docker compose up -d` và sau mỗi rollback, trên URL thật. Kiểm: sống, sẵn sàng (CSDL), phiên bản khớp tag, header bảo mật, trang đăng nhập, `/api/metrics` đóng với người ngoài. Thoát khác 0 = **lùi** (mục Rollback), không báo "đã deploy xong".

```bash
node scripts/smoke.mjs https://<tên-miền-của-bạn> <X.Y.Z>
```

Phiên bản đối chiếu lấy từ `APP_VERSION` lúc dựng image (`APP_VERSION=1.0.0 docker compose up -d --build`); thiếu thì `/api/health` không nêu phiên bản và phép kiểm phiên bản đỏ khi bạn truyền `<X.Y.Z>`.

**Cửa sổ theo dõi và ngưỡng lùi** (người quyết, 15 phút sau deploy): lùi nếu smoke đỏ, `/api/health` 503 quá 2 phút, hoặc tỉ lệ 5xx của `http_server_request_duration_seconds_count` vượt 2% trong cửa sổ (SLO ở `docs/ops/SLO.md`). Chưa có pipeline deploy tự động nên việc lùi là thủ công (chưa tự lùi).

### Rollback ứng dụng (chưa diễn tập)

Bản trước = tag phát hành gần nhất trước bản đang chạy (`git tag --list 'v*' --sort=-v:refname`). Dữ liệu giữ nguyên vì migration chỉ **mở rộng** (thêm cột/bảng; `scripts/check-migrations.mjs` chặn DROP/RENAME không kèm `-- contract:`), nên bản trước chạy được trên schema mới. Trình tự:

1. Kiểm backup mới nhất hợp lệ (`docs/ops/restore-drills.md`), nếu bản cần lùi đã chạy migration chạm dữ liệu.
2. Lùi về bản trước khi có proxy/VPN (tag không có tệp `docker-compose.vpn.yml`): bỏ dòng `COMPOSE_FILE` trong `.env` trước, nếu không mọi lệnh `docker compose` đều lỗi. Bản đó **nối thẳng** tới mạng xã hội; không muốn vậy thì chặn đường ra ở tường lửa **trước khi** dựng lại. Đừng trông vào `RUN_WORKERS` và `OUTBOUND_LIVE`: tệp compose của bản cũ không truyền `RUN_WORKERS` vào container, và nút đồng bộ trên web vẫn nối thẳng.
3. Quay về tag trước rồi dựng lại:

```bash
git checkout v<phiên-bản-trước>
```

```bash
APP_VERSION=<phiên-bản-trước> docker compose up -d --build
```

4. Chạy smoke (mục trên) với phiên bản trước.
5. Migration đi kèm bản bị lùi: giữ nguyên (tương thích ngược); chỉ chạy `.down.sql` khi bản trước **không** chạy được trên schema mới, sau khi backup.

Phần **ứng dụng** (image/tag cũ, `docker compose up` bản trước) **chưa diễn tập** trên môi trường thật (phiên phát triển không có Docker; chờ đích deploy T-541). Diễn tập trước lần chạy thật đầu tiên và sau mỗi thay đổi cách deploy.

**Khi cần lùi CSDL**, đối chiếu sổ `drizzle.__drizzle_migrations` của CSDL đang chạy với `drizzle/meta/_journal.json` của bản đang chạy và bản đích. Chỉ xem xét các migration đã áp dụng sau mốc của bản đích, theo thứ tự ngược trong journal. Nếu lịch sử không khớp hoặc thiếu tệp `.down.sql`, dừng và xác minh lại trước khi thay đổi dữ liệu.

**Diễn tập CSDL trên PGlite** dùng dữ liệu tổng hợp. Mốc thử v1.0.0 lấy từ `drizzle/applied.sha256`. Bộ thử đọc journal tại HEAD để xác định các migration mới hơn mốc. Nếu tất cả đã có trong tệp khóa, bộ thử lùi một migration cuối để kiểm tra đường lùi. Mốc thử có thể khác phiên bản cần khôi phục thực tế.

Ngày 2026-12-29, cả năm ca đều đạt. Bộ thử kiểm tra sổ migration, so sánh schema với bản dựng tới mốc, kiểm dữ liệu các bảng cũ và chạy lại migrator theo chiều tiến. Chạy lại bằng lệnh sau.

```bash
npx vitest run tests/db/rollback-drill.test.ts
```

Lưu ý (phát hiện T-580, chờ quyết cách xử lý): lùi sâu hơn mốc, tới `0011_evidence_message_link`, khi còn bằng chứng nguồn `message` thì migrator **không tiến lại được** (ràng buộc `evidence_items_message_check` đỏ vì cột `message_id` đã bị xoá); kiểm ở `tests/db/migration-data.test.ts`.

### Migration CSDL

**Trước migration chạm dữ liệu production (DB-MIG-011):** kiểm có bản sao lưu mới (`ls -t backups/db-*.dump | head -1`, mốc UTC trong vòng 24 giờ; không có thì chạy `scripts/backup.sh`), ghi link/mốc vào mục "Backup trước migrate" của PR, và ghi kế hoạch lùi (xem Rollback). Migration đã phát hành **bất biến** (băm ở `drizzle/applied.sha256`, `scripts/check-migrations.mjs` chạy ở CI); migration mới chỉ mở rộng, đổi/xoá cột theo hai bước expand rồi contract ở phát hành sau (`-- contract: <phát-hành-trước>`).

**Kết quả gửi chưa rõ (D-161):** giữ `send_unknown` khi chưa chứng minh yêu cầu cũ không thể hoàn tất muộn; giao diện không cho xác nhận chưa gửi để mở khoá. Xác nhận đã gửi chỉ sau khi kiểm tra bằng chứng. Khi rollback về bản cũ, giữ `OUTBOUND_LIVE=false`: bản cũ cho phép mở khoá bằng xác nhận chưa gửi và có thể gửi trùng.

**Khóa gửi theo hội thoại (D-163, D-173):** Trong cùng workspace, khóa áp dụng khi trùng UUID hoặc mã hội thoại ngoài, cả khi đã gỡ kết nối. Hai tài khoản có cùng mã ngoài có thể phải chờ nhau. Không gỡ rồi nhập lại tài khoản để thử mở khóa. Khi triển khai, dừng gửi và toàn bộ worker bản cũ trước khi chạy mã mới; không vận hành lẫn hai phiên bản vì bản cũ không dùng khóa này. Một hành động `send_unknown`, `confirmed` còn mã `interrupted`, hoặc bản ghi lịch sử `confirmed_not_sent` chặn gửi tiếp trong hội thoại. Xác nhận thủ công không chứng minh worker cũ đã dừng. Nếu không có phản hồi cuối, khóa có thể tồn tại vô hạn; chưa có quy trình mở khóa tự động an toàn. Giữ `OUTBOUND_LIVE=false` khi rollback về mã chưa có khóa và không xóa hay sửa tay sổ để mở khóa.

**Nâng qua 0034–0037 (D-151/D-152/D-155):** không chạy song song worker gửi của bản cũ và bản mới. Dừng nhận/gửi mới và dừng mọi worker bản cũ trước migration; kiểm các yêu cầu đang gửi, đối soát trạng thái chưa rõ trước khi bật lại. Migration chạy xong mới khởi động bản mới. Action chưa gửi tạo bởi bản cũ thiếu dấu bảo vệ sẽ bị yêu cầu duyệt lại. Nếu rollback mã về bản cũ, giữ gửi thật tắt (`OUTBOUND_LIVE=false`) vì bản cũ không kiểm đủ thứ tự tin, đích và coverage; quyết định bật lại chỉ sau khi xử lý nguy cơ. Không giả định việc tắt có thể thu hồi request đã đi.

**Trước 0038 (D-160):** dừng tạo workspace, thêm thành viên và xóa tài khoản; backup trước rồi kiểm số membership không có user bằng truy vấn dưới. Nếu khác 0, dừng migration và đối soát với chủ dữ liệu; không tự xóa membership hoặc workspace. Migration sẽ từ chối dữ liệu mồ côi. Sau khi ràng buộc được áp thành công mới bật lại. Khi lùi 0038, tiếp tục giữ các thao tác trên dừng cho tới khi có hàng rào tương đương.

```sql
SELECT count(*) AS orphan_memberships
FROM members m LEFT JOIN "user" u ON u.id = m.user_id
WHERE u.id IS NULL;
```

Áp: tự động khi `app` khởi động; chạy tay:

```bash
docker compose run --rm app node scripts/migrate.mjs
```

Lùi migration (MẤT dữ liệu của bảng bị lùi, backup trước): đối chiếu `drizzle/meta/_journal.json` với sổ `drizzle.__drizzle_migrations`, chọn mốc cần giữ, rồi chạy các file `.down.sql` **từ mới nhất xuống mốc đó theo thứ tự ngược**. Sổ phải luôn là một tiền tố liên tục của journal. Không chạy riêng một migration ở giữa lịch sử: migrator chỉ xét mốc lớn nhất còn lại và sẽ bỏ qua khoảng trống khi áp lại. Trước khi lùi `0029_agent_tasks`, dừng/đối soát run ngoài theo [runbook Hermes](runbooks/hermes-telegram.md); không xoá mapping của task chưa rõ trạng thái.

Ví dụ dưới đây chỉ hợp lệ khi `0004_login_throttle` đang là migration mới nhất còn áp dụng; nếu có migration mới hơn thì phải lùi chúng trước:

```bash
docker compose exec -T db sh -ec 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql "$@"' sh -v ON_ERROR_STOP=1 -U social -d social < drizzle/0004_login_throttle.down.sql
```

### Backup và khôi phục theo lịch (DB-BACKUP-002/003, OPS-DR-008)

`scripts/backup.sh` dump Postgres (định dạng custom, kiểm đọc lại được), nén kho blob, ghi `SHA256SUMS-<mốc>`, giữ `BACKUP_KEEP` bản (mặc định 14). Thất bại: thoát khác 0, ghi `FAILED` vào thư mục sao lưu và gọi `BACKUP_ALERT_WEBHOOK` (https, kênh có người trực do bạn đặt) nếu có. Chạy theo lịch, không dựa vào người nhớ — cron trên máy chủ, mỗi ngày 02:30 UTC:

```bash
30 2 * * * cd /đường/dẫn/x-workspace && DATABASE_URL=postgres://… BLOB_DIR=/data/blobs BACKUP_DIR=/var/backups/xw BACKUP_ALERT_WEBHOOK=https://… scripts/backup.sh >> /var/log/xw-backup.log 2>&1
```

Máy chạy lịch cần Bash, `flock` (util-linux), GNU coreutils, tar và công cụ PostgreSQL. Gắn volume `blobdata` chỉ đọc vào môi trường chạy lịch tại `/data/blobs`, hoặc đặt `BLOB_DIR` bằng đường dẫn thực của volume trên máy đó. Đường dẫn trong container ứng dụng không tự xuất hiện trên máy chủ. Trước khi bật lịch, kiểm tra một tệp đã biết có trong volume và trong bản nén. Thư mục rỗng vẫn có thể nén thành công khi gắn sai volume. Đặt `BACKUP_DIR` ngoài kho tệp trên bộ lưu trữ riêng.

`BACKUP_KEEP` nhận số nguyên dương từ 1 đến 999999999, không có số 0 ở đầu. Để trống `BLOB_DIR` chỉ khi chủ đích sao lưu riêng DB. Hai loại bộ xoay vòng độc lập. Chỉ sử dụng bộ đã có `SHA256SUMS-<mốc>`, chạy `sha256sum -c SHA256SUMS-<mốc>` bên trong thư mục sao lưu và kiểm tra có cả dump và tệp nén nếu cần bằng chứng. Khi gặp `FAILED`, kiểm tra nhật ký, quyền đọc, điểm gắn volume, chỗ trống và lịch trùng trước khi chạy lại. Giữ bộ tốt gần nhất. Không lấy tệp rời của lượt dở dang để khôi phục.

Chạy tay một lần để thử cả hai phần:

```bash
DATABASE_URL=postgres://… BLOB_DIR=/data/blobs BACKUP_DIR=./backups scripts/backup.sh
```

Nội dung kho bằng chứng nằm ở volume `blobdata` (`BLOB_DIR=/data/blobs`), **không** nằm trong dump Postgres: script sao lưu cả hai cùng mốc. Mất volume là mất nội dung dù metadata còn (đọc lại sẽ báo không tìm thấy). **Chưa có** kênh cảnh báo có người trực nối sẵn: `BACKUP_ALERT_WEBHOOK` do chủ triển khai đặt; chưa đặt thì chỉ có `FAILED` và exit code.

Khôi phục từng kho, thứ tự, lệnh và cách kiểm: [`ops/runbooks/restore-database.md`](ops/runbooks/restore-database.md) (Postgres, tới mốc sao lưu; PITR chưa bật) và [`ops/runbooks/restore-blobs.md`](ops/runbooks/restore-blobs.md) (kho bằng chứng). Diễn tập vào CSDL tách biệt, đo RTO:

```bash
ADMIN_URL=postgres://… DRILL_BY="tên người chạy" scripts/restore-drill.sh backups/db-<mốc>.dump
```

Bản ghi các lần diễn tập: [`ops/restore-drills.md`](ops/restore-drills.md).

### Diễn tập và hạn (WF-DOC-008)

Trường `last_drilled` của từng mục vận hành: `tests/config/runbook.test.ts` đỏ khi một ngày quá 183 ngày. Mục **chưa diễn tập** ghi `chưa` và vẫn nằm ở danh sách việc chủ dự án.

| Mục                                              | Lệnh/nơi                          | last_drilled | Người                                          |
| ------------------------------------------------ | --------------------------------- | ------------ | ---------------------------------------------- |
| Sao lưu (script chạy được, thất bại có tín hiệu) | `scripts/backup.sh`               | 2026-11-24   | agent (phiên autopilot)                        |
| Khôi phục CSDL vào CSDL tách biệt                | `scripts/restore-drill.sh`        | 2026-11-24   | agent (phiên autopilot)                        |
| Khôi phục kho blob                               | `ops/runbooks/restore-blobs.md`   | chưa         | —                                              |
| Deploy lần đầu và nâng bản (Docker)              | mục Deploy                        | chưa         | —                                              |
| Rollback ứng dụng                                | mục Rollback                      | chưa         | —                                              |
| Lùi migration CSDL về mốc phát hành trước        | `tests/db/rollback-drill.test.ts` | 2026-11-24   | agent (phiên autopilot, PGlite)                |
| Xoay bí mật                                      | mục Xoay bí mật                   | chưa         | —                                              |
| Smoke sau deploy                                 | `scripts/smoke.mjs`               | 2026-11-24   | agent (phiên autopilot, trên bản build cục bộ) |

### CI cho PR phát hành

Workflow `release.yml` có thể dùng GitHub App để tạo PR phát hành dưới danh tính bot và kích hoạt workflow PR. Cấu hình tại GitHub:

1. Tạo GitHub App dành riêng cho phát hành, cấp quyền repository **Contents**, **Pull requests** và **Issues** ở mức **Read and write**, rồi cài App chỉ vào repo này.
2. Tạo private key của App. Tại Settings → Secrets and variables → Actions, thêm repository variable `XT_RELEASE_APP_ID` với App ID và repository secret `XT_RELEASE_APP_PRIVATE_KEY` với toàn bộ nội dung private key.
3. Workflow tạo installation token ngắn hạn cho riêng repo khi chạy; kiểm tra PR phát hành kế tiếp có các kiểm tra CI. CI chạy không đồng nghĩa PR được tự merge: chính sách tin cậy tác giả của khung có thể yêu cầu xử lý thủ công. Nếu có App ID nhưng thiếu hoặc sai private key, job thất bại để báo cấu hình lỗi.

Nếu chưa đặt App ID, workflow giữ `GITHUB_TOKEN`; workflow PR phát hành có thể cần duyệt theo chính sách GitHub. Khi xoay khoá, cập nhật secret rồi thu hồi private key cũ. Không gửi private key vào hội thoại hoặc commit.

### Xoay bí mật

- `BETTER_AUTH_SECRET`: đổi giá trị rồi `docker compose up -d`; mọi phiên hiện có mất hiệu lực, người dùng đăng nhập lại.
- `POSTGRES_PASSWORD`: đổi trong CSDL (`ALTER USER social PASSWORD '…'`) rồi đổi biến và `docker compose up -d`.
- `APP_SECRET_KEY`: **chưa có cơ chế xoay.** Đổi khoá làm mọi khoá nhà cung cấp đã lưu không giải mã được; phải nhập lại từng kết nối. Chỉ đổi khi nghi lộ khoá.
- Khoá nhà cung cấp (SocialAPI…): xoá kết nối cũ, tạo kết nối mới ở màn hình Kết nối.
- Secret ký webhook: đặt secret mới trong Kết nối và cập nhật nhà cung cấp trong 24 giờ. Sau thời gian này secret trước bị từ chối; xoay tiếp chỉ giữ một thế hệ. Sau migration 0026, secret cũ đã lưu mà chưa có thời hạn cũng bị từ chối, nên nhà cung cấp cần dùng secret hiện hành. Rollback migration khôi phục cách chấp nhận secret cũ không giới hạn.

### Lộ bí mật

Khi phát hiện (gitleaks đỏ, người báo, bí mật xuất hiện trong log/commit/ảnh chụp): **thu hồi trước, dọn sau** — xoá commit không đủ vì bản sao đã tải về vẫn còn. Làm theo thứ tự:

1. Thu hồi và xoay ngay theo loại khoá (lệnh/bước ở mục "Xoay bí mật" phía trên):
   - Mật khẩu CSDL: `docker compose exec db psql -U social -d social -c "\password social"`, đổi `POSTGRES_PASSWORD`, `docker compose up -d`. Dùng lời nhắc để thay mật khẩu, không gõ mật khẩu rõ trong câu ALTER USER.
   - `BETTER_AUTH_SECRET`: đổi giá trị, `docker compose up -d` (mọi phiên đăng nhập mất hiệu lực — đúng ý muốn).
   - `APP_SECRET_KEY`: đổi khoá rồi nhập lại từng kết nối nhà cung cấp (chưa có cơ chế xoay).
   - Khoá nhà cung cấp (SocialAPI, GitHub, AI): thu hồi tại trang quản lý của nhà cung cấp trước, rồi tạo kết nối/khoá mới.
   - Token GitHub: thu hồi ở Settings → Developer settings; tạo token mới quyền tối thiểu.
2. Rà log và truy cập của khoảng thời gian từ lúc khoá có thể bị lộ đến lúc thu hồi (`docker compose logs --since <thời điểm> app`; trang quản lý nhà cung cấp xem lịch sử gọi) tìm dùng trái phép.
3. Ghi sự cố theo `docs/ops/incident-response.md` (mức, dòng thời gian, phạm vi); mọi vụ lộ đều có post-mortem, kể cả khi không thấy lạm dụng.
4. Dọn nguồn lộ sau cùng: sửa/gỡ nội dung, và chỉ viết lại lịch sử khi chủ dự án quyết (không force-push trong phiên tự động). Bản sao đã lộ coi như đã bị thu thập.
5. Thêm hàng rào chống lặp lại (luật gitleaks, test, bước kiểm) trong cùng PR sửa.

### Tắt worker nền / chạy tách

Đặt `RUN_WORKERS=false` trong `.env` để container `app` chỉ phục vụ web (ví dụ khi cần dừng đăng bài tạm thời), rồi `docker compose up -d`.

## 2. Cảnh báo → playbook

Hiện **chưa có hệ thống cảnh báo tự động** (chưa cấu hình alert). Tới lúc có, mỗi alert phải có hàng ở đây. Trong lúc đó, các tín hiệu cần theo dõi và cách xử lý:

| Tín hiệu (nơi xem)                                                                          | Mức  | Nghĩa là gì                                                                                                                | Bước xử lý                                                                                                                                                        | Nếu không hết                                                 |
| ------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `/api/health` trả 503                                                                       | SEV1 | app không nối được CSDL                                                                                                    | 1) `docker compose ps` xem `db` còn chạy 2) `docker compose logs db` 3) khởi động lại `db` rồi `app`                                                              | khôi phục từ backup (mục 1)                                   |
| log `không khởi động được worker nền`                                                       | SEV2 | worker không lên; bài hẹn giờ và đồng bộ không chạy                                                                        | 1) đọc `error` ở dòng log 2) kiểm kết nối CSDL, quyền tạo schema `pgboss` 3) `docker compose restart app`                                                         | tách web khỏi worker (`RUN_WORKERS`) để chẩn đoán             |
| bài ở trạng thái `send_unknown` (`errorCode: interrupted`, `confirm_timeout`, lỗi mạng/5xx) | SEV3 | tiến trình sập khi đang đăng, mất kết nối giữa chừng hoặc quá 24 giờ nhà cung cấp chưa xác nhận; bài **không** tự đăng lại | 1) kiểm trên nền tảng xem bài đã lên chưa 2) nếu chưa, đăng lại thủ công từ màn hình Đăng bài                                                                     | —                                                             |
| bài `failed` hàng loạt với cùng mã lỗi nhà cung cấp                                         | SEV2 | khoá hết hạn/bị thu hồi hoặc nhà cung cấp lỗi                                                                              | 1) kiểm khoá ở màn hình Kết nối 2) thử tin nhắn đồng bộ 3) tạo lại kết nối nếu khoá hỏng                                                                          | liên hệ nhà cung cấp                                          |
| nhiều phản hồi 429 ở đăng nhập                                                              | SEV3 | đang bị dò mật khẩu hoặc proxy không đặt `CLIENT_IP_HEADER`                                                                | 1) kiểm `CLIENT_IP_HEADER` khớp header proxy ghi đè 2) chặn IP ở proxy/firewall                                                                                   | siết rate limit ở proxy                                       |
| `docker compose up` dừng "đặt …"                                                            | —    | thiếu biến bí mật bắt buộc                                                                                                 | đặt biến nêu trong thông báo rồi chạy lại                                                                                                                         | —                                                             |
| trang Kết nối báo mạng xã hội bị chặn vì thiếu proxy; lỗi `client.proxy_required`           | SEV2 | app chạy mà không có `SOCIAL_PROXY_URL`, thường do `docker compose up` thiếu tệp VPN; tin và bài chưa được gửi             | 1) dùng VPN thì đặt `COMPOSE_FILE=docker-compose.yml:docker-compose.vpn.yml` trong `.env` 2) dùng proxy khác thì đặt `SOCIAL_PROXY_URL` 3) `docker compose up -d` | tắt bằng `SOCIAL_PROXY_ENABLED=false` nếu chấp nhận nối thẳng |
| lỗi `client.proxy_unavailable`                                                              | SEV2 | proxy hoặc VPN hỏng; tin và bài chưa được gửi                                                                              | 1) `docker compose logs vpn` 2) `docker compose restart vpn`                                                                                                      | kiểm máy chủ WireGuard hoặc proxy                             |

## 3. Chẩn đoán nhanh

```bash
docker compose logs --since 30m app
```

```bash
docker compose exec -T db sh -ec 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql "$@"' sh -U social -d social -c "select status, count(*) from posts group by status"
```

```bash
docker compose exec -T db sh -ec 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql "$@"' sh -U social -d social -c "select name, state, count(*) from pgboss.job group by 1, 2"
```

Job nền thử lại tối đa 4 lần (cách nhau mũ có jitter, trần 1 giờ). Hết lượt, hoặc gặp lỗi vĩnh viễn (dữ liệu job sai, 4xx nghiệp vụ), job nằm ở hàng chết `<tên hàng đợi>.dlq` (giữ 30 ngày). Xem tồn đọng bằng truy vấn `pgboss.job` ở trên với `name like '%.dlq'`; cảnh báo tự động và quy trình đưa lại hàng đợi (redrive) **chưa có** (BE-JOB-004 chờ người).

## 4. Leo thang

1. Người trực đầu tiên: chủ dự án.
2. Nghi lộ khoá/dữ liệu: làm theo `docs/ops/incident-response.md`, xoay bí mật (mục 1), báo theo `SECURITY.md`.

## Lịch sử

| Ngày       | Thay đổi                            | Lý do                         |
| ---------- | ----------------------------------- | ----------------------------- |
| 2026-11-22 | bản đầu tiên                        | MUST BASE-DOC-004 trước đợt 2 |
| 2026-11-24 | diễn tập lùi migration CSDL (T-581) | cổng rollback ADR-0062        |
| 2026-12-24 | thêm proxy/VPN cho mạng xã hội      | F-011, D-180                  |
| 2026-12-29 | đối chiếu repo và nhánh phát hành | D-012, AUD-DOC-007 |
