# Doanh thu VND nguyên từ đầu vào đến cơ sở dữ liệu

- [x] `T-769` Chặn số thực và giữ mã VND cho F-009 từ đầu vào đến DB. (nguồn: BASE-DATA-005, QA-UNIT-004, XC-UNITS-005; files: src/retail, src/db/schema.ts, tests/retail, docs/specs/F-009-retail-csv-import.md, docs/autopilot/DECISIONS.md, PROGRESS.md, BLUEPRINT.md) — Gate: `npx vitest run tests/retail tests/config/baseline-floor.test.ts tests/db/drizzle-snapshot.test.ts`
