import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("T-771: 77 yêu cầu ở mốc b583949a có điều kiện xử lý riêng và ID duy nhất", () => {
  const ledger = readFileSync("docs/ops/harden-debt.md", "utf8");
  const rows = Array.from(
    ledger.matchAll(/^\| ([A-Z0-9-]+-\d{3}) +\| ([^|\n]+) \|$/gm),
  );
  const ids = new Set(rows.map(([, id]) => id));
  expect(rows).toHaveLength(77);
  expect(ids.size).toBe(rows.length);
  const blueprint = readFileSync("BLUEPRINT.md", "utf8");
  for (const [, id, reason] of rows) {
    expect(blueprint).toContain("`" + id + "` **MUST**");
    expect(reason!.trim().length).toBeGreaterThan(30);
  }
});
