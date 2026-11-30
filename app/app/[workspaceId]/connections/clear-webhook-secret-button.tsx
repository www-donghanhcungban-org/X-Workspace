"use client";

import { useActionState } from "react";

import { ConfirmSubmitButton } from "@/app/_components/confirm-submit-button";

import { clearWebhookSecretAction } from "./actions";

interface State {
  error: string | null;
}
const initial: State = { error: null };

export function ClearWebhookSecretButton({
  workspaceId,
  connectionId,
  label,
}: {
  workspaceId: string;
  connectionId: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(async () => {
    try {
      await clearWebhookSecretAction(workspaceId, connectionId);
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Có lỗi xảy ra." };
    }
  }, initial);
  return (
    <form action={action}>
      <ConfirmSubmitButton
        objectLabel={`webhook của ${label}`}
        consequence="Tin mới sẽ không còn đồng bộ qua webhook; phải dán lại secret mới từ nhà cung cấp để bật lại."
        confirmLabel="Tắt"
        pending={pending}
        triggerClassName="text-sm text-danger underline"
      />
      {state.error !== null && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
