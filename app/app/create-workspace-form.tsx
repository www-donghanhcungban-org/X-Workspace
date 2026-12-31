"use client";

import { useActionState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { shownFormErrors } from "@/app/_components/form-schema";
import { useKeepFormOnLost } from "@/app/_components/use-online-form";
import { useRequestId } from "@/app/_components/use-request-id";
import { useValidatedForm } from "@/app/_components/use-validated-form";

import { createWorkspaceAction, type FormState } from "./actions";
import {
  WORKSPACE_FORM_KEYS,
  WORKSPACE_NAME_MAX,
  workspaceFormSchema,
} from "./workspace-schema";

const initial: FormState = { error: null };

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState(
    useKeepFormOnLost<FormState>(createWorkspaceAction, (_prev, error) => ({
      error,
    })),
    initial,
  );
  // Cùng schema với server action: sai thì báo ngay theo từng ô, không gọi action và không đặt lại form.
  const { onSubmit, clientErrors, values } = useValidatedForm(
    workspaceFormSchema,
    WORKSPACE_FORM_KEYS,
  );
  // Lỗi không thuộc ô nào (lỗi cấp form, hoặc dịch vụ từ chối vì quá giới hạn workspace) hiện ở dòng chung.
  // Lỗi client mới hơn lỗi server; trong lúc server xử lý không hiện lỗi server cũ.
  const { fieldErrors: fe, general: generalError } = shownFormErrors({
    client: clientErrors,
    server: state,
    pending,
    displayKeys: WORKSPACE_FORM_KEYS,
  });
  const request = useRequestId();
  return (
    <form
      action={action}
      onSubmit={(e) => {
        onSubmit(e);
        if (!e.defaultPrevented) request.stamp(e.currentTarget);
      }}
      onInput={request.touch}
      onChange={request.touch}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="requestId" />
      <label className="block">
        Tên workspace (ví dụ: tên cửa hàng hoặc thương hiệu)
        <input
          id="workspace-name"
          name="name"
          // Giữ tên đã gõ khi server từ chối (React đặt lại form khi action xong, kể cả khi trả lỗi).
          defaultValue={values?.name}
          required
          maxLength={WORKSPACE_NAME_MAX}
          className="mt-1 w-full rounded border border-border bg-background px-3 py-2"
          {...fieldErrorProps(
            "workspace-name",
            fe.name,
            generalError ? "workspace-error" : undefined,
          )}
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
