"use client";

import Link from "next/link";
import { useState } from "react";

import type { ProjectView } from "@/src/knowledge/service";

import { AliasForm, ProjectForm, RemoveAliasForm } from "./forms";

// Quay lại có thể khôi phục chính mảng RSC cũ. Chỉ giữ biên nhận trong
// vòng đời bản đó, không dùng lại cho lần đọc khác hoặc tài khoản khác.
const receipts = new WeakMap<ProjectView[], ProjectView[]>();

export function Projects({
  workspaceId,
  initial,
  canProject,
}: {
  workspaceId: string;
  initial: ProjectView[];
  canProject: boolean;
}) {
  const [local, setLocal] = useState(() => ({
    base: initial,
    rows: receipts.get(initial) ?? initial,
  }));
  if (local.base !== initial)
    setLocal({ base: initial, rows: receipts.get(initial) ?? initial });
  const projects = local.rows;
  function created(rows: ProjectView[]) {
    receipts.set(initial, rows);
    setLocal({ base: initial, rows });
  }
  return (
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
      {canProject && (
        <ProjectForm onCreated={created} workspaceId={workspaceId} />
      )}
    </section>
  );
}
