"use client";

import { useActionState } from "react";

import { useFormError } from "@/app/_components/form-error";

import {
  addAliasAction,
  createProjectAction,
  importDocumentAction,
  removeAliasAction,
  type DocState,
} from "./actions";

const initial: DocState = { message: null, error: false, runs: 0 };

function Status({ state, id }: { state: DocState; id?: string }) {
  return (
    <span
      id={id}
      role="status"
      aria-live="polite"
      className={state.error ? "text-danger" : "text-muted-foreground"}
    >
      {state.message}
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
  const [state, action, pending] = useActionState(
    addAliasAction.bind(null, workspaceId, projectId),
    initial,
  );
  const id = `alias-${projectId}`;
  const err = useFormError(state.error);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={id}>Bí danh cho {projectName}</label>
        <input
          id={id}
          name="alias"
          required
          maxLength={100}
          className="rounded border border-border p-2"
          {...err.invalid}
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        {pending ? "Đang thêm…" : "Thêm bí danh"}
      </button>
      <Status state={state} id={err.id} />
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
  const [state, action, pending] = useActionState(
    removeAliasAction.bind(null, workspaceId, aliasId),
    initial,
  );
  return (
    <form action={action} className="flex items-center gap-2">
      <span>{alias}</span>
      <button
        type="submit"
        disabled={pending}
        aria-label={`Xoá bí danh ${alias}`}
        className="rounded border border-border px-2 py-1 disabled:opacity-60"
      >
        Xoá
      </button>
      <Status state={state} />
    </form>
  );
}

export function ImportForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(
    importDocumentAction.bind(null, workspaceId),
    initial,
  );
  const err = useFormError(state.error);
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="doc-title">Tiêu đề</label>
      <input
        id="doc-title"
        name="title"
        required
        maxLength={200}
        className="rounded border border-border p-2"
        {...err.invalid}
      />
      <label htmlFor="doc-content">Nội dung</label>
      <textarea
        id="doc-content"
        name="content"
        required
        rows={8}
        className="rounded border border-border p-2"
        {...err.invalid}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-border px-3 py-1 disabled:opacity-60"
        >
          {pending ? "Đang nhập…" : "Nhập tài liệu"}
        </button>
        <Status state={state} id={err.id} />
      </div>
    </form>
  );
}

export function ProjectForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(
    createProjectAction.bind(null, workspaceId),
    initial,
  );
  const err = useFormError(state.error);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="project-name">Tên dự án</label>
        <input
          id="project-name"
          name="name"
          required
          maxLength={100}
          className="rounded border border-border p-2"
          {...err.invalid}
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-border px-3 py-1 disabled:opacity-60"
      >
        Tạo dự án
      </button>
      <Status state={state} id={err.id} />
    </form>
  );
}
