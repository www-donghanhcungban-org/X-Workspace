"use client";

import { useActionState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { useValidatedAction } from "@/app/_components/use-validated-action";

import { createWorkspaceAction, type FormState } from "./actions";
import { WORKSPACE_NAME_MAX, workspaceFormSchema } from "./workspace-schema";

const initial: FormState = { error: null };

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState(
    createWorkspaceAction,
    initial,
  );
  // Cùng schema với server action: sai thì báo ngay theo từng ô, không gọi action.
  const { submit, clientErrors } = useValidatedAction(
    workspaceFormSchema,
    action,
  );
  const fe = clientErrors ?? state.fieldErrors ?? {};
  // Lỗi không thuộc ô nào (vd quá giới hạn workspace) hiện ở dòng chung và vẫn gắn vào ô nhập.
  const generalError = Object.keys(fe).length > 0 ? null : state.error;
  return (
    <form action={submit} className="flex flex-col gap-3">
      <label className="block">
        Tên workspace (ví dụ: tên cửa hàng hoặc thương hiệu)
        <input
          id="workspace-name"
          name="name"
          required
          maxLength={WORKSPACE_NAME_MAX}
          className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
          {...(fe.name !== undefined
            ? fieldErrorProps("workspace-name", fe.name)
            : generalError
              ? { "aria-invalid": true, "aria-describedby": "workspace-error" }
              : {})}
        />
      </label>
      <FieldError id="workspace-name" message={fe.name} />
      <p
        id="workspace-error"
        role="alert"
        aria-live="polite"
        className="min-h-6 text-danger"
      >
        {generalError}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Đang tạo…" : "Tạo workspace"}
      </button>
    </form>
  );
}
