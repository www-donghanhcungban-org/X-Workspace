"use client";

import { useActionState } from "react";

import { ConfirmSubmitButton } from "@/app/_components/confirm-submit-button";

import { removeConnectionAction } from "./actions";

interface State {
  error: string | null;
}
const initial: State = { error: null };

export function RemoveConnectionButton({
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
      await removeConnectionAction(workspaceId, connectionId);
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Có lỗi xảy ra." };
    }
  }, initial);
  return (
    <form action={action}>
      <ConfirmSubmitButton
        objectLabel={label}
        consequence="Mọi tài khoản và dữ liệu đồng bộ qua kết nối này sẽ mất; cần thêm lại từ đầu nếu muốn dùng lại."
        confirmLabel="Xoá kết nối"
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
