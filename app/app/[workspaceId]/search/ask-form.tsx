"use client";

import { useActionState } from "react";

import { FieldError, fieldErrorProps } from "@/app/_components/field-error";
import {
  outcomeOfRuns,
  useActionForm,
} from "@/app/_components/use-action-form";
import { MAX_QUESTION_CHARS } from "@/src/ai/limits";

import type { BoundFormAction } from "@/app/_components/action-state";
import type { AskState } from "./actions";
import { AnswerView } from "./answer-view";
import { ASK_FORM_KEYS, askFormSchema } from "./ask-schema";

const initial: AskState = {
  answer: null,
  message: null,
  error: false,
  citations: [],
  runs: 0,
};

export function AskForm({
  submitAction,
}: {
  submitAction: BoundFormAction<AskState>;
}) {
  const [state, action, pending] = useActionState(submitAction, initial);
  // "Không trả lời được" không phải lỗi (không đánh dấu ô, không báo lỗi chung) nhưng người dùng sẽ diễn đạt lại câu hỏi:
  // coi như kết quả `error` với `useActionForm` chỉ để GIỮ câu đã gõ qua lần form reset của React (D-149); thông điệp lý
  // do vẫn hiện như kết quả (`result`). `error: null` và không có lỗi theo ô nên không sinh lỗi hiện ra.
  const base = outcomeOfRuns(state);
  const unanswered = state.runs > 0 && !state.error && state.answer === null;
  const f = useActionForm(
    askFormSchema,
    ASK_FORM_KEYS,
    unanswered ? { ...base, status: "error" } : base,
    pending,
  );
  // Kết quả (câu trả lời, lý do không trả lời) chỉ hiện khi khớp lần gửi gần nhất: gửi sai ở client hoặc đang hỏi lại
  // thì kết quả cũ của câu hỏi trước biến mất, không đứng cạnh câu hỏi mới.
  const result = f.settled && !state.error;
  return (
    <div className="flex flex-col gap-3">
      <form
        action={action}
        onSubmit={f.onSubmit}
        className="flex flex-col gap-2"
      >
        <label htmlFor="ask-q" className="font-medium">
          Câu hỏi
        </label>
        <textarea
          id="ask-q"
          name="question"
          required
          maxLength={MAX_QUESTION_CHARS}
          rows={3}
          // Giữ câu hỏi đã gõ khi server từ chối (React đặt lại form khi action xong — D-149).
          defaultValue={f.kept?.question ?? ""}
          className="rounded border border-border p-2"
          {...fieldErrorProps(
            f.idOf("question"),
            f.fe.question,
            f.general ? f.statusId : undefined,
          )}
        />
        <FieldError id={f.idOf("question")} message={f.fe.question} />
        <div>
          <button
            type="submit"
            disabled={pending}
            className="rounded border border-border px-3 py-1 disabled:opacity-60"
          >
            {pending ? "Đang hỏi…" : "Hỏi"}
          </button>
        </div>
      </form>
      <div id={f.statusId} role="status" aria-live="polite">
        {f.general && <p className="text-danger">{f.general}</p>}
        {result && state.message && (
          <p className="text-muted-foreground">{state.message}</p>
        )}
        {result && state.answer !== null && (
          <AnswerView answer={state.answer} citations={state.citations} />
        )}
      </div>
    </div>
  );
}
