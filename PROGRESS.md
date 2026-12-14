# PROGRESS.md — X-Workspace

## Đang làm

- **2026-12-14:** đã MERGED #105–#127 (không kể #111, #123 chỉ là tài liệu này). Công cụ khung: v3.40.0 (#105, #112, #115). Nhắn tin tin cậy (kế hoạch `docs/work/2026-12-06-reliable-messaging-agent/working.md`, trạng thái ở §12):
  - RM-01 (#106, migration 0030): `requestSend` đòi `expectedDraftVersion`, dấu vân tay yêu cầu, khoá tư vấn.
  - RM-02: kiểm đích/quyền (#110), module và tenant (#116), đồng thời trên PG thật (#117), tin khách mới sau lúc duyệt (#118, migration 0031).
  - RM-03: đối soát không tự xác nhận khi mơ hồ (#107), `maxPostRetries` (#108), `incomplete` thay `not_found` (#113), mức bằng chứng `evidence` (#114).
  - RM-04: thử lại hội thoại cũ từng lỗi (#119), cờ tệp đính kèm `messages.attachment_type` (#121, migration 0032).
  - RM-05 một phần: `src/conversations/reply-context.ts` dựng ngữ cảnh chỉ từ hội thoại đích (#122); khối "Cần xem trước khi trả lời" (#124); `requestSend` nhận `expectedContextRevision`, lệch → `context_changed` (#125, D-135).
  - RM-06 lõi (#126, D-136): `src/ai/reply-proposal.ts` + `src/conversations/ai-draft.ts` (`services.aiDrafts`) tạo nháp `source: "ai"`, kiểm nguồn/số liệu/rủi ro cao; test ranh giới đóng danh sách chỗ gọi mô hình. Nút "Nhờ AI gợi ý nháp" ở trang hội thoại (#127, D-137): chỉ hiện khi chưa có nháp mở.
  - Bán lẻ/module: #129 nhập CSV doanh số/tồn (RET-02, F-009, D-138, migration 0033); #130 trang Module và `retail.stores` bật/tắt được (D-139); #131 trang `/retail/import` (D-140 trần thân action 6 MB, D-141 miễn hẹp ô tệp ở `web-security.test.ts`).
  - #120: nghiên cứu SocialAPI `docs/research/2026-12-14-socialapi-dm-capabilities.md` (dữ kiện, mức bằng chứng, danh sách chưa xác minh).
- **Cần người:** #98 (release, check bắt buộc không chạy — người merge hoặc cấp `XT_RELEASE_TOKEN`); #101 (xw-4: đã merge main vào nhánh đầu, giữ vá review ở `xt.py` `_merge_eval`; chờ CI xanh và người duyệt — `merge_risk_paths` mở rộng làm gần như mọi PR cần review độc lập); `guard.py` vẫn bản 3.39.0 — chép từ tag v3.40.0 (`.xtemplates/README.md`). 68 MUST blueprint còn mở chủ yếu cần hạ tầng/người; RM-09 (pilot), RM-10 (tự gửi), RM-R1 cần khoá/tài khoản thật.
- **Cách làm PR:** `merge_actor: steward` — phiên không merge; PR ready thì CI chạy lại rồi steward merge. Mô tả PR phải có đủ `## Mục tiêu`, `## Bằng chứng`, `## Rủi ro và đường lùi` (`pr-policy`). Guard chặn force-push: nối nhánh phiên với remote cũ bằng `git merge -s ours`.
- **Mất theo container:** worktree cũ (race tài khoản, Haravan HMAC/D-095) không còn và chưa vào git; dựng lại từ `docs/work/2026-12-03-business-modules-plan/working.md` (migration kế tiếp sau `0033`).

## Tiếp theo

1. RM-05 còn lại: nguồn ngoài hội thoại (knowledge/evidence/chính sách) qua bộ lọc audience; bắt buộc `expectedContextRevision` (hiện tuỳ chọn) và gắn phiên bản nguồn/chính sách; xác thực cam kết (giao hàng/hoàn tiền) ngoài từ khoá rủi ro cao. Rồi RM-07 (UI so bản/nguồn; quyết chặn hay cảnh báo với lý do needs-human), RM-08 (eval, fault injection).
2. Còn dở của RM-02/03/04: takeover (cần phân biệt tin gửi lại của chính mình với nhân viên), đọc `status` tin đi để nâng mức bằng chứng delivery, `dm.deleted` (chỉ Instagram, hình dạng payload chưa xác minh), biên nhận đối chiếu (id lúc gửi ≠ id lúc liệt kê).
3. RET-04 Haravan (chỉ hàm HMAC), race xuất/xoá tài khoản: làm lại theo kế hoạch, kiểm `git log` so với `main` trước. RET-02 đã xong (CSV + giao diện).
4. F-008: acceptance cần khoá bot thật (đang `loop defer`).

## Quyết định

- Sổ quyết định tới **D-141** (số không tuần tự vì các nhánh dùng chung một kho số): D-124..D-137 thuộc đợt RM, D-138..D-141 bán lẻ/module. Kiểm `git show origin/main:docs/autopilot/DECISIONS.md | tail` trước khi thêm; dùng `xt.py loop decide`.

## Bàn giao phiên

- Nền: `main` @ `e290cef` (sau #131). Lệnh kiểm trước khi tin trạng thái PR/CI: `git fetch origin main`, `gh pr list`; `xt.py pr next --pr <N>` hỏi bước kế cho từng PR.
- Chưa xác minh: ngữ nghĩa 429 của `platform.*.rate_limit` khi gửi tin (`messaging.*` và `platform.*.throttled` đã rõ: không gửi, không tốn credit); hình dạng `content.media` của webhook và mọi mục ở mục 4 của tài liệu nghiên cứu SocialAPI; khoá tư vấn RM-01 mới kiểm trên PG 16 cục bộ/CI.
- Test PG thật: `request-send.integration.test.ts` từng `HookTimeoutError` 30 giây một lần ở CI (chạy lại xanh) — nếu lặp thì nâng timeout hoặc chia hook, đừng chỉ chạy lại.
- `docs/db/explain/*.txt` bị test sinh lại — không stage (`git checkout -- docs/db/explain`).
- Cần người: #98, #101, `guard.py`; D-095 Haravan cần app/khoá thật; hạ tầng/tài khoản thật theo `loop defer` D-033/D-045.
