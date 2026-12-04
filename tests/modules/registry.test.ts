import { describe, expect, it } from "vitest";
import {
  MODULES,
  validateRegistry,
  type ModuleDefinition,
} from "../../src/modules/registry";

const def = (id: string, dependsOn: string[] = []): ModuleDefinition => ({
  id,
  dependsOn,
  implemented: true,
  defaultEnabled: true,
});

describe("registry module", () => {
  it("[F-006/AC-01] kiểm ID rỗng, sai định dạng và quá dài", () => {
    expect(() => validateRegistry(MODULES)).not.toThrow();
    for (const id of ["", "A.invalid", "retail/a", `retail.${"a".repeat(32)}`])
      expect(() => validateRegistry([def(id)])).toThrow("invalid_module_id");
  });
  it("[F-006/AC-02] giữ trạng thái khai báo của module lõi", () => {
    const core = MODULES.filter((m) => m.id.startsWith("core."));
    expect(core.length).toBeGreaterThan(0);
    expect(Object.isFrozen(MODULES)).toBe(true);
    expect(
      core.every(
        (module) =>
          Object.isFrozen(module) && Object.isFrozen(module.dependsOn),
      ),
    ).toBe(true);
    expect(core.every((m) => m.implemented && m.defaultEnabled)).toBe(true);
  });
  it("[F-006/AC-03] module chưa triển khai không được mặc định bật", () => {
    expect(() =>
      validateRegistry([{ ...def("retail.stores"), implemented: false }]),
    ).toThrow("unimplemented_module_enabled");
    expect(MODULES.find((m) => m.id === "retail.stores")?.defaultEnabled).toBe(
      false,
    );
  });
  it("[F-006/AC-04] từ chối ID trùng", () => {
    expect(() => validateRegistry([def("a.one"), def("a.one")])).toThrow(
      "duplicate_module_id",
    );
  });
  it("[F-006/AC-05] từ chối phụ thuộc thiếu", () => {
    expect(() => validateRegistry([def("a.one", ["a.missing"])])).toThrow(
      "missing_module_dependency",
    );
  });
  it("[F-006/AC-06] từ chối tự phụ thuộc và chu trình dài", () => {
    expect(() => validateRegistry([def("a.one", ["a.one"])])).toThrow(
      "module_dependency_cycle",
    );
    expect(() =>
      validateRegistry([def("a.one", ["a.two"]), def("a.two", ["a.one"])]),
    ).toThrow("module_dependency_cycle");
    expect(() =>
      validateRegistry([def("a.one", ["a.two"]), def("a.two")]),
    ).not.toThrow();
  });
});
