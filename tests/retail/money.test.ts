import { readFileSync, readdirSync } from "node:fs";
import { expect, expectTypeOf, it } from "vitest";
import type { SalesRow } from "@/src/retail/csv";
import type { retailSalesDaily } from "@/src/db/schema";

it("BASE-DATA-005 / XC-UNITS-005: CSV và Drizzle chỉ dùng bigint cho tiền", () => {
  expectTypeOf<SalesRow["revenue"]>().toEqualTypeOf<bigint>();
  expectTypeOf<
    typeof retailSalesDaily.$inferSelect.revenueVnd
  >().toEqualTypeOf<bigint>();
  const unsafe =
    /\b(?:Number|parseFloat|float|Math\.round)\s*\(|\brevenue(?:Vnd)?\s*:\s*number\b/;
  for (const file of readdirSync("src/retail", {
    recursive: true,
    encoding: "utf8",
  })) {
    if (file.endsWith(".ts"))
      expect(readFileSync("src/retail/" + file, "utf8"), file).not.toMatch(
        unsafe,
      );
  }
  for (const expr of [
    "Number(s)",
    "parseFloat (amount)",
    "Math.round(x)",
    "revenue: number",
    "revenueVnd: number",
  ])
    expect(expr).toMatch(unsafe);
});
