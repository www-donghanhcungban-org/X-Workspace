# AUDIT-REPORT — X-Workspace · 2026-11-30

> Commit: `caa5edd3e8d9888dd28c314cd711783c06cc687b` (sổ ghi SHA trên main `c6455a58f3784a92c816f48b4b24d5c8c0b29eba` — merge-base, xem `audit check`)
> Phạm vi: toàn bộ 13 nhóm, delta từ `dbc14791cbf53664aa69b9339bc5b9f3bffd4ca3` (2026-11-23) · Người quét: 4 subagent `reviewer` song song (SEC/CFG/DEP/CI · ARCH/CODE/TEST/PERF · DOC/HAR/XFEAT · A11Y/DATA) · Xác minh đối kháng: 1 subagent `reviewer` độc lập cho 8 phát hiện 🟠
> `xt.py audit check docs/ops/AUDIT-STATUS.md` → exit 0

## 1. Tóm tắt

| Mức | Mở  | Đã sửa | Chấp nhận | Bác bỏ |
| --- | --- | ------ | --------- | ------ |
| 🔴  | 0   | 0      | 0         | 0      |
| 🟠  | 10  | 5 (cũ) | 0         | 0      |
| 🟢  | 75  | 1 (cũ) | 0         | 0      |

Kết luận một câu: **không có 🔴 — không chặn phát hành ngay**, nhưng 2 phát hiện 🟠 (AUD-DEP-003 Node 25 EOL, AUD-HAR-013 cổng miễn trừ giả xanh) nên sửa trước khi GO-NO-GO vì ảnh hưởng tới chính tính đáng tin của các cổng khác; phạm vi SEC/CODE/DOC còn `rút gọn` (chưa đọc hết diff rất lớn 501 file).

## 2. Phạm vi và tín hiệu

`audit plan`: 618 file (js/ts 304, shell 22, python 1), 13 nhóm đều áp dụng. Delta so với lần quét 2026-11-23: 501 file đổi (`git diff dbc1479..HEAD --stat`), trong đó 105 ở `app/`+`src/`, 8 workflow CI, 182 file `.md`, 13 migration, 32 file UI. Khối lượng này tương ứng với toàn bộ "vòng harden đợt 2" (T-601..T-630, xem PROGRESS.md) chưa từng được audit delta.

Công cụ thiếu: lychee (dùng script Python tự viết thay), zizmor/actionlint (chưa cài), gitleaks toàn lịch sử (bị guard chặn như lần trước).

## 3. Lệnh đã chạy

| Nhóm      | Lệnh                                                                                                                | Exit | Kết quả chính                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------- |
| DEP       | `npm audit --json`                                                                                                  | 0    | 0 lỗ hổng mọi mức (giảm từ 4 moderate)                                          |
| DEP       | `curl https://endoflife.date/api/nodejs/25.json`                                                                    | 0    | `eol: 2026-06-01` — Node 25 đã hết hỗ trợ                                       |
| CI        | `xt.py ci-check`                                                                                                    | 0    | 18 workflow, permissions/pin SHA/timeout đều đạt                                |
| HAR       | `xt.py doctor --json`                                                                                               | 1    | 1 lỗi sandbox mới + 3 cảnh báo cũ                                               |
| HAR       | `xt.py blueprint-status BLUEPRINT.md --json`                                                                        | 0    | MUST 362 đạt / 95 miễn / 53 chưa; `bad_waivers: []` (sai, xem AUD-HAR-013)      |
| TEST      | `npx vitest run --coverage`                                                                                         | 0    | 94.09% câu lệnh / 90.97% nhánh / 89.24% hàm / 95.64% dòng                       |
| DATA      | `npx vitest run tests/db/schema.test.ts tests/db/conversations.test.ts tests/db/migration-data.test.ts` (từng file) | 0    | 38/38, 8/8, 28/28 — chạy chung bị timeout môi trường (không phải lỗi migration) |
| DATA      | script Python rà `--> statement-breakpoint` trên mọi `drizzle/*.sql`                                                | 0    | không chunk nào > 1 câu lệnh                                                    |
| A11Y      | `xt.py contrast app/globals.css --pairs contrast-pairs.txt`                                                         | 0    | 28 cặp, 0 đỏ, cả 2 theme                                                        |
| CI        | `xt.merge_hard_reasons()` cho 7 đường dẫn PII mới (xác minh đối kháng)                                              | —    | cả 7 trả `[]` → AUD-CI-005 tái hiện được                                        |
| gate-fast | `dev-task.sh gate-fast` (ngoài audit, cùng phiên)                                                                   | 0    | 134/136 file test, 1728/1734 test qua                                           |

