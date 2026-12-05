import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

import { expect, it } from "vitest";

it("snapshot Drizzle khớp schema: generate không tạo lại migration đã có", () => {
  const scratch = mkdtempSync(join(tmpdir(), "xw-drizzle-snapshot-"));
  try {
    cpSync("drizzle/meta", join(scratch, "meta"), { recursive: true });
    const out = relative(process.cwd(), scratch);
    const output = execFileSync(
      process.execPath,
      [
        resolve("node_modules/drizzle-kit/bin.cjs"),
        "generate",
        "--dialect",
        "postgresql",
        "--schema",
        "./src/db/schema.ts",
        "--out",
        out,
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    // drizzle-kit có thể in lỗi nhưng trả 0: phải kiểm thông điệp lẫn artifact.
    expect(output).toContain("No schema changes, nothing to migrate");
    expect(
      readdirSync(scratch).filter((name) => name.endsWith(".sql")),
    ).toEqual([]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
