"use client";

import { useActionState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  outcomeOfRuns,
  useActionForm,
} from "@/app/_components/use-action-form";

import { deleteAccountAction, type DeleteAccountState } from "./actions";
import {
  CHECKED,
  DELETE_ACCOUNT_KEYS,
  deleteAccountFormSchema,
} from "./delete-account-schema";

const initial: DeleteAccountState = { message: null, error: false, runs: 0 };
const field = "mt-1 w-72 rounded border border-border bg-background px-3 py-2";

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState(deleteAccountAction, initial);
  const f = useActionForm(
    deleteAccountFormSchema,
    DELETE_ACCOUNT_KEYS,
    outcomeOfRuns(state),
    pending,
  );
  const describedBy = f.general ? f.statusId : undefined;
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="flex max-w-xl flex-col gap-3"
    >
      <div>
        <label className="block">
          Nhập lại mật khẩu để xác nhận
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={field}
            {...fieldErrorProps(f.idOf("password"), f.fe.password, describedBy)}
          />
        </label>
        <FieldError id={f.idOf("password")} message={f.fe.password} />
      </div>
      <div>
        <label className="flex items-start gap-2">
          <input
            name="confirm"
            type="checkbox"
            className="mt-1"
            // Giữ ô tích sau lỗi server (React đặt lại form khi action xong); mật khẩu thì người dùng nhập lại.
            defaultChecked={f.kept?.confirm === CHECKED}
            {...fieldErrorProps(f.idOf("confirm"), f.fe.confirm, describedBy)}
          />
          <span>
            Tôi hiểu việc xoá không hoàn tác được: workspace chỉ có mình tôi bị
            xoá cùng toàn bộ dữ liệu trong đó.
          </span>
        </label>
        <FieldError id={f.idOf("confirm")} message={f.fe.confirm} />
      </div>
      <p
        id={f.statusId}
        role="status"
        aria-live="polite"
        className={f.general ? "min-h-6 text-danger" : "min-h-6"}
      >
        {f.general}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded border border-danger px-4 py-2 font-medium text-danger disabled:opacity-60"
      >
        {pending ? "Đang xoá…" : "Xoá tài khoản"}
      </button>
    </form>
  );
}
