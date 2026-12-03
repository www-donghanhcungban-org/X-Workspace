import { type ModuleDefinition, validateRegistry } from "./registry";

/** Phân tích cấu hình; undefined giữ khả dụng các module đã triển khai. */
export function parseAvailableModules(
  input: string | undefined,
  registry: readonly ModuleDefinition[],
): ReadonlySet<string> {
  validateRegistry(registry);
  const known = new Set(registry.map((entry) => entry.id));
  if (input === undefined)
    return new Set(
      registry.filter((entry) => entry.implemented).map((entry) => entry.id),
    );
  if (input === "all") return known;
  const ids = input.split(",").map((id) => id.trim());
  if (ids.some((id) => !id || !known.has(id)))
    throw new Error("invalid_module_availability");
  return new Set(ids);
}

/** Hàm thuần, chưa được gắn vào route, job hay thao tác quản lý. */
export function isModuleEnabled(input: {
  id: string;
  registry: readonly ModuleDefinition[];
  available: ReadonlySet<string>;
  workspaceFlags: ReadonlyMap<string, boolean>;
}): boolean {
  validateRegistry(input.registry);
  const byId = new Map(input.registry.map((entry) => [entry.id, entry]));
  if (!byId.has(input.id)) throw new Error("unknown_module");
  for (const [id, value] of input.workspaceFlags) {
    if (!byId.has(id) || typeof value !== "boolean")
      throw new Error("invalid_workspace_module_flag");
  }
  function enabled(id: string): boolean {
    const entry = byId.get(id)!;
    return (
      entry.implemented &&
      input.available.has(id) &&
      (input.workspaceFlags.get(id) ?? entry.defaultEnabled) &&
      entry.dependsOn.every(enabled)
    );
  }
  return enabled(input.id);
}
