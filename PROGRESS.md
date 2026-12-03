# PROGRESS.md — X-Workspace

## Đang làm

### Kế hoạch các mảng vận hành chuỗi + bật/tắt module — 2026-12-03

- Theo ảnh "AI skill map" (9 mảng) của chủ dự án: [kế hoạch](docs/work/2026-12-03-business-modules-plan/working.md), [nghiên cứu có nguồn](docs/research/2026-12-03-business-chain-modules.md), ADR-0009 (đề xuất), D-062. Nhánh `seeker/pensive-ramanujan-515jmm`.
- Chỉ tài liệu; chưa code. Lát kế: MOD-00 (spec F-006, dòng SCOPE.md, registry + `workspace_features` + `requireFeature`).

### Bổ sung kế hoạch tin nhắn — 2026-12-01

- Theo yêu cầu đưa kế hoạch vào repo: thêm [roadmap Zalo/Facebook/TikTok/Shopee](docs/work/2026-12-01-multichannel-messaging-plan/working.md) và [nghiên cứu có nguồn](docs/research/2026-12-01-multichannel-messaging.md), quyết định D-052. Nhánh: `docs/multichannel-messaging-plan-2026-12-01`.
- Nền đã đối chiếu: `main` tại `8366c30c65ec76e77e9314f13b2a533c0d43d4fe`; PR #18 và #44 đã merge. Các mục bàn giao harden bên dưới là lịch sử của phiên trước, không phải trạng thái PR hiện tại.
- Cập nhật tài liệu và sửa clock của một test lịch đăng SocialAPI đã lỗi theo ngày; không đổi logic ứng dụng, chưa thêm native adapter, chưa thay scope MVP, chưa chạy tài khoản thật. Lát đầu triển khai là MC-01: xác nhận kênh/quyền pilot và cập nhật PROJECT/SCOPE/spec. Giữ ADR-0002/0007 và D-039/D-040.
- Bằng chứng kiểm và trạng thái PR của lát tài liệu được ghi trong PR; không coi kiểm tài liệu là nghiệm thu live connector.

### Bàn giao harden từ phiên trước

- Vòng harden đợt 2: `docs/autopilot/PLAN-harden-2026-11-30.md` (D-045). Nhóm (a) 30 task: T-601..T-630 xong
  hoặc đã xử lý đúng cách (chi tiết ở Quyết định); chỉ còn **T-614** mở một phần (phần tự sửa được đã làm, phần
  `coordinator.md` cần người gỡ — `loop defer`, ADR-0003) và **XC-DX-006** (pre-commit < 30s) ghi nợ thật (D-051),
  không waiver giả.
- Vừa sửa một lỗi hệ thống quan trọng: nhiều mục `[~]` trong BLUEPRINT.md dùng sai định dạng ghi chú "Không áp
  dụng"/"Miễn" (thiếu dấu `—` ngay trước, hoặc đặt trước `· Nguồn:` cuối dòng thay vì sau) khiến
  `xt.py blueprint-status` báo "Miễn trừ không hợp lệ" cho ~25 mục — đã rà và sửa toàn bộ, `blueprint-status`
  sạch (không còn dòng "✗ Miễn trừ không hợp lệ").
- Nhóm (b)/(c)/(d) (~45 mục blueprint: hạ tầng/tài khoản thật, quyền GitHub admin, quyết định chủ dự án/pháp lý,
  đã deferred ở D-033 trước) đều `loop defer` ngay từ đầu đợt, không mở task.
- PR #44 (nháp) đang gom các commit của đợt 1 + đợt 2 trên `fix/reconcile-framework-upgrade`, chờ PR #43 theo
  `LOOP-STOP-031`.
- Thêm trong đợt 2 (T-610 trở đi, chi tiết ở Quyết định): reindex search (T-610), bộ test component (T-611),
  schema/aria PostForm (T-612), ConfirmSubmitButton (T-613), harness-check settings fix (T-614 một phần), handover
  docs (T-615), k6 smoke (T-617), runtime-eol mở rộng + VULN-SLA.md (T-618), annotated tag + SBOM release (T-620),
  merge_risk_paths (T-621), ngân sách ảnh container + Lighthouse CI (T-622/T-627), SECURITY.md + THIRD-PARTY.md
  (T-624), seed.ts demo (T-629).

## Tiếp theo

