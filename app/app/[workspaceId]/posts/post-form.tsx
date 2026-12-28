"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useActionState, useRef, useState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { useHydrated } from "@/app/_components/use-online-form";
import { formString } from "@/app/_components/form-schema";

import { createPostAction, type PostFormState } from "./actions";
import {
  fieldErrorsOf,
  postFormSchema,
  type PostFormFieldErrors,
} from "./schema";

type PostState = PostFormState & { recovery?: "retry" | "check" };

const initial: PostState = { error: null, created: 0 };
const field =
  "mt-1 w-full rounded border border-border bg-background px-3 py-2";

type Account = { id: string; name: string; platform: string };

/** `datetime-local` không có múi giờ: đổi sang ISO UTC theo múi giờ của trình duyệt trước khi gửi. */
function toIso(local: string): string {
  if (local === "") return "";
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? local : d.toISOString();
}

export function PostForm({
  workspaceId,
  accounts,
}: {
  workspaceId: string;
  accounts: Account[];
}) {
  const [state, action, pending] = useActionState(
    async (prev: PostState, data: FormData): Promise<PostState> => {
      try {
        const result = await createPostAction(
          workspaceId,
          { created: prev.created, error: null },
          data,
        );
        if (prev.recovery && result.error) {
          // Ví dụ giờ hẹn đã qua. Lỗi của lần thử lại không nói được lần đầu có thành công hay không.
          return {
            created: prev.created,
            recovery: "check",
            error:
              "Không thể xác nhận lần gửi trước. Chép lại nội dung rồi tải lại trang để kiểm tra danh sách bài đăng.",
          };
        }
        return result;
      } catch (error) {
        if (error instanceof Error && "digest" in error) throw error;
        if (unstable_isUnrecognizedActionError(error))
          return {
            created: prev.created,
            recovery: "check",
            error:
              "Ứng dụng đã cập nhật. Chép lại nội dung rồi tải lại trang để kiểm tra danh sách bài đăng.",
          };
        return {
          created: prev.created,
          recovery: "retry",
          error:
            "Mất kết nối, chưa rõ bài đã được xếp lịch hay chưa. Thử lại để gửi đúng yêu cầu cũ hoặc chép nội dung rồi tải lại trang để kiểm tra.",
        };
      }
    },
    initial,
  );
  // `key` đổi sau mỗi bài thành công: form dựng lại (xoá nội dung) và có khoá idempotency mới.
  return (
    <PostFields
      key={state.created}
      state={state}
      action={action}
      pending={pending}
      accounts={accounts}
    />
  );
}

