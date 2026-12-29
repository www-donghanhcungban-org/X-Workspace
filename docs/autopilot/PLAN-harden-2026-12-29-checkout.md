# Không giữ thông tin xác thực Git sau checkout chỉ đọc

- [x] `T-709` Tắt lưu thông tin xác thực ở ba bước checkout chỉ đọc. (nguồn: AUD-CI-001; files: .github/workflows/codeql.yml, .github/workflows/dependency-review.yml, .github/workflows/release.yml, tests/config/ci-security.test.ts) — Gate: `npx vitest run tests/config/ci-security.test.ts tests/config/dependency-hygiene.test.ts`

Trên 6b157c50, ba ca mới đều thất bại. Sau sửa, 21 ca đạt. Phân tích YAML của 31 bước checkout cho thấy chỉ job tag trong release-tag.yml còn giữ thông tin xác thực để fetch và đẩy tag. Giữ nguyên quyền và các kiểm tra bắt buộc. Cần review tại head khi mở PR.
