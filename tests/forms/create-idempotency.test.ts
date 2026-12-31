import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ConflictError, NotFoundError } from "@/src/auth/errors";
import { requestRowId } from "@/src/db/request-id";
import { decisions, members, workspaces } from "@/src/db/schema";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { createKnowledgeService } from "@/src/knowledge/service";
import {
  createWorkspaceService,
  MAX_WORKSPACES_PER_USER,
} from "@/src/workspaces/service";

import { createTestDb, seedTestUsers } from "../db/helpers";

// FE-FORM-007: cùng khoá yêu cầu → cùng kết quả, không tạo bản ghi thứ hai.
const KEY = "0b7f3c1e-5a2d-4c8f-9b1a-2d3e4f506172";
const OTHER_KEY = "9c1d2e3f-4a5b-4c6d-8e7f-001122334455";

let t: Awaited<ReturnType<typeof createTestDb>>;
let spaces: ReturnType<typeof createWorkspaceService>;

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin", "other"]);
  spaces = createWorkspaceService({ db: t.db });
});
afterEach(async () => {
  await t.client.close();
});

const count = async () => (await t.db.select().from(workspaces)).length;

describe("tạo workspace với khoá yêu cầu", () => {
  const create = (actorId = "admin", name = "Cửa hàng", requestId = KEY) =>
    spaces.create({ actorId, name, requestId });

  it("gửi lại cùng khoá → cùng workspace, kể cả gửi song song", async () => {
    const [a, b] = await Promise.all([create(), create()]);
    expect(b).toEqual(a);
    expect(await create()).toEqual(a);
    expect(await count()).toBe(1);
  });

  it("cùng khoá nhưng đổi tên → xung đột, không tạo thêm", async () => {
    await create();
    await expect(create("admin", "Tên khác")).rejects.toThrow(ConflictError);
    expect(await count()).toBe(1);
  });

  it("khoá của người khác không trả workspace của họ", async () => {
    const mine = await create();
    const theirs = await create("other");
    expect(theirs.id).not.toBe(mine.id);
    expect(mine.id).not.toBe(KEY);
  });

  it("khoá sai dạng bị từ chối, không lặng lẽ tạo mới", async () => {
    await expect(create("admin", "Cửa hàng", "abc")).rejects.toThrow(
      "Khoá yêu cầu",
    );
    expect(await count()).toBe(0);
  });

  it("người tạo không còn là owner thì gửi lại không trả workspace", async () => {
    const mine = await create();
    await t.db
      .update(members)
      .set({ role: "admin" })
      .where(eq(members.workspaceId, mine.id));
    await expect(create()).rejects.toThrow(ConflictError);
  });

  it("gửi lại vẫn nhận kết quả cũ khi đã chạm trần workspace", async () => {
    const first = await create();
    for (let i = 1; i < MAX_WORKSPACES_PER_USER; i += 1)
      await spaces.create({ actorId: "admin", name: `W${i}` });
    expect(await create()).toEqual(first);
    await expect(create("admin", "Mới", OTHER_KEY)).rejects.toThrow(
      ConflictError,
    );
    expect(await count()).toBe(MAX_WORKSPACES_PER_USER);
  });
});

describe("ghi quyết định với khoá yêu cầu", () => {
  let ids: { ws: string; project: string; other: string; second: string };
  async function setup() {
    const [ws] = await t.db
      .insert(workspaces)
      .values({ name: "A" })
      .returning();
    await t.db
      .insert(members)
      .values({ workspaceId: ws!.id, userId: "admin", role: "admin" });
    const evidence = createEvidenceService({
      db: t.db,
      store: createMemoryBlobStore(),
    });
    const svc = createKnowledgeService({ db: t.db, evidence });
    const base = { actorId: "admin", workspaceId: ws!.id };
    const project = await svc.createProject({ ...base, name: "P" });
    const source = await evidence.ingestAsSystem({
      workspaceId: ws!.id,
      source: "document",
      externalId: "họp",
      content: "biên bản",
      contentType: "text/markdown",
      observedAt: new Date(Date.UTC(2026, 10, 22)),
    });
    const other = await svc.createProject({ ...base, name: "Q" });
    const second = await evidence.ingestAsSystem({
      workspaceId: ws!.id,
      source: "document",
      externalId: "họp 2",
      content: "biên bản 2",
      contentType: "text/markdown",
      observedAt: new Date(Date.UTC(2026, 10, 23)),
    });
    ids = {
      ws: ws!.id,
      project: project.id,
      other: other.id,
      second: second.itemId,
    };
    return (over: {
      projectId?: string;
      text?: string;
      sourceEvidenceItemId?: string;
      decidedAt?: Date;
      supersedesId?: string;
      requestId: string;
    }) =>
      svc.recordDecision({
        ...base,
        projectId: project.id,
        text: "Chốt giá 200k",
        sourceEvidenceItemId: source.itemId,
        ...over,
      });
  }
  const rows = () =>
    t.db.select().from(decisions).where(eq(decisions.text, "Chốt giá 200k"));

  it("AUD-CODE-110: khoá rỗng khác với không truyền khoá quyết định", async () => {
    const decide = await setup();
    await expect(decide({ requestId: "" })).rejects.toThrow(
      "Khoá yêu cầu không hợp lệ",
    );
    expect(await rows()).toHaveLength(0);
  });

  it("gửi lại cùng khoá → cùng quyết định", async () => {
    const decide = await setup();
    const [a, b] = await Promise.all([
      decide({ requestId: KEY }),
      decide({ requestId: KEY }),
    ]);
    expect(b).toEqual(a);
    expect(await rows()).toHaveLength(1);
  });

  it("cùng khoá nhưng đổi nội dung → xung đột", async () => {
    const decide = await setup();
    await decide({ requestId: KEY });
    await expect(decide({ requestId: KEY, text: "Khác" })).rejects.toThrow(
      ConflictError,
    );
  });

  it("gửi lại lệnh thay quyết định → cùng kết quả, không báo đã bị thay", async () => {
    const decide = await setup();
    const old = await decide({ requestId: KEY });
    const next = { requestId: OTHER_KEY, supersedesId: old.id };
    const first = await decide(next);
    expect(await decide(next)).toEqual(first);
    expect(await rows()).toHaveLength(2);
  });

  it("cùng khoá nhưng đổi nguồn, thời điểm hoặc quyết định bị thay → xung đột", async () => {
    const decide = await setup();
    const old = await decide({ requestId: OTHER_KEY });
    await decide({ requestId: KEY });
    for (const change of [
      { sourceEvidenceItemId: ids.second },
      { decidedAt: new Date(Date.UTC(2027, 0, 1)) },
      { supersedesId: old.id },
    ])
      await expect(decide({ requestId: KEY, ...change })).rejects.toThrow(
        ConflictError,
      );
  });

  it("cùng khoá ở dự án khác là quyết định khác", async () => {
    const decide = await setup();
    const a = await decide({ requestId: KEY });
    const b = await decide({ requestId: KEY, projectId: ids.other });
    expect(b.id).not.toBe(a.id);
  });

  it("không cho quyết định tự thay chính nó", async () => {
    const decide = await setup();
    const self = requestRowId("decision", KEY, "admin", ids.ws, ids.project);
    await expect(
      decide({ requestId: KEY, supersedesId: self }),
    ).rejects.toThrow(NotFoundError);
    expect(await rows()).toHaveLength(0);
  });
});
