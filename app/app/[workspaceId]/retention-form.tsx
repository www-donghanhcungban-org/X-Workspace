"use client";

import { useActionState } from "react";

import type { BoundFormAction } from "@/app/_components/action-state";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { shownFormErrors } from "@/app/_components/form-schema";
import { useValidatedForm } from "@/app/_components/use-validated-form";
import { MAX_RETENTION_DAYS } from "@/src/db/limits";

import type { RetentionFormState } from "./actions";
import { RETENTION_FORM_KEYS, retentionFormSchema } from "./retention-schema";

const initial: RetentionFormState = { error: null, saved: false };
const field = "mt-1 w-40 rounded border border-border bg-background px-3 py-2";

export function RetentionForm({
  saveAction,
  days,
  forever,
}: {
  saveAction: BoundFormAction<RetentionFormState>;
  days: number | null;
  forever: boolean;
}) {
  const [state, action, pending] = useActionState(saveAction, initial);
  // Cùng schema với server action: sai thì báo ngay theo từng ô, không gọi action và không đặt lại form.
  const { onSubmit, clientErrors, values } = useValidatedForm(
    retentionFormSchema,
    RETENTION_FORM_KEYS,
  );
  // Lỗi không thuộc ô nào (vd không phải chủ workspace) hiện ở dòng chung và mô tả cả hai ô, không đánh dấu sai.
  // `state.error` chỉ là lỗi chung khi không có lỗi theo ô (khi có, nó là tóm tắt).
  const { fieldErrors: fe, general } = shownFormErrors({
    client: clientErrors,
    server: state,
    pending,
    displayKeys: RETENTION_FORM_KEYS,
  });
  const saved = clientErrors === undefined && !pending && state.saved;
  // Server từ chối thì giữ những gì đã gõ (React đặt lại form khi action xong); lưu được thì quay về giá trị đã lưu.
  const kept = state.saved ? undefined : values;
  return (
    <form
      action={action}
      onSubmit={onSubmit}
      className="flex max-w-xl flex-col gap-3"
    >
      <label className="block">
        Số ngày lưu tin (1–{MAX_RETENTION_DAYS}; bỏ trống = 365)
        <input
          id="retention-days"
          name="days"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_RETENTION_DAYS}
          step={1}
          defaultValue={kept?.days ?? days ?? ""}
          className={field}
          {...fieldErrorProps(
            "retention-days",
            fe.days,
            general ? "retention-status" : undefined,
          )}
        />
      </label>
      <FieldError id="retention-days" message={fe.days} />
      <label className="flex items-start gap-2">
        <input
          id="retention-forever"
          name="forever"
          type="checkbox"
          defaultChecked={kept ? kept.forever === "on" : forever}
          className="mt-1"
          {...fieldErrorProps(
            "retention-forever",
            fe.forever,
            general ? "retention-status" : undefined,
          )}
        />
        <span>
          Giữ vô thời hạn. Chỉ bật khi có căn cứ pháp lý và đã thông báo cho
          người nhắn tin (Luật Bảo vệ dữ liệu cá nhân).
        </span>
      </label>
      <FieldError id="retention-forever" message={fe.forever} />
      <p
        id="retention-status"
        role="alert"
        aria-live="polite"
        className={general ? "min-h-6 text-danger" : "min-h-6"}
      >
        {general ?? (saved ? "Đã lưu." : null)}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Đang lưu…" : "Lưu thời hạn"}
      </button>
    </form>
  );
}
