import { expect, it, vi } from "vitest";

import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import { members, projectAliases, projects, workspaces } from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { createKnowledgeService } from "@/src/knowledge/service";

import { createTestDb, seedTestUsers } from "../db/helpers";

const runtime = vi.hoisted(() => ({
  getContainer: vi.fn(),
  requireWorkspace: vi.fn(),
}));
vi.mock("@/src/server/runtime", () => runtime);
import ProjectPage from "@/app/app/[workspaceId]/projects/[projectId]/page";

it("AUD-PERF-003: mở một hồ sơ chỉ có một truy vấn lấy bí danh, giới hạn theo dự án và workspace", async () => {
  const sql: string[] = [];
  const { client, db } = await createTestDb(sql);
  try {
    await seedTestUsers(db, ["reader"]);
    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Nội bộ" })
      .returning();
    const workspaceId = workspace!.id;
    await db
      .insert(members)
      .values({ workspaceId, userId: "reader", role: "member" });
    const many = await db
      .insert(projects)
      .values(
        Array.from({ length: 200 }, (_, i) => ({
          workspaceId,
          name: `Dự án ${i}`,
          nameKey: `p${i}`,
        })),
      )
      .returning();
    await db.insert(projectAliases).values(
      many.map((p, i) => ({
        workspaceId,
        projectId: p.id,
        alias: `Bí danh ${i}`,
        aliasKey: `a${i}`,
      })),
    );
    const knowledge = createKnowledgeService({
      db,
      evidence: createEvidenceService({ db, store: createMemoryBlobStore() }),
    });
    runtime.getContainer.mockReturnValue({ services: { knowledge } });
    runtime.requireWorkspace.mockResolvedValue({
      user: { id: "reader" },
      workspace: { role: "member" },
    });
    sql.length = 0;
    await ProjectPage({
      params: Promise.resolve({ workspaceId, projectId: many[0]!.id }),
    });
    const queries = sql.filter((q) => /from "project_aliases"/i.test(q));
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(
      /where .*"project_aliases"\."project_id" = \$\d+/i,
    );
    expect(queries[0]).toMatch(
      /where .*"project_aliases"\."workspace_id" = \$\d+/i,
    );
  } finally {
    await client.close();
  }
});

it("hồ sơ cũ không đổi shape; trang chi tiết có mã bí danh đúng thứ tự và không lẫn workspace/dự án", async () => {
  const { client, db } = await createTestDb();
  try {
    await seedTestUsers(db, ["a", "b"]);
    const [one, two] = await db
      .insert(workspaces)
      .values([{ name: "A" }, { name: "B" }])
      .returning();
    const a = { actorId: "a", workspaceId: one!.id };
    const b = { actorId: "b", workspaceId: two!.id };
    await db.insert(members).values([
      { userId: a.actorId, workspaceId: a.workspaceId, role: "owner" },
      { userId: b.actorId, workspaceId: b.workspaceId, role: "owner" },
    ]);
    const knowledge = createKnowledgeService({
      db,
      evidence: createEvidenceService({ db, store: createMemoryBlobStore() }),
    });
    const target = await knowledge.createProject({ ...a, name: "Target" });
    const sibling = await knowledge.createProject({ ...a, name: "Sibling" });
    const empty = await knowledge.createProject({ ...a, name: "Empty" });
    const foreign = await knowledge.createProject({ ...b, name: "Foreign" });
    const z = await knowledge.addAlias({
      ...a,
      projectId: target.id,
      alias: "Zulu",
    });
    const alpha = await knowledge.addAlias({
      ...a,
      projectId: target.id,
      alias: "Alpha",
    });
    await knowledge.addAlias({
      ...a,
      projectId: sibling.id,
      alias: "Khác dự án",
    });
    await knowledge.addAlias({
      ...b,
      projectId: foreign.id,
      alias: "Khác workspace",
    });
    // DB có FK riêng từng mã. Mô phỏng bản ghi lệch tenant để xác nhận bộ lọc không lộ nó.
    await db.insert(projectAliases).values({
      workspaceId: b.workspaceId,
      projectId: target.id,
      alias: "Không thuộc A",
      aliasKey: "wrong-tenant",
    });
    const input = { ...a, projectId: target.id };
    const legacy = {
      id: target.id,
      name: "Target",
      aliases: ["Alpha", "Zulu"],
      linked: { conversations: 0, evidence: 0 },
      evidenceCount: 0,
      lastActivityAt: null,
      activeDecisions: [],
    };
    expect(await knowledge.profile(input)).toEqual(legacy);
    expect(await knowledge.profileWithAliasEntries(input)).toEqual({
      ...legacy,
      aliasEntries: [
        { id: alpha.id, alias: "Alpha" },
        { id: z.id, alias: "Zulu" },
      ],
    });
    expect(
      await knowledge.profileWithAliasEntries({ ...a, projectId: empty.id }),
    ).toMatchObject({ aliases: [], aliasEntries: [] });
    await expect(
      knowledge.profileWithAliasEntries({ ...b, projectId: target.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      knowledge.profileWithAliasEntries({
        ...a,
        actorId: "b",
        projectId: target.id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  } finally {
    await client.close();
  }
});
