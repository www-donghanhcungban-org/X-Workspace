# Kiểm lại bằng chứng blueprint

- [x] `T-664` Tách lệnh kiểm và chú thích ở 20 mục báo lỗi định dạng còn lại sau T-662. Giữ kiểm thử thực thi, ghi nguồn CI rõ ràng (nguồn: BLUEPRINT.md; files: BLUEPRINT.md, tests/config/) — Gate: `npx vitest run tests/config/blueprint-evidence.test.ts`
- [x] `T-665` Kiểm bằng chứng cho task đã đánh dấu trong dự án tạm, bỏ phụ thuộc nhật ký riêng của T-510 (nguồn: blueprint:LOOP-DESIGN-003, blueprint:LOOP-ORCH-004; files: BLUEPRINT.md, .xtemplates/tests/) — Gate: `python3 .xtemplates/tests/test_loop_evidence.py`
