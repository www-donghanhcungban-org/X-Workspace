import { createHash, randomBytes, randomUUID } from "node:crypto";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";

import { redactPii } from "../ai/redact";
import { recordAudit } from "../audit/record";
import { requireAction } from "../auth/access";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../auth/errors";
import { getRole } from "../auth/members";
import {
  agentBindings,
  agentCommandReceipts,
  agentDeliveries,
  agentTaskEvents,
  agentTasks,
  workspaces,
} from "../db/schema";
import type { Db } from "../db/types";
import { TASK_LABELS } from "./labels";
import {
  currentConsent,
  recordGrant,
  recordWithdrawal,
} from "../workspaces/consent";
import {
  AgentTransportError,
  TASK_OUTPUT_MAX,
  TASK_PROMPT_MAX,
  type AgentRuntimePort,
  type CommandDeliveryPort,
  type CommandEnvelope,
  type RuntimeSnapshot,
  type TaskState,
} from "./port";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
const HOUR = 3_600_000;
export const PAIRING_TTL_MS = 10 * 60_000;
export const MAX_TASK_RUNTIME_MS = 10 * 60_000;
export const STALE_TASK_CLAIM_MS = 60_000;
export const STOP_RETRY_MS = 60_000;
const TERMINAL: readonly TaskState[] = [
  "completed",
  "failed",
  "cancelled",
  "blocked",
];
const ACTIVE: TaskState[] = [
  "queued",
  "submitting",
  "running",
  "waiting_approval",
  "cancel_requested",
  "admission_unknown",
  "runtime_unknown",
];
type Task = typeof agentTasks.$inferSelect;
type Binding = typeof agentBindings.$inferSelect;
type TaskChange = Partial<typeof agentTasks.$inferInsert>;
type ActorInput = { actorId: string; workspaceId: string };
type TaskInput = ActorInput & { taskId: string };
type BindingInput = ActorInput & { bindingId: string };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const terminal = (t: Task) => TERMINAL.includes(t.state);
const safeCode = (e: unknown, fallback: string) =>
  e instanceof AgentTransportError && /^[a-zA-Z0-9_.-]{1,64}$/.test(e.code)
    ? e.code
    : fallback;
const taskView = (t: Task) => ({
  id: t.id,
  state: t.state,
  prompt: t.prompt,
  output: t.output,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
  finishedAt: t.finishedAt,
  cancelRequestedAt: t.cancelRequestedAt,
  errorCode: t.errorCode,
  runtimeRunId: t.runtimeRunId,
  version: t.version,
  purgedAt: t.purgedAt,
});
const bindingView = (b: Binding) => ({
  id: b.id,
  state: b.state,
  senderId: b.senderId,
  chatId: b.chatId,
  expiresAt: b.expiresAt,
  createdAt: b.createdAt,
  observedAt: b.observedAt,
  confirmedAt: b.confirmedAt,
  revokedAt: b.revokedAt,
});

function outputPreview(text: string): string {
  if (text.length <= TASK_OUTPUT_MAX) return text;
  const marker = "\n\n[Đã rút gọn: kết quả vượt giới hạn lưu 24.000 ký tự.]";
  return text.slice(0, TASK_OUTPUT_MAX - marker.length) + marker;
}

/**
 * Một workspace, owner DM, một admission/run mỗi task. Network luôn ở ngoài transaction.
 * Runtime là tiến trình do operator kiểm soát; service không tuyên bố sandbox cho từng run.
 */
