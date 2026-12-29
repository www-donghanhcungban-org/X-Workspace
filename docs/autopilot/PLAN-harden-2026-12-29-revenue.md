# Kiểm lại dữ liệu doanh thu theo F-009

- [x] `T-700` Nhận diện cột doanh thu đã có. Thử lưu số nguyên đồng hai biên, số âm, số không, từ chối số lẻ và vượt biên. Mở lại các miễn trừ không còn đúng. (nguồn: T-687; files: BLUEPRINT.md, tests/config/baseline-floor.test.ts, tests/retail/csv-import.test.ts, tests/retail/csv-parse.test.ts) — Gate: `npx vitest run tests/config/baseline-floor.test.ts tests/retail/csv-parse.test.ts tests/retail/csv-import.test.ts`
