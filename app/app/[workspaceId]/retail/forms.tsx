"use client";
import {
  useKeepFormOnLost,
  useHydrated,
} from "@/app/_components/use-online-form";
import { useRequestId } from "@/app/_components/use-request-id";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useActionState, useRef } from "react";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { useActionForm } from "@/app/_components/use-action-form";
import { STORE_FIELDS, storeSchema } from "@/src/retail/store-schema";
import type { BoundFormAction } from "@/app/_components/action-state";
import type { StoreResult } from "./actions";

const initial: StoreResult = { status: "idle", error: null };
export function CreateStoreForm({
  submitAction,
  workspaceId,
}: {
  submitAction: BoundFormAction<StoreResult>;
  workspaceId: string;
}) {
  const router = useRouter();
  const request = useRequestId();
  const sending = useRef(false);
  const hydrated = useHydrated();
  const safeAction = useKeepFormOnLost<StoreResult>(
    submitAction,
    (_, error) => ({ status: "error", error }),
  );
  const [state, action, pending] = useActionState(
    async (prev: StoreResult, data: FormData) => {
      try {
        const result = await safeAction(prev, data);
        if (result.status === "ok") {
          request.reset();
          router.refresh();
        }
        return result;
      } finally {
        sending.current = false;
      }
    },
    initial,
  );
  const f = useActionForm(storeSchema, STORE_FIELDS, state, pending);
  return (
    <form
      action={action}
      onInput={request.touch}
      onChange={request.touch}
      onSubmit={(e) => {
        if (sending.current || !hydrated) {
          e.preventDefault();
          return;
        }
        f.onSubmit(e);
        if (!e.defaultPrevented) {
          request.stamp(e.currentTarget);
          sending.current = true;
        }
      }}
      className="flex flex-col gap-3 rounded border border-border p-4"
    >
      <input type="hidden" name="requestId" />
      <h2 className="font-semibold">Thêm cửa hàng</h2>
      <p className="text-sm text-muted-foreground">
        Dùng mã này trong cột store_code khi nhập CSV. Mã bắt đầu bằng chữ hoặc
        số, chỉ gồm chữ thường không dấu, số và dấu gạch ngang.
      </p>
      <div className="flex flex-wrap items-start gap-3">
        {STORE_FIELDS.map((key) => (
          <div
            key={key}
            className="flex min-w-0 flex-1 basis-48 flex-col gap-1"
          >
            <label htmlFor={f.idOf(key)}>
              {key === "code" ? "Mã cửa hàng" : "Tên cửa hàng"}
            </label>
            <input
              required
              readOnly={pending}
              id={f.idOf(key)}
              name={key}
              defaultValue={f.kept?.[key]}
              maxLength={key === "code" ? 64 : 120}
              placeholder={key === "code" ? "hn-01" : "Hà Nội 1"}
              className="w-full rounded border border-border p-2"
              {...fieldErrorProps(
                f.idOf(key),
                f.fe[key],
                f.general ? f.statusId : undefined,
              )}
            />
            <FieldError id={f.idOf(key)} message={f.fe[key]} />
          </div>
        ))}
      </div>
      <button
        type="submit"
        disabled={!hydrated || pending}
        className="self-start rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Đang tạo…" : "Tạo cửa hàng"}
      </button>
      <div
        id={f.statusId}
        role="status"
        aria-live="polite"
        className={f.general ? "text-danger" : "text-sm wrap-anywhere"}
      >
        {f.general ??
          (f.settled && state.status === "ok" ? (
            <>
              {state.message}{" "}
              <Link
                className="text-primary underline"
                href={`/app/${workspaceId}/retail/${state.storeId}`}
              >
                Phân quyền
              </Link>
            </>
          ) : null)}
      </div>
    </form>
  );
}
export function GrantButton({
  submitAction,

  granted,
  name,
}: {
  submitAction: BoundFormAction<StoreResult>;

  granted: boolean;
  name: string;
}) {
  const [result, action, pending] = useActionState(submitAction, initial);
  const label = granted ? "Thu hồi quyền trực tiếp" : "Cấp quyền trực tiếp";
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <button
        type="submit"
        disabled={pending}
        aria-label={`${label} cho ${name}`}
        className="rounded border border-border px-3 py-2 disabled:opacity-60"
      >
        {pending ? "Đang lưu…" : label}
      </button>
      <span
        role="status"
        className={result.error ? "text-danger" : "text-muted-foreground"}
      >
        {!pending && (result.error ?? result.message)}
      </span>
    </form>
  );
}
