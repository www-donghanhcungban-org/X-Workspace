# Hoàn thiện ghi nguồn skill và bảo toàn nội dung khi gửi biểu mẫu

Nền `843ec6b5`. Kết thúc phần CMP-LIC-004 đã chẩn đoán ở FB-009, sau đó xử lý lỗi mất nội dung trong sổ audit. Mỗi PR có thể hoàn tác riêng. Kiểm tra với PostgreSQL tạm, chỉ dùng dữ liệu thử. Các phát hiện còn lại giữ trong sổ audit, kể cả trường hợp phản hồi truyền giữa chừng bị cắt (AUD-CODE-034).

## Task

- [x] `T-660` Đối chiếu từng skill với nguồn đã ghim và khai giấy phép tại thư mục con. Skill thiếu nguồn hoặc SBOM có giấy phép chưa xác định phải bị phát hiện (nguồn: blueprint:CMP-LIC-004; files: .claude/skills/, NOTICE, tests/config/licenses.test.ts, BLUEPRINT.md) — Gate: `npx vitest run tests/config/licenses.test.ts tests/config/process-tooling.test.ts`
- [x] `T-647` Ngăn gửi sớm trên trang Tài liệu và Module trước khi mã tải xong. Khi mất kết nối giữ nguyên nội dung, báo trạng thái chưa rõ, cho thử lại sau khi có mạng (nguồn: audit:AUD-CODE-032, audit:AUD-CODE-033; files: app/_components/, app/app/, e2e/documents.spec.ts, tests/app/) — Gate: `npm run e2e -- e2e/documents.spec.ts --workers=2`
- [x] `T-650` Bỏ nháp phản hồi chậm thì không được gõ chữ sắp bị mất. Mở lại ô khi yêu cầu lỗi (nguồn: audit:AUD-CODE-035; files: app/app/, tests/app/, e2e/conversations.spec.ts) — Gate: `npx vitest run tests/app/draft-forms.test.tsx`
- [x] `T-651` Sau khi lưu nháp mới mất phản hồi, sửa và lưu lại không tạo hai nháp. Không ghi đè nháp đã thay đổi (nguồn: audit:AUD-CODE-036; files: app/app/, src/actions/, tests/actions/, tests/forms/, e2e/conversations.spec.ts) — Gate: `npm run e2e -- e2e/conversations.spec.ts --workers=2`
- [ ] `T-661` Xác minh guard phân loại đúng đường dẫn thư mục kiểm thử trước khi kiểm lại bảy mục CMP-PRIV-010, AI-GUARD-001/004/008, AI-APP-003/007 và AI-RAG-002. Giữ nguyên quy tắc an toàn khi rà FB-012 (nguồn: docs/xtemplates-feedback/FB-012.md) — Gate: `python3 .xtemplates/scripts/xt.py guard-check -- 'npx vitest run tests/ai tests/eval tests/search'`