export function createTaskService({
  db,
  runtime,
  delivery,
  connectorId,
  workspaceId,
  enabled,
  appUrl,
  now = () => new Date(),
  retentionDays = 30,
}: {
  db: Db;
  runtime: AgentRuntimePort | null;
  delivery: CommandDeliveryPort | null;
  connectorId: string;
  workspaceId: string;
  enabled: () => boolean;
  appUrl: string;
  now?: () => Date;
  retentionDays?: number;
}) {
  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  )
    throw new ValidationError("Hạn lưu task phải từ 1 đến 365 ngày");
  const home = `${appUrl.replace(/\/$/, "")}/app/${workspaceId}/tasks`;

  function scope(input: ActorInput) {
    if (!UUID.test(workspaceId) || input.workspaceId !== workspaceId)
      throw new ForbiddenError();
  }
  async function owner(
    tx: Db,
    actorId: string,
    action: "tasks.manage" | "tasks.execute" = "tasks.manage",
  ) {
    await requireAction(tx, actorId, workspaceId, action);
    if ((await getRole(tx, workspaceId, actorId)) !== "owner")
      throw new ForbiddenError();
  }
  async function locked<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    return db.transaction(async (raw) => {
      const tx = raw as unknown as Db;
      const [ws] = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .for("no key update");
      if (!ws) throw new NotFoundError();
      return fn(tx);
    });
  }
  async function binding(tx: Db, id: string) {
    const [b] = await tx
      .select()
      .from(agentBindings)
      .where(
        and(
          eq(agentBindings.workspaceId, workspaceId),
          eq(agentBindings.id, id),
        ),
      );
    return b;
  }
  async function ownedTask(
    tx: Db,
    actorId: string,
    taskId: string,
  ): Promise<Task> {
    if (!UUID.test(taskId)) throw new NotFoundError();
    const [t] = await tx
      .select()
      .from(agentTasks)
      .where(
        and(
          eq(agentTasks.id, taskId),
          eq(agentTasks.workspaceId, workspaceId),
          eq(agentTasks.actorId, actorId),
        ),
      );
    if (!t) throw new NotFoundError();
    return t;
  }
  async function notice(
    tx: Db,
    b: Binding,
    key: string,
    text: string,
    taskId?: string,
  ) {
    if (!b.chatId) return;
    await tx
      .insert(agentDeliveries)
      .values({
        workspaceId,
        bindingId: b.id,
        taskId,
        connectorId: b.connectorId,
        logicalKey: key,
        chatId: b.chatId,
        text,
        createdAt: now(),
      })
      .onConflictDoNothing({
        target: [agentDeliveries.connectorId, agentDeliveries.logicalKey],
      });
  }
  function summary(t: Task) {
    const label = TASK_LABELS[t.state];
    return `Việc ${t.id}: ${label}${t.cancelRequestedAt && !terminal(t) ? "; đã yêu cầu dừng, đang xác nhận" : ""}.\n${home}/${t.id}`;
  }
  async function change(
    tx: Db,
    t: Task,
    fields: TaskChange,
    kind: string,
  ): Promise<Task> {
    const [updated] = await tx
      .update(agentTasks)
      .set({ ...fields, version: t.version + 1, updatedAt: now() })
      .where(
        and(
          eq(agentTasks.id, t.id),
          eq(agentTasks.version, t.version),
          eq(agentTasks.workspaceId, workspaceId),
        ),
      )
      .returning();
    if (!updated)
      throw new ConflictError(
        "version_conflict",
        "Trạng thái task đã thay đổi",
      );
    await tx.insert(agentTaskEvents).values({
      workspaceId,
      taskId: t.id,
      eventKey: `v${updated.version}`,
      kind,
      state: updated.state,
      errorCode: updated.errorCode,
      createdAt: now(),
    });
    await recordAudit(tx, {
      workspaceId,
      actorId: t.actorId,
      action:
        kind === "cancel_requested"
          ? "task.cancel_requested"
          : "task.state_changed",
      targetType: "agent_task",
      targetId: t.id,
      reason: updated.state,
    });
    const b = await binding(tx, t.bindingId);
    if (b?.state === "active")
      await notice(
        tx,
        b,
        `task:${t.id}:v${updated.version}`,
        summary(updated),
        t.id,
      );
    return updated;
  }
  async function requestCancel(tx: Db, t: Task, reason: string): Promise<Task> {
    if (terminal(t) || t.cancelRequestedAt) return t;
    const queued = t.state === "queued" && t.attempts === 0;
    return change(
      tx,
      t,
      {
        cancelRequestedAt: now(),
        state: queued
          ? "cancelled"
          : t.runtimeRunId
            ? "cancel_requested"
            : t.state,
        finishedAt: queued ? now() : null,
        errorCode: reason,
      },
      "cancel_requested",
    );
  }
  async function runBlock(tx: Db, t: Task): Promise<string | null> {
    if ((await getRole(tx, workspaceId, t.actorId)) !== "owner")
      return "owner_revoked";
    const b = await binding(tx, t.bindingId);
    if (
      !b ||
      b.state !== "active" ||
      b.actorId !== t.actorId ||
      b.connectorId !== connectorId
    )
      return "binding_revoked";
    if (
      !(await currentConsent(tx, workspaceId, "agent_tasks", t.actorId)).granted
    )
      return "agent_consent_required";
    const [ws] = await tx
      .select({ aiCloudEnabled: workspaces.aiCloudEnabled })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    if (
      !ws?.aiCloudEnabled ||
      !(await currentConsent(tx, workspaceId, "ai_cloud")).granted
    )
      return "ai_consent_required";
    return null;
  }
  async function receipt(
    tx: Db,
    b: Binding,
    e: CommandEnvelope,
    decision: string,
    taskId?: string,
  ) {
    await tx.insert(agentCommandReceipts).values({
      workspaceId,
      bindingId: b.id,
      connectorId,
      updateId: e.updateId,
      messageId: e.messageId,
      payloadHash: e.payloadHash,
      decision,
      taskId,
      createdAt: now(),
    });
  }

  async function submit(t: Task): Promise<boolean> {
    if (!runtime || !enabled()) return false;
    const allowed = await locked(async (tx) => {
      const current = await ownedTask(tx, t.actorId, t.id);
      if (current.state !== "queued") return false;
      const reason =
        current.runtimeScope !== runtime.scope
          ? "runtime_scope_changed"
          : await runBlock(tx, current);
      if (reason || !current.prompt) {
        await change(
          tx,
          current,
          {
            state: "blocked",
            errorCode: reason ?? "content_expired",
            finishedAt: now(),
          },
          "blocked",
        );
        return false;
      }
      return true;
    });
    if (!allowed) return false;
    try {
      await runtime.capabilities();
    } catch (e) {
      await locked(async (tx) => {
        const current = await ownedTask(tx, t.actorId, t.id);
        if (current.state === "queued")
          await change(
            tx,
            current,
            {
              state: "blocked",
              errorCode: safeCode(e, "capability_unavailable"),
              finishedAt: now(),
            },
            "blocked",
          );
      });
      return false;
    }
    const claimed = await locked(async (tx) => {
      const current = await ownedTask(tx, t.actorId, t.id);
      if (!enabled() || current.state !== "queued") return null;
      const reason =
        current.runtimeScope !== runtime.scope
          ? "runtime_scope_changed"
          : await runBlock(tx, current);
      if (reason || !current.prompt) {
        await change(
          tx,
          current,
          {
            state: "blocked",
            errorCode: reason ?? "content_expired",
            finishedAt: now(),
          },
          "blocked",
        );
        return null;
      }
      return change(
        tx,
        current,
        {
          state: "submitting",
          attempts: 1,
          claimToken: randomUUID(),
          claimedAt: now(),
          errorCode: null,
        },
        "submitting",
      );
    });
    if (!claimed) return false;
    // Checkpoint cuối trước POST. Sau checkpoint, cancel là yêu cầu dừng, không hứa chưa admission.
    const proceed = await locked(async (tx) => {
      const current = await ownedTask(tx, t.actorId, t.id);
      const reason = !enabled()
        ? "agent_disabled"
        : await runBlock(tx, current);
      if (current.cancelRequestedAt || reason) {
        await change(
          tx,
          current,
          {
            state: "cancelled",
            cancelRequestedAt: current.cancelRequestedAt ?? now(),
            finishedAt: now(),
            errorCode: reason ?? "cancel_before_submit",
          },
          "cancelled",
        );
        return false;
      }
      return current.claimToken === claimed.claimToken;
    });
    if (!proceed) return false;
    let accepted: { runId: string };
    try {
      accepted = await runtime.submit({
        taskId: claimed.id,
        prompt: redactPii(claimed.prompt!).text,
        idempotencyKey: claimed.submissionKey,
      });
      if (!accepted.runId || accepted.runId.length > 255)
        throw new AgentTransportError("invalid_run_id");
    } catch (e) {
      await locked(async (tx) => {
        const current = await ownedTask(tx, t.actorId, t.id);
        if (
          current.claimToken !== claimed.claimToken ||
          current.runtimeRunId ||
          terminal(current)
        )
          return;
        const rejected =
          e instanceof AgentTransportError && e.outcome === "rejected";
        await change(
          tx,
          current,
          {
            state: rejected ? "failed" : "admission_unknown",
            errorCode: safeCode(e, "admission_unknown"),
            finishedAt: rejected ? now() : null,
          },
          rejected ? "failed" : "admission_unknown",
        );
      });
      return true;
    }
    // DB failure here leaves submitting/unknown; retrying the queue must NOT repeat POST.
    await locked(async (tx) => {
      const current = await ownedTask(tx, t.actorId, t.id);
      if (
        current.claimToken !== claimed.claimToken ||
        current.runtimeRunId ||
        terminal(current)
      )
        return;
      await change(
        tx,
        current,
        {
          runtimeRunId: accepted.runId,
          state: current.cancelRequestedAt ? "cancel_requested" : "running",
          errorCode: null,
        },
        "admitted",
      );
    });
    return true;
  }

  async function poll(t: Task): Promise<{ polled: number; stopped: number }> {
    if (!runtime || !enabled() || !t.runtimeRunId)
      return { polled: 0, stopped: 0 };
    let stopped = 0;
    const current = await locked(async (tx) => {
      let row = await ownedTask(tx, t.actorId, t.id);
      if (terminal(row)) return null;
      if (row.runtimeScope !== runtime.scope) {
        if (row.errorCode !== "runtime_scope_changed")
          await change(
            tx,
            row,
            { state: "runtime_unknown", errorCode: "runtime_scope_changed" },
            "runtime_unknown",
          );
        return null;
      }
      const reason = await runBlock(tx, row);
      const expired =
        row.claimedAt &&
        now().getTime() - row.claimedAt.getTime() >= MAX_TASK_RUNTIME_MS;
      if (reason || expired)
        row = await requestCancel(tx, row, reason ?? "runtime_deadline");
      if (
        row.cancelRequestedAt &&
        (!row.stopAttemptedAt ||
          now().getTime() - row.stopAttemptedAt.getTime() >= STOP_RETRY_MS)
      ) {
        const [claimed] = await tx
          .update(agentTasks)
          .set({ stopAttemptedAt: now() })
          .where(
            and(
              eq(agentTasks.id, row.id),
              or(
                isNull(agentTasks.stopAttemptedAt),
                lte(
                  agentTasks.stopAttemptedAt,
                  new Date(now().getTime() - STOP_RETRY_MS),
                ),
              ),
            ),
          )
          .returning();
        if (claimed) return { row: claimed, stop: true };
      }
      return { row, stop: false };
    });
    if (!current || !enabled()) return { polled: 0, stopped };
    if (current.stop) {
      stopped = 1;
      try {
        await runtime.stop(current.row.runtimeRunId!);
      } catch (e) {
        await locked(async (tx) => {
          const row = await ownedTask(tx, t.actorId, t.id);
          if (!terminal(row))
            await change(
              tx,
              row,
              { errorCode: safeCode(e, "stop_unknown") },
              "stop_unknown",
            );
        });
      }
    }
    if (!enabled()) return { polled: 0, stopped };
    const [before] = await db
      .select()
      .from(agentTasks)
      .where(
        and(eq(agentTasks.id, t.id), eq(agentTasks.workspaceId, workspaceId)),
      );
    if (!before || terminal(before)) return { polled: 0, stopped };
    let snapshot: RuntimeSnapshot;
    try {
      snapshot = await runtime.get(before.runtimeRunId!);
      if (snapshot.runId !== before.runtimeRunId)
        throw new AgentTransportError("run_id_mismatch");
    } catch (e) {
      await locked(async (tx) => {
        const row = await ownedTask(tx, t.actorId, t.id);
        if (terminal(row) || row.version !== before.version) return;
        const errorCode = safeCode(e, "runtime_unreachable");
        if (row.state !== "runtime_unknown" || row.errorCode !== errorCode)
          await change(
            tx,
            row,
            { state: "runtime_unknown", errorCode, lastPolledAt: now() },
            "runtime_unknown",
          );
        else
          await tx
            .update(agentTasks)
            .set({ lastPolledAt: now() })
            .where(eq(agentTasks.id, row.id));
      });
      return { polled: 1, stopped };
    }
    await locked(async (tx) => {
      const row = await ownedTask(tx, t.actorId, t.id);
      if (terminal(row) || row.version !== before.version) return;
      const state: TaskState =
        snapshot.state === "unknown"
          ? "runtime_unknown"
          : snapshot.state === "stopping"
            ? "cancel_requested"
            : row.cancelRequestedAt &&
                (snapshot.state === "running" ||
                  snapshot.state === "waiting_approval")
              ? "cancel_requested"
              : snapshot.state;
      const output =
        snapshot.state === "completed" && typeof snapshot.output === "string"
          ? outputPreview(snapshot.output)
          : row.output;
      const errorCode =
        snapshot.errorCode && /^[a-zA-Z0-9_.-]{1,64}$/.test(snapshot.errorCode)
          ? snapshot.errorCode
          : null;
      if (
        row.state !== state ||
        row.output !== output ||
        row.errorCode !== errorCode
      ) {
        await change(
          tx,
          row,
          {
            state,
            output: row.purgedAt ? null : output,
            errorCode,
            finishedAt: TERMINAL.includes(state) ? now() : null,
            lastPolledAt: now(),
          },
          "runtime_observed",
        );
      } else
        await tx
          .update(agentTasks)
          .set({ lastPolledAt: now() })
          .where(eq(agentTasks.id, row.id));
    });
    return { polled: 1, stopped };
  }

  async function sendNotices(limit: number): Promise<number> {
    if (!delivery || !enabled()) return 0;
    const pending = await db
      .select()
      .from(agentDeliveries)
      .where(
        and(
          eq(agentDeliveries.workspaceId, workspaceId),
          eq(agentDeliveries.connectorId, connectorId),
          eq(agentDeliveries.state, "queued"),
        ),
      )
      .orderBy(asc(agentDeliveries.createdAt))
      .limit(limit);
    let sent = 0;
    for (const d of pending) {
      const claimed = await locked(async (tx) => {
        const b = await binding(tx, d.bindingId);
        const valid =
          b &&
          (b.state === "active" ||
            (b.state === "observed" && b.expiresAt > now())) &&
          b.chatId === d.chatId &&
          b.connectorId === connectorId &&
          (await getRole(tx, workspaceId, b.actorId)) === "owner";
        if (!valid) {
          await tx
            .update(agentDeliveries)
            .set({
              state: "blocked",
              errorCode: "binding_unavailable",
              finishedAt: now(),
            })
            .where(
              and(
                eq(agentDeliveries.id, d.id),
                eq(agentDeliveries.state, "queued"),
              ),
            );
          return null;
        }
        if (!enabled()) return null;
        const [row] = await tx
          .update(agentDeliveries)
          .set({ state: "sending", attempts: 1, startedAt: now() })
          .where(
            and(
              eq(agentDeliveries.id, d.id),
              eq(agentDeliveries.state, "queued"),
              eq(agentDeliveries.attempts, 0),
            ),
          )
          .returning();
        return row ?? null;
      });
      if (!claimed) continue;
      let result: { messageId: string };
      try {
        result = await delivery.send({
          chatId: claimed.chatId,
          text: claimed.text,
        });
        if (!result.messageId || result.messageId.length > 255)
          throw new AgentTransportError("invalid_message_id");
      } catch (e) {
        await db
          .update(agentDeliveries)
          .set({
            state:
              e instanceof AgentTransportError && e.outcome === "rejected"
                ? "failed"
                : "send_unknown",
            errorCode: safeCode(e, "delivery_unknown"),
            finishedAt: now(),
          })
          .where(
            and(
              eq(agentDeliveries.id, claimed.id),
              inArray(agentDeliveries.state, ["sending", "send_unknown"]),
            ),
          );
        continue;
      }
      await db
        .update(agentDeliveries)
        .set({
          state: "sent",
          providerMessageId: result.messageId,
          errorCode: null,
          finishedAt: now(),
        })
        .where(
          and(
            eq(agentDeliveries.id, claimed.id),
            inArray(agentDeliveries.state, ["sending", "send_unknown"]),
          ),
        );
      sent++;
    }
    return sent;
  }

  const api = {
    async startPairing(input: ActorInput) {
      scope(input);
      if (!enabled()) throw new ValidationError("Kênh giao việc chưa bật");
      const token = randomBytes(32).toString("base64url");
      return locked(async (tx) => {
        await owner(tx, input.actorId);
        await tx
          .update(agentBindings)
          .set({ state: "expired", nonceHash: null })
          .where(
            and(
              eq(agentBindings.workspaceId, workspaceId),
              eq(agentBindings.actorId, input.actorId),
              inArray(agentBindings.state, ["pending", "observed"]),
            ),
          );
        const expiresAt = new Date(now().getTime() + PAIRING_TTL_MS);
        const [b] = await tx
          .insert(agentBindings)
          .values({
            workspaceId,
            actorId: input.actorId,
            connectorId,
            state: "pending",
            nonceHash: hash(token),
            expiresAt,
            createdAt: now(),
          })
          .returning();
        await recordAudit(tx, {
          workspaceId,
          actorId: input.actorId,
          action: "task.binding_started",
          targetType: "agent_binding",
          targetId: b!.id,
        });
        return { id: b!.id, token, expiresAt };
      });
    },
    async listBindings(input: ActorInput) {
      scope(input);
      await owner(db, input.actorId);
      return (
        await db
          .select()
          .from(agentBindings)
          .where(
            and(
              eq(agentBindings.workspaceId, workspaceId),
              eq(agentBindings.actorId, input.actorId),
              eq(agentBindings.connectorId, connectorId),
            ),
          )
          .orderBy(desc(agentBindings.createdAt))
          .limit(50)
      ).map(bindingView);
    },
    async confirmBinding(input: BindingInput) {
      scope(input);
      if (!UUID.test(input.bindingId)) throw new NotFoundError();
      return locked(async (tx) => {
        await owner(tx, input.actorId);
        const b = await binding(tx, input.bindingId);
        if (!b || b.actorId !== input.actorId || b.connectorId !== connectorId)
          throw new NotFoundError();
        if (b.state === "active") return bindingView(b);
        if (b.state !== "observed" || b.expiresAt <= now())
          throw new ValidationError("Mã ghép chưa được nhận hoặc đã hết hạn");
        const [updated] = await tx
          .update(agentBindings)
          .set({ state: "active", confirmedAt: now() })
          .where(eq(agentBindings.id, b.id))
          .returning();
        await recordGrant(tx, {
          workspaceId,
          subjectId: input.actorId,
          purpose: "agent_tasks",
          now: now(),
          channel: "web",
        });
        await recordAudit(tx, {
          workspaceId,
          actorId: input.actorId,
          action: "task.binding_confirmed",
          targetType: "agent_binding",
          targetId: b.id,
        });
        await notice(
          tx,
          updated!,
          `binding:${b.id}:confirmed`,
          `Đã ghép kênh giao việc. Dùng /task nội dung, /status mã-việc hoặc /cancel mã-việc.\n${home}`,
        );
        return bindingView(updated!);
      });
    },
    async revokeBinding(input: BindingInput) {
      scope(input);
      if (!UUID.test(input.bindingId)) throw new NotFoundError();
      return locked(async (tx) => {
        await owner(tx, input.actorId);
        const b = await binding(tx, input.bindingId);
        if (!b || b.actorId !== input.actorId || b.connectorId !== connectorId)
          throw new NotFoundError();
        if (b.state === "revoked") return bindingView(b);
        const [updated] = await tx
          .update(agentBindings)
          .set({ state: "revoked", nonceHash: null, revokedAt: now() })
          .where(eq(agentBindings.id, b.id))
          .returning();
        const [otherBinding] = await tx
          .select({ id: agentBindings.id })
          .from(agentBindings)
          .where(
            and(
              eq(agentBindings.workspaceId, workspaceId),
              eq(agentBindings.actorId, input.actorId),
              eq(agentBindings.state, "active"),
            ),
          )
          .limit(1);
        if (b.state === "active" && !otherBinding)
          await recordWithdrawal(tx, {
            workspaceId,
            subjectId: input.actorId,
            purpose: "agent_tasks",
            now: now(),
          });
        const active = await tx
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              eq(agentTasks.bindingId, b.id),
              inArray(agentTasks.state, ACTIVE),
            ),
          );
        for (const t of active)
          await requestCancel(tx, t, "agent_consent_revoked");
        await recordAudit(tx, {
          workspaceId,
          actorId: input.actorId,
          action: "task.binding_revoked",
          targetType: "agent_binding",
          targetId: b.id,
        });
        return bindingView(updated!);
      });
    },
    async listTasks(input: ActorInput) {
      scope(input);
      await owner(db, input.actorId);
      return (
        await db
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              eq(agentTasks.actorId, input.actorId),
            ),
          )
          .orderBy(desc(agentTasks.createdAt))
          .limit(100)
      ).map(taskView);
    },
    async getTask(input: TaskInput) {
      scope(input);
      await owner(db, input.actorId);
      const t = await ownedTask(db, input.actorId, input.taskId);
      const events = await db
        .select()
        .from(agentTaskEvents)
        .where(
          and(
            eq(agentTaskEvents.workspaceId, workspaceId),
            eq(agentTaskEvents.taskId, t.id),
          ),
        )
        .orderBy(asc(agentTaskEvents.createdAt), asc(agentTaskEvents.eventKey))
        .limit(200);
      return { ...taskView(t), events };
    },
    async cancelTask(input: TaskInput) {
      scope(input);
      return locked(async (tx) => {
        await owner(tx, input.actorId, "tasks.execute");
        return taskView(
          await requestCancel(
            tx,
            await ownedTask(tx, input.actorId, input.taskId),
            "owner_cancel",
          ),
        );
      });
    },
    async ingest(e: CommandEnvelope): Promise<void> {
      if (
        !enabled() ||
        !UUID.test(workspaceId) ||
        e.connectorId !== connectorId
      )
        return;
      if (
        !/^[1-9]\d{0,15}$/.test(e.senderId) ||
        e.senderId !== e.chatId ||
        !e.updateId ||
        e.updateId.length > 128 ||
        !e.messageId ||
        e.messageId.length > 128 ||
        !HASH.test(e.payloadHash)
      )
        throw new ValidationError("Envelope kênh giao việc không hợp lệ");
      await locked(async (tx) => {
        const [seen] = await tx
          .select()
          .from(agentCommandReceipts)
          .where(
            and(
              eq(agentCommandReceipts.connectorId, connectorId),
              eq(agentCommandReceipts.updateId, e.updateId),
            ),
          );
        if (seen) {
          if (seen.payloadHash !== e.payloadHash)
            throw new ConflictError(
              "idempotency_conflict",
              "Update ID đã dùng cho nội dung khác",
            );
          return;
        }
        if (e.command.kind === "pair") {
          if (!/^[A-Za-z0-9_-]{43}$/.test(e.command.token)) return;
          const [b] = await tx
            .select()
            .from(agentBindings)
            .where(
              and(
                eq(agentBindings.workspaceId, workspaceId),
                eq(agentBindings.connectorId, connectorId),
                eq(agentBindings.state, "pending"),
                eq(agentBindings.nonceHash, hash(e.command.token)),
              ),
            );
          if (
            !b ||
            b.expiresAt <= now() ||
            (await getRole(tx, workspaceId, b.actorId)) !== "owner"
          )
            return;
          const [existing] = await tx
            .select({ id: agentBindings.id })
            .from(agentBindings)
            .where(
              and(
                eq(agentBindings.connectorId, connectorId),
                eq(agentBindings.senderId, e.senderId),
                eq(agentBindings.chatId, e.chatId),
                inArray(agentBindings.state, ["observed", "active"]),
              ),
            );
          if (existing) return;
          const [observed] = await tx
            .update(agentBindings)
            .set({
              state: "observed",
              nonceHash: null,
              senderId: e.senderId,
              chatId: e.chatId,
              observedAt: now(),
            })
            .where(eq(agentBindings.id, b.id))
            .returning();
          await receipt(tx, observed!, e, "pair_observed");
          await recordAudit(tx, {
            workspaceId,
            actorId: b.actorId,
            action: "task.binding_observed",
            targetType: "agent_binding",
            targetId: b.id,
          });
          await notice(
            tx,
            observed!,
            `update:${e.updateId}`,
            `Đã nhận mã ghép. Hãy trở lại X-Workspace kiểm tra user ID và chat ID rồi xác nhận.\n${home}`,
          );
          return;
        }
        const [b] = await tx
          .select()
          .from(agentBindings)
          .where(
            and(
              eq(agentBindings.workspaceId, workspaceId),
              eq(agentBindings.connectorId, connectorId),
              eq(agentBindings.senderId, e.senderId),
              eq(agentBindings.chatId, e.chatId),
              eq(agentBindings.state, "active"),
            ),
          );
        if (
          !b ||
          (await getRole(tx, workspaceId, b.actorId)) !== "owner" ||
          !(await currentConsent(tx, workspaceId, "agent_tasks", b.actorId))
            .granted
        )
          return;
        await owner(tx, b.actorId, "tasks.execute");
        if (e.command.kind === "help") {
          await receipt(tx, b, e, "help");
          await notice(
            tx,
            b,
            `update:${e.updateId}`,
            `Dùng /task nội dung, /status mã-việc hoặc /cancel mã-việc. Kết quả đầy đủ ở X-Workspace.\n${home}`,
          );
          return;
        }
        if (e.command.kind === "status" || e.command.kind === "cancel") {
          let t: Task;
          try {
            t = await ownedTask(tx, b.actorId, e.command.taskId);
          } catch (err) {
            if (!(err instanceof NotFoundError)) throw err;
            await receipt(tx, b, e, "not_found");
            await notice(
              tx,
              b,
              `update:${e.updateId}`,
              "Không tìm thấy việc trong phạm vi tài khoản đã ghép.",
            );
            return;
          }
          if (e.command.kind === "cancel")
            t = await requestCancel(tx, t, "owner_cancel");
          await receipt(tx, b, e, e.command.kind, t.id);
          await notice(tx, b, `update:${e.updateId}`, summary(t), t.id);
          return;
        }
        const prompt = e.command.text.normalize("NFC").trim();
        if (!prompt || prompt.length > TASK_PROMPT_MAX)
          throw new ValidationError("Nội dung task phải từ 1 đến 8000 ký tự");
        const [existing] = await tx
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.bindingId, b.id),
              eq(agentTasks.sourceMessageId, e.messageId),
            ),
          );
        if (existing) {
          await receipt(tx, b, e, "source_message_reused", existing.id);
          await notice(
            tx,
            b,
            `update:${e.updateId}`,
            `Tin gốc đã tạo việc; sửa tin không sửa yêu cầu đang chạy.\n${summary(existing)}`,
            existing.id,
          );
          return;
        }
        const [hourly] = await tx
          .select({ n: count() })
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              eq(agentTasks.actorId, b.actorId),
              gte(agentTasks.createdAt, new Date(now().getTime() - HOUR)),
            ),
          );
        const [active] = await tx
          .select({ n: count() })
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              eq(agentTasks.actorId, b.actorId),
              inArray(agentTasks.state, ACTIVE),
            ),
          );
        if ((hourly?.n ?? 0) >= 10 || (active?.n ?? 0) >= 3) {
          await receipt(tx, b, e, "rate_limited");
          await notice(
            tx,
            b,
            `update:${e.updateId}`,
            "Đã đạt giới hạn 10 việc/giờ hoặc 3 việc chưa kết thúc. Kiểm tra các việc đang chạy trước khi giao thêm.",
          );
          return;
        }
        const [t] = await tx
          .insert(agentTasks)
          .values({
            workspaceId,
            actorId: b.actorId,
            bindingId: b.id,
            sourceMessageId: e.messageId,
            sourceUpdateId: e.updateId,
            prompt,
            promptHash: hash(prompt),
            runtimeScope: runtime?.scope ?? null,
            state: runtime ? "queued" : "blocked",
            errorCode: runtime ? null : "runtime_not_configured",
            finishedAt: runtime ? null : now(),
            createdAt: now(),
            updatedAt: now(),
            contentExpiresAt: new Date(
              now().getTime() + retentionDays * 24 * HOUR,
            ),
          })
          .returning();
        await receipt(tx, b, e, "task_created", t!.id);
        await tx.insert(agentTaskEvents).values({
          workspaceId,
          taskId: t!.id,
          eventKey: "v1",
          kind: "created",
          state: t!.state,
          errorCode: t!.errorCode,
          createdAt: now(),
        });
        await recordAudit(tx, {
          workspaceId,
          actorId: b.actorId,
          action: "task.created",
          targetType: "agent_task",
          targetId: t!.id,
          reason: "telegram_dm",
        });
        await notice(tx, b, `update:${e.updateId}`, summary(t!), t!.id);
      });
    },
    async tick({ limit }: { limit: number }): Promise<Record<string, number>> {
      if (!Number.isInteger(limit) || limit < 1 || limit > 50)
        throw new ValidationError("Giới hạn batch phải từ 1 đến 50");
      if (!UUID.test(workspaceId)) return { disabled: 1 };
      const stats = {
        submitted: 0,
        polled: 0,
        stopped: 0,
        sent: 0,
        purged: 0,
        disabled: 0,
      };
      await locked(async (tx) => {
        await tx
          .update(agentBindings)
          .set({ state: "expired", nonceHash: null })
          .where(
            and(
              eq(agentBindings.workspaceId, workspaceId),
              inArray(agentBindings.state, ["pending", "observed"]),
              lte(agentBindings.expiresAt, now()),
            ),
          );
        const expired = await tx
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              isNull(agentTasks.purgedAt),
              lte(agentTasks.contentExpiresAt, now()),
            ),
          );
        for (const t of expired) {
          if (t.state === "queued")
            await change(
              tx,
              t,
              {
                state: "blocked",
                errorCode: "content_expired",
                finishedAt: now(),
              },
              "blocked",
            );
          await tx
            .update(agentTasks)
            .set({ prompt: null, output: null, purgedAt: now() })
            .where(eq(agentTasks.id, t.id));
          stats.purged++;
        }
        const stale = await tx
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              eq(agentTasks.state, "submitting"),
              lte(
                agentTasks.claimedAt,
                new Date(now().getTime() - STALE_TASK_CLAIM_MS),
              ),
            ),
          );
        for (const t of stale)
          await change(
            tx,
            t,
            { state: "admission_unknown", errorCode: "admission_interrupted" },
            "admission_unknown",
          );
        await tx
          .update(agentDeliveries)
          .set({
            state: "send_unknown",
            errorCode: "delivery_interrupted",
            finishedAt: now(),
          })
          .where(
            and(
              eq(agentDeliveries.workspaceId, workspaceId),
              eq(agentDeliveries.state, "sending"),
              lte(
                agentDeliveries.startedAt,
                new Date(now().getTime() - STALE_TASK_CLAIM_MS),
              ),
            ),
          );
      });
      if (!enabled() || !runtime) return { ...stats, disabled: 1 };
      await locked(async (tx) => {
        const mismatched = await tx
          .select()
          .from(agentTasks)
          .where(
            and(
              eq(agentTasks.workspaceId, workspaceId),
              inArray(agentTasks.state, ACTIVE),
              isNotNull(agentTasks.runtimeRunId),
              ne(agentTasks.runtimeScope, runtime.scope),
            ),
          );
        for (const row of mismatched)
          if (row.errorCode !== "runtime_scope_changed")
            await change(
              tx,
              row,
              { state: "runtime_unknown", errorCode: "runtime_scope_changed" },
              "runtime_unknown",
            );
      });
      const tasks = await db
        .select()
        .from(agentTasks)
        .where(
          and(
            eq(agentTasks.workspaceId, workspaceId),
            inArray(agentTasks.state, ACTIVE),
            or(
              eq(agentTasks.state, "queued"),
              and(
                isNotNull(agentTasks.runtimeRunId),
                eq(agentTasks.runtimeScope, runtime.scope),
              ),
            ),
          ),
        )
        .orderBy(
          sql`${agentTasks.lastPolledAt} asc nulls first`,
          asc(agentTasks.createdAt),
        )
        .limit(limit);
      for (const t of tasks) {
        if (!enabled()) break;
        if (t.state === "queued") stats.submitted += Number(await submit(t));
        else if (t.runtimeRunId) {
          const r = await poll(t);
          stats.polled += r.polled;
          stats.stopped += r.stopped;
        }
      }
      stats.sent = await sendNotices(limit);
      return stats;
    },
  };
  // Drizzle errors include SQL and bound prompt/output parameters. No raw error/cause crosses this boundary.
  function safe<Args extends unknown[], Result>(
    fn: (...args: Args) => Promise<Result>,
  ) {
    return async (...args: Args): Promise<Result> => {
      try {
        return await fn(...args);
      } catch (error) {
        if (
          error instanceof ForbiddenError ||
          error instanceof NotFoundError ||
          error instanceof ConflictError ||
          error instanceof ValidationError
        )
          throw error;
        if (error instanceof AgentTransportError)
          throw new AgentTransportError(
            safeCode(error, "task_transport_error"),
            error.outcome,
          );
        throw new Error("task_storage_error");
      }
    };
  }
  return {
    startPairing: safe(api.startPairing),
    listBindings: safe(api.listBindings),
    confirmBinding: safe(api.confirmBinding),
    revokeBinding: safe(api.revokeBinding),
    listTasks: safe(api.listTasks),
    getTask: safe(api.getTask),
    cancelTask: safe(api.cancelTask),
    ingest: safe(api.ingest),
    tick: safe(api.tick),
  };
}

export type TaskService = ReturnType<typeof createTaskService>;
