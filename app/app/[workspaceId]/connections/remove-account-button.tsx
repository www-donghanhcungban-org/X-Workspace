"use client";

import { useActionState } from "react";

import { ConfirmSubmitButton } from "@/app/_components/confirm-submit-button";

import { removeAccountAction } from "./actions";

interface State {
  error: string | null;
}
const initial: State = { error: null };

export function RemoveAccountButton({
  workspaceId,
  accountId,
  displayName,
}: {
  workspaceId: string;
  accountId: string;
  displayName: string;
}) {
  const [state, action, pending] = useActionState(async () => {
    try {
      await removeAccountAction(workspaceId, accountId);
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Có lỗi xảy ra." };
    }
  }, initial);
  return (
    <form action={action}>
      <ConfirmSubmitButton
        objectLabel={`tài khoản ${displayName}`}
        consequence="Hộp thư, hội thoại, tin nhắn và bài đăng đã lên lịch của tài khoản này sẽ mất; cần thêm lại từ đầu nếu muốn dùng lại."
        confirmLabel="Xoá"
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
