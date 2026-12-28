# X-Workspace · Báo cáo tiếp quản và rà soát 28/12/2026

**Chưa đủ điều kiện phát hành.** Rà soát phát hiện ba tình huống mất dữ liệu hoặc mất khả năng khôi phục trên mẫu. Ưu tiên T-680, T-681 và T-686 trước thử nghiệm có người dùng. Chưa có bằng chứng ba tình huống này từng xảy ra trên dữ liệu thật.

[Kế hoạch thực hiện và nghiệm thu](../autopilot/PLAN-harden-2026-12-28-audit.md) · [Sổ phát hiện](AUDIT-STATUS.md) · [D-202](../autopilot/DECISIONS.md) · [Blueprint](../../BLUEPRINT.md)

## Cập nhật sau đợt quét

Các số trong phần rà soát bên dưới là mốc sau #250. Sau #260, sổ còn 0 mục đỏ, 1 cam và 90 xanh lá mở. Chưa xác nhận đủ điều kiện phát hành.

| PR đã nhập | Hành vi đã kiểm | Bằng chứng CI |
| --- | --- | --- |
| [#251](https://github.com/www-donghanhcungban-org/X-Workspace/pull/251) · T-681 | Cấu hình sai hoặc thiếu tệp không xoay mất bộ trước. Tách bản chỉ có DB khỏi bản kèm tệp. | [8cff20d1](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52299478665) |
| [#252](https://github.com/www-donghanhcungban-org/X-Workspace/pull/252) · T-680 | Năm ca tranh chấp PostgreSQL và một ca giới hạn lô. Đã rà độc lập đúng head. | [9526c91f](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52306650127) |
| [#253](https://github.com/www-donghanhcungban-org/X-Workspace/pull/253) · T-686 | Không dọn nếu tạo đích lỗi. Hai lượt đồng thời phục hồi đủ 44 bảng và 40 migration, mỗi lượt đo 3 giây cho pg_restore. | [3e576778](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52310517094) |
| [#254](https://github.com/www-donghanhcungban-org/X-Workspace/pull/254) · T-679 | Giữ nháp và yêu cầu gửi khi sai hội thoại hoặc phiên bản ngoài int4. | [6b6ca63d](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52324119304) |
| [#255](https://github.com/www-donghanhcungban-org/X-Workspace/pull/255) · T-684 | PostgreSQL chỉ cấp một lượt khi hai worker tranh lượt 500. Kiểm thời gian sau khi chờ khóa. | [204abd7b](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52333046575) |
| [#256](https://github.com/www-donghanhcungban-org/X-Workspace/pull/256) · T-688 | Chuyển người trước khi gọi mô hình dù yêu cầu nằm sau ký tự 1500 hoặc ngoài 40 nguồn. | [7fdc2c4b](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52337118864) |
| [#257](https://github.com/www-donghanhcungban-org/X-Workspace/pull/257) · T-685 | Giữ mã đối soát, không đăng lại bài chưa rõ và thử trả lịch từng bài chưa gửi. Lượt thử riêng qua worker không thấy mã biên nhận trong log. AUD-CODE-080 chờ kiểm độc lập. | [008ecac7](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52342206106) |
| [#258](https://github.com/www-donghanhcungban-org/X-Workspace/pull/258) · T-683 | Đọc trang 6 sau khi khởi động lại. Quét lại khi mốc cũ hết hạn, giữ mốc khi lỗi tạm thời và không nhập lại tin đã quá hạn lưu. | [c7e03b29](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52347842558) |
| [#259](https://github.com/www-donghanhcungban-org/X-Workspace/pull/259) · T-682 | Chặn nháp tráo thời hạn, dùng câu hỏi làm chính sách hoặc dẫn giá thiếu nguồn. Kiểm chữ số toàn chiều rộng và thứ tự tin khi nguồn dẫn đảo chiều. | [76c0ebfb](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52353782024) |
| [#260](https://github.com/www-donghanhcungban-org/X-Workspace/pull/260) · T-689 | Kiểm 3 worker đăng bài với lỗi truy vấn giả. Log, lỗi thử lại và hàng chết chỉ nhận mã chung. Giữ phân loại vĩnh viễn. | [3ef12ab3](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52356621023) |

Bản ghép #253 qua `gate-fast` với 248 tệp, 3.099 ca đạt, 1 lỗi dự kiến và 1 ca bỏ qua. [Nhật ký diễn tập](https://github.com/www-donghanhcungban-org/X-Workspace/blob/3e576778/docs/ops/restore-drills.md) dùng dữ liệu tổng hợp. OPS-DR-008 còn cần người vận hành độc lập và xác nhận quyền sau khôi phục. T-679 đã qua cổng cục bộ (3.102 ca đạt) và review độc lập tại [acc87856](https://github.com/www-donghanhcungban-org/X-Workspace/pull/254). CI đạt và đã nhập vào main. Trên cùng commit, release-check trả NO-GO ở blueprint, audit, verify và review_debt. Có 187 ca nghiệm thu đạt. Sau khi build và chuẩn bị PostgreSQL thử riêng, chạy lại Playwright cho a11y-behavior và a11y-responsive đạt 20/20 ca, riêng a11y-responsive đạt 4/4. Kết quả riêng này chưa thay thế lượt xác minh toàn bộ.

## 1. Phạm vi và cách đọc

Mốc quét là `3efe8010` trên main sau #249. Sổ kèm theo đối chiếu thêm thay đổi của [PR #250](https://github.com/www-donghanhcungban-org/X-Workspace/pull/250) tại `0f9035ae`. PR này sửa việc tab cũ đóng phiên bản nháp mới hơn. Hai phát hiện phát sinh từ review của PR vẫn mở. Năm tệp kế hoạch đa kênh ở nhánh tài liệu và T-676 ở worktree bí danh được xem riêng.

- Kiểm kê 1.687 tệp trong chỉ mục Git lúc nhận việc. Trong đó có 89 tệp app, 122 src, 15 Companion, 254 tests, 20 e2e, 121 drizzle và 144 docs. Công cụ `audit plan` nhận 1.052 tệp theo bộ lọc, 271 tệp kiểm thử, 69 tệp giao diện, 81 tệp CSDL và 19 workflow.
- Cả 13 nhóm đều cần rà lại so với mốc `c6455a5`. Ba lượt rà theo luồng nhắn và AI, dữ liệu và workspace, vận hành và công cụ. Mỗi lỗi nghiêm trọng mới được giao cho người rà khác tái hiện độc lập. Dùng dữ liệu giả trên PGlite với migration thật và các công cụ giả trong thư mục tạm. CSDL PostgreSQL 16 phục vụ kiểm thử được dựng riêng ở loopback.
- Năm nhóm đã quét theo phạm vi trong sổ gồm phụ thuộc, CI, dữ liệu, cấu hình và công cụ. Tám nhóm rút gọn gồm kiến trúc, bảo mật, mã, kiểm thử, hiệu năng, trợ năng, tài liệu và liên kết giữa tính năng. Chưa đọc từng dòng toàn kho, chưa xác minh thiết bị, hạ tầng, dữ liệu hay tài khoản thật.

| Mức | Mới trong đợt | Tổng đang mở kể cả nợ cũ | Cách xử lý |
| --- | ---: | ---: | --- |
| Đỏ | 3 | 3 | Chặn phát hành, sửa nguy cơ mất tin và bản sao trước. |
| Cam | 8 | 9 | Tám mục mới cộng AUD-CODE-069 từ #250. Kiểm bằng ca hồi quy trước khi đóng. |
| Xanh lá | 2 | 91 | Hai mục mới là liên kết khung và thứ tự kiểm quyền đọc tệp. Rà lại nợ cũ trước khi kết luận còn lỗi. |

Sổ ban đầu trên #249 có 1 mục cam và 88 mục xanh lá mở. #250 thay AUD-CODE-068 bằng AUD-CODE-069 và thêm AUD-CODE-070 mức xanh lá. Không cộng số mục này với số MUST vì một lỗi có thể ảnh hưởng nhiều yêu cầu. Đã bổ sung mã PR cho AUD-CODE-034/067/068 và cách kiểm cho AUD-CODE-069. Việc chuẩn hóa sổ không thay đổi hành vi ứng dụng.

## 2. Bằng chứng kiểm tra

| Lệnh hoặc nguồn | Kết quả tại thời điểm rà | Giới hạn |
| --- | --- | --- |
| `python3 .xtemplates/scripts/xt.py audit plan --json` | Exit 0, cả 13 nhóm áp dụng | 61 mục trỏ đến tệp đã thay đổi, các đích vẫn tồn tại. Cần đọc lại nội dung bằng chứng. |
| `python3 .xtemplates/scripts/xt.py blueprint-status BLUEPRINT.md --strict --json` | Exit 1. Có 365 MUST đạt, 76 miễn, 70 mở | 11 mục đạt không có lệnh tự kiểm. Ba miễn trừ thiếu hạn, 7 yêu cầu cũ đã đổi. Không tick thêm. |
| `python3 .xtemplates/scripts/xt.py doctor --json` | Exit 1, thiếu sandbox được nhận diện và hai cảnh báo | Cảnh báo ghim model và blueprint lệch khung gồm 11 mục thêm, 12 mục đổi. Chưa đồng bộ tự động. |
| `python3 .xtemplates/scripts/xt.py ci-check` | Exit 0, 19 workflow | 68 tham chiếu ngoài ghim SHA, 4 bước nội bộ. Chưa xác nhận cấu hình tổ chức. |
| `gitleaks git --redact --log-opts="--all"` | Exit 0, 736 commit, không có phát hiện | Kiểm riêng diff đã đưa vào vùng chờ cũng không báo phát hiện. |
| `npm audit --json` | Exit 0, 844 phụ thuộc, 0 cảnh báo | Kiểm lockfile có 838 mục với SHA-512 và 6 mục đóng gói kèm. |
| `node scripts/migrate.mjs` | Exit 0 trên PostgreSQL 16 thử | Chưa thử khôi phục cả DB và blob ở hạ tầng thật. |
| `node scripts/check-bundle.mjs` | Exit 0. JS 252,8/260 kB, phần lớn nhất 73,8/90 kB, CSS 6,7/10 kB | JS còn 7,2 kB trước ngưỡng. Chưa có số đo người dùng thực. |
| `python3 .xtemplates/scripts/xt.py contrast app/globals.css --pairs contrast-pairs.txt` | Exit 0, 28 cặp đạt | Cần kiểm bàn phím và trình đọc màn hình trên máy thật. |
| `shellcheck scripts/*.sh` | Exit 1, SC2206 tại scripts/backup.sh:49 | Rà lại cách liệt kê bản sao cùng T-681. |
| Kiểm đường dẫn trong 582 tệp Markdown | 3.617 liên kết nội bộ dạng inline, 4 đích thiếu ở ghi chép khung, 54 liên kết đề án có đích | Chưa kiểm hết anchor và trang ngoài. |
| `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md` | Exit 0 sau chuẩn hóa sổ. Thêm `--strict` trả 1 | Còn 3 đỏ, 9 cam, 8 nhóm rút gọn. Chưa chạy cổng ký phát hành. |

### Kiểm tra bản sửa nháp trên CI

[Lượt CI 52290979770](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52290979770) cho #250, head `0f9035ae`, kết thúc thành công. Tám phần kiểm thử có tổng **3.077 ca Vitest đạt trong 245 tệp**. Lượt đo độ phủ chạy lại cùng bộ, không cộng đôi. [Báo cáo gộp](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52290979770/job/161717634775) đạt 94,06% câu lệnh, 91,22% nhánh, 90,65% hàm và 95,73% dòng. [Chromium](https://github.com/www-donghanhcungban-org/X-Workspace/actions/runs/52290979770/job/161714216669) có 165 ca đạt, 33 ca Companion chỉ áp dụng máy tính được bỏ qua trên cấu hình di động.

Các ca thử mới bên dưới chưa nằm trong lượt CI đó. Trên #249, `npm run e2e -- --workers=2` với PostgreSQL thử trả 0, có 163 ca đạt và 33 ca bỏ qua theo cấu hình. Cổng cục bộ đã qua build, typecheck và lint, còn chạy Vitest với một tiến trình sau khi chờ tài nguyên máy. Không dùng số CI thay cho trạng thái cổng cục bộ.

## 3. Tái hiện và đối chứng

**AUD-DATA-012 · Tin vừa nhập bị dọn.** Tạo một hội thoại có tin ngày 01/01/2024. Đặt đồng hồ ngày 28/12/2026, để tác vụ dọn chọn hội thoại rồi tạm dừng trước lệnh xóa. Dùng đồng bộ giả nhập tin mới, xác nhận đã lưu và cập nhật giờ cuối, sau đó cho dọn tiếp. Tin mới và hội thoại biến mất trong khi hộp thư còn mục mới. Thử riêng với thao tác cập nhật tại chỗ ở hộp thư thì tin còn nhưng mục hộp thư mất. Đối chứng lần hai xác nhận cùng ID vừa nhận ở thời điểm hiện tại vẫn bị xóa. Điểm kiểm ở `src/retention/service.ts:76–88,141–173` và quan hệ xóa liên đới tại `src/db/schema.ts:606`. Phải xác minh lại trên hai kết nối PostgreSQL ở T-680.

**AUD-DATA-013 · Xóa hết bản sao.** Trong thư mục cô lập, tạo một bộ bản cũ và kho tệp giả. Dùng công cụ dump và đọc dump giả, đặt `BACKUP_KEEP=0`. Script báo thành công với hai tệp, thoát 0 nhưng sau xoay vòng còn 0 tệp, bao gồm mất bản cũ. Hai người rà đều tái hiện được ở `scripts/backup.sh:45–51`.

**AUD-DATA-014 · Bản sao thiếu nội dung.** Tạo cờ FAILED và đặt `BLOB_DIR` tới đường dẫn không tồn tại. Script thoát 0, xóa cờ, chỉ còn dump và danh sách băm, thiếu kho bằng chứng. Xác nhận lần hai cùng kết quả ở `scripts/backup.sh:35–43`. Hướng dẫn chạy tay tại `docs/RUNBOOK.md:144` cũng thiếu đường dẫn kho. Kiểm mount từ đúng môi trường thực thi lịch.

| Mã cam mới | Thao tác đối chứng | Quan sát được ở cả hai lượt |
| --- | --- | --- |
| DATA-015 | Dùng psql giả từ chối CREATE ở `scripts/restore-drill.sh:10–17` | Nhật ký vẫn có DROP cùng tên. Chỉ ghi nhận lệnh trên công cụ giả. |
| CODE-071 | Shop chỉ cho đổi 7 ngày. Thêm bảo hành 30 ngày hoặc lời khách xin đổi 30 ngày | Nháp đổi 30 ngày từ bị chặn thành được nhận. Nháp 60 ngày bị chặn. Chưa có tin nào được gửi. |
| CODE-072 | Chỉ có lời chào làm nguồn, đổi giá 7000 sang ７０００ | Dạng ASCII bị chặn, dạng toàn chiều rộng được nhận. |
| CODE-073 | Đưa cùng câu cần chuyển người từ đầu đến sau 1.500 ký tự | Từ 0 thành 1 lần gọi mô hình giả. |
| CODE-074 | Nguồn có 6 trang, mỗi trang một hội thoại. Gọi đồng bộ ba lần | Lần đầu đọc 5 trang, sau đó dừng ở trang đầu với more=false. Chỉ có 5/6 hội thoại. Đây là giới hạn phân trang. |
| CODE-075 | Trần ngày bằng 1, chạy tuần tự rồi đồng thời. Thử lại với 499/500 lượt | Tuần tự từ chối lượt thừa, song song vượt trần. Với trần mặc định ghi được 501 lượt. |
| CODE-076 | Provider giả trả đã đăng. Buộc riêng lần cập nhật published thất bại trong DB thử | Đối chứng giữ mã bài, lượt lỗi ghi failed/internal và mất mã. Chưa thấy tự đăng lại. |
| HAR-014 | Chạy doctor độc lập ở phiên đang có vòng một phiên | Cùng exit 1, sandbox có mức error, không tự sửa được. |

**Nợ review #250.** AUD-CODE-069 và AUD-CODE-070 đến từ review tại `0ef04462`. Bỏ nháp khi thiếu mã hội thoại vẫn có thể đóng nháp đúng workspace. Phiên bản 2147483648 gây lỗi miền số của DB. Không có bằng chứng vượt quyền xuyên workspace. Xem phép kiểm T-679.

**Kiểm lại môi trường T-687 ngày 28/12/2026.** Trên máy chủ khi vòng một phiên hoạt động, doctor vẫn trả 1 vì không nhận diện sandbox. Trong container dùng Python 3.15.2, Node 24.22.1 và npm 11.19.1 trên nhánh T-683, doctor trả 0, còn cảnh báo ghim model và blueprint lệch khung. Phép thử dưới đây chỉ xác minh môi trường của lệnh doctor. Các cổng chạy ngoài container vẫn cần được đánh giá riêng. Từ worktree có vòng đang bật, đặt NODE_ROOT trỏ đến thư mục bản cài Node Linux rồi chạy

```bash
G=$(git rev-parse --path-format=absolute --git-common-dir)
docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,nodev \
  --cap-drop ALL --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
  -v "$PWD:$PWD:ro" -v "$G:$G:ro" -v "${NODE_ROOT:?}:/opt/node:ro" \
  -w "$PWD" python:3.15.2 sh -ec '
    export PATH=/opt/node/bin:$PATH
    test ! -e /var/run/docker.sock
    test "$(ls /sys/class/net)" = lo
    node --version
    npm --version
    python3 .xtemplates/scripts/xt.py doctor --json'
```

## 4. Việc còn phải xác minh

Bảng dưới đây phân công từng ID MUST mở đúng một lần theo bằng chứng chính cần thu. Khi một yêu cầu cần nhiều bên, người ghi ở cột đầu chịu trách nhiệm tập hợp. Không tự miễn yêu cầu chưa có môi trường thử.

| Chủ trì | Số mục | Mã còn mở | Đầu ra cần nộp |
| --- | ---: | --- | --- |
| Sản phẩm và giao diện | 4 | STD-A11Y-004, UX-AI-004, UX-STATE-001, FE-FORM-007 | Kiểm luồng chính với bàn phím và trình đọc màn hình, bốn trạng thái, chống gửi lặp và màn duyệt. |
| Dữ liệu và vận hành | 7 | DB-BACKUP-001, DB-BACKUP-002, DB-BACKUP-004, OPS-DR-003, OPS-DR-004, OPS-DR-007, OPS-DR-008 | Chốt RPO/RTO theo kho, lập lịch có cảnh báo, tách bản sao, kiểm quyền, diễn tập DB và blob sau T-681/686. |
| Tích hợp và AI | 11 | BE-INT-007, SEC-AI-002, SEC-AI-007, AI-AGENTIC-003, AI-AGENTIC-006, AI-AGENTIC-007, AI-AGENTIC-008, AI-AGENT-002, AI-AGENT-003, AI-AGENT-004, AI-AGENT-007 | Kiểm tác động có duyệt, hạn mức và quyền từng công cụ. Xác minh phạm vi sản phẩm trước khi đề xuất miễn. |
| Chủ chi phí và AI | 4 | OPS-COST-001, OPS-COST-003, AI-OBS-003, AI-OBS-009 | Ghi ngân sách thực được duyệt, đo theo nguồn, thử cảnh báo, chặn và cô lập từng workspace sau T-684. |
| Hạ tầng và quản trị | 7 | STD-SEC-007, DB-SEC-003, SEC-INFRA-001, SEC-INFRA-002, SEC-INFRA-003, SEC-SECRET-005, PRF-WEB-020 | Kiểm phân quyền, mạng, TLS, kho bí mật và MFA trên môi trường được cấp. |
| Trực vận hành | 8 | BASE-ERR-011, FE-PERF-001, SEC-LOG-006, OPS-OBS-001, OPS-SLO-004, OPS-SLO-005, OPS-SLO-006, PRF-WEB-005 | Chứng minh thu lỗi, thời gian, cảnh báo tới đúng người và số đo p75 trên lưu lượng thực. |
| Phát hành | 9 | WF-ENV-006, WF-ENV-008, WF-ENV-012, OPS-DEPLOY-001, OPS-DEPLOY-002, OPS-DEPLOY-004, OPS-IR-006, OPS-IAC-006, PRF-WEB-009 | Đối chiếu digest trên từng đích, lịch sử thay đổi, smoke và thời gian quay lui trong diễn tập. |
| Chủ dữ liệu và tuân thủ | 9 | STD-PRIV-004, CMP-AI-001, CMP-AI-006, CMP-RIGHTS-004, CMP-RIGHTS-007, CMP-AUDIT-010, CMP-VN-004, CMP-VN-006, CMP-VN-007 | Đối chiếu luồng dữ liệu, quyền, sự cố và đánh giá AI. Cần kiểm riêng căn cứ áp dụng trước vận hành. |
| Duy trì công cụ | 5 | WF-REVIEW-007, LOOP-ORCH-001, LOOP-STOP-001, LOOP-STOP-002, XC-DX-006 | Đối chiếu chính sách merge, quyền agent, thử guard và đo thời gian hook. Không nới cổng. |
| Chủ dự án | 6 | PM-HANDOVER-004, PM-HANDOVER-005, PM-HANDOVER-009, PM-PLAN-005, PM-PRIO-003, PM-RISK-003 | Kiểm lại bằng chứng phân công và rủi ro, quyền khi bàn giao, thu hồi và lịch gia hạn. PM-PLAN-005 đã có tài liệu ở #241, cần xác nhận lại trước khi tick. |

**61 mục có tệp bằng chứng đã đổi.** Xem lại bộ kiểm cấu hình, API, công cụ, tài liệu và quyền truy cập. Riêng `tests/config/baseline-floor.test.ts` được dùng cho 32 mục. Với mỗi mục, lưu yêu cầu hiện tại, bằng chứng còn khớp hay đã lệch và người xác nhận. Sự tồn tại của đường dẫn chỉ là bước đầu. Giữ lại T-661 để giải quyết FB-012 theo quy trình của dự án. Không chạy vòng qua guard.

**91 mục xanh lá mở tại mốc #250.** Người phụ trách mã và kiến trúc rà 22 mục CODE/ARCH, nhóm ứng dụng rà 13 mục A11Y/XFEAT/PERF, nhóm dữ liệu và bảo mật rà 16 mục DATA/SEC, nhóm kiểm thử và vận hành rà 17 mục TEST/CFG/CI/DEP, nhóm tài liệu và công cụ rà 23 mục DOC/HAR. Đây là phân công theo vai trò. Trước mỗi PR, đối chiếu mã hiện tại để bỏ trùng, ghi PR đã sửa hoặc lý do bác bỏ. Mục chấp nhận phải có chủ và hạn.

## 5. Bàn giao

[PR #250](https://github.com/www-donghanhcungban-org/X-Workspace/pull/250) đã nhập vào main tại `5542fed4` ngày 28/12/2026. So cây của head PR với commit đã nhập không có khác biệt. `blueprint-status --strict --json` trả cùng kết quả như mốc quét. Sổ giữ mốc quét ban đầu để lần rà tiếp theo vẫn xét phần thay đổi của #250.

Thứ tự D-202 bắt đầu bằng ba PR dữ liệu T-680, T-681 và T-686. Các bản sửa sau lần quét được ghi ở đầu báo cáo. Giữ nguyên T-676, hai stash cũ và đề án đa kênh ở các nhánh riêng. Chưa chạy thử bằng tài khoản thật, gửi tin, triển khai hay ký phát hành.
