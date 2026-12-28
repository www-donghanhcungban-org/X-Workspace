"use client";

import { useActionState } from "react";

import type { BoundFormAction } from "@/app/_components/action-state";
import type { SyncState } from "./actions";

const initial: SyncState = { message: null, error: false, runs: 0 };

export function SyncButton({
  submitAction,

  name,
}: {
  submitAction: BoundFormAction<SyncState>;

  name: string;
}) {
  const [state, action, pending] = useActionState(submitAction, initial);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={pending}
        aria-label={`Đồng bộ ${name}`}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        {pending ? "Đang đồng bộ…" : "Đồng bộ"}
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
