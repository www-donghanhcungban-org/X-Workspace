import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("scopes future public grants to the migration role", () => {
  const sql = readFileSync("scripts/db-roles.sql", "utf8");
  const defaults = sql
    .replace(/--.*/g, "")
    .split(";")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter((s) => /^alter default privileges/i.test(s));
  const prefix =
    "ALTER DEFAULT PRIVILEGES FOR ROLE xw_migrate IN SCHEMA public GRANT";
  expect(defaults).toEqual([
    `${prefix} SELECT, INSERT, UPDATE, DELETE ON TABLES TO xw_app`,
    `${prefix} USAGE ON SEQUENCES TO xw_app`,
  ]);
});
