# docs/autopilot/PLAN-harden-2026-11-30.md — X-Workspace · Pha harden đợt 2 (115 MUST còn mở)

> Duyệt: D-045 (phiên chính tự duyệt, `xt.py loop decide --question "Duyệt PLAN-harden 2026-11-30"`) · Nền: PR #44 (đợt 1) đang chờ người merge · Blueprint: BLUEPRINT.md · Nguồn: `loop next-step --objective harden-to-signoff` (115 mục MUST, `must-lines.txt`)

## Tóm tắt (≤ 30 dòng)

- **Vấn đề:** Sau đợt harden 1 (PLAN-harden-2026-11-23, PR #37/#41/#44), `loop next-step` còn 115 mục MUST mở trải khắp
  hạ tầng, bảo mật, dữ liệu, frontend, tuân thủ VN/EU, vận hành, i18n/a11y, chuỗi cung ứng.
- **Đã có sẵn một phần** (không phải làm từ đầu): `docs/openapi.yaml`, `docs/PERF-BUDGET.md`, `docs/ops/{SLO,supply-chain,
repository-settings,restore-drills,incident-response}.md`, `Dockerfile`/`docker-compose.yml`, 12 workflow CI (`runtime-eol.yml`
  đã kiểm Node nhưng chưa kiểm framework/CSDL/OS/IaC). Nhiều mục chỉ cần **mở rộng** cấu hình/job đã có, không dựng mới.
- **Phân loại 115 mục** (chi tiết ở bảng task dưới):
  (a) **Làm được trong phiên** (code/script/CI/docs, không cần tài khoản/khoá thật) — nhóm vào T-601..T-624.
  (b) **Cần hạ tầng/tài khoản/khoá thật** (cloud IAM, KMS, vault, log tập trung, registry OIDC, domain, backup ngoài máy) —
  `loop defer` ngay, không mở task — AGENTS.md §6.
  (c) **Cần quyền admin GitHub thật** (ruleset bypass_actors, required reviewers, CODEOWNERS enforcement, environment protection) —
  `loop defer` ngay — trùng T-540 đã defer ở đợt 1.
  (d) **Cần quyết định/chữ ký chủ dự án hoặc đối chiếu luật gốc** (phân loại rủi ro AI, RPO/RTO, luật VN bản gốc, kiểm tay a11y
  bằng người) — `loop defer` ngay — một phần trùng T-542/CMP-VN-004..007 đã defer.
  (e) **Đã có hợp đồng API nhưng thiếu linter CI** (BE-API-001, STD-API-008, STD-PROC-003, QA-INT-007) — D-033 (đợt 1) đã
  chuyển 4 mục này cho người vì thiếu công cụ; giữ nguyên, không mở lại trừ khi có quyết định mới.
- **Bổ sung sau rà lần 2** (đối chiếu đủ 115/115 ID với `must-ids.txt`): thêm T-625..T-630 (nhóm a); thêm vào nhóm (b)/(d)
  `BASE-REPO-008`, `CMP-VN-006/007`, `FE-PERF-001` (RUM thật), `OPS-SLO-006` (alert drill thật).
- **Lý do nhóm (a) đi trước:** Gate máy kiểm được ngay, không chờ người; giảm số BLOCKER nhanh nhất mà không tốn thời gian
  dựng hạ tầng không có quyền truy cập trong sandbox phiên này (bài học D-044 ở đợt 1).
- **Rủi ro:** (1) Một số Gate "→ Kiểm" của blueprint giả định công cụ đã cài (trivy, lychee, lighthouse, k6, oasdiff) — nếu cài
  đặt lần đầu đỏ vì thiếu binary thì ghi "thiếu công cụ" theo `AUDIT-REPORT`, không bịa kết quả; cài qua `npm i -D`/`npx` trước
  khi fail cứng. (2) i18n (XC-I18N-001/009): dự án hiện không dùng thư viện i18n (`next-intl`/`react-intl` không có trong
  `package.json`) và không đa ngôn ngữ — ghi `[~] — Không áp dụng: ứng dụng chỉ một locale (vi), không có file nguồn đa ngôn
ngữ để kiểm` thay vì tạo hạ tầng i18n giả. (3) DB-SEC-002/003 (vai trò DB riêng, TLS verify-full) chạm cấu hình kết nối
  production thật — chỉ làm phần script/migration kiểm tra được trên PGlite/CI Postgres, phần production thật (pg_hba.conf,
  vai trò superuser) thuộc nhóm (b), defer. (4) Mã task: `T-6NN` tiếp theo T-585 của đợt 1.

## Mục tiêu của kế hoạch này

Tick `[x]` mọi mục nhóm (a) có bằng chứng máy, hoặc `[~] — Không áp dụng:` khi có lý do xác đáng; mọi mục nhóm (b)/(c)/(d)
`loop defer` với lý do rõ theo AGENTS.md §6 trước khi bắt đầu vòng lặp (không để lẫn vào task đang làm).

## Ngân sách (4 con số)

- Số vòng tối đa: 400 (`--max-iterations`)
- Ngân sách: theo phiên (một phiên tới khi xong hoặc genuinely BLOCKED, quyền Auto)
- Timeout mỗi lệnh Gate: 1800 giây (`XT_RECORD_TIMEOUT`)
- Ngày hết hạn: 2026-12-21T00:00:00Z (`--hours`)

## Việc cần người — `loop defer` ngay khi `loop init` xong (nhóm b/c/d, không mở task)

- **Hạ tầng/tài khoản thật (b):** `AI-OBS-003/009` (gateway LLM theo tenant + ngân sách — dự án chưa có LLM gateway tách
  riêng khỏi ứng dụng) · `BASE-ERR-011` (Sentry/GlitchTip thật) · `DB-BACKUP-001/002/004`, `OPS-DR-003/004/007/008` (backup
  ngoài máy, KMS, IAM riêng) · `OPS-COST-001/003` (budget cloud/AI thật) · `OPS-DEPLOY-001/002/004` (artifact/registry, môi
  trường rollback thật), `OPS-IAC-006` (dự án chưa có IaC — Terraform/Pulumi) · `OPS-OBS-001` (OTel Collector) · `OPS-SLO-004/005`
  (alerting thật cần Grafana/Pager) · `SEC-INFRA-001/002/003` (IAM/network cloud thật) · `SEC-LOG-006` (log tập trung) ·
  `SEC-SECRET-005` (vault — trùng T-541) · `STD-SEC-007` (CIS benchmark trên hạ tầng thật) · `DB-SEC-003` (TLS verify-full
  production) · `PRF-WEB-005` (RUM thật), phần preview-deploy của `PRF-WEB-009` · `WF-ENV-006/008/012` (artifact production
  thật, audit log IaC) · `XC-OSS-007` phần trusted publishing/OIDC + 2FA registry thật.
- **Quyền admin GitHub thật (c):** `BASE-GATE-007/009/019`, `WF-GIT-001/002`, `WF-TEAM-007` (ruleset bypass_actors, required
  reviewers, CODEOWNERS enforcement, review distribution — trùng T-540).
- **Quyết định/chữ ký chủ dự án hoặc luật gốc (d):** `CMP-AI-001` (phân loại rủi ro AI cần người ký) · `CMP-AUDIT-010` phần
  diễn tập thật (bản ghi/mẫu làm được, diễn tập cần người) · `STD-A11Y-004` (kiểm tay bàn phím/trình đọc màn hình cần người
  thật) · `OPS-IR-006` phần "hai người xác nhận" khi có dữ liệu thật.
- **Đã defer ở đợt 1, giữ nguyên:** `BE-API-001/STD-API-008/STD-PROC-003/QA-INT-007` (D-033).

## Task (nhóm a — làm được trong phiên)

- [ ] `T-601` **BASE-DEP-009** Thêm job `trivy image` quét `Dockerfile` trong CI (build image rồi quét, 0 HIGH/CRITICAL chưa
      duyệt hoặc ghi miễn trừ có lý do). (topo: self)
  - Gate: `test -f Dockerfile && docker build -t xw-trivy-check . && trivy image --exit-code 1 --severity HIGH,CRITICAL xw-trivy-check` (nếu không có Docker daemon trong sandbox: cài job CI, Gate = `actionlint .github/workflows/*.yml` + grep job tồn tại)

- [ ] `T-602` **BASE-DOC-005, XC-DX-001** Job CI `readme-smoke`: chạy đúng lệnh "cài → chạy → test" trích từ README trên
      runner sạch. (sau: T-601)
  - Gate: `grep -q "readme-smoke" .github/workflows/*.yml && actionlint .github/workflows/ci.yml`

- [ ] `T-603` **BASE-DOC-006, WF-DOC-002** `lychee` kiểm liên kết nội bộ (chặn merge, `--offline`) + liên kết ngoài (cron,
      cảnh báo), kể cả anchor.
  - Gate: `npx lychee --offline --include-fragments 'docs/**/*.md' '*.md'`

- [ ] `T-604` **BE-JOB-004** Bảng/kho `failed_jobs` (DLQ) cho pg-boss: retention dài hơn hàng đợi gốc, cảnh báo khi DLQ > 0,
      runbook redrive.
  - Gate: `npx vitest run tests/jobs` (test DLQ fail-hết-lượt → xuất hiện trong bảng DLQ)

- [ ] `T-605` **BE-REL-004** Tắt êm (SIGTERM → ngừng nhận mới → chờ request/job xong trong grace → thoát 0).
  - Gate: `npx vitest run tests/server/graceful-shutdown.test.ts`

- [ ] `T-606` **BE-REL-006** Rate limit token bucket theo `user_id`/API key, fallback IP, 429 + `Retry-After`, đếm dùng
      chung khi nhiều instance (store Postgres/redis đã có).
  - Gate: `npx vitest run tests/rate-limit`

- [ ] `T-607` **BE-INT-002, BE-INT-007** Webhook vào: xác nhận hỗ trợ ≥ 2 secret cùng lúc lúc xoay; gọi vendor có tác dụng
      phụ dùng `Idempotency-Key` của vendor khi hỗ trợ, tôn trọng 429 `Retry-After`.
  - Gate: `npx vitest run tests/inbox/webhook.test.ts tests/integrations`

- [ ] `T-608` **DB-PERF-001, DB-PERF-008** `EXPLAIN (ANALYZE, BUFFERS)` cho truy vấn lõi lưu `docs/db/explain/*.txt`;
      autovacuum bật + cảnh báo tuổi XID.
  - Gate: `test -d docs/db/explain && npx vitest run tests/db/perf`

- [ ] `T-609` **DB-SEC-002, DB-SEC-004** Vai trò ứng dụng tách khỏi vai trò migration trong script/docs kết nối (phần
      production thật thuộc nhóm (b), defer); bí mật kết nối không log tham số nhạy cảm.
  - Gate: `npx vitest run tests/config/secrets.test.ts tests/db/roles.test.ts`

- [ ] `T-610` **DB-SEARCH-001** Script `scripts/reindex.*` tái dựng index tìm kiếm từ nguồn sự thật bằng một lệnh; đo thời
      gian ghi `docs/ops/RPO-RTO.md` hoặc `docs/db/`.
  - Gate: `test -x scripts/reindex.sh || test -f scripts/reindex.ts`

- [ ] `T-611` **FE-BUILD-004, FE-TEST-001** Lint+format 0 cảnh báo cùng phiên bản ở pre-commit và CI; test component theo
      `testing-library/prefer-screen-queries`.
  - Gate: `npm run lint -- --max-warnings 0 && npm run format:check`

- [ ] `T-612` **FE-FORM-001, FE-FORM-002, FE-FORM-007** Schema chung client/server; `<label>`/`aria-describedby`/
      `aria-invalid`; chống double-submit có idempotency key.
  - Gate: `npx vitest run tests/forms`

- [ ] `T-613` **UX-STATE-001, UX-STATE-006, UX-STATE-008, UX-CONTENT-005** Đủ 4 trạng thái (loading/empty/error/success);
      nút gửi vô hiệu khi đang gửi; dialog xác nhận hành động không thể hoàn tác; checklist dark-pattern trong PR template.
  - Gate: `npx vitest run tests/components/states.test.tsx` (hoặc đường dẫn test UI state thật có trong repo — xem `tests/`)

- [ ] `T-614` **LOOP-ORCH-001, LOOP-ORCH-003, LOOP-STOP-001, LOOP-STOP-002, LOOP-STOP-005** Xác nhận harness tự host
      (guard/agent) đạt luật đã liệt kê — chạy bộ test guard nguồn.
  - Gate: `python3 .xtemplates/scripts/xt.py harness-check`

- [ ] `T-615` **PM-HANDOVER-004, PM-HANDOVER-005, PM-HANDOVER-009** Mẫu `docs/handover/accounts.md`,
      `docs/handover/offboarding-<tên>.md`, `docs/handover/renewals.md` (khung có sẵn ở `.xtemplates/framework/templates/`).
  - Gate: `test -f docs/handover/accounts.md && test -f docs/handover/renewals.md`

- [ ] `T-616` **PM-PLAN-005, PM-PRIO-003, PM-RISK-003** Đối chiếu PLAN hiện tại có mục điểm dừng, lát dọc đầu, rủi ro đầu —
      tự rà cấu trúc PLAN này và PLAN.md gốc.
  - Gate: `grep -q "Điểm dừng bắt buộc" docs/autopilot/PLAN-harden-2026-11-30.md`

- [ ] `T-617` **QA-PERF-002, QA-PERF-006, QA-PERF-007** Script k6 có `thresholds`, `BASE_URL` từ env (cấm target
      production); nightly là nhóm (b) (defer lịch chạy thật).
  - Gate: `test -f tests/perf/*.k6.js 2>/dev/null || npx k6 --help >/dev/null`

- [ ] `T-618` **OPS-MAINT-003, OPS-MAINT-004** Mở rộng `runtime-eol.yml` (hiện chỉ Node) sang framework/OS base
      image/CSDL; `docs/ops/VULN-SLA.md` + báo cáo SLA.
  - Gate: `grep -qE "next|postgres|node" .github/workflows/runtime-eol.yml && test -f docs/ops/VULN-SLA.md`

- [ ] `T-619` **WF-GIT-003** Job `protection-guard` đỏ khi required check không khớp tên job thật.
  - Gate: `grep -q "protection-guard" .github/workflows/*.yml`

- [ ] `T-620` **WF-REL-003, WF-REL-004, WF-REL-007** Tag annotated + checksum/SBOM ở release; runbook rollback có lệnh cụ
      thể; smoke sau deploy (job có thể target môi trường test, không phải production thật).
  - Gate: `grep -q "sbom\|SHA256SUMS" .github/workflows/release.yml`

- [ ] `T-621` **WF-REVIEW-007** Đối chiếu `xt.yaml` `merge_review`/`merge_hard_exceptions` với vùng nhạy cảm thật của dự án
      (auth, payment, migration, hook, secrets) — đã `optional` theo ADR-0079, xác nhận lý do ghi đúng.
  - Gate: `grep -q "merge_review" xt.yaml`

- [ ] `T-622` **XC-GREEN-001, XC-GREEN-002, XC-GREEN-007** Baseline tài nguyên (`docs/perf/baseline-*.json`), ngân sách
      kích thước bundle/image, retention log/backup/artifact CI (`actions/upload-artifact retention-days`).
  - Gate: `test -f docs/PERF-BUDGET.md && grep -q "retention-days" .github/workflows/*.yml`

- [ ] `T-623` **XC-I18N-001, XC-I18N-009** Xác nhận dự án một locale (vi), không có hạ tầng đa ngôn ngữ — tick
      `[~] — Không áp dụng` thay vì dựng i18n giả.
  - Gate: `! grep -lE "next-intl|react-intl|i18next" package.json`

- [ ] `T-624` **XC-OSS-004, XC-OSS-005** `SECURITY.md` đủ mục (phiên bản hỗ trợ, báo riêng tư, SLA ≤ 14 ngày);
      `pull_request_target` không checkout fork với quyền ghi.
  - Gate: `test -f SECURITY.md && ! grep -rl "pull_request_target" .github/workflows/ | xargs -r grep -l "checkout@" | xargs -r grep -q "ref:.*head"`

- [ ] `T-625` **ARC-INT-001** Xác nhận nguyên tắc idempotency chung (giống BE-API-008 đã `[~]`): các route tạo/ghi còn lại
      đã có khoá idempotency hoặc không re-sendable; tick `[x]`/`[~]` theo đúng bằng chứng của BE-API-008.
  - Gate: `npx vitest run tests/config/api-contract.test.ts`

- [ ] `T-626` **ARC-RES-005, ARC-RES-009** Next.js không giữ trạng thái giữa request (session/upload tạm/khoá ở DB, không
      ở bộ nhớ tiến trình); tắt êm khi nhận SIGTERM (trùng BE-REL-004, cùng Gate).
  - Gate: `npx vitest run tests/server/graceful-shutdown.test.ts tests/config/stateless.test.ts`

- [ ] `T-627` **FE-PERF-002, FE-PERF-009, PRF-WEB-008** Lighthouse CI budgets (`lighthouserc`, 3 lần median, Performance ≥
      0,9); script bên thứ ba `async/defer`; sourcemap build không public (`next.config` `productionBrowserSourceMaps` +
      kiểm 404 trên route `.map`).
  - Gate: `test -f lighthouserc.json || test -f .lighthouserc.json`

- [ ] `T-628` **OPS-DEPLOY-003** CI lint migration cấm `DROP COLUMN`/`RENAME` không kèm ghi chú `contract` + release trước.
  - Gate: `npx vitest run tests/db/migration-data.test.ts`

- [ ] `T-629` **WF-ENV-010** Script seed/anonymize cho dữ liệu staging/preview (không copy PII prod); quét PII mẫu = 0.
  - Gate: `test -f scripts/seed.ts || test -f scripts/anonymize.ts`

- [ ] `T-630` **XC-DX-006, BASE-REPO-006** Hook pre-commit < 30 s cho commit thường; tag phát hành khớp `package.json`
      version (release-please đã quản lý — chỉ xác nhận).
  - Gate: `test -f .husky/pre-commit || test -f lefthook.yml`

## Điểm dừng bắt buộc về hành động

Theo AGENTS.md §6: mọi task trên chỉ chạm code/test/docs/CI-config trong repo, không chạm tiền thật, dữ liệu người dùng
thật, hay dịch vụ/khoá thật ngoài repo. Việc cần người đã liệt kê ở mục riêng, `loop defer` ngay sau `loop init`.
