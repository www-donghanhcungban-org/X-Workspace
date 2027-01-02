#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$PWD/node_modules/.bin:$PATH"
node --input-type=module <<'JS' | promtool check metrics
import { createMetrics } from "./src/observability/metrics.ts";
const metrics = createMetrics();
for (const status of [200, 404, 503])
  metrics.observeHttp({method:"GET", route:"/app", status, seconds:0.1});
metrics.addLlmTokens({tenant:"demo", feature:"draft", model:"test", direction:"input", tokens:1});
process.stdout.write(metrics.render());
JS
promtool check rules docs/ops/alerts/web.yml
promtool test rules docs/ops/alerts/web.test.yml
npx vitest run tests/server/metrics.test.ts tests/config/runbook.test.ts tests/server/alerts.test.ts
