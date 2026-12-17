import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  requireWorkspace: vi.fn(),
  revalidatePath: vi.fn(),
  startPairing: vi.fn(),
  confirmBinding: vi.fn(),
  revokeBinding: vi.fn(),
  cancelTask: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mock.revalidatePath }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace: mock.requireWorkspace,
  getContainer: () => ({ services: { tasks: mock } }),
}));

import {
  cancelTaskAction,
  confirmBindingAction,
  revokeBindingAction,
  startPairingAction,
} from "@/app/app/[workspaceId]/tasks/actions";
import { ForbiddenError } from "@/src/auth/errors";
import { agentBindings, members, workspaces } from "@/src/db/schema";
import { createTaskService } from "@/src/tasks/service";
import { parseTelegramUpdate } from "@/src/tasks/telegram";
import { currentConsent } from "@/src/workspaces/consent";

import { createTestDb, seedTestUsers } from "../db/helpers";

const WS = "20000000-0000-4000-8000-000000000001";
const BINDING = "20000000-0000-4000-8000-000000000002";
const TASK = "20000000-0000-4000-8000-000000000003";
const OWNER = "authenticated-owner";
const INITIAL = { error: null };
const form = (fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(() => {
  for (const fn of Object.values(mock)) fn.mockReset();
  mock.requireWorkspace.mockResolvedValue({
    user: { id: OWNER },
    workspace: { id: WS, role: "owner" },
  });
  mock.confirmBinding.mockResolvedValue(undefined);
  mock.revokeBinding.mockResolvedValue(undefined);
  mock.cancelTask.mockResolvedValue(undefined);
});

describe("Task Server Actions: actor và consent ở server", () => {
  it.each([undefined, "on", "true", "yes "])(
    "confirm không có consent chính xác (%s) không mutation",
    async (consent) => {
      const result = await confirmBindingAction(
        WS,
        BINDING,
        INITIAL,
        form(consent === undefined ? {} : { consent }),
      );
      expect(result.error).toContain("kiểm tra danh tính");
      // lỗi gắn đúng ô đồng ý (FE-FORM-001), cùng thông điệp
      expect(result.fieldErrors).toEqual({ consent: result.error });
      expect(mock.requireWorkspace).toHaveBeenCalledWith(WS);
      expect(mock.confirmBinding).not.toHaveBeenCalled();
      expect(mock.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("khoá consent lặp (giá trị đầu là no) hoặc giá trị là tệp (kể cả nội dung 'yes') không mutation; khoá consent viết hoa không tính", async () => {
    const dup = new FormData();
    dup.append("consent", "no");
    dup.append("consent", "yes");
    const asFile = new FormData();
    asFile.set("consent", new File(["yes"], "yes"));
    const wrongCase = form({ Consent: "yes" });
    for (const data of [dup, asFile, wrongCase]) {
      const result = await confirmBindingAction(WS, BINDING, INITIAL, data);
      expect(result.error).toContain("kiểm tra danh tính");
      expect(result.fieldErrors).toEqual({ consent: result.error });
    }
    expect(mock.confirmBinding).not.toHaveBeenCalled();
    expect(mock.revalidatePath).not.toHaveBeenCalled();
  });

  it("checkbox yes xác nhận bằng actor phiên đăng nhập, bỏ qua actor/workspace/binding giả trong form [F-008/AC-04] [F-008/AC-17]", async () => {
    const result = await confirmBindingAction(
      WS,
      BINDING,
      INITIAL,
      form({
        consent: "yes",
        actorId: "forged-owner",
        workspaceId: "foreign",
        bindingId: "foreign-binding",
      }),
    );
    expect(mock.confirmBinding).toHaveBeenCalledExactlyOnceWith({
      actorId: OWNER,
      workspaceId: WS,
      bindingId: BINDING,
    });
    expect(result).toEqual({ error: null, ok: true });
    expect(mock.revalidatePath).toHaveBeenCalledExactlyOnceWith(
      `/app/${WS}/tasks`,
    );
  });

  it("auth thất bại dừng trước dịch vụ dù form đã consent", async () => {
    mock.requireWorkspace.mockRejectedValue(new ForbiddenError());
    await expect(
      confirmBindingAction(WS, BINDING, INITIAL, form({ consent: "yes" })),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(mock.confirmBinding).not.toHaveBeenCalled();
    expect(mock.revalidatePath).not.toHaveBeenCalled();
  });

  it("thu hồi/dừng dùng actor đã xác thực và cập nhật đúng trang sau thành công", async () => {
    await revokeBindingAction(WS, BINDING, INITIAL);
    await cancelTaskAction(WS, TASK, INITIAL);
    expect(mock.revokeBinding).toHaveBeenCalledExactlyOnceWith({
      actorId: OWNER,
      workspaceId: WS,
      bindingId: BINDING,
    });
    expect(mock.cancelTask).toHaveBeenCalledExactlyOnceWith({
      actorId: OWNER,
      workspaceId: WS,
      taskId: TASK,
    });
    expect(mock.revalidatePath).toHaveBeenCalledWith(
      `/app/${WS}/tasks/${TASK}`,
    );
  });

  it("nonce trả về chỉ từ lần tạo mới; thất bại không trả lại token cũ từ action state [F-008/AC-03] [F-008/AC-17]", async () => {
    const token = "n".repeat(43);
    const expiresAt = new Date("2026-12-06T00:10:00Z");
    mock.startPairing.mockResolvedValue({ id: BINDING, token, expiresAt });
    expect(
      await startPairingAction(WS, { error: null, token: "stale-nonce" }),
    ).toEqual({ error: null, token, expiresAt: expiresAt.toISOString() });
    expect(mock.startPairing).toHaveBeenCalledExactlyOnceWith({
      actorId: OWNER,
      workspaceId: WS,
    });
    mock.startPairing.mockRejectedValue(new ForbiddenError());
    const denied = await startPairingAction(WS, { error: null, token });
    expect(denied.error).toContain("không có quyền");
    expect(denied).not.toHaveProperty("token");
  });

  it("member gọi thẳng action với actor owner giả vẫn bị TaskService thật từ chối, không cấp consent [F-008/AC-02]", async () => {
    const t = await createTestDb();
    try {
      await seedTestUsers(t.db, [OWNER, "member"]);
      await t.db.insert(workspaces).values({ id: WS, name: "Action RBAC" });
      await t.db.insert(members).values([
        { workspaceId: WS, userId: OWNER, role: "owner" },
        { workspaceId: WS, userId: "member", role: "member" },
      ]);
      const service = createTaskService({
        db: t.db,
        runtime: null,
        delivery: null,
        workspaceId: WS,
        connectorId: "telegram:123",
        enabled: () => true,
        appUrl: "https://workspace.test",
        now: () => new Date("2026-12-06T00:00:00Z"),
      });
      const pair = await service.startPairing({
        actorId: OWNER,
        workspaceId: WS,
      });
      const envelope = parseTelegramUpdate(
        {
          update_id: 1,
          message: {
            message_id: 1,
            from: { id: 42, is_bot: false },
            chat: { id: 42, type: "private" },
            text: `/start ${pair.token}`,
          },
        },
        "telegram:123",
      );
      expect(envelope).not.toBeNull();
      await service.ingest(envelope!);
      mock.confirmBinding.mockImplementation(service.confirmBinding);
      mock.requireWorkspace.mockResolvedValue({
        user: { id: "member" },
        workspace: { id: WS, role: "member" },
      });
      const result = await confirmBindingAction(
        WS,
        pair.id,
        INITIAL,
        form({ consent: "yes", actorId: OWNER }),
      );
      expect(result.error).toContain("không có quyền");
      expect(mock.confirmBinding).toHaveBeenCalledExactlyOnceWith({
        actorId: "member",
        workspaceId: WS,
        bindingId: pair.id,
      });
      expect((await currentConsent(t.db, WS, "agent_tasks")).granted).toBe(
        false,
      );
      expect(
        await t.db
          .select()
          .from(agentBindings)
          .where(eq(agentBindings.id, pair.id)),
      ).toMatchObject([{ state: "observed" }]);
      expect(mock.revalidatePath).not.toHaveBeenCalled();
    } finally {
      await t.client.close();
    }
  });
});
