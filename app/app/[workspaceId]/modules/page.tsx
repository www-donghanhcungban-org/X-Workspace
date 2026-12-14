import { can } from "@/src/auth/permissions";
import { MODULE_LABEL } from "@/src/modules/labels";
import { MODULES } from "@/src/modules/registry";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { ModuleToggle } from "./forms";

export const metadata = { title: "Module — X-Workspace" };

export default async function ModulesPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const states = await getContainer().services.modules.read({
    workspaceId,
    actorId: user.id,
  });
  const canManage = can(workspace.role, "modules.manage");
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Module</h1>
      <ul className="flex flex-col gap-3">
        {states.map((s) => {
          const def = MODULES.find((m) => m.id === s.id);
          const label = MODULE_LABEL[s.id] ?? { name: s.id, about: "" };
          // Chỉ module đã đánh dấu tắt được an toàn mới có nút; module lõi luôn bật (D-068, D-139).
          const toggleable = def !== undefined && (def.disableSafe ?? false);
          return (
            <li key={s.id} className="rounded border border-border p-3">
              <div className="font-medium">{label.name}</div>
              <p className="text-sm text-muted-foreground">{label.about}</p>
              <p className="mt-1 text-sm">
                {s.enabled ? "Đang bật" : "Đang tắt"}
                {!toggleable && " (luôn bật)"}
              </p>
              {toggleable && canManage && (
                <div className="mt-2">
                  <ModuleToggle
                    workspaceId={workspaceId}
                    moduleId={s.id}
                    enabled={s.enabled}
                  />
                </div>
              )}
              {toggleable && !canManage && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Chỉ chủ hoặc quản trị workspace đổi được.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
