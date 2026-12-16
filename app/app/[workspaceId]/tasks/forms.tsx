"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { useActionForm } from "@/app/_components/use-action-form";

import {
  cancelTaskAction,
  confirmBindingAction,
  revokeBindingAction,
  startPairingAction,
  type TaskActionState,
} from "./actions";
import {
  CONSENT_KEYS,
  CONSENT_VALUE,
  bindingConsentSchema,
} from "./consent-schema";

const initial: TaskActionState = { error: null };
const button =
  "self-start rounded bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60";

function Status({ state, id }: { state: TaskActionState; id?: string }) {
  return (
    <p
      id={id}
      role="status"
      aria-live="polite"
      className={state.error ? "text-danger" : "text-muted-foreground"}
    >
      {state.error ?? (state.ok ? "Đã ghi nhận." : "")}
    </p>
  );
}

export function PairingForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(
    startPairingAction.bind(null, workspaceId),
    initial,
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <button className={button} disabled={pending}>
        {pending ? "Đang tạo…" : "Tạo mã liên kết Telegram"}
      </button>
      {state.token && (
        <div className="rounded border border-border p-4">
          <p>Nhắn lệnh này trong hội thoại riêng với bot của workspace:</p>
          <code className="mt-2 block break-all rounded bg-muted p-3">
            /start {state.token}
          </code>
          <p className="mt-2 text-sm text-muted-foreground">
            Mã dùng một lần, có hiệu lực 10 phút. Sau khi nhắn, bấm Cập nhật để
            kiểm tra danh tính rồi xác nhận liên kết.
          </p>
        </div>
      )}
      <Status state={state} />
    </form>
  );
}

export function ConfirmBindingForm({
  workspaceId,
  bindingId,
  consentText,
}: {
  workspaceId: string;
  bindingId: string;
  consentText: string;
}) {
  const [state, action, pending] = useActionState(
    confirmBindingAction.bind(null, workspaceId, bindingId),
    initial,
  );
  const f = useActionForm(
    bindingConsentSchema,
    CONSENT_KEYS,
    {
      status: state.ok ? "ok" : state.error ? "error" : "idle",
      error: state.error,
      fieldErrors: state.fieldErrors,
    },
    pending,
  );
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="mt-3 flex flex-col gap-3"
    >
      <div>
        {/* Không giữ ô tích sau lỗi server: đồng ý là hành động chủ động, mỗi lần gửi phải tích lại. */}
        <label className="flex items-start gap-3 rounded border border-border p-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            value={CONSENT_VALUE}
            required
            className="mt-1"
            {...fieldErrorProps(
              f.idOf("consent"),
              f.fe.consent,
              f.general ? f.statusId : undefined,
            )}
          />
          <span>{consentText}</span>
        </label>
        <FieldError id={f.idOf("consent")} message={f.fe.consent} />
      </div>
      <button className={button} disabled={pending}>
        {pending ? "Đang xác nhận…" : "Xác nhận và cho phép giao việc"}
      </button>
      <p
        id={f.statusId}
        role="status"
        aria-live="polite"
        className={f.general ? "text-danger" : "text-muted-foreground"}
      >
        {f.general ?? (f.settled && state.ok ? "Đã ghi nhận." : "")}
      </p>
    </form>
  );
}

export function RevokeBindingForm({
  workspaceId,
  bindingId,
}: {
  workspaceId: string;
  bindingId: string;
}) {
  const [state, action, pending] = useActionState(
    revokeBindingAction.bind(null, workspaceId, bindingId),
    initial,
  );
  return (
    <form action={action} className="mt-3 flex flex-col gap-2">
      <button
        className="self-start rounded border border-border px-4 py-2 disabled:opacity-60"
        disabled={pending}
      >
        {pending ? "Đang thu hồi…" : "Thu hồi liên kết"}
      </button>
      <Status state={state} />
    </form>
  );
}

export function CancelTaskForm({
  workspaceId,
  taskId,
}: {
  workspaceId: string;
  taskId: string;
}) {
  const [state, action, pending] = useActionState(
    cancelTaskAction.bind(null, workspaceId, taskId),
    initial,
  );
  return (
    <form action={action} className="flex flex-col gap-2">
      <button
        className="self-start rounded border border-border px-4 py-2 disabled:opacity-60"
        disabled={pending}
      >
        {pending ? "Đang ghi nhận…" : "Yêu cầu dừng công việc"}
      </button>
      <p className="text-sm text-muted-foreground">
        Việc đang chạy cần Hermes xác nhận dừng. Yêu cầu dừng không hoàn tác tác
        động đã xảy ra.
      </p>
      <Status state={state} />
    </form>
  );
}

export function RefreshTasksButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="self-start rounded border border-border px-4 py-2 disabled:opacity-60"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
    >
      {pending ? "Đang cập nhật…" : "Cập nhật"}
    </button>
  );
}
