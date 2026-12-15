"use client";

import { useActionState } from "react";

import { useFormError } from "@/app/_components/form-error";

import { importRetailCsvAction, type ImportFormState } from "./actions";

const initial: ImportFormState = {
  status: "idle",
  message: null,
  errors: [],
  errorCount: 0,
  runs: 0,
};

export function ImportForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(
    importRetailCsvAction.bind(null, workspaceId),
    initial,
  );
  const failed = state.status === "error" || state.status === "rejected";
  const err = useFormError(failed);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="retail-import-kind">Loại dữ liệu</label>
        <select
          id="retail-import-kind"
          name="kind"
          required
          defaultValue="sales"
          className="rounded border border-border p-2"
          {...err.invalid}
        >
          <option value="sales">Doanh số theo ngày</option>
          <option value="stock">Tồn kho theo ngày</option>
        </select>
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
          {...err.invalid}
        />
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
      <div id={err.id} role="status" aria-live="polite">
        {state.message && (
          <p className={failed ? "text-danger" : "text-muted-foreground"}>
            {state.message}
          </p>
        )}
      </div>
      {state.errors.length > 0 && (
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
