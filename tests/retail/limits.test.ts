import { inspect } from "node:util";

import { describe, expect, it } from "vitest";

import { RETAIL_IMPORT_KINDS } from "@/src/db/schema";
import { CSV_MAX_BYTES } from "@/src/retail/csv";
import {
  CSV_MAX_BYTES as LIMIT,
  FILE_EMPTY_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  RETAIL_KIND_VALUES,
  checkCsvFile,
} from "@/src/retail/limits";

// F-009/FE-FORM-001: form ở client và action ở server dùng CÙNG luật hình dạng tệp/loại dữ liệu.
describe("retail/limits", () => {
  it("danh sách loại ở client khớp danh sách của schema DB (hai nơi không được lệch)", () => {
    expect([...RETAIL_KIND_VALUES]).toEqual([...RETAIL_IMPORT_KINDS]);
  });

  it("CSV_MAX_BYTES của csv.ts chính là hằng của limits.ts, 5 MiB", () => {
    expect(CSV_MAX_BYTES).toBe(LIMIT);
    expect(LIMIT).toBe(5 * 1024 * 1024);
  });

  it("thiếu tệp, không phải tệp, tệp rỗng → báo chọn tệp có nội dung", () => {
    for (const v of [
      null,
      undefined,
      "",
      "x.csv",
      {},
      { size: "5" },
      { size: Number.NaN },
      { size: -1 },
      { size: 1.5 },
      { size: Number.POSITIVE_INFINITY },
      { size: Number.NEGATIVE_INFINITY },
      42,
      new File([], "x.csv"),
    ])
      expect(checkCsvFile(v), inspect(v)).toBe(FILE_EMPTY_MESSAGE);
  });

  it("đúng trần qua, vượt một byte bị chặn theo cỡ khai báo", () => {
    const at = new File([new Uint8Array(LIMIT)], "a.csv");
    expect(checkCsvFile(at)).toBeNull();
    const over = new File([new Uint8Array(LIMIT + 1)], "a.csv");
    expect(checkCsvFile(over)).toBe(FILE_TOO_LARGE_MESSAGE);
    expect(FILE_TOO_LARGE_MESSAGE).toBe("Tệp quá lớn (tối đa 5 MB).");
  });

  it.each([
    "bat-ky.bin",
    "a.jpg.exe",
    "a.php.csv",
    "data.csv.exe",
    ".csv",
    "a..csv",
    "../a.csv",
    "a\\b.csv",
    "a\u202ecsv.csv",
    "a.csv\n",
    "a.csv ",
    "a .csv",
    "a．php.csv",
    "a\0.csv",
    "a:c.csv",
  ])("từ chối tên %j dù MIME là CSV", (name) => {
    expect(
      checkCsvFile(new File(["a"], name, { type: "text/csv" })),
    ).toBeTruthy();
  });
  it.each(["Kho Hà Nội (1).CSV", "tồn-kho_2027.csv", "店01.CsV"])(
    "nhận %s không phụ thuộc MIME",
    (name) => {
      expect(checkCsvFile(new File(["a"], name, { type: "x/y" }))).toBeNull();
    },
  );
  it("không có tên hợp lệ", () => {
    expect(checkCsvFile({ size: 1 })).toBeTruthy();
    expect(checkCsvFile({ size: 1, name: 42 })).toBeTruthy();
  });
});
