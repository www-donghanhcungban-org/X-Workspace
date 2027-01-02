"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";

import {
  useHydrated,
  useKeepFormOnLost,
} from "@/app/_components/use-online-form";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  useActionForm,
  type ActionOutcome,
} from "@/app/_components/use-action-form";
import { checkCsvFile } from "@/src/retail/limits";

import type { BoundFormAction } from "@/app/_components/action-state";
import type { ImportFormState } from "./actions";
import { IMPORT_FORM_KEYS, importFormSchema } from "./import-schema";

const initial: ImportFormState = {
  status: "idle",
  message: null,
  errors: [],
  errorCount: 0,
  runs: 0,
};

const outcomeOf = (s: ImportFormState): ActionOutcome => {
  const failed = s.status === "error" || s.status === "rejected";
  return {
    status: s.status === "idle" ? "idle" : failed ? "error" : "ok",
    error: failed ? s.message : null,
    fieldErrors: s.fieldErrors,
  };
};

export function ImportForm({
  submitAction,
}: {
  submitAction: BoundFormAction<ImportFormState>;
}) {
  const hydrated = useHydrated();
  const sending = useRef(false);
  const safeAction = useKeepFormOnLost<ImportFormState>(
    submitAction,
    (prev, message) => ({
      ...initial,
      status: "error",
      message: message + " Chọn lại cùng tệp CSV trước khi gửi.",
      runs: prev.runs + 1,
    }),
  );
  const submitWithReceipt = async (prev: ImportFormState, data: FormData) => {
    try {
      data.set("receiptOnly", "1");
      return await safeAction(prev, data);
    } finally {
      sending.current = false;
    }
  };
  // D-194: HTML ban đầu cần tham chiếu Server Action để POST khi chưa tải JS.
  const [state, action, pending] = useActionState(
    hydrated ? submitWithReceipt : submitAction,
    initial,
  );
  const f = useActionForm(
    importFormSchema,
    IMPORT_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  // Ô tệp không đi qua schema (tệp → chuỗi rỗng ở `formFields`): kiểm bằng `checkCsvFile` — cùng luật với action — ở
  // nhịp gửi, báo ngay trước khi tải tệp lớn lên server. Lỗi này thay lỗi server của ô tệp đến khi gửi lại.
  const [fileError, setFileError] = useState<string | undefined>();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    if (!hydrated || sending.current) {
      e.preventDefault();
      return;
    }
    f.onSubmit(e);
    if (e.target !== e.currentTarget) return;
    // Tệp đã chọn của chính ô `file` (cùng thứ trình duyệt đưa vào FormData khi gửi).
    const input = e.currentTarget.elements.namedItem("file");
    const chosen = input instanceof HTMLInputElement ? input.files?.[0] : null;
    const msg = checkCsvFile(chosen);
    setFileError(msg ?? undefined);
    if (msg !== null) e.preventDefault();
    if (!e.defaultPrevented) sending.current = true;
  }
  const fileMessage = fileError ?? f.fe.file;
  // Kiểm client ở lần gửi mới thay kết quả server cũ, kể cả lỗi loại; giữ lỗi loại thực sự do schema vừa báo.
  const stale = fileError !== undefined;
  const kindMessage = stale ? f.clientFieldErrors?.kind : f.fe.kind;
  const general = stale ? undefined : f.general;
  const describedBy = general ? f.statusId : undefined;
  const kind = f.kept?.kind ?? state.keptKind ?? "sales";
  return (
    <form action={action} onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="retail-import-kind">Loại dữ liệu</label>
        <select
          id="retail-import-kind"
          // `<select>` bỏ qua đổi `defaultValue` sau khi gắn: `key` buộc dựng lại để khôi phục lựa chọn sau lỗi server.
          key={kind}
          name="kind"
          disabled={pending}
          required
          defaultValue={kind}
          className="w-full rounded border border-border p-2"
          {...fieldErrorProps(f.idOf("kind"), kindMessage, describedBy)}
        >
          <option value="sales">Doanh số theo ngày</option>
          <option value="stock">Tồn kho theo ngày</option>
        </select>
        <FieldError id={f.idOf("kind")} message={kindMessage} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="retail-import-file">Tệp CSV (UTF-8, tối đa 5 MB)</label>
        <input
          id="retail-import-file"
          name="file"
          type="file"
          accept=".csv,text/csv"
          disabled={pending}
          required
          className="w-full rounded border border-border p-2"
          {...fieldErrorProps(f.idOf("file"), fileMessage, describedBy)}
        />
        <FieldError id={f.idOf("file")} message={fileMessage} />
      </div>
      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-border px-3 py-1 disabled:opacity-60"
        >
          {pending ? "Đang nhập…" : "Nhập tệp"}
        </button>
      </div>
      <div id={f.statusId} role="status" aria-live="polite">
        {general && <p className="text-danger">{general}</p>}
        {f.settled &&
          !stale &&
          (state.status === "imported" || state.status === "duplicate") && (
            <p className="text-muted-foreground wrap-anywhere">
              {state.message}
            </p>
          )}
      </div>
      {f.settled && !stale && state.errors.length > 0 && (
        <div>
          <p className="text-sm">
            {state.errorCount > state.errors.length
              ? `Có ${state.errorCount} lỗi, hiện ${state.errors.length} lỗi đầu.`
              : `Có ${state.errorCount} lỗi.`}
          </p>
          <table className="mt-2 w-full text-left text-sm wrap-anywhere">
            <thead>
              <tr>
                <th scope="col" className="pr-4">
                  Dòng
                </th>
                <th scope="col" className="pr-4">
                  Cột
                </th>
                <th scope="col">Lỗi</th>
              </tr>
            </thead>
            <tbody>
              {state.errors.map((e, i) => (
                <tr key={`${e.line}-${e.column ?? ""}-${i}`}>
                  <td className="pr-4">{e.line}</td>
                  <td className="pr-4">{e.column ?? "—"}</td>
                  <td>{e.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  );
}
