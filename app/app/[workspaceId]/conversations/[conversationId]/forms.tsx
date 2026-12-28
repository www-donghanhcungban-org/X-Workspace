"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { ConfirmSubmitButton } from "@/app/_components/confirm-submit-button";
import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  outcomeOfRuns,
  useActionForm,
} from "@/app/_components/use-action-form";
import { LOST, online, useHydrated } from "@/app/_components/use-online-form";
import { AI_ANSWER_LABEL } from "@/src/ai/labels";
import { MAX_DRAFT_CHARS } from "@/src/actions/limits";

import {
  cancelActionAction,
  discardDraftAction,
  proposeDraftAction,
  requestSendAction,
  resolveUnknownAction,
  saveDraftAction,
  type FormState,
  type SavedDraftReceipt,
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
  creationId,
  locked = null,
  discarding = false,
  onText,
  onSaving,
  onSaved,
}: {
  workspaceId: string;
  conversationId: string;
  draft: { id: string; currentVersion: number; text: string } | null;
  creationId?: string;
  /** Lý do chưa sửa được lúc này; null là sửa bình thường. */
  locked?: string | null;
  discarding?: boolean;
  /** Báo chữ đang có trong ô soạn: lúc dựng xong, mỗi lần người gõ và sau mỗi lần lưu. */
  onText?: (text: string) => void;
  onSaving?: (saving: boolean) => void;
  onSaved?: (receipt: SavedDraftReceipt) => void;
}) {
  const [state, action, pending] = useActionState(
    online(async (prev, data) => {
      // Dùng biên nhận nhỏ, không điều hướng toàn trang khi mạng mất ngay sau lúc lưu.
      const result = await saveDraftAction(
        workspaceId,
        conversationId,
        prev,
        data,
      );
      if (!result.error && result.saved) onSaved?.(result.saved);
      return result;
    }, "Mất kết nối tới máy chủ nên chưa chắc nháp đã lưu. Chữ vẫn còn trong ô, hãy thử lại."),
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
  const settling = pending || discarding || (draft !== null && !hydrated);
  // Tin chờ gửi vừa huỷ xong: lời từ chối lưu trước đó hết đúng, dù chữ người gõ vẫn giữ.
  const [wasLocked, setWasLocked] = useState(locked !== null);
  const [outdated, setOutdated] = useState<FormState | null>(null);
  if (wasLocked !== (locked !== null)) {
    setWasLocked(locked !== null);
    if (locked === null) setOutdated(state);
  }
  const general = outdated === state ? null : f.general;
  return (
    <form action={action} onSubmit={f.onSubmit} className="flex flex-col gap-2">
      {draft === null && creationId && (
        <input type="hidden" name="creationId" value={creationId} />
      )}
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
          general ? f.statusId : undefined,
        )}
      />
      <FieldError id={f.idOf("text")} message={f.fe.text} />
      <div className="flex flex-wrap items-center gap-3">
        {locked === null ? (
          <button
            type="submit"
            disabled={pending || discarding || !hydrated}
            className={btn}
          >
            {pending ? "Đang lưu…" : "Lưu nháp"}
          </button>
        ) : (
          <span className="text-muted-foreground">{locked}</span>
        )}
        <span
          id={f.statusId}
          role="status"
          aria-live="polite"
          className={general ? "text-danger" : "text-muted-foreground"}
        >
          {general ?? (f.settled && !state.error ? state.message : null)}
        </span>
      </div>
    </form>
  );
}

/** Chỉ biên nhận đã đọc đủ mới được thay bản đang xem; dùng bản server khi action khác làm mới trang. */
export function ReplyComposer({
  workspaceId,
  conversationId,
  creationId,
  renderId,
  initialDraft,
  locked,
  send,
}: {
  workspaceId: string;
  conversationId: string;
  creationId: string;
  renderId: string;
  initialDraft: Omit<SavedDraftReceipt, "idempotencyKey"> | null;
  locked: string | null;
  send: { contextRevision: string; idempotencyKey: string } | null;
}) {
  const [local, setLocal] = useState<{
    renderId: string;
    receipt: SavedDraftReceipt;
  } | null>(null);
  const receipt = local?.renderId === renderId ? local.receipt : null;
  const draft = receipt ?? initialDraft;
  const onSaved = (saved: SavedDraftReceipt) =>
    setLocal({ renderId, receipt: saved });
  // Không lấy lại revision trong nền: người duyệt phải thấy chính ngữ cảnh đã chốt; server kiểm lại khi yêu cầu gửi.
  const currentSend = send && {
    ...send,
    idempotencyKey: receipt?.idempotencyKey ?? send.idempotencyKey,
  };
  return (
    <>
      {draft && send === null && locked === null && (
        <p role="note" className="rounded border border-border p-3">
          Hộp thư chưa được bật cho workspace này nên chưa thể yêu cầu gửi: bạn
          vẫn lưu hoặc bỏ nháp được.
        </p>
      )}
      {draft?.source === "ai" && (
        <p className="text-sm text-muted-foreground">
          {AI_ANSWER_LABEL}: nháp này do AI gợi ý, có thể sai. Hãy đối chiếu với
          tin của khách rồi sửa trước khi yêu cầu gửi; AI không tự gửi.
        </p>
      )}
      {receipt && (
        <p role="status" aria-live="polite">
          Đã lưu nháp phiên bản {receipt.currentVersion}. Tải lại hội thoại để
          xem thay đổi mới từ máy chủ.
        </p>
      )}
      {draft ? (
        <OpenReply
          key={`${draft.id}-${draft.currentVersion}`}
          workspaceId={workspaceId}
          conversationId={conversationId}
          draft={draft}
          locked={locked}
          send={currentSend}
          onSaved={onSaved}
        />
      ) : (
        <NewReply
          key={conversationId}
          workspaceId={workspaceId}
          conversationId={conversationId}
          creationId={creationId}
          onSaved={onSaved}
        />
      )}
    </>
  );
}

