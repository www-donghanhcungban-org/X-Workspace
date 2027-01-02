import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const rules = readFileSync("docs/ops/alerts/web.yml", "utf8");
const examples = readFileSync("docs/ops/alerts/web.test.yml", "utf8");
const alerts = rules.split(/^\s*- alert: /m).slice(1);

it("OPS-SLO-004: cặp nhanh, chậm và ticket cho cả hai chỉ số", () => {
  expect(alerts).toHaveLength(6);
  for (const indicator of ["Availability", "Latency"]) {
    for (const [tier, long, short, severity] of [
      ["Fast", "1h", "5m", "page"],
      ["Slow", "6h", "30m", "page"],
      ["Ticket", "3d", "6h", "ticket"],
    ] as const) {
      const name = "Web" + indicator + tier;
      const rule = alerts.find((a) => a.startsWith(name + "\n"))!;
      expect(rule).toContain("severity: " + severity);
      const pair = rule.split(/\n\s+and\s*\n/);
      expect(pair).toHaveLength(2);
      for (const [index, window] of [long, short].entries()) {
        expect(pair[index]).toContain("[" + window + "]");
        expect(pair[index]).toContain('status=~"[235].."');
        expect(pair[index]).toContain('route!~"/api/health.*|/api/metrics"');
      }
    }
  }
});

it("OPS-SLO-005/006: mỗi cảnh báo có người trực, hướng dẫn thật và ca diễn tập", () => {
  for (const rule of alerts) {
    const name = rule.split("\n")[0]!;
    expect(rule).toMatch(/owner: operations\s/);
    expect(rule).toMatch(/summary: Người dùng .+/);
    const path = rule.match(
      /runbook_url: (docs\/ops\/runbooks\/[\w-]+\.md)\s/,
    )?.[1];
    expect(path).toBeDefined();
    expect(readFileSync(path!, "utf8")).toContain("khôi phục");
    expect(examples).toContain(
      "alertname: " + name + "\n        exp_alerts:\n",
    );
    expect(examples).toContain(
      "alertname: " + name + "\n        exp_alerts: []",
    );
  }
});
