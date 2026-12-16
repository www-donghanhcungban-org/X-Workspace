"use client";

import { useActionState, useState, type FormEvent } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  useActionForm,
  type ActionOutcome,
} from "@/app/_components/use-action-form";
import { checkCsvFile } from "@/src/retail/limits";

import { importRetailCsvAction, type ImportFormState } from "./actions";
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

export function ImportForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(
    importRetailCsvAction.bind(null, workspaceId),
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
    f.onSubmit(e);
    if (e.target !== e.currentTarget) return;
    // Tệp đã chọn của chính ô `file` (cùng thứ trình duyệt đưa vào FormData khi gửi).
    const input = e.currentTarget.elements.namedItem("file");
    const chosen = input instanceof HTMLInputElement ? input.files?.[0] : null;
    const msg = checkCsvFile(chosen);
    setFileError(msg ?? undefined);
    if (msg !== null) e.preventDefault();
  }
  const fileMessage = fileError ?? f.fe.file;
  // Lỗi tệp ở client mới hơn kết quả server về TỆP: lỗi chung và bảng lỗi dòng của lần gửi trước đã lỗi thời, không hiện
  // (bảng cũng chỉ hiện khi `settled`: không hiện lúc đang chờ lần gửi kế hay khi schema client đang báo lỗi). Lỗi theo
  // ô `kind` do server trả vẫn hiện đến khi gửi lại: nó thuộc ô khác, client chưa kiểm lại được ngoài schema.
  const stale = fileError !== undefined;
  const general = stale ? undefined : f.general;
  const describedBy = general ? f.statusId : undefined;
  const kind = f.kept?.kind ?? "sales";
  return (
    <form action={action} onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="retail-import-kind">Loại dữ liệu</label>
        <select
          id="retail-import-kind"
          // `<select>` bỏ qua đổi `defaultValue` sau khi gắn: `key` buộc dựng lại để khôi phục lựa chọn sau lỗi server.
          key={kind}
          name="kind"
          required
          defaultValue={kind}
          className="rounded border border-border p-2"
          {...fieldErrorProps(f.idOf("kind"), f.fe.kind, describedBy)}
        >
          <option value="sales">Doanh số theo ngày</option>
          <option value="stock">Tồn kho theo ngày</option>
        </select>
        <FieldError id={f.idOf("kind")} message={f.fe.kind} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="retail-import-file">Tệp CSV (UTF-8, tối đa 5 MB)</label>
        <input
          id="retail-import-file"
          name="file"
          type="file"
          accept=".csv,text/csv"
          required
          className="rounded border border-border p-2"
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
            <p className="text-muted-foreground">{state.message}</p>
          )}
      </div>
      {f.settled && !stale && state.errors.length > 0 && (
        <div>
          <p className="text-sm">
            {state.errorCount > state.errors.length
              ? `Có ${state.errorCount} lỗi, hiện ${state.errors.length} lỗi đầu.`
              : `Có ${state.errorCount} lỗi.`}
          </p>
          <table className="mt-2 w-full text-left text-sm">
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
