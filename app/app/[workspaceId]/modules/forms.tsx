"use client";

import { useOnlineForm } from "@/app/_components/use-online-form";

import { setModuleAction } from "./actions";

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
  const { state, action, disabled } = useOnlineForm(
    setModuleAction.bind(null, workspaceId, moduleId, !enabled),
    "Mất kết nối nên chưa rõ trạng thái module. Tải lại trang để kiểm tra.",
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button
        type="submit"
        disabled={disabled}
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
