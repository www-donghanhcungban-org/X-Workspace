import { PassThrough } from "node:stream";
import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import { Control } from "../../companion/control";
import { Dock, totalsSchema, type Snapshot } from "../../companion/dock";
import { dockEnv, transport } from "../../companion/dock-process";
import { dockSummary } from "@/src/dock/summary";
import { ForbiddenError } from "@/src/auth/errors";
import { setup } from "../actions/helpers";
import { members } from "@/src/db/schema";
import { eq } from "drizzle-orm";

function harness() {
  let snap!: Snapshot;
  const grid = vi.fn(async () => {});
  const d = new Dock(
    (s) => {
      snap = s;
    },
    grid,
    true,
  );
  const focus = vi.fn(async () => true);
  const controls = [1, 2, 3, 4].map((id) => {
    const control = new Control(() => d.changed(id));
    d.add({ id, control, role: "replies", inside: () => true, focus });
    d.changed(id, "rest", "draft");
    return control;
  });
  let request = 0;
  const make = (kind: string, id?: number) => ({
    session: snap.session,
    seq: snap.seq,
    request: ++request,
    kind,
    ...(id ? { id, rev: snap.slots.find((s) => s.id === id)?.rev } : {}),
  });
  return { d, grid, controls, focus, make, state: () => snap };
}
describe("F-012 Dock", () => {
  it("F-012/AC-04: giữ dừng riêng, tiếp quản, lỗi và chỉ trả ô do Dock đã dừng", async () => {
    const { d, controls, make } = harness();
    controls[0]!.pause("user");
    controls[1]!.pause("takeover");
    controls[2]!.pause("error");
    await d.receive(make("pause"));
    expect(controls.map((c) => c.paused)).toEqual([
      "user",
      "takeover",
      "error",
      "dock",
    ]);
    await d.receive(make("resume"));
    expect(controls.map((c) => c.paused)).toEqual([
      "user",
      "takeover",
      "error",
      null,
    ]);
    await d.receive(make("pause"));
    d.close();
    expect(controls[3]!.paused).toBe("all");
  });
  it("F-012/AC-03: không cho lệnh cũ, sai phiên, thừa trường, đổi lượt, đóng ô hoặc gửi tin", async () => {
    const { d, make, focus, controls, state } = harness();
    await d.receive({ ...make("take", 1), session: crypto.randomUUID() });
    await d.receive({ ...make("take", 1), url: "https://invalid.test" });
    await d.receive(make("send", 1));
    const stale = make("take", 1);
    d.changed(1, "working", null);
    await d.receive(stale);
    expect(state().ack?.result).toBe("stale");
    expect(state().slots[0]?.attention).toBeNull();
    expect(controls[0]!.paused).toBeNull();
    const old = make("take", 2);
    controls[1]!.stop();
    await d.receive(old);
    expect(focus).not.toHaveBeenCalled();
    expect(state().slots).toHaveLength(3);
  });
  it("F-012/AC-01: đợi agent nghỉ, đưa đúng ô lên, xử lý mỗi lệnh một lần", async () => {
    const { d, controls, focus, state, make } = harness();
    const cmd = make("take", 3);
    const done = d.receive(cmd);
    expect(focus).not.toHaveBeenCalled();
    const waiting = controls[2]!.untilActive();
    await done;
    await d.receive(cmd);
    expect(state().ack?.result).toBe("ok");
    expect(focus).toHaveBeenCalledTimes(1);
    expect(controls[2]!.paused).toBe("takeover");
    controls[2]!.resume();
    await waiting;
  });
  it("F-012/AC-03: đổi trang trong lúc bàn giao không mở nhầm ô", async () => {
    const { d, make, controls, focus, state } = harness();
    const p = d.receive(make("take", 2));
    d.changed(2, undefined, null);
    const waiting = controls[1]!.untilActive();
    await p;
    expect(focus).not.toHaveBeenCalled();
    expect(state().ack?.result).toBe("held");
    controls[1]!.stop();
    await waiting;
  });
  it("F-012/AC-04: chặn lệnh trùng và quá hạn của cả nhóm, không trả quyền khi treo", async () => {
    vi.useFakeTimers();
    try {
      const { d, grid, controls, make, state } = harness();
      const command = make("grid");
      await d.receive(command);
      await d.receive(command);
      expect(grid).toHaveBeenCalledTimes(1);
      const old = make("pause");
      d.changed(2);
      await d.receive(old);
      expect(controls[0]!.paused).toBeNull();
      const p = d.receive(make("take", 1));
      await vi.advanceTimersByTimeAsync(2501);
      await p;
      expect(state().ack?.result).toBe("held");
      expect(controls[0]!.paused).toBe("takeover");
    } finally {
      vi.useRealTimers();
    }
  });
  it("F-012/AC-02: ống nhận từng mẩu, chặn quá dài, giới hạn dữ liệu cho tiến trình con", () => {
    const input = new PassThrough(),
      output = new PassThrough();
    const receive = vi.fn(),
      close = vi.fn();
    const write = transport(input, output, receive, close);
    input.write('{"kind":');
    input.write('"grid"}\n{}\n');
    expect(receive.mock.calls).toEqual([[{ kind: "grid" }], [{}]]);
    const state = harness().state();
    write(state);
    expect(JSON.parse(output.read().toString())).toEqual(state);
    input.write("x".repeat(16385));
    input.write("{}\n");
    expect(close).toHaveBeenCalledTimes(1);
    expect(receive).toHaveBeenCalledTimes(2);
    expect(
      JSON.stringify(
        dockEnv({
          ...process.env,
          HTTPS_PROXY: "secret",
          XW_COMPANION_PROXY: "secret",
          AI_API_KEY: "secret",
        }),
      ),
    ).not.toContain("secret");
    const demo = JSON.parse(readFileSync("dock/demo.json", "utf8"));
    expect(totalsSchema.safeParse(demo.totals).success).toBe(true);
    expect(
      totalsSchema.safeParse({ ...demo.totals, token: "secret" }).success,
    ).toBe(false);
  });
  it("F-012/AC-06: mất luồng chỉ báo đóng một lần, không nhận thêm lệnh", () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const end = vi.fn();
    const receive = vi.fn();
    const write = transport(input, output, receive, end);
    output.emit("error", new Error("closed"));
    input.write("{}\n");
    input.emit("end");
    write(harness().state());
    expect(receive).not.toHaveBeenCalled();
    expect(end).toHaveBeenCalledTimes(1);
    expect(output.read()).toBeNull();
  });
  it("F-012/AC-05: tổng theo quyền và workspace, đã xếp gửi không còn là nháp chờ", async () => {
    const e = await setup();
    try {
      const db = e.t.db;
      const read = (actorId: string, workspaceId = e.ws) =>
        dockSummary(db, {
          actorId,
          workspaceId,
          hermesWorkspace: e.ws,
          ai: true,
        });
      const draftId = await e.draft("Dữ liệu riêng");
      expect(await read("owner")).toEqual({
        inbox: 0,
        drafts: 1,
        uncertain: 0,
        posts: 0,
        hermes: 0,
        calls: 0,
        limit: 500,
      });
      expect(await read("member")).toMatchObject({
        drafts: 1,
        uncertain: null,
        hermes: null,
        calls: null,
        limit: null,
      });
      await expect(read("owner", crypto.randomUUID())).rejects.toThrow(
        ForbiddenError,
      );
      await e.actions.requestSend({
        actorId: "member",
        workspaceId: e.ws,
        draftId,
        expectedContextRevision: await e.rev(),
        expectedDraftVersion: 1,
        idempotencyKey: "dock",
      });
      expect((await read("admin")).drafts).toEqual(0);
      await db.delete(members).where(eq(members.userId, "member"));
      await expect(read("member")).rejects.toThrow(ForbiddenError);
    } finally {
      await e.t.client.close();
    }
  });
});
