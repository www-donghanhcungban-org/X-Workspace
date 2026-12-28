import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import type { AccountExport } from "../../src/retention/account";

const historyFields = [
  "agentTasks",
  "agentBindings",
  "agentHistoryTruncated",
] satisfies (keyof AccountExport)[];

it.each([
  "docs/specs/F-008-hermes-telegram-tasks.md",
  "docs/runbooks/hermes-telegram.md",
])("AUD-DOC-014: %s phân biệt tệp cục bộ với quyền xuyên dịch vụ", (file) => {
  const text = readFileSync(file, "utf8");
  const contract = text
    .split("\n\n")
    .find((paragraph) => paragraph.includes("agentHistoryTruncated"));
  expect(contract, "Thiếu mô tả giới hạn của tệp tài khoản").toBeDefined();
  for (const field of historyFields) expect(contract).toContain(field);
  expect(contract).toContain("đang làm chủ");
  expect(contract).toContain("10.000 dòng mới nhất");
  expect(contract).toContain("true");
  expect(contract).toContain("HT-06");
  expect(contract).toContain("Hermes");
  expect(contract).toContain("Telegram");
  expect(text).not.toMatch(/chưa (?:bao gồm|xuất) task\/binding/i);
});
