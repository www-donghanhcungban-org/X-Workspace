import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  powershellArgs,
  shouldAutoRun,
} from "../../scripts/excel-long-paths.mjs";

/** Phần chạy thật trên Windows: `tests/windows/excel-long-paths-check.mjs` (workflow `Excel paths (Windows)`). */
describe("tự sửa đường dẫn Excel quá dài khi cài dự án", () => {
  it("chỉ tự chạy trên Windows, không ở CI, tắt được", () => {
    expect(shouldAutoRun("win32", {})).toBe(true);
    expect(shouldAutoRun("linux", {})).toBe(false);
    expect(shouldAutoRun("darwin", {})).toBe(false);
    expect(shouldAutoRun("win32", { CI: "true" })).toBe(false);
    expect(shouldAutoRun("win32", { XW_SKIP_EXCEL_PATHS: "1" })).toBe(false);
  });

  it("bước cài dùng chế độ -Auto (không đổi tên); fix không bỏ qua xác nhận", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf-8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.postinstall).toBe(
      "node scripts/excel-long-paths.mjs auto",
    );
    expect(powershellArgs("auto")).toContain("-Auto");
    expect(powershellArgs("fix")).not.toContain("-Auto");
    expect(powershellArgs("undo")).toContain("-Undo");
  });

  it("script giữ BOM UTF-8, nếu không PowerShell 5.1 đọc sai tiếng Việt", () => {
    const bytes = readFileSync("scripts/excel-long-paths.ps1");
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});
