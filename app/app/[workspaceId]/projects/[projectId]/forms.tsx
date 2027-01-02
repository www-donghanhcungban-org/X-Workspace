"use client";

import { useActionState, useEffect, useCallback, useState } from "react";

import { formatDateTime as utc } from "@/src/format/intl";
import type { DecisionEntry, SavedDecision } from "./decision-entry";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  useHydrated,
  useKeepFormOnLost,
} from "@/app/_components/use-online-form";
import { useRequestId } from "@/app/_components/use-request-id";
import {
  outcomeOfRuns as outcomeOf,
  useActionForm,
} from "@/app/_components/use-action-form";
import {
  ALIAS_FORM_KEYS,
  aliasFormSchema,
} from "@/app/app/[workspaceId]/documents/document-schema";

import type { BoundFormAction } from "@/app/_components/action-state";
import type { ProjectState } from "./actions";
import { DECISION_FORM_KEYS, decisionFormSchema } from "./decision-schema";

const initial: ProjectState = { message: null, error: false, runs: 0 };

/** Lời nhắn của form: lỗi chung (mô tả các ô) hoặc, khi đã xong và không còn lỗi, lời báo thành công. */
function Status({
  id,
  text,
  isError,
}: {
  id?: string;
  text: string | null;
  isError: boolean;
}) {
  return (
    <span
      id={id}
      role="status"
      aria-live="polite"
      className={isError ? "text-danger" : "text-muted-foreground"}
    >
      {text}
    </span>
  );
}

export function AliasForm({
  submitAction,
}: {
  submitAction: BoundFormAction<ProjectState>;
}) {
  const [state, action, pending] = useActionState(submitAction, initial);
  const f = useActionForm(
    aliasFormSchema,
    ALIAS_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="alias">Bí danh mới</label>
        <input
          id="alias"
          name="alias"
          defaultValue={f.kept?.alias}
          required
          maxLength={100}
          className="rounded border border-border p-2"
          {...fieldErrorProps(
            f.idOf("alias"),
            f.fe.alias,
            f.general ? f.statusId : undefined,
          )}
        />
        <FieldError id={f.idOf("alias")} message={f.fe.alias} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        Thêm bí danh
      </button>
      <Status
        id={f.statusId}
        text={f.general ?? (f.settled && !state.error ? state.message : null)}
        isError={f.general !== null}
      />
    </form>
  );
}

export function RemoveAliasButton({
  submitAction,

  alias,
}: {
  submitAction: BoundFormAction<ProjectState>;

  alias: string;
}) {
  const [state, action, pending] = useActionState(submitAction, initial);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <button
        type="submit"
        disabled={pending}
        aria-label={`Bỏ bí danh ${alias}`}
        className="rounded border border-border px-2 text-sm disabled:opacity-60"
      >
        Bỏ
      </button>
      <Status text={state.message} isError={state.error} />
    </form>
  );
}

export interface SourceOption {
  id: string;
  label: string;
}

// AUD-CODE-112: nhận kết quả tại chỗ. Đọc lại trang trong nền có thể làm mất bản đang gõ.
export function DecisionBook({
  entries,
  sources,
  submitAction,
}: {
  entries: DecisionEntry[];
  sources: SourceOption[];
  submitAction?: BoundFormAction<ProjectState>;
}) {
  const [book, setBook] = useState({ base: entries, rows: entries });
  // Một lần tải trang mới có thể cập nhật trạng thái từ người khác.
  if (book.base !== entries) setBook({ base: entries, rows: entries });
  const saved = useCallback(({ entry, replaces }: SavedDecision) => {
    setBook((current) => {
      const rows = current.rows
        .filter((d) => d.id !== entry.id)
        .map((d) =>
          d.id === replaces ? { ...d, status: "superseded" as const } : d,
        );
      rows.push(entry);
      rows.sort(
        (a, b) =>
          b.decidedAt.getTime() - a.decidedAt.getTime() ||
          b.id.localeCompare(a.id),
      );
      return { ...current, rows };
    });
  }, []);
  const decisions = book.rows;
  const active = decisions
    .filter((d) => d.status === "active")
    .map((d) => ({
      id: d.id,
      label: d.text.length > 60 ? d.text.slice(0, 60) + "…" : d.text,
    }));
  return (
    <>
      {decisions.length === 0 ? (
        <p className="text-muted-foreground">Chưa có quyết định nào.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Danh sách quyết định">
          {decisions.map((d) => (
            <li key={d.id} className="rounded border border-border p-3">
              <p>{d.text}</p>
              <p className="text-sm text-muted-foreground">
                {utc(d.decidedAt)} · nguồn: {d.sourceLabel}
                {d.sourceMissing ? " (nguồn đã bị xoá)" : ""}
                {d.status === "active" ? "" : " · đã được thay thế"}
              </p>
            </li>
          ))}
        </ul>
      )}
      {submitAction &&
        (sources.length === 0 ? (
          <p className="text-muted-foreground">
            Cần ít nhất một bằng chứng thuộc dự án để ghi quyết định.
          </p>
        ) : (
          <DecisionForm
            submitAction={submitAction}
            sources={sources}
            active={active}
            onSaved={saved}
          />
        ))}
    </>
  );
}

