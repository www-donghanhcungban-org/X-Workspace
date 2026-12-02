# PLAN-harden 2026-12-02 — đồng bộ khung và soát cổng phát hành

> Duyệt: D-053 (phiên chính tự duyệt) · Pha harden · Blueprint: BLUEPRINT.md

Tiếp nhận phần thay đổi chạy được từ X-Templates v3.39.0 theo ADR-0003. Giữ L3, hàng đợi FIFO và quyền merge ngoại lệ cứng của chủ dự án. Đối chiếu lại sổ audit và bằng chứng phát hành trên nhánh đang chạy.

## Task

- [x] `T-631` Đồng bộ công cụ, hook và tài liệu liên quan từ X-Templates v3.39.0 vào fork dự án, kiểm cổng L3 và giữ hành vi nghiệm thu hiện có (files: .xtemplates/, .claude/hooks/, CHANGELOG.md, PROGRESS.md) — Gate: `.xtemplates/scripts/dev-task.sh gate-fast`
- [ ] `T-632` Kiểm lại các mục audit còn mở, sàn harden và từng hàng cổng phát hành. Cập nhật mục đã có bằng chứng, đưa mục FAIL còn xử lý được vào đợt kế (sau: T-631) — Gate: `python3 .xtemplates/scripts/xt.py audit check docs/ops/AUDIT-STATUS.md --strict`
- [ ] `T-633` Xác nhận quyền app và tài khoản thử để chốt kênh nhắn tin đầu tiên theo MC-01 (trước MC-02) — Gate: `python3 .xtemplates/scripts/check-links.py docs/work/2026-12-01-multichannel-messaging-plan/working.md`

MC-01 yêu cầu bằng chứng quyền trên app và tài khoản thử. Kiểm liên kết chỉ chứng minh tài liệu còn truy cập được. Các kiểm tra production dùng tài khoản, dữ liệu hoặc hạ tầng thật và việc ký GO/NO-GO theo quyền hiện có.