export function PostFields({
  state,
  action,
  pending,
  accounts,
}: {
  state: PostState;
  action: (fd: FormData) => void;
  pending: boolean;
  accounts: Account[];
}) {
  const hydrated = useHydrated();
  // Không đổi nội dung hoặc giờ hẹn của một yêu cầu có thể đã được lưu.
  const locked = !hydrated || pending || !!state.recovery;
  // Khoá được tạo lúc gửi lần đầu rồi giữ nguyên: bấm gửi lại do mạng chậm không đăng đôi bài.
  const keyRef = useRef<string | null>(null);
  const sentTime = useRef("");
  const [clientErrors, setClientErrors] = useState<PostFormFieldErrors | null>(
    null,
  );
  const fe = clientErrors ?? (pending ? {} : (state.fieldErrors ?? {}));
  // AUD-CODE-009: input uncontrolled bị React tự xoá trắng sau MỌI lần chạy action (kể cả khi action trả
  // lỗi validate) — người dùng mất nội dung đã gõ. Chuyển sang controlled: React chỉ xoá giá trị của input
  // uncontrolled (defaultValue), không đụng input có `value`+`onChange` do component tự quản lý, nên state
  // vẫn giữ nguyên qua lần submit lỗi; chỉ xoá khi đăng thành công (key={state.created} ở PostForm dựng lại
  // component từ đầu).
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [text, setText] = useState("");
  const [scheduledAtLocal, setScheduledAtLocal] = useState("");
  return (
    <form
      noValidate
      onSubmit={(event) => {
        if (event.target !== event.currentTarget) return;
        const dateInput =
          event.currentTarget.elements.namedItem("scheduledAtLocal");
        const incompleteDate =
          dateInput instanceof HTMLInputElement && dateInput.validity.badInput;
        const fields = new FormData(event.currentTarget);
        const scheduledAt = state.recovery
          ? sentTime.current
          : toIso(formString(fields, "scheduledAtLocal"));
        const parsed = postFormSchema.safeParse({
          accountId: formString(fields, "accountId"),
          text: formString(fields, "text"),
          scheduledAt: scheduledAt === "" ? undefined : scheduledAt,
        });
        if (!parsed.success || incompleteDate) {
          event.preventDefault();
          const errors = parsed.success ? {} : fieldErrorsOf(parsed.error);
          if (incompleteDate) errors.scheduledAt = "Nhập đầy đủ ngày và giờ.";
          setClientErrors(errors);
          return;
        }
        setClientErrors(null);
      }}
      action={(fd) => {
        keyRef.current ??= crypto.randomUUID();
        fd.set("idempotencyKey", keyRef.current);
        // Giữ nguyên UTC nếu múi giờ trình duyệt đổi trong khi chờ.
        if (!state.recovery)
          sentTime.current = toIso(String(fd.get("scheduledAtLocal") ?? ""));
        fd.set("scheduledAt", sentTime.current);
        fd.delete("scheduledAtLocal");
        action(fd);
      }}
      className="flex max-w-xl flex-col gap-3"
    >
      {/* Select bị khóa không có trong FormData. Giữ đích cũ khi thử lại. */}
      {state.recovery && (
        <input type="hidden" name="accountId" value={accountId} />
      )}
      <label className="block" htmlFor="accountId">
        Tài khoản
        <select
          disabled={locked}
          id="accountId"
          name="accountId"
          required
          className={field}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          {...fieldErrorProps("accountId", fe.accountId)}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.platform})
            </option>
          ))}
        </select>
      </label>
      <FieldError id="accountId" message={fe.accountId} />
      <label className="block" htmlFor="text">
        Nội dung
        <textarea
          readOnly={locked}
          id="text"
          name="text"
          required
          rows={5}
          className={field}
          value={text}
          onChange={(e) => setText(e.target.value)}
          {...fieldErrorProps("text", fe.text)}
        />
      </label>
      <FieldError id="text" message={fe.text} />
      <label className="block" htmlFor="scheduledAtLocal">
        Hẹn giờ (bỏ trống để đăng ngay)
        <input
          id="scheduledAtLocal"
          name="scheduledAtLocal"
          readOnly={locked}
          type="datetime-local"
          className={field}
          value={scheduledAtLocal}
          onChange={(e) => setScheduledAtLocal(e.target.value)}
          {...fieldErrorProps("scheduledAt", fe.scheduledAt)}
        />
        <span className="mt-1 block text-sm text-muted-foreground">
          Theo múi giờ của trình duyệt bạn.
        </span>
      </label>
      <FieldError id="scheduledAt" message={fe.scheduledAt} />
      {/* Tóm tắt chung chỉ có role="alert" khi KHÔNG kèm lỗi theo trường — tránh 2 vùng alert
          cùng báo một lúc (mỗi FieldError đã là một role="alert" riêng, FE-FORM-002). */}
      <p
        role={clientErrors || state.fieldErrors ? undefined : "alert"}
        aria-live="polite"
        className={
          state.error && !state.fieldErrors && !clientErrors
            ? "min-h-6 text-danger"
            : "min-h-6"
        }
      >
        {state.fieldErrors || clientErrors ? null : state.error}
      </p>
      <button
        type="submit"
        disabled={!hydrated || pending || state.recovery === "check"}
        className="self-start rounded bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60"
      >
        {pending
          ? "Đang lưu…"
          : state.recovery === "check"
            ? "Cần tải lại trang"
            : state.recovery === "retry"
              ? "Thử lại"
              : "Đăng / hẹn giờ"}
      </button>
    </form>
  );
}
