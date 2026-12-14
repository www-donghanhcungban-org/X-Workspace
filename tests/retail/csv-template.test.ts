import { describe, expect, it } from "vitest";

import { RETAIL_IMPORT_KINDS } from "@/src/db/schema";
import { CSV_COLUMNS, parseRetailCsv } from "@/src/retail/csv";
import { csvTemplate } from "@/src/retail/csv-template";

const enc = (s: string) => new TextEncoder().encode(s);

describe("tệp CSV mẫu (F-009)", () => {
  it.each(RETAIL_IMPORT_KINDS)(
    "mẫu %s có đúng cột của bộ đọc và tự qua được bộ đọc",
    (kind) => {
      const text = csvTemplate(kind);
      expect(text.split("\n")[0]).toBe(CSV_COLUMNS[kind].join(","));
      const r = parseRetailCsv(
        kind,
        enc(text),
        new Date("2026-12-14T00:00:00Z"),
      );
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.rows).toHaveLength(1);
    },
  );
});
