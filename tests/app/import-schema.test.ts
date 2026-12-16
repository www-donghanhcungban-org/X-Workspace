import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import { importFormSchema } from "@/app/app/[workspaceId]/retail/import/import-schema";
import { KIND_MESSAGE } from "@/src/retail/limits";

// FE-FORM-001: schema form nhập CSV bán lẻ — chỉ phủ ô `kind` (ô tệp có `checkCsvFile`).
const imp = (input: unknown) => parseForm(importFormSchema, input);

describe("importFormSchema", () => {
  it("chỉ nhận các loại đã khai báo", () => {
    for (const kind of ["sales", "stock"]) {
      const r = imp({ kind });
      expect(r.ok && r.data).toEqual({ kind });
    }
  });

  it("loại khác, rỗng, hoa/thường lệch, thừa khoảng trắng, không phải chuỗi → lỗi ô kind", () => {
    for (const kind of ["", "Sales", "sales ", "refund", undefined, 1, null]) {
      const r = imp({ kind });
      expect(!r.ok && r.fieldErrors.kind, String(kind)).toBe(KIND_MESSAGE);
    }
  });

  it("khoá thừa (file, kind khác) bị bỏ, không làm hỏng", () => {
    const r = imp({ kind: "stock", file: "", extra: "x" });
    expect(r.ok && r.data).toEqual({ kind: "stock" });
  });
});
