"use client";

import { useActionState, useId } from "react";
import type { ZodMiniType } from "zod/mini";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import { shownFormErrors } from "@/app/_components/form-schema";
import { useValidatedForm } from "@/app/_components/use-validated-form";

import {
  addAccountAction,
  addConnectionAction,
  setWebhookSecretAction,
  type ActionState,
} from "./actions";
import {
  ADD_ACCOUNT_FORM_KEYS,
  ADD_CONNECTION_FORM_KEYS,
  WEBHOOK_SECRET_FORM_KEYS,
  addAccountFormSchema,
  addConnectionFormSchema,
  webhookSecretFormSchema,
} from "./connection-schema";

const initial: ActionState = { error: null };
const field =
  "mt-1 w-full rounded border border-border bg-background px-3 py-2";
const submit =
  "self-start rounded bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-60";

/**
 * Trạng thái lỗi chung cho ba form: kiểm client bằng schema dùng chung với server action (FE-FORM-001), gộp với lỗi
 * server, và id duy nhất theo từng form (cùng một trang có thể có nhiều form cùng loại, vd mỗi kết nối một form thêm
 * tài khoản). Lỗi theo ô gắn vào đúng ô (`aria-invalid` + `aria-describedby`); lỗi chung chỉ MÔ TẢ các ô (giá trị
 * của chúng vẫn hợp lệ). "Đã lưu." chỉ hiện khi không còn lỗi client và không đang chờ server.
 */
function useConnectionForm(
  schema: ZodMiniType,
  keys: readonly string[],
  state: ActionState,
  pending: boolean,
) {
  const base = useId();
  const { onSubmit, clientErrors, values } = useValidatedForm(schema, keys);
  const { fieldErrors, general } = shownFormErrors({
    client: clientErrors,
    server: state,
    pending,
    displayKeys: keys,
  });
  return {
    onSubmit,
    fe: fieldErrors,
    general,
    saved: clientErrors === undefined && !pending && state.ok === true,
    // Giá trị đã gõ (trừ mật khẩu) làm `defaultValue`: React đặt lại form khi action xong kể cả khi server trả
    // lỗi, nên không giữ thì người dùng mất hết. Lưu thành công thì để form trống như thường.
    kept: state.ok === true ? undefined : values,
    statusId: `${base}status`,
    idOf: (key: string) => `${base}${key}`,
  };
}

function Status({
  id,
  general,
  saved,
}: {
  id: string;
  general: string | null;
  saved: boolean;
}) {
  return (
    <p
      id={id}
      role="alert"
      aria-live="polite"
      className={general ? "min-h-6 text-danger" : "min-h-6"}
    >
      {general ?? (saved ? "Đã lưu." : "")}
    </p>
  );
}

