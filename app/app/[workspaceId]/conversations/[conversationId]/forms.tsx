"use client";

import { useActionState, useState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  outcomeOfRuns,
  useActionForm,
} from "@/app/_components/use-action-form";
import { MAX_DRAFT_CHARS } from "@/src/actions/limits";

import {
  cancelActionAction,
  discardDraftAction,
  proposeDraftAction,
  requestSendAction,
  resolveUnknownAction,
  saveDraftAction,
  type FormState,
} from "../actions";
import { DRAFT_FORM_KEYS, draftFormSchema } from "./draft-schema";

const initial: FormState = { message: null, error: false, runs: 0 };

function Status({ state, id }: { state: FormState; id?: string }) {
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

const btn = "rounded border border-border px-3 py-1 disabled:opacity-60";

/** Soạn hoặc sửa nháp. `draft` có sẵn thì lưu thành phiên bản mới (khoá lạc quan theo `currentVersion` đang xem). */
export function DraftEditor({
  workspaceId,
  conversationId,
  draft,
  locked = null,
  onText,
}: {
  workspaceId: string;
  conversationId: string;
  draft: { id: string; currentVersion: number; text: string } | null;
  /** Lý do chưa sửa được lúc này; null là sửa bình thường. */
  locked?: string | null;
  /** Báo ô soạn có chữ hay không, mỗi lần người gõ. */
  onText?: (hasText: boolean) => void;
}) {
  const [state, action, pending] = useActionState(
    saveDraftAction.bind(null, workspaceId, conversationId),
    initial,
  );
  const f = useActionForm(
    draftFormSchema,
    DRAFT_FORM_KEYS,
    outcomeOfRuns(state),
    pending,
  );
  return (
    <form action={action} onSubmit={f.onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="draftId" value={draft?.id ?? ""} />
      <input
        type="hidden"
        name="baseVersion"
        value={draft?.currentVersion ?? 0}
      />
      <label htmlFor="draft-text" className="font-medium">
        {draft ? `Nháp (phiên bản ${draft.currentVersion})` : "Soạn trả lời"}
      </label>
      <textarea
        id="draft-text"
        name="text"
        required
        maxLength={MAX_DRAFT_CHARS}
        rows={4}
        readOnly={locked !== null}
        onChange={(e) => onText?.(e.target.value.trim() !== "")}
        // Giữ chữ đã gõ khi server từ chối (vd nháp vừa bị người khác sửa): React đặt lại form khi action xong, kể cả
        // khi trả lỗi, nên không giữ thì người dùng mất cả bản đang soạn. Thành công thì về nội dung nháp mới của trang.
        defaultValue={f.kept?.text ?? draft?.text ?? ""}
        className="rounded border border-border p-2"
        {...fieldErrorProps(
          f.idOf("text"),
          f.fe.text,
          f.general ? f.statusId : undefined,
        )}
      />
      <FieldError id={f.idOf("text")} message={f.fe.text} />
      <div className="flex flex-wrap items-center gap-3">
        {locked === null ? (
          <button type="submit" disabled={pending} className={btn}>
            {pending ? "Đang lưu…" : "Lưu nháp"}
          </button>
        ) : (
          <span className="text-muted-foreground">{locked}</span>
        )}
        <span
          id={f.statusId}
          role="status"
          aria-live="polite"
          className={f.general ? "text-danger" : "text-muted-foreground"}
        >
          {f.general ?? (f.settled && !state.error ? state.message : null)}
        </span>
      </div>
    </form>
  );
}

/**
 * Hội thoại chưa có nháp: nhờ AI hoặc tự soạn, mỗi lúc một việc. AI soạn xong thì trang thay ô soạn bằng nháp của AI, nên nếu
 * để người gõ song song thì chữ chưa lưu sẽ mất.
 */
export function NewReply({
  workspaceId,
  conversationId,
}: {
  workspaceId: string;
  conversationId: string;
}) {
  const [state, action, pending] = useActionState(
    proposeDraftAction.bind(null, workspaceId, conversationId),
    initial,
  );
  const [typing, setTyping] = useState(false);
  return (
    <>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || typing} className={btn}>
          {pending ? "AI đang soạn…" : "Nhờ AI gợi ý nháp"}
        </button>
        <Status state={state} />
      </form>
      <DraftEditor
        workspaceId={workspaceId}
        conversationId={conversationId}
        draft={null}
        locked={pending ? "Chờ gợi ý của AI rồi soạn tiếp." : null}
        onText={setTyping}
      />
    </>
  );
}

/** Gửi nháp: `idempotencyKey` sinh ở máy chủ khi dựng trang, nên bấm đúp cùng một trang không tạo hai hành động. */
export function SendButton({
  workspaceId,
  conversationId,
  draftId,
  draftVersion,
  contextRevision,
  idempotencyKey,
}: {
  workspaceId: string;
  conversationId: string;
  draftId: string;
  /** Phiên bản nháp đang hiển thị: server so với bản hiện hành, lệch thì bắt xem lại (không gửi bản chưa xem). */
  draftVersion: number;
  /** `revision` của ngữ cảnh đang hiển thị (bắt buộc, D-142): lệch lúc gửi thì bắt đọc lại. */
  contextRevision: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState(
    requestSendAction.bind(null, workspaceId, conversationId, draftId),
    initial,
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="expectedDraftVersion" value={draftVersion} />
      <input
        type="hidden"
        name="expectedContextRevision"
        value={contextRevision}
      />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Đang yêu cầu…" : "Yêu cầu gửi"}
      </button>
      <Status state={state} />
    </form>
  );
}

export function DiscardButton({
  workspaceId,
  conversationId,
  draftId,
}: {
  workspaceId: string;
  conversationId: string;
  draftId: string;
}) {
  const [state, action, pending] = useActionState(
    discardDraftAction.bind(null, workspaceId, conversationId, draftId),
    initial,
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className={btn}>
        Bỏ nháp
      </button>
      <Status state={state} />
    </form>
  );
}

export function CancelButton({
  workspaceId,
  conversationId,
  actionId,
}: {
  workspaceId: string;
  conversationId: string;
  actionId: string;
}) {
  const [state, action, pending] = useActionState(
    cancelActionAction.bind(null, workspaceId, conversationId, actionId),
    initial,
  );
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={pending} className={btn}>
        Huỷ gửi
      </button>
      <Status state={state} />
    </form>
  );
}

/** Quyết định thủ công cho `send_unknown` (admin/owner): chỉ ghi nhận, KHÔNG gửi lại. */
export function ResolveButtons({
  workspaceId,
  conversationId,
  actionId,
}: {
  workspaceId: string;
  conversationId: string;
  actionId: string;
}) {
  const [s1, a1, p1] = useActionState(
    resolveUnknownAction.bind(
      null,
      workspaceId,
      conversationId,
      actionId,
      "sent",
    ),
    initial,
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <form action={a1}>
        <button type="submit" disabled={p1} className={btn}>
          Tin đã được gửi
        </button>
      </form>
      <Status state={s1} />
    </div>
  );
}
