import Link from "next/link";

import { can } from "@/src/auth/permissions";
import {
  MAX_REPLY_SOURCE_CHARS,
  MAX_REPLY_SOURCES,
} from "@/src/conversations/reply-sources";
import { formatDateTime } from "@/src/format/intl";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { AliasForm, ImportForm, ProjectForm, RemoveAliasForm } from "./forms";
import { ReplySourceControl } from "./reply-source-form";

export const metadata = { title: "Tài liệu và dự án — X-Workspace" };

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const { services } = getContainer();
  const [projects, documents] = await Promise.all([
    services.knowledge.list({ actorId: user.id, workspaceId }),
    services.replySources.listDocuments({ actorId: user.id, workspaceId }),
  ]);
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

      <section
        aria-labelledby="reply-sources-title"
        className="flex flex-col gap-3"
      >
        <h2 id="reply-sources-title" className="text-lg font-medium">
          Nguồn trả lời khách
        </h2>
        <p className="text-muted-foreground">
          Tài liệu là nội bộ cho tới khi quản trị viên cho phép. AI được dùng
          nguyên văn nguồn đã cho phép khi soạn nháp cho mọi khách, nên chỉ chọn
          nội dung công khai được. Tối đa {MAX_REPLY_SOURCES} nguồn, mỗi nguồn
          không quá {MAX_REPLY_SOURCE_CHARS} ký tự. Bản mới của tài liệu phải
          được cho phép lại.
        </p>
        {documents.length === 0 ? (
          <p className="text-muted-foreground">Chưa có tài liệu nào.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Tài liệu">
            {documents.map((d) => (
              <li key={d.id} className="rounded border border-border p-3">
                <p className="font-medium break-words">{d.title}</p>
                <p className="text-sm text-muted-foreground">
                  Nhập lúc {formatDateTime(d.observedAt)}
                </p>
                {canWrite && (
                  <ReplySourceControl
                    workspaceId={workspaceId}
                    target={{ type: "evidence", id: d.id }}
                    name={d.title}
                    sharedAs={d.sharedAs}
                    outdated={d.outdated}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="projects-title" className="flex flex-col gap-3">
        <h2 id="projects-title" className="text-lg font-medium">
          Dự án
        </h2>
        {projects.length === 0 ? (
          <p className="text-muted-foreground">Chưa có dự án nào.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Danh sách dự án">
            {projects.map((p) => (
              <li key={p.id} className="rounded border border-border p-3">
                <Link
                  href={`/app/${workspaceId}/projects/${p.id}`}
                  className="font-medium text-primary underline"
                >
                  {p.name}
                </Link>
                {p.aliases.length > 0 && (
                  <ul
                    className="mt-2 flex flex-wrap gap-3 text-sm text-muted-foreground"
                    aria-label={`Bí danh của ${p.name}`}
                  >
                    {p.aliases.map((a) => (
                      <li key={a.id}>
                        {canProject ? (
                          <RemoveAliasForm
                            workspaceId={workspaceId}
                            aliasId={a.id}
                            alias={a.alias}
                          />
                        ) : (
                          a.alias
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canProject && (
                  <AliasForm
                    workspaceId={workspaceId}
                    projectId={p.id}
                    projectName={p.name}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {canProject && <ProjectForm workspaceId={workspaceId} />}
      </section>
    </main>
  );
}