export function DecisionForm({
  submitAction,
  onSaved,
  sources,
  active,
}: {
  submitAction: BoundFormAction<ProjectState>;
  onSaved?(saved: SavedDecision): void;
  sources: SourceOption[];
  active: SourceOption[];
}) {
  const [state, action, pending] = useActionState(
    useKeepFormOnLost<ProjectState>(submitAction, (prev, message) => ({
      message,
      error: true,
      runs: prev.runs + 1,
    })),
    initial,
  );
  const f = useActionForm(
    decisionFormSchema,
    DECISION_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  const fallback = f.general ? f.statusId : undefined;
  const { stamp, touch, reset } = useRequestId();
  const hydrated = useHydrated();
  // Ghi xong: lần gửi sau là quyết định mới, kể cả khi trùng nội dung.
  useEffect(() => {
    if (state.runs > 0 && !state.error) {
      reset();
      if (state.saved) onSaved?.(state.saved);
    }
  }, [state, reset, onSaved]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        f.onSubmit(e);
        if (!e.defaultPrevented) stamp(e.currentTarget);
      }}
      onInput={touch}
      onChange={touch}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="requestId" />
      <label htmlFor="decision-text">Nội dung quyết định</label>
      <textarea
        id="decision-text"
        name="text"
        defaultValue={f.kept?.text}
        required
        rows={3}
        maxLength={2000}
        className="rounded border border-border p-2"
        {...fieldErrorProps(f.idOf("text"), f.fe.text, fallback)}
      />
      <FieldError id={f.idOf("text")} message={f.fe.text} />
      <label htmlFor="decision-source">Bằng chứng nguồn</label>
      <select
        id="decision-source"
        name="source"
        key={f.kept?.source ?? ""}
        // React bỏ qua đổi `defaultValue` của <select> đã gắn vào trang: `key` buộc gắn lại với giá trị đã chọn,
        // nếu không lần đặt lại form đưa nó về lựa chọn đầu tiên và quyết định có thể gắn nhầm bằng chứng.
        defaultValue={f.kept?.source}
        required
        className="rounded border border-border p-2"
        {...fieldErrorProps(f.idOf("source"), f.fe.source, fallback)}
      >
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      <FieldError id={f.idOf("source")} message={f.fe.source} />
      {active.length > 0 && (
        <>
          <label htmlFor="decision-supersedes">
            Thay quyết định (tuỳ chọn)
          </label>
          <select
            id="decision-supersedes"
            name="supersedes"
            key={f.kept?.supersedes ?? ""}
            defaultValue={f.kept?.supersedes}
            className="rounded border border-border p-2"
            {...fieldErrorProps(
              f.idOf("supersedes"),
              f.fe.supersedes,
              fallback,
            )}
          >
            <option value="">Không thay quyết định nào</option>
            {active.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <FieldError id={f.idOf("supersedes")} message={f.fe.supersedes} />
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!hydrated || pending}
          className="rounded border border-border px-3 py-1 disabled:opacity-60"
        >
          Ghi quyết định
        </button>
        <Status
          id={f.statusId}
          text={f.general ?? (f.settled && !state.error ? state.message : null)}
          isError={f.general !== null}
        />
      </div>
    </form>
  );
}
