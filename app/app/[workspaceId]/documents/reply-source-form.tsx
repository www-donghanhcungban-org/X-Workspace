"use client";

import { useActionState } from "react";

import type { FormActionState } from "@/app/_components/action-state";

import { setReplySourceAction } from "./reply-source-actions";

type Kind = "policy" | "reference";
type Target = { type: "evidence" | "decision"; id: string };

const initial: FormActionState = { message: null, error: false, runs: 0 };

const SHARED_AS: Record<Kind, string> = {
  policy: "Đang dùng để trả lời khách: chính sách cửa hàng.",
  reference: "Đang dùng để trả lời khách: thông tin tham khảo.",
};

function SetButton({
  workspaceId,
  target,
  kind,
  label,
  name,
}: {
  workspaceId: string;
  target: Target;
  kind: Kind | null;
  label: string;
  /** Tên nguồn, để trình đọc màn hình phân biệt các nút giống nhau trong danh sách. */
  name: string;
}) {
  const [state, action, pending] = useActionState(
    setReplySourceAction.bind(null, workspaceId, target, kind),
    initial,
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <button
        type="submit"
        disabled={pending}
        aria-label={`${label}: ${name}`}
        className="rounded border border-border px-2 py-1 disabled:opacity-60"
      >
        {label}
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

/** Trạng thái chia sẻ của một nguồn và nút đổi. Mặc định là nội bộ. */
export function ReplySourceControl({
  workspaceId,
  target,
  name,
  sharedAs,
  outdated = false,
}: {
  workspaceId: string;
  target: Target;
  name: string;
  sharedAs: Kind | null;
  outdated?: boolean;
}) {
  const common = { workspaceId, target, name };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
      {sharedAs === null ? (
        <>
          <span className="text-muted-foreground">
            Nội bộ: không dùng để trả lời khách.
          </span>
          <SetButton {...common} kind="policy" label="Dùng làm chính sách" />
          <SetButton
            {...common}
            kind="reference"
            label="Dùng làm thông tin tham khảo"
          />
        </>
      ) : (
        <>
          <span>
            {outdated
              ? "Đã có bản mới hơn nên bản này không còn được dùng để trả lời khách."
              : SHARED_AS[sharedAs]}
          </span>
          <SetButton {...common} kind={null} label="Đưa về nội bộ" />
        </>
      )}
    </div>
  );
}
