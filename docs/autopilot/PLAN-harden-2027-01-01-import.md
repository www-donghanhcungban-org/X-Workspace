# Giữ loại dữ liệu khi mất phản hồi nhập CSV

- [x] `T-776` Khóa gửi hai lần và cho chọn lại tệp sau mất phản hồi. Kiểm mẫu, ô tệp và bảng lỗi ở 320 px với cỡ chữ gốc 200%. (nguồn: FE-FORM-007; files: app/app/[workspaceId]/retail/import/forms.tsx, app/app/[workspaceId]/retail/import/page.tsx, e2e/retail-import.spec.ts, docs/autopilot/DECISIONS.md, docs/specs/F-009-retail-csv-import.md) — Gate: `npx vitest run tests/retail/csv-import.test.ts tests/config/form-action-binding.test.ts tests/config/form-aria-fence.test.ts`
