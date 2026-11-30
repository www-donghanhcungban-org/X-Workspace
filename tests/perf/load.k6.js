// QA-PERF-002/006/007: smoke tải nhẹ qua k6. Chạy: BASE_URL=http://localhost:3000 k6 run tests/perf/load.k6.js
// Không đặt BASE_URL -> mặc định localhost; cấm nhắm production (ADR không tự host chưa có hạ tầng thật, AGENTS.md §6).
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL ?? "http://localhost:3000";

const PRODUCTION_HOST_PATTERNS = [
  /\.donghanhcungban\.org$/i,
  /(^|\.)production\./i,
];

if (
  PRODUCTION_HOST_PATTERNS.some((re) => re.test(new URL(BASE_URL).hostname))
) {
  throw new Error(
    `QA-PERF-002: BASE_URL "${BASE_URL}" trông giống production — cấm k6 nhắm production. Dùng staging/local.`,
  );
}

export const options = {
  scenarios: {
    smoke: {
      executor: "constant-vus",
      vus: 5,
      duration: "30s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

export default function smoke() {
  const res = http.get(`${BASE_URL}/api/health/live`);
  check(res, {
    "status is 200": (r) => r.status === 200,
  });
  sleep(1);
}