/**
 * Hội thoại chưa có nháp: nhờ AI hoặc tự soạn, mỗi lúc một việc. AI soạn xong thì trang thay ô soạn bằng nháp của AI, nên nếu
 * để người gõ song song thì chữ chưa lưu sẽ mất.
 */
export function NewReply({
  workspaceId,
  conversationId,
  creationId,
  onSaved,
}: {
  workspaceId: string;
  conversationId: string;
  creationId: string;
  onSaved?: (receipt: SavedDraftReceipt) => void;
}) {
  // Giữ mã của ô hiện tại qua các lần làm mới dữ liệu nền.
  const [initialId] = useState(creationId);
  const [state, action, pending] = useActionState(
    online(proposeDraftAction.bind(null, workspaceId, conversationId), LOST),
    initial,
  );
  const [text, setText] = useState("");
  const typing = text.trim() !== "";
  // Chưa chạy xong mã thì chưa biết ô soạn đã có chữ hay chưa.
  const hydrated = useHydrated();
  return (
    <>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || typing || !hydrated}
          className={btn}
        >
          {pending ? "AI đang soạn…" : "Nhờ AI gợi ý nháp"}
        </button>
        <Status state={state} />
      </form>
      <DraftEditor
        workspaceId={workspaceId}
        conversationId={conversationId}
        draft={null}
        creationId={initialId}
        locked={pending ? "Chờ gợi ý của AI rồi soạn tiếp." : null}
        onText={setText}
        onSaved={onSaved}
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
  onSaved,
}: {
  workspaceId: string;
  conversationId: string;
  draft: { id: string; currentVersion: number; text: string };
  /** Lý do chưa sửa hay gửi được (tin đang chờ gửi); null là bình thường. */
  locked: string | null;
  /** null khi không có ngữ cảnh cho người duyệt xem (D-142): không có nút gửi. */
  send: { contextRevision: string; idempotencyKey: string } | null;
  onSaved?: (receipt: SavedDraftReceipt) => void;
}) {
  // null: chưa đọc được ô soạn. HTML của server cũng ở trạng thái này, nên nút gửi chỉ mở khi trang đã chạy xong mã; mở sớm
  // hơn thì trình duyệt tự gửi form và không có gì so chữ.
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Cùng một trạng thái cho cả ô soạn và các nút. Khi bỏ nháp thành công, ô hiện tại sẽ bị gỡ khỏi trang.
  const [discardState, discard, discarding] = useActionState(
    online(
      discardDraftAction.bind(
        null,
        workspaceId,
        conversationId,
        draft.id,
        draft.currentVersion,
      ),
      LOST,
    ),
    initial,
  );
  const unsaved = text !== null && lf(text) !== lf(draft.text);
  return (
    <>
      <DraftEditor
        workspaceId={workspaceId}
        conversationId={conversationId}
        draft={draft}
        locked={locked}
        onText={setText}
        onSaved={onSaved}
        onSaving={setSaving}
        discarding={discarding}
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
              ready={text !== null && !saving && !discarding && !unsaved}
              hint={
                saving || discarding
                  ? ""
                  : unsaved
                    ? "Bấm Lưu nháp trước, rồi mới gửi được bản vừa sửa."
                    : null
              }
            />
          )}
          <form action={discard} className="flex flex-wrap items-center gap-3">
            {unsaved && !discarding && !saving ? (
              <ConfirmSubmitButton
                objectLabel="nháp"
                consequence="Chữ chưa lưu trong ô soạn sẽ mất, không lấy lại được."
                confirmLabel="Bỏ"
                pending={discarding}
                triggerClassName={btn}
              />
            ) : (
              <button
                type="submit"
                disabled={discarding || saving}
                className={btn}
              >
                {discarding ? "Đang bỏ nháp…" : "Bỏ nháp"}
              </button>
            )}
            <Status state={discardState} />
          </form>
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
  /**
   * Vì sao chưa gửi được, đọc lên cho trình đọc màn hình vì nút bị khoá không nhận focus. Chuỗi rỗng: không có gì để nói,
   * nhưng cũng không hiện lại lời báo của lần gửi trước; null: hiện lời báo của lần gửi gần nhất.
   */
  hint: string | null;
}) {
  const [state, action, pending] = useActionState(
    online(
      requestSendAction.bind(null, workspaceId, conversationId, draftId),
      "Mất kết nối tới máy chủ nên chưa rõ yêu cầu gửi đã tới hay chưa. Bấm lại không làm tin gửi hai lần.",
    ),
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
        state={hint === null ? state : { message: hint, error: false, runs: 0 }}
      />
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
    online(
      cancelActionAction.bind(null, workspaceId, conversationId, actionId),
      LOST,
    ),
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
    online(
      resolveUnknownAction.bind(
        null,
        workspaceId,
        conversationId,
        actionId,
        "sent",
      ),
      LOST,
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