export function AddConnectionForm({
  workspaceId,
  providers,
}: {
  workspaceId: string;
  providers: { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(
    addConnectionAction.bind(null, workspaceId),
    initial,
  );
  const f = useConnectionForm(
    addConnectionFormSchema,
    ADD_CONNECTION_FORM_KEYS,
    state,
    pending,
  );
  const fallback = f.general ? f.statusId : undefined;
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="flex max-w-md flex-col gap-3"
    >
      <label className="block">
        Nguồn dữ liệu
        <select
          name="provider"
          // React bỏ qua đổi `defaultValue` của <select> đã gắn vào trang: `key` buộc gắn lại với giá trị đã chọn,
          // nếu không lần đặt lại form đưa nó về lựa chọn đầu tiên.
          key={f.kept?.provider ?? ""}
          defaultValue={f.kept?.provider}
          required
          className={field}
          {...fieldErrorProps(f.idOf("provider"), f.fe.provider, fallback)}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <FieldError id={f.idOf("provider")} message={f.fe.provider} />
      <label className="block">
        Nhãn (để phân biệt các kết nối)
        <input
          name="label"
          defaultValue={f.kept?.label}
          required
          maxLength={200}
          className={field}
          {...fieldErrorProps(f.idOf("label"), f.fe.label, fallback)}
        />
      </label>
      <FieldError id={f.idOf("label")} message={f.fe.label} />
      <label className="block">
        Khoá API
        <input
          name="credentials"
          type="password"
          required
          autoComplete="off"
          className={field}
          {...fieldErrorProps(
            f.idOf("credentials"),
            f.fe.credentials,
            fallback,
          )}
        />
        <span className="mt-1 block text-sm text-muted-foreground">
          Được mã hoá khi lưu và không hiển thị lại. Với chế độ demo nhập bất kỳ
          giá trị nào.
        </span>
      </label>
      <FieldError id={f.idOf("credentials")} message={f.fe.credentials} />
      <Status id={f.statusId} general={f.general} saved={f.saved} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Đang lưu…" : "Thêm kết nối"}
      </button>
    </form>
  );
}

export function WebhookSecretForm({
  workspaceId,
  connectionId,
}: {
  workspaceId: string;
  connectionId: string;
}) {
  const [state, action, pending] = useActionState(
    setWebhookSecretAction.bind(null, workspaceId, connectionId),
    initial,
  );
  const f = useConnectionForm(
    webhookSecretFormSchema,
    WEBHOOK_SECRET_FORM_KEYS,
    state,
    pending,
  );
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="flex max-w-md flex-col gap-3"
    >
      <label className="block">
        Secret webhook
        <input
          name="secret"
          type="password"
          required
          minLength={16}
          maxLength={256}
          autoComplete="off"
          className={field}
          {...fieldErrorProps(
            f.idOf("secret"),
            f.fe.secret,
            f.general ? f.statusId : undefined,
          )}
        />
        <span className="mt-1 block text-sm text-muted-foreground">
          Dán secret mà SocialAPI hiển thị một lần khi tạo endpoint. Được mã hoá
          khi lưu và không hiển thị lại.
        </span>
      </label>
      <FieldError id={f.idOf("secret")} message={f.fe.secret} />
      <Status id={f.statusId} general={f.general} saved={f.saved} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Đang lưu…" : "Lưu secret"}
      </button>
    </form>
  );
}

export function AddAccountForm({
  workspaceId,
  connectionId,
  platforms,
}: {
  workspaceId: string;
  connectionId: string;
  platforms: string[];
}) {
  const [state, action, pending] = useActionState(
    addAccountAction.bind(null, workspaceId, connectionId),
    initial,
  );
  const f = useConnectionForm(
    addAccountFormSchema,
    ADD_ACCOUNT_FORM_KEYS,
    state,
    pending,
  );
  const fallback = f.general ? f.statusId : undefined;
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="flex max-w-md flex-col gap-3"
    >
      <label className="block">
        Nền tảng
        <select
          name="platform"
          // Xem ghi chú ở ô nguồn dữ liệu: <select> cần `key` để nhận `defaultValue` mới.
          key={f.kept?.platform ?? ""}
          defaultValue={f.kept?.platform}
          required
          className={field}
          {...fieldErrorProps(f.idOf("platform"), f.fe.platform, fallback)}
        >
          {platforms.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <FieldError id={f.idOf("platform")} message={f.fe.platform} />
      <label className="block">
        Mã tài khoản (id bên nhà cung cấp)
        <input
          name="externalId"
          defaultValue={f.kept?.externalId}
          required
          maxLength={200}
          className={field}
          {...fieldErrorProps(f.idOf("externalId"), f.fe.externalId, fallback)}
        />
      </label>
      <FieldError id={f.idOf("externalId")} message={f.fe.externalId} />
      <label className="block">
        Tên hiển thị
        <input
          name="displayName"
          defaultValue={f.kept?.displayName}
          required
          maxLength={200}
          className={field}
          {...fieldErrorProps(
            f.idOf("displayName"),
            f.fe.displayName,
            fallback,
          )}
        />
      </label>
      <FieldError id={f.idOf("displayName")} message={f.fe.displayName} />
      <Status id={f.statusId} general={f.general} saved={f.saved} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Đang lưu…" : "Thêm tài khoản"}
      </button>
    </form>
  );
}
