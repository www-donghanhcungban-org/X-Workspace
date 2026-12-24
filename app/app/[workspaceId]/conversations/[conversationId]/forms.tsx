"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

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

const never = () => () => {};
/** `false` ở HTML của server và tới khi trang chạy xong mã. */
const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const btn = "rounded border border-border px-3 py-1 disabled:opacity-60";

/** Soạn hoặc sửa nháp. `draft` có sẵn thì lưu thành phiên bản mới (khoá lạc quan theo `currentVersion` đang xem). */
export function DraftEditor({
  workspaceId,
  conversationId,
  draft,
  locked = null,
  onText,
  onSaving,
}: {
  workspaceId: string;
  conversationId: string;
  draft: { id: string; currentVersion: number; text: string } | null;
  /** Lý do chưa sửa được lúc này; null là sửa bình thường. */
  locked?: string | null;
  /** Báo chữ đang có trong ô soạn: lúc dựng xong, mỗi lần người gõ và sau mỗi lần lưu. */
  onText?: (text: string) => void;
  onSaving?: (saving: boolean) => void;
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
  // Đọc thẳng từ ô ở những lúc chữ đổi mà không có `onChange`: gõ trước khi trang chạy xong mã (ô trống giữ chữ đó), và
  // React đặt lại form sau mỗi lần lưu (`state` đổi).
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (box.current) onText?.(box.current.value);
  }, [onText, state]);
  useEffect(() => onSaving?.(pending), [onSaving, pending]);
  // React ghi đè chữ gõ sớm bằng nháp đã lưu khi trang chạy xong mã, và đặt lại ô khi lưu xong: chữ gõ ở hai lúc đó sẽ mất,
  // nên chưa cho gõ.
  const hydrated = useHydrated();
  const settling = pending || (draft !== null && !hydrated);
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
        ref={box}
        id="draft-text"
        name="text"
        required
        maxLength={MAX_DRAFT_CHARS}
        rows={4}
        readOnly={locked !== null || settling}
        onChange={(e) => onText?.(e.target.value)}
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
  const [text, setText] = useState("");
  const typing = text.trim() !== "";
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
        onText={setText}
      />
    </>
  );
}

const lf = (s: string) => s.replace(/\r\n?/g, "\n");

/**
 * Nháp đang mở: ô soạn, nút gửi và nút bỏ. Tin đi là bản đã LƯU, nên khi ô soạn khác bản đó thì khoá nút gửi; không khoá thì
 * khách nhận bản cũ trong khi người bấm nhìn thấy bản mới. Nơi dùng đặt `key` theo phiên bản nháp để lưu xong thì tính lại.
 */
export function OpenReply({
  workspaceId,
  conversationId,
  draft,
  locked,
  send,
}: {
  workspaceId: string;
  conversationId: string;
  draft: { id: string; currentVersion: number; text: string };
  /** Lý do chưa sửa hay gửi được (tin đang chờ gửi); null là bình thường. */
  locked: string | null;
  /** null khi không có ngữ cảnh cho người duyệt xem (D-142): không có nút gửi. */
  send: { contextRevision: string; idempotencyKey: string } | null;
}) {
  // null: chưa đọc được ô soạn. HTML của server cũng ở trạng thái này, nên nút gửi chỉ mở khi trang đã chạy xong mã; mở sớm
  // hơn thì trình duyệt tự gửi form và không có gì so chữ.
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unsaved = text !== null && lf(text) !== lf(draft.text);
  return (
    <>
      <DraftEditor
        workspaceId={workspaceId}
        conversationId={conversationId}
        draft={draft}
        locked={locked}
        onText={setText}
        onSaving={setSaving}
      />
      {locked !== null && unsaved && (
        <p role="note" className="rounded border border-border p-3">
          Chữ trong ô soạn chưa được lưu và không nằm trong tin đã yêu cầu gửi.
        </p>
      )}
      {locked === null && (
        <div className="flex flex-wrap gap-4">
          {send && (
            <SendButton
              workspaceId={workspaceId}
              conversationId={conversationId}
              draftId={draft.id}
              draftVersion={draft.currentVersion}
              contextRevision={send.contextRevision}
              idempotencyKey={send.idempotencyKey}
              ready={text !== null && !saving && !unsaved}
              hint={
                unsaved && !saving
                  ? "Bấm Lưu nháp trước, rồi mới gửi được bản vừa sửa."
                  : null
              }
            />
          )}
          <DiscardButton
            workspaceId={workspaceId}
            conversationId={conversationId}
            draftId={draft.id}
          />
        </div>
      )}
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
  ready,
  hint,
}: {
  workspaceId: string;
  conversationId: string;
  draftId: string;
  /** Phiên bản nháp đang hiển thị: server so với bản hiện hành, lệch thì bắt xem lại (không gửi bản chưa xem). */
  draftVersion: number;
  /** `revision` của ngữ cảnh đang hiển thị (bắt buộc, D-142): lệch lúc gửi thì bắt đọc lại. */
  contextRevision: string;
  idempotencyKey: string;
  /** Ô soạn đang khớp bản đã lưu. */
  ready: boolean;
  /** Vì sao chưa gửi được, đọc lên cho trình đọc màn hình vì nút bị khoá không nhận focus. */
  hint: string | null;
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
      <button
        type="submit"
        disabled={pending || !ready}
        aria-describedby={hint ? "send-status" : undefined}
        className={btn}
      >
        {pending ? "Đang yêu cầu…" : "Yêu cầu gửi"}
      </button>
      <Status
        id="send-status"
        state={hint ? { message: hint, error: false, runs: 0 } : state}
      />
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