## 4. Phát hiện chi tiết (🟠 — đủ cả 10 mục, đã qua xác minh đối kháng trừ 2 mục ghi rõ)

### AUD-DEP-003 🟠 Dockerfile chạy Node 25 đã hết hỗ trợ

- **Bằng chứng:** đo được — `grep '^FROM' Dockerfile` ra `node:25-bookworm-slim` ở cả 4 stage; `.nvmrc`=24, `package.json engines ">=22 <25"`; endoflife.date xác nhận eol 2026-06-01.
- **Tái hiện:** 1. Dependabot PR #39 (95630d7) nâng base image lên node:25. 2. Không workflow nào bắt (xem AUD-CI-004). 3. Image production chạy runtime không còn bản vá bảo mật ~6 tháng.
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được, tự `curl` endoflife.date xác nhận.
- **Đề xuất sửa:** hạ Dockerfile về `node:24-bookworm-slim`, pin lại digest. · **Gate:** `grep -n '^FROM node:2[0-9]' Dockerfile` khớp major `.nvmrc`.

### AUD-CI-004 🟠 runtime-eol.yml không bắt Node EOL trong Dockerfile

- **Bằng chứng:** đo được — `node-eol` job chỉ đọc `.nvmrc`; `base-image-eol` job đọc Dockerfile nhưng chỉ tách mã Debian, bỏ qua số Node.
- **Tái hiện:** Dockerfile đổi major Node độc lập với `.nvmrc` → cả 2 job vẫn xanh (chính là nguyên nhân AUD-DEP-003 không tự lộ).
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được.
- **Đề xuất sửa:** thêm bước so khớp major Node trong `FROM` với `.nvmrc`/`engines`. · **Gate:** test mới trong `tests/config/runtime-pin.test.ts`.

### AUD-CI-005 🟠 merge_risk_paths chưa phủ đường dẫn PII mới

- **Bằng chứng:** đo được — `xt.merge_hard_reasons()` trả `[]` cho `src/retention/*`, `app/app/account/*`, `src/workspaces/consent.ts`, `src/audit/*`, `src/ai/redact.ts`.
- **Tái hiện:** PR chạm các đường dẫn trên, dù `merge_hard_exceptions: human`, vẫn đi được làn tự động vì không khớp `merge_risk_paths`.
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được, đối chứng dương (`src/security/*`) khớp đúng.
- **Đề xuất sửa:** thêm 5 pattern trên vào `xt.yaml merge_risk_paths`. · **Gate:** `tay: xt merge_hard_reasons() với 7 đường dẫn phải khác []`.

### AUD-HAR-013 🟠 4 mục BLUEPRINT dùng sai định dạng miễn trừ, lọt cổng

- **Bằng chứng:** đo được — BLUEPRINT.md:295,297,322,323 (UX-STATE-001/006, FE-FORM-001/002) ghi `[~] — Không áp dụng: chưa đủ — …`; `blueprint-status --json` không liệt các ID này ở `open_must` lẫn `bad_waivers`.
- **Tái hiện:** 1. Mục có áp dụng một phần dùng sai cú pháp miễn trừ ("Không áp dụng" thay vì "Miễn: … Duyệt: …"). 2. `_waiver_problem` trong `xt.py` không đòi `Duyệt:` cho "Không áp dụng". 3. `release-check`/`blueprint-status` không chặn — "zero invalid waivers" (commit 1ab56e8) đúng theo máy, sai theo nội dung.
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được cả 2 vế (grep + json).
- **Đề xuất sửa:** đổi 4 mục về `[ ]` hoặc `Miễn: … Duyệt: <chủ dự án>`; cân nhắc thêm hàng rào coi "Không áp dụng: chưa đủ/một phần" là miễn trừ sai. · **Gate:** `grep -n '\[~\].*Không áp dụng: chưa đủ' BLUEPRINT.md` rỗng.

### AUD-XFEAT-005 🟠 Xoá tài khoản mạng xã hội / tắt webhook không có dialog xác nhận

