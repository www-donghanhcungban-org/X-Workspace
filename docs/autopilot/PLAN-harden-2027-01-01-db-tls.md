# TLS cho PostgreSQL tự host

- [x] `T-772` Cấu hình PostgreSQL TLS và xác minh đường kết nối của ứng dụng. (nguồn: DB-SEC-003; files: docker-compose.yml, db-tls, tests/db, docs/RUNBOOK.md, docs/ops/runbooks, README.md, docs/autopilot/DECISIONS.md, BLUEPRINT.md) — Gate: `npx vitest run tests/db/tls.test.ts tests/config/deploy.test.ts tests/config/runbook.test.ts tests/acceptance/F-005.acceptance.test.ts`
