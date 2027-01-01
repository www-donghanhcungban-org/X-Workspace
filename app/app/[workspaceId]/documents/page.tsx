import { can } from "@/src/auth/permissions";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { ImportForm } from "./forms";
import { Projects } from "./projects";

export const metadata = { title: "Tài liệu và dự án — X-Workspace" };

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const projects = await getContainer().services.knowledge.list({
    actorId: user.id,
    workspaceId,
  });
  const canWrite = can(workspace.role, "evidence.write");
  const canProject = can(workspace.role, "projects.write");

  return (
    <main className="flex flex-col gap-8">
      <h1 className="text-xl font-semibold">Tài liệu và dự án</h1>

      <section aria-labelledby="import-title" className="flex flex-col gap-3">
        <h2 id="import-title" className="text-lg font-medium">
          Nhập tài liệu
        </h2>
        {canWrite ? (
          <ImportForm workspaceId={workspaceId} />
        ) : (
          <p className="text-muted-foreground">
            Chỉ quản trị viên và chủ workspace nhập được tài liệu.
          </p>
        )}
      </section>

      <Projects
        key={workspaceId}
        workspaceId={workspaceId}
        initial={projects}
        canProject={canProject}
      />
    </main>
  );
}