- **Bằng chứng:** đo được (2 cụm độc lập + xác minh đối kháng) — `connections/page.tsx` nút "Xoá"/"Tắt webhook" submit trực tiếp, không qua `ConfirmSubmitButton`; cascade xoá `inbox_items`, `conversations`, `messages`, `source_checkpoints`, `posts` (schema.ts:163,207,255,295,934).
- **Tái hiện:** `e2e/connections.spec.ts:47-48` chính là bằng chứng — bấm "Xoá tài khoản Trang Một" một lần, dữ liệu mất ngay, không dialog nào.
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được.
- **Đề xuất sửa:** bọc 2 nút này bằng `ConfirmSubmitButton` giống `RemoveConnectionButton`; thêm e2e kiểm `getByRole("dialog")`. · **Gate:** test mới.

### AUD-CODE-008 🟠 fieldErrors cũ che lỗi thật khi submit lần 2 gặp Forbidden/NotFound

- **Bằng chứng:** đo được — `posts/actions.ts` dòng ~60-63 trả `{...prev, error}` giữ nguyên `fieldErrors` cũ; `post-form.tsx` ẩn `state.error` khi có `fieldErrors`.
- **Tái hiện:** 1. Submit 1 với giờ hẹn quá khứ → `fieldErrors.scheduledAt` set. 2. Submit 2 hợp lệ nhưng tài khoản vừa bị xoá (NotFoundError). 3. UI vẫn hiện lỗi giờ hẹn cũ, ẩn lỗi "Không tìm thấy tài khoản" thật.
- **Xác minh đối kháng:** reviewer độc lập — tái hiện được qua đọc code.
- **Đề xuất sửa:** đặt `fieldErrors: undefined` ở 2 nhánh ForbiddenError/NotFoundError. · **Gate:** test mới `createPostAction` với `prev` có `fieldErrors` + NotFoundError.

### AUD-CODE-009 🟠 Form xếp lịch đăng mất nội dung đã gõ khi lỗi validate

- **Bằng chứng:** đo được — `post-form.tsx` dùng input uncontrolled + `useActionState`; React 19 tự reset form sau action dù trả lỗi.
- **Tái hiện:** gõ nội dung dài → submit → lỗi "Giờ hẹn phải ở tương lai" → textarea về rỗng, select về option đầu (test tái hiện trong jsdom, cùng node DOM).
- **Xác minh đối kháng:** reviewer độc lập — tái hiện bằng test riêng, xác nhận.
- **Đề xuất sửa:** trả lại giá trị đã gửi trong state + `defaultValue`, hoặc chuyển sang controlled input; rà thêm 11 form khác dùng `useActionState` xem có cùng lỗi. · **Gate:** test render thật submit lỗi, kỳ vọng giữ giá trị.

### AUD-SEC-006 🟠 Race xoá tài khoản có thể làm workspace mất hết owner

- **Bằng chứng:** suy luận (đọc code, chưa chạy 2 transaction song song thật) — `retention/account.ts:184-231` đếm "còn owner khác" không khoá dòng workspace, khác `auth/members.ts` có `withWorkspaceLock`/`for("no key update")`.
- **Tái hiện:** workspace có owner A, B và member C. A, B gọi xoá tài khoản cùng lúc; mỗi bên đếm thấy còn 1 owner khác (READ COMMITTED), cả hai qua kiểm tra → workspace còn 0 owner.
- **Xác minh đối kháng:** reviewer độc lập — xác nhận ở mức code (so sánh có/không `.for(`); **chưa chạy race thật trên Postgres**.
- **Đề xuất sửa:** khoá dòng workspace (cùng helper `withWorkspaceLock`) trước khi đếm. · **Gate:** `tay: viết test 2 transaction song song trên Postgres thật (TEST_DATABASE_URL)`.

### AUD-SEC-007 🟠 Secret webhook cũ không có hạn sau khi xoay — **chưa xác minh đối kháng**

- **Bằng chứng:** suy luận — `connections/service.ts:200-207`, `inbox/webhook.ts:83-94`; `tests/inbox/webhook.test.ts:287-311` xác nhận secret cũ vẫn trả 200 vô thời hạn.
- **Xác minh đối kháng:** `chưa xác minh — chỉ 1 cụm tìm ra, không nằm trong lô 8 mục gửi xác minh (giới hạn thời lượng phiên)`.
- **Đề xuất sửa:** thêm `webhook_secret_prev_expires_at` (vd 24h). · **Gate:** `tay: thêm cột + test secret cũ quá hạn phải 401`.

