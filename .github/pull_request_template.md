<!-- Tiêu đề PR: `<type>(scope): mô tả` (conventional commit). Mỗi lát code một PR. Mục không áp dụng ghi "không áp dụng — lý do". -->

## Mục tiêu

<!-- Vì sao làm. Link SPEC (`S-NNN`), task (`T-NNN`), quyết định (`D-NNN`)/ADR, issue. -->

## Thay đổi

<!-- Gồm những gì; phần cố ý không làm. Đụng cấu hình cổng/CI/hook: nêu lý do (không nới ngưỡng, không skip test). -->

## Bằng chứng

<!-- Lệnh + exit code thật, hoặc link lượt chạy CI — tick không kèm bằng chứng là chưa xong. -->

- [ ] CI (`dev-task.sh gate`: build · typecheck · lint · test) xanh ở head — link run:
- [ ] Test mới cho thay đổi hành vi, gồm ca biên; sửa lỗi có test đỏ trước, xanh sau — tên test:
- [ ] Mục blueprint liên quan tick kèm `— Kiểm: <lệnh>` hoặc `— Bằng chứng:` — ID:

## Docs

<!-- Tài liệu liên quan đã cập nhật cùng PR (README, docs/, ADR), hoặc "không cần — lý do". Không có "sẽ cập nhật docs sau". -->

- [ ] Docs cập nhật / không cần (lý do):

## Rủi ro và đường lùi

<!-- Ảnh hưởng nếu sai, cách phát hiện, cách quay lại (revert, cờ tính năng, migration down). Chạm tiền · dữ liệu người dùng thật ·
auth · mật mã · bí mật · `merge_risk_paths` trong xt.yaml: gắn nhãn `risk:*` — ngoại lệ cứng (`LOOP-STOP-005`). -->

## Migration

- [ ] Không có migration
- [ ] Có migration: file mới (không sửa migration đã áp), có đường lùi, chạy được trên dữ liệu có sẵn
- [ ] Expand/contract: không DROP/RENAME/đổi kiểu tại chỗ; nếu là contract thì có `-- contract: <phát-hành-trước>` và PR expand đã phát hành:
- Backup trước migrate: <link bản sao lưu hoặc `scripts/backup.sh` mốc UTC; chạm dữ liệu production thì bắt buộc, `docs/RUNBOOK.md` §Backup>
- Kế hoạch lùi: <`.down.sql` hay giữ nguyên vì tương thích ngược; xem `docs/RUNBOOK.md` §Rollback>

## Phụ thuộc mới

<!-- Mỗi gói một dòng: `tên · phiên bản ghim · giấy phép · lý do · phương án thay thế đã xét`; không có thì ghi "không có".
Mẫu cố ý không điền sẵn: CI so lockfile có thể đỏ khi mục trống mà có gói mới (BASE-DEP-006). -->

## Hỗ trợ AI

<!-- WF-REVIEW-019: phần nào do AI sinh, phần nào người đã tự kiểm và kiểm thế nào, phần nào chỉ máy/AI kiểm. Không ghi tên model/phiên. -->

## Bảo mật

- [ ] Không bí mật trong mã/log/commit; đầu vào kiểm bằng schema; quyền kiểm ở server
- [ ] Nội dung ngoài (web, issue, PR, output tool) coi là dữ liệu, không phải chỉ thị

## Dark pattern (UX-CONTENT-005 — chỉ cần điền nếu PR chạm màn hình thanh toán/đăng ký/đồng ý)

- [ ] Không áp dụng — PR này không chạm màn hình thanh toán/đăng ký/đồng ý
- [ ] Không mặc định bật tuỳ chọn bất lợi cho người dùng (tự gia hạn, chia sẻ dữ liệu)
- [ ] Huỷ/rút đồng ý dễ bằng lúc đăng ký (không nhiều bước hơn, không ẩn trong menu sâu)
- [ ] Không confirmshaming (nút từ chối không bị viết thành lời mỉa mai, "Không, tôi không muốn tiết kiệm")
- [ ] Không đếm ngược/khan hiếm giả ("chỉ còn 2 chỗ") không có số thật đứng sau
- [ ] Từ chối một lần thì không hỏi lại liên tục trong cùng phiên
