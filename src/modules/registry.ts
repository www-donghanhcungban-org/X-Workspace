/** Danh mục tĩnh; chưa cấp quyền, lưu cờ hay bật/tắt chức năng. */
export interface ModuleDefinition {
  readonly id: string;
  readonly implemented: boolean;
  readonly defaultEnabled: boolean;
  readonly dependsOn: readonly string[];
  /**
   * Cho phép tắt module đã `implemented` (D-139). Chỉ đặt khi MỌI đường vào của module đều qua `requireFeature` trước khi có
   * tác động; module lõi chưa đủ cổng route/job/tìm kiếm thì không đặt (D-068 vẫn chặn tắt).
   */
  readonly disableSafe?: boolean;
}

const ID = /^[a-z][a-z0-9-]{0,30}\.[a-z][a-z0-9-]{0,30}$/;

/** Từ chối cấu hình sai trước khi registry được dùng. */
export function validateRegistry(modules: readonly ModuleDefinition[]): void {
  const byId = new Map<string, ModuleDefinition>();
  for (const entry of modules) {
    if (!ID.test(entry.id)) throw new Error("invalid_module_id");
    if (byId.has(entry.id)) throw new Error("duplicate_module_id");
    if (!entry.implemented && entry.defaultEnabled)
      throw new Error("unimplemented_module_enabled");
    byId.set(entry.id, entry);
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string): void {
    if (visiting.has(id)) throw new Error("module_dependency_cycle");
    if (visited.has(id)) return;
    const entry = byId.get(id);
    if (!entry) throw new Error("missing_module_dependency");
    visiting.add(id);
    for (const dependency of entry.dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);
}

/** Chỉ mô tả hiện trạng; việc tích hợp các cổng sẽ được làm ở lát sau. */
const definitions: readonly ModuleDefinition[] = [
  { id: "core.inbox", implemented: true, defaultEnabled: true, dependsOn: [] },
  { id: "core.posts", implemented: true, defaultEnabled: true, dependsOn: [] },
  {
    id: "core.evidence",
    implemented: true,
    defaultEnabled: true,
    dependsOn: [],
  },
  {
    id: "core.projects",
    implemented: true,
    defaultEnabled: true,
    dependsOn: [],
  },
  { id: "core.search", implemented: true, defaultEnabled: true, dependsOn: [] },
  {
    id: "retail.stores",
    implemented: true,
    defaultEnabled: false,
    dependsOn: [],
    disableSafe: true,
  },
];
export const MODULES: readonly ModuleDefinition[] = Object.freeze(
  definitions.map((entry) =>
    Object.freeze({
      ...entry,
      dependsOn: Object.freeze([...entry.dependsOn]),
    }),
  ),
);
validateRegistry(MODULES);
