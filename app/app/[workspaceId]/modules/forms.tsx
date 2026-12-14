"use client";

import { useActionState } from "react";

import { setModuleAction, type ModuleFormState } from "./actions";

const initial: ModuleFormState = { message: null, error: false, runs: 0 };

export function ModuleToggle({
  workspaceId,
  moduleId,
  enabled,
}: {
  workspaceId: string;
  moduleId: string;
  /** Trạng thái hiện tại; nút đổi sang trạng thái ngược lại. */
  enabled: boolean;
}) {
  const [state, action, pending] = useActionState(
    setModuleAction.bind(null, workspaceId, moduleId, !enabled),
    initial,
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        {enabled ? "Tắt" : "Bật"}
      </button>
      <span
        role="status"
        aria-live="polite"
        className={state.error ? "text-danger" : "text-muted-foreground"}
      >
        {state.message}
      </span>
    </form>
  );
}
