"use client";

import type { ProjectView } from "@/src/knowledge/service";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  outcomeOfRuns as outcomeOf,
  useActionForm,
} from "@/app/_components/use-action-form";
import { useRequestId } from "@/app/_components/use-request-id";
import { RETRY_LOST, useOnlineForm } from "@/app/_components/use-online-form";

import {
  addAliasAction,
  createProjectAction,
  importDocumentAction,
  removeAliasAction,
} from "./actions";
import {
  ALIAS_FORM_KEYS,
  IMPORT_DOCUMENT_FORM_KEYS,
  PROJECT_FORM_KEYS,
  aliasFormSchema,
  importDocumentFormSchema,
  projectFormSchema,
} from "./document-schema";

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
  workspaceId,
  projectId,
  projectName,
}: {
  workspaceId: string;
  projectId: string;
  projectName: string;
}) {
  const { state, action, pending, disabled } = useOnlineForm(
    addAliasAction.bind(null, workspaceId, projectId),
  );
  const f = useActionForm(
    aliasFormSchema,
    ALIAS_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  const id = `alias-${projectId}`;
  return (
    <form
      action={action}
      onSubmit={f.onSubmit}
      className="mt-3 flex flex-wrap items-end gap-3"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={id}>Bí danh cho {projectName}</label>
        <input
          id={id}
          name="alias"
          readOnly={pending}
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
        disabled={disabled}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        {pending ? "Đang thêm…" : "Thêm bí danh"}
      </button>
      <Status
        id={f.statusId}
        text={f.general ?? (f.settled && !state.error ? state.message : null)}
        isError={f.general !== null}
      />
    </form>
  );
}

export function RemoveAliasForm({
  workspaceId,
  aliasId,
  alias,
}: {
  workspaceId: string;
  aliasId: string;
  alias: string;
}) {
  const { state, action, disabled } = useOnlineForm(
    removeAliasAction.bind(null, workspaceId, aliasId),
  );
  return (
    <form action={action} className="flex items-center gap-2">
      <span>{alias}</span>
      <button
        type="submit"
        disabled={disabled}
        aria-label={`Xoá bí danh ${alias}`}
        className="rounded border border-border px-2 py-1 disabled:opacity-60"
      >
        Xoá
      </button>
      <Status text={state.message} isError={state.error} />
    </form>
  );
}

export function ImportForm({ workspaceId }: { workspaceId: string }) {
  const { state, action, pending, disabled } = useOnlineForm(
    importDocumentAction.bind(null, workspaceId),
    "Mất kết nối nên chưa rõ tài liệu đã được nhập chưa. Nội dung vẫn còn trong ô, bạn có thể thử lại.",
  );
  const f = useActionForm(
    importDocumentFormSchema,
    IMPORT_DOCUMENT_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  const fallback = f.general ? f.statusId : undefined;
  return (
    <form action={action} onSubmit={f.onSubmit} className="flex flex-col gap-2">
      <label htmlFor="doc-title">Tiêu đề</label>
      <input
        id="doc-title"
        name="title"
        readOnly={pending}
        defaultValue={f.kept?.title}
        required
        maxLength={200}
        className="rounded border border-border p-2"
        {...fieldErrorProps(f.idOf("title"), f.fe.title, fallback)}
      />
      <FieldError id={f.idOf("title")} message={f.fe.title} />
      <label htmlFor="doc-content">Nội dung</label>
      <textarea
        id="doc-content"
        name="content"
        readOnly={pending}
        defaultValue={f.kept?.content}
        required
        rows={8}
        className="rounded border border-border p-2"
        {...fieldErrorProps(f.idOf("content"), f.fe.content, fallback)}
      />
      <FieldError id={f.idOf("content")} message={f.fe.content} />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={disabled}
          className="rounded border border-border px-3 py-1 disabled:opacity-60"
        >
          {pending ? "Đang nhập…" : "Nhập tài liệu"}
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

export function ProjectForm({
  workspaceId,
  onCreated,
}: {
  workspaceId: string;
  onCreated?(projects: ProjectView[]): void;
}) {
  const { stamp, touch, reset } = useRequestId();
  const { state, action, pending, disabled } = useOnlineForm(
    async (prev, data) => {
      const result = await createProjectAction(workspaceId, prev, data);
      if (!result.error) {
        reset();
        if (result.projects) onCreated?.(result.projects);
      }
      // Không gửi lại cả danh sách trong trạng thái lần gửi kế tiếp.
      return { ...result, projects: undefined };
    },
    RETRY_LOST,
  );
  const f = useActionForm(
    projectFormSchema,
    PROJECT_FORM_KEYS,
    outcomeOf(state),
    pending,
  );
  return (
    <form
      action={action}
      onInput={touch}
      onChange={touch}
      onSubmit={(event) => {
        f.onSubmit(event);
        if (!event.defaultPrevented) stamp(event.currentTarget);
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <input type="hidden" name="requestId" />
      <div className="flex flex-col gap-1">
        <label htmlFor="project-name">Tên dự án</label>
        <input
          id="project-name"
          name="name"
          readOnly={pending}
          defaultValue={f.kept?.name}
          required
          maxLength={100}
          className="rounded border border-border p-2"
          {...fieldErrorProps(
            f.idOf("name"),
            f.fe.name,
            f.general ? f.statusId : undefined,
          )}
        />
        <FieldError id={f.idOf("name")} message={f.fe.name} />
      </div>
      <button
        type="submit"
        disabled={disabled}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        {pending ? "Đang tạo…" : "Tạo dự án"}
      </button>
      <Status
        id={f.statusId}
        text={f.general ?? (f.settled && !state.error ? state.message : null)}
        isError={f.general !== null}
      />
    </form>
  );
}
