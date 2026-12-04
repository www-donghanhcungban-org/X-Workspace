import { describe, expect, it } from "vitest";
import {
  isModuleEnabled,
  parseAvailableModules,
} from "../../src/modules/availability";
import type { ModuleDefinition } from "../../src/modules/registry";

const registry: ModuleDefinition[] = [
  { id: "core.base", implemented: true, defaultEnabled: true, dependsOn: [] },
  {
    id: "core.child",
    implemented: true,
    defaultEnabled: true,
    dependsOn: ["core.base"],
  },
  {
    id: "retail.future",
    implemented: false,
    defaultEnabled: false,
    dependsOn: [],
  },
];
const evaluate = (
  id: string,
  available: ReadonlySet<string>,
  flags = new Map<string, boolean>(),
) => isModuleEnabled({ id, registry, available, workspaceFlags: flags });

describe("khả dụng module", () => {
  it("[F-006/AC-11] không cấu hình chỉ chọn module đã triển khai", () => {
    expect([...parseAvailableModules(undefined, registry)]).toEqual([
      "core.base",
      "core.child",
    ]);
  });
  it("[F-006/AC-12] từ chối cấu hình rỗng, phần tử rỗng và ID không biết", () => {
    for (const value of ["", "core.base,", "unknown.id", "all,core.base"])
      expect(() => parseAvailableModules(value, registry)).toThrow(
        "invalid_module_availability",
      );
  });
  it("[F-006/AC-13] cả hai lớp đều phải cho phép, không có cờ dùng mặc định", () => {
    const all = parseAvailableModules("all", registry);
    expect(evaluate("core.base", all)).toBe(true);
    expect(evaluate("core.base", all, new Map([["core.base", false]]))).toBe(
      false,
    );
    expect(
      evaluate("core.base", new Set(), new Map([["core.base", true]])),
    ).toBe(false);
  });
  it("[F-006/AC-14] không bật module chưa triển khai dù hai cờ cho phép", () => {
    expect(
      evaluate(
        "retail.future",
        parseAvailableModules("all", registry),
        new Map([["retail.future", true]]),
      ),
    ).toBe(false);
  });
  it("[F-006/AC-15] phụ thuộc bị tắt làm module con không hiệu lực", () => {
    const all = parseAvailableModules("all", registry);
    expect(evaluate("core.child", all)).toBe(true);
    expect(evaluate("core.child", all, new Map([["core.base", false]]))).toBe(
      false,
    );
  });
  it("[F-006/AC-16] ID lạ bị từ chối", () => {
    expect(() => evaluate("other.unknown", new Set())).toThrow(
      "unknown_module",
    );
    expect(() =>
      evaluate(
        "core.base",
        new Set(["core.base"]),
        new Map([["core.base", "false" as unknown as boolean]]),
      ),
    ).toThrow("invalid_workspace_module_flag");
  });
});
