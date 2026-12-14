import { eq } from "drizzle-orm";

import { workspaceFeatures, workspaces } from "../db/schema";
import type { Db } from "../db/types";
import { isModuleEnabled, parseAvailableModules } from "./availability";
import { MODULES, type ModuleDefinition } from "./registry";

export class FeatureDisabledError extends Error {
  readonly code = "feature_disabled";
  constructor() {
    super("Module không khả dụng");
    this.name = "FeatureDisabledError";
  }
}

/**
 * Kiểm trạng thái từ DB mỗi lần gọi. Đầu vào phải do server xác định;
 * hàm này không thay thế kiểm quyền hay xác minh workspace của người gọi.
 * Job phải kiểm lại ngay trước từng tác động ra ngoài.
 */
export async function requireFeature(
  db: Db,
  input: {
    workspaceId: string;
    id: string;
    availabilityConfig?: string;
    /** Chỉ để test tiêm sổ đăng ký khác (vd module chưa `implemented`); mã chạy thật luôn dùng `MODULES`. */
    registry?: readonly ModuleDefinition[];
  },
): Promise<void> {
  const registry = input.registry ?? MODULES;
  const available = parseAvailableModules(input.availabilityConfig, registry);
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId));
  if (!workspace) throw new FeatureDisabledError();
  const rows = await db
    .select({
      id: workspaceFeatures.featureKey,
      enabled: workspaceFeatures.enabled,
    })
    .from(workspaceFeatures)
    .where(eq(workspaceFeatures.workspaceId, input.workspaceId));
  if (
    !isModuleEnabled({
      id: input.id,
      registry,
      available,
      workspaceFlags: new Map(rows.map((row) => [row.id, row.enabled])),
    })
  )
    throw new FeatureDisabledError();
}