1. Xác nhận gate-fast xanh trên lô T-622..T-630 (đang chạy lúc ghi file này), commit + push.
2. Xong đợt 2: `/audit delta`, trả nợ review, `release-check --json` → `loop next-step`, GO-NO-GO (§5 người ký).
3. **Cần chủ dự án merge hoặc đóng PR #43** (release 1.0.2, bot) — PR #44 bị khoá nháp chờ đúng nó (`LOOP-STOP-031`).
4. Sau khi #43 xong: `gh pr ready 44`, rồi người merge **PR #44** (`merge_autonomy: L1` — máy không tự merge).
5. T-521/T-524/T-550 (e2e cục bộ, đợt 1): cài lại Playwright system deps khi có quyền `sudo apt`, đối chiếu D-044.
6. Dọn (không phải git, không ảnh hưởng repo): Postgres tạm cổng 55433 và 55434 (`xw-reindex-verify`), thư mục
   `.tmp-verify/` ở gốc repo (untracked, đừng `git add`) — cleanup bị chặn bởi permission trong phiên, còn lại.
7. XC-DX-006 (D-051): tìm cách thu hẹp `test_fast` an toàn (không bỏ sót test đọc-file-qua-fs) cho pre-commit nhanh hơn.

## Quyết định

- D-001..D-034, D-042, D-044 ở `docs/autopilot/DECISIONS.md` (đợt 1). D-045: duyệt PLAN-harden-2026-11-30 (đợt 2,
  115 mục MUST), chia nhóm (a) làm trong phiên / (b)(c)(d) defer ngay.
- D-046/D-047 (T-612/T-613): phạm vi tham chiếu 1 form (PostForm)/1 hành động (xoá kết nối), không làm hết mọi
  form/Storybook trong cùng task — tách lát.
- D-048 (T-620): annotated tag qua REST API (`git tags` + `PATCH refs/tags`), không force-push nhánh.
- D-049 (T-621): thêm `merge_risk_paths` cho 3 vùng nhạy cảm thật không khớp mẫu chung của khung (secret-box.ts,
  evidence/\*, webhook.ts).
- D-050 (T-627): license-policy — PSF-2.0 (argparse, OSI permissive) vào `allow`; exception có hạn cho
  `sentry` (FSL-1.1-Apache-2.0, transitive qua @lhci/cli, chỉ devDependency CI, nhánh không được gọi).
- D-051 (T-630/XC-DX-006): KHÔNG thu hẹp `test_fast` sang `vitest related`/`--changed` vì sẽ bỏ sót test đọc file
  qua `fs.readFileSync` (không nằm trong đồ thị import tĩnh) — ưu tiên đúng/an toàn hơn tốc độ, ghi nợ thật.
- T-601..T-630 (đã tick `[x]`/`[~]` trong BLUEPRINT + PLAN, bằng chứng ở `.autopilot/evidence/T-6NN.json`): xem
  nội dung từng mục trong PLAN-harden-2026-11-30.md; mỗi dòng `[~]` có ghi chú "Không áp dụng: …" nêu rõ phần
  chưa làm và lý do (hạ tầng thiếu / quyền admin GitHub / quyết định tự duyệt scope).
- Lỗi thật đã sửa trong đợt 2: PLAN multi-line task làm mất Gate (parser `xt.py` chỉ đọc một dòng); migration SQL
  nhiều câu cần `--> statement-breakpoint`; định dạng ghi chú "Không áp dụng" trong BLUEPRINT.md sai vị trí/thiếu
  dấu gạch ngang khiến `blueprint-status` không nhận ra (sửa ~25 mục, xem "Đang làm").

## Bàn giao phiên

- Nền: `main` @ `541928a`; nhánh làm việc `fix/reconcile-framework-upgrade` (PR #44). Lệnh kiểm:
  `.xtemplates/scripts/dev-task.sh gate-fast` — đang chờ kết quả lô cuối (T-622..T-630) lúc ghi file này.
- Chưa xác minh: SocialAPI và GitHub với khoá thật; Dockerfile/compose chưa build thật qua Docker daemon thật
  trên môi trường triển khai thật (chỉ build cục bộ trong sandbox cho Trivy/đo kích thước ảnh); các thẻ AC trong
  `e2e/` chưa chạy ở phiên này; luật VN (Luật 91/2025, NĐ 356/2025) mới đối chiếu nguồn thứ cấp, chưa với bản gốc;
  Lighthouse CI (`lighthouserc.json`) chưa chạy thật trong sandbox này — `chrome-launcher` rơi về Windows Chrome
  qua WSL interop (không kết nối lại được vào mạng WSL), cài Chrome Linux riêng bị permission classifier của
  phiên chặn (nhóm "Undermining Oversight") — cổng thật sẽ xác nhận khi CI (`ubuntu-latest`) chạy PR.
- Cần người (đã `loop defer` ở D-033 và D-045, xem `docs/autopilot/PLAN-harden-2026-11-30.md` mục "Việc cần
  người"): khoá/tài khoản thật (SocialAPI, GitHub admin), quyết định pháp lý/VN, duyệt GO-NO-GO, oasdiff/redocly,
  gỡ `tools:` của `.claude/agents/coordinator.md` (T-614, ADR-0003 — guard chặn agent tự gỡ năng lực agent).