### AUD-SEC-008 🟠 Audit trail lấy IP sai nguồn khi CLIENT_IP_HEADER trống — **chưa xác minh đối kháng**

- **Bằng chứng:** suy luận — `server/runtime.ts:18-26` lấy X-Forwarded-For trái nhất thay vì dùng `CLIENT_IP_HEADER`; trái THREAT-MODEL.md/RISKS.md RK-005; `audit_events` append-only nên không sửa lại được.
- **Xác minh đối kháng:** `chưa xác minh — chỉ 1 cụm tìm ra, không nằm trong lô 8 mục gửi xác minh`.
- **Đề xuất sửa:** dùng `CLIENT_IP_HEADER`, không cấu hình thì ghi null. · **Gate:** `tay: sửa + test`.

(75 phát hiện 🟢 — xem đầy đủ trong `AUDIT-STATUS.md`, không lặp lại ở đây theo khuyến nghị "không liệt kê best practice chung chung"; đáng chú ý nhất: AUD-CODE-010 race dựng lại chỉ mục tìm kiếm, AUD-ARCH-003 vòng module mới, AUD-A11Y-005/006 nợ test+semantics của dialog mới, AUD-DATA-010 câu hỏi giới hạn lưu trữ audit_events.)

## 5. Kế hoạch sửa theo đợt (tự duyệt — ADR-0008)

| Đợt   | Phát hiện                                                                   | PR dự kiến                                                                 | Gate của đợt                                      |
| ----- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------- |
| 1     | AUD-DEP-003, AUD-CI-004                                                     | `fix(deps): hạ Dockerfile về node:24, thêm cổng khớp .nvmrc`               | `gate-fast` + test runtime-pin mới                |
| 2     | AUD-HAR-013                                                                 | `fix(blueprint): sửa 4 mục miễn trừ sai định dạng, siết xt.py`             | `blueprint-status --json` 4 ID không còn lọt      |
| 3     | AUD-XFEAT-005                                                               | `fix(a11y): bọc dialog xác nhận cho xoá tài khoản + tắt webhook`           | e2e mới + `npx vitest run tests/components`       |
| 4     | AUD-CODE-008, AUD-CODE-009                                                  | `fix(posts): giữ lỗi thật khi submit lần 2, giữ nội dung khi lỗi validate` | test mới `posts/actions` + `post-form`            |
| 5     | AUD-CI-005                                                                  | `fix(ci): thêm đường dẫn PII vào merge_risk_paths`                         | `tay: merge_hard_reasons()` 7 đường dẫn khác `[]` |
| 6     | AUD-SEC-006 (cần test race Postgres thật, ưu tiên sau đợt trên)             | `fix(security): khoá workspace khi xoá tài khoản tránh mất owner`          | test race Postgres thật                           |
| defer | AUD-SEC-007, AUD-SEC-008 (chưa xác minh đối kháng — xác minh trước khi sửa) | —                                                                          | —                                                 |

Mỗi đợt ≤ 1 PR, mở nháp ngay khi Gate xanh (LOOP-STOP-031); PR đáy (#44) đang chờ merge/đóng PR #43 nên các đợt này làm ở nhánh/worktree cục bộ trước, mở PR tuần tự sau khi #44 thoát trạng thái nháp.

## 6. Nợ 🟢 giữ lại

| ID (đại diện)                                | Chủ           | Hạn | Lý do chưa sửa                                                         |
| -------------------------------------------- | ------------- | --- | ---------------------------------------------------------------------- |
| AUD-DATA-010 (giới hạn lưu trữ audit_events) | chủ dự án     | —   | câu hỏi pháp lý/DPIA, không phải bug — cần quyết định chính sách trước |
| AUD-CODE-010 (race reindex)                  | phiên kế tiếp | —   | có test tái hiện sẵn trong scratchpad, cần chuyển vào repo + sửa       |
| Phần còn lại của 75 mục 🟢                   | phiên kế tiếp | —   | mức thấp, không chặn phát hành; xem AUDIT-STATUS.md                    |
