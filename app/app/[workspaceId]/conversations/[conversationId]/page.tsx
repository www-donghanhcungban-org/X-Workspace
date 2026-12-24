import { randomUUID } from "node:crypto";

import Link from "next/link";
import { notFound } from "next/navigation";

import {
  EVIDENCE_LABEL,
  STATE_LABEL,
  blockLabel,
  errorLabel,
} from "@/src/actions/labels";
import { AI_ANSWER_LABEL } from "@/src/ai/labels";
import { NotFoundError } from "@/src/auth/errors";
import {
  NEEDS_HUMAN_LABEL,
  type ReplyContext,
} from "@/src/conversations/reply-context";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { can } from "@/src/auth/permissions";
import { formatDateTime } from "@/src/format/intl";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import {
  CancelButton,
  DiscardButton,
  DraftEditor,
  NewReply,
  ResolveButtons,
  SendButton,
} from "./forms";

export const metadata = { title: "Hội thoại — X-Workspace" };

const utc = formatDateTime;

/** Vì sao nháp chưa sửa được: chỉ nhắc huỷ khi còn huỷ được. */
function lockedReason(state: string): string {
  if (state === "send_unknown")
    return "Chưa rõ tin này đã tới khách hay chưa nên chưa sửa được. Hãy kiểm trên nền tảng rồi nhờ quản trị xác nhận ở Lịch sử gửi.";
  if (state === "cancel_requested")
    return "Đang chờ kết quả huỷ gửi, xong thì sửa được.";
  return "Nháp này đang chờ gửi. Muốn sửa thì huỷ gửi trước, ở Lịch sử gửi.";
}

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ workspaceId: string; conversationId: string }>;
}) {
  const { workspaceId, conversationId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const { services } = getContainer();
  const thread = await services.threads
    .get({ actorId: user.id, workspaceId, conversationId })
    .catch((e: unknown) => {
      if (e instanceof NotFoundError) notFound();
      throw e;
    });
  const outbound = await services.workspaces.getOutbound({
    actorId: user.id,
    workspaceId,
  });

  // Ngữ cảnh vừa để cảnh báo vừa cấp `revision` cho nút gửi (D-142): không có ngữ cảnh thì không có nút gửi. Quyền và sự
  // tồn tại hội thoại đã được kiểm ở `threads.get`; lỗi duy nhất chấp nhận được ở đây là module tắt. Mọi lỗi khác ném
  // tiếp, không nuốt.
  let replyContext: ReplyContext | null = null;
  try {
    replyContext = await services.replyContext.build({
      actorId: user.id,
      workspaceId,
      conversationId,
    });
  } catch (e) {
    if (!(e instanceof FeatureDisabledError)) throw e;
  }

  const canReply = can(workspace.role, "inbox.reply");
  const canResolve = can(workspace.role, "actions.resolve");
  const open = thread.drafts.find((d) => d.status === "open") ?? null;
  const live = open
    ? thread.actions.find(
        (a) =>
          a.draftId === open.id &&
          [
            "queued",
            "dispatching",
            "send_unknown",
            "cancel_requested",
          ].includes(a.state),
      )
    : undefined;
  // Khoá lũy đẳng cho lần gửi này: cùng một lần dựng trang thì cùng khoá, nên bấm đúp không gửi hai lần.
  const idempotencyKey = randomUUID();
  // Người duyệt phải nhìn chính đích và lịch sử đã tạo revision trên nút gửi, kể cả khi có tin đến giữa hai lần đọc.
  const c = replyContext?.target ?? thread.conversation;
  const visibleMessages = replyContext?.history ?? thread.messages;
  const truncated = replyContext?.coverage.truncated ?? thread.truncated;

  return (
    <main className="flex flex-col gap-6">
      <div>
        <Link
          href={`/app/${workspaceId}/conversations`}
          className="text-primary underline"
        >
          ← Hội thoại
        </Link>
        <h1 className="mt-2 text-xl font-semibold">{c.participantName}</h1>
        <p className="text-sm text-muted-foreground">
          {c.accountName} ({c.platform})
        </p>
      </div>

      {truncated && (
        <p className="text-muted-foreground">Chỉ hiện các tin mới nhất.</p>
      )}
      {visibleMessages.length === 0 ? (
        <p className="text-muted-foreground">
          Chưa có tin nào trong hội thoại này.
        </p>
      ) : (
        <ol className="flex flex-col gap-2" aria-label="Tin nhắn">
          {visibleMessages.map((m) => (
            <li
              key={m.id}
              className={`max-w-prose rounded border border-border p-3 ${m.direction === "outgoing" ? "self-end" : "self-start"}`}
            >
              <div className="text-sm text-muted-foreground">
                {m.direction === "outgoing" ? "Đã gửi" : m.author} ·{" "}
                <time dateTime={m.sentAt.toISOString()}>{utc(m.sentAt)}</time>
              </div>
              {/* Nội dung do bên ngoài gửi: văn bản thuần (React tự escape). */}
              <p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p>
              {m.attachmentType !== null && (
                <p role="note" className="mt-1 text-sm text-muted-foreground">
                  Tin này có tệp đính kèm ({m.attachmentType}); hệ thống chưa
                  đọc nội dung tệp, hãy xem trực tiếp trên nền tảng trước khi
                  trả lời.
                </p>
              )}
            </li>
          ))}
        </ol>
      )}

      {canReply &&
        replyContext !== null &&
        replyContext.needsHuman.length > 0 && (
          <section
            aria-labelledby="needs-human-title"
            className="rounded border border-border p-3"
          >
            <h2 id="needs-human-title" className="font-medium">
              Cần xem trước khi trả lời
            </h2>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {replyContext.needsHuman.map((reason) => (
                <li key={reason}>{NEEDS_HUMAN_LABEL[reason]}</li>
              ))}
            </ul>
          </section>
        )}

      {canReply && (
        <section aria-labelledby="reply-title" className="flex flex-col gap-3">
          <h2 id="reply-title" className="text-lg font-medium">
            Trả lời
          </h2>
          {!outbound.enabled && (
            <p role="note" className="rounded border border-border p-3">
              Gửi tin đang tắt cho workspace này: bạn vẫn soạn và lưu nháp được,
              nhưng yêu cầu gửi sẽ bị chặn cho tới khi chủ workspace bật gửi và
              hệ thống cho phép gửi thật.
            </p>
          )}
          {replyContext === null && open && !live && (
            <p role="note" className="rounded border border-border p-3">
              Hộp thư chưa được bật cho workspace này nên chưa thể yêu cầu gửi:
              bạn vẫn lưu hoặc bỏ nháp được.
            </p>
          )}
          {open === null && (
            <NewReply
              workspaceId={workspaceId}
              conversationId={conversationId}
            />
          )}
          {open?.source === "ai" && (
            <p className="text-sm text-muted-foreground">
              {AI_ANSWER_LABEL}: nháp này do AI gợi ý, có thể sai. Hãy đối chiếu
              với tin của khách rồi sửa trước khi yêu cầu gửi; AI không tự gửi.
            </p>
          )}
          {open && (
            <DraftEditor
              key={`${open.id}-${open.currentVersion}`}
              workspaceId={workspaceId}
              conversationId={conversationId}
              draft={open}
              locked={live ? lockedReason(live.state) : null}
            />
          )}
          {open && !live && (
            <div className="flex flex-wrap gap-4">
              {/* Không có ngữ cảnh (module tắt) thì không có gì để người duyệt xem, nên không có nút gửi (D-142). */}
              {replyContext && (
                <SendButton
                  workspaceId={workspaceId}
                  conversationId={conversationId}
                  draftId={open.id}
                  draftVersion={open.currentVersion}
                  contextRevision={replyContext.revision}
                  idempotencyKey={idempotencyKey}
                />
              )}
              <DiscardButton
                workspaceId={workspaceId}
                conversationId={conversationId}
                draftId={open.id}
              />
            </div>
          )}
        </section>
      )}

      {thread.actions.length > 0 && (
        <section
          aria-labelledby="actions-title"
          className="flex flex-col gap-3"
        >
          <h2 id="actions-title" className="text-lg font-medium">
            Lịch sử gửi
          </h2>
          <ul className="flex flex-col gap-2">
            {thread.actions.map((a) => (
              <li key={a.id} className="rounded border border-border p-3">
                <div className="font-medium">{STATE_LABEL[a.state]}</div>
                <div className="text-sm text-muted-foreground">
                  Nháp phiên bản {a.draftVersion} ·{" "}
                  <time dateTime={a.createdAt.toISOString()}>
                    {utc(a.createdAt)}
                  </time>
                </div>
                {a.evidence && <p>{EVIDENCE_LABEL[a.evidence]}</p>}
                {a.state === "blocked" && <p>{blockLabel(a.blockedReason)}</p>}
                {a.state === "failed" && <p>{errorLabel(a.errorCode)}</p>}
                {a.state === "send_unknown" && (
                  <p>
                    Hệ thống không chắc tin đã đi hay chưa nên sẽ không tự gửi
                    lại, tránh gửi trùng cho khách. Yêu cầu cũ vẫn có thể hoàn
                    tất muộn; không gửi lại khi chưa xác minh được kết quả.
                    {a.reconcileResult === "not_found" &&
                      " Đã đối soát nhưng chưa thấy tin trong hội thoại."}
                    {a.reconcileResult === "incomplete" &&
                      " Đã đối soát nhưng mới đọc được một phần lịch sử hội thoại nên chưa thể kết luận tin có đi hay không; hãy kiểm trên nền tảng rồi chọn kết quả."}
                    {a.reconcileResult === "ambiguous" &&
                      " Có nhiều tin cùng nội dung (hoặc tin đã gắn với thao tác khác) nên hệ thống không tự xác nhận; hãy kiểm trên nền tảng rồi chọn kết quả."}
                  </p>
                )}
                {canReply &&
                  (a.state === "queued" || a.state === "dispatching") && (
                    <CancelButton
                      workspaceId={workspaceId}
                      conversationId={conversationId}
                      actionId={a.id}
                    />
                  )}
                {canResolve && a.state === "send_unknown" && (
                  <ResolveButtons
                    workspaceId={workspaceId}
                    conversationId={conversationId}
                    actionId={a.id}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
