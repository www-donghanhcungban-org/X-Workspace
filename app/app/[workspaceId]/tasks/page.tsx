import Link from "next/link";
import { notFound } from "next/navigation";

import { can } from "@/src/auth/permissions";
import { loadEnv, processEnv } from "@/src/config/env";
import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { TASK_LABELS } from "@/src/tasks/labels";
import { CONSENT_TEXT } from "@/src/workspaces/consent";

import {
  confirmBindingAction,
  revokeBindingAction,
  startPairingAction,
} from "./actions";
import {
  ConfirmBindingForm,
  PairingForm,
  RefreshTasksButton,
  RevokeBindingForm,
} from "./forms";

export const metadata = { title: "Giao việc cho Hermes — X-Workspace" };

export default async function TasksPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  if (!can(workspace.role, "tasks.manage")) notFound();
  const cfg = loadEnv(processEnv());
  const configured = cfg.HERMES_WORKSPACE_ID === workspaceId;
  const enabled = configured && cfg.AGENT_TASKS_ENABLED === "true";
  const [bindings, tasks] = configured
    ? await Promise.all([
        getContainer().services.tasks.listBindings({
          actorId: user.id,
          workspaceId,
        }),
        getContainer().services.tasks.listTasks({
          actorId: user.id,
          workspaceId,
        }),
      ])
    : [[], []];
  return (
    <main className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold">Giao việc cho Hermes</h1>
        <p className="mt-2 text-muted-foreground">
          Liên kết Telegram cá nhân để giao việc, xem tiến độ và yêu cầu dừng.
          Bản nền dành cho owner của workspace này.
        </p>
      </header>
      {!enabled ? (
        <p className="rounded border border-border p-4">
          Workspace chưa bật kết nối Hermes và Telegram. Người quản trị máy chủ
          cần cấu hình runtime chuyên dụng và bot trước khi liên kết. Lịch sử đã
          có vẫn được giữ để đối soát.
        </p>
      ) : (
        <>
          <section
            aria-labelledby="task-scope"
            className="rounded border border-border p-4"
          >
            <h2 id="task-scope" className="font-semibold">
              Phạm vi hiện tại
            </h2>
            <p className="mt-2">
              Chỉ nhận văn bản trong hội thoại riêng đã liên kết. Hermes dùng
              công cụ theo quyền được cấu hình ở máy chạy; hãy giao việc trong
              phạm vi đã chuẩn bị cho runtime đó.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Mã việc và trạng thái được gửi qua bot; kết quả đầy đủ xem ở trang
              này. Cần bật đồng ý AI đám mây tại{" "}
              <Link
                href={`/app/${workspaceId}`}
                className="text-primary underline"
              >
                Tổng quan workspace
              </Link>{" "}
              trước khi thực thi. Công việc được kiểm tra theo lịch khoảng một
              phút.
            </p>
          </section>
          <RefreshTasksButton />
          <section aria-labelledby="task-pair">
            <h2 id="task-pair" className="mb-3 text-lg font-semibold">
              Liên kết tài khoản Telegram
            </h2>
            <PairingForm
              submitAction={startPairingAction.bind(null, workspaceId)}
            />
            <ul className="mt-4 flex flex-col gap-4">
              {bindings.map((b) => (
                <li key={b.id} className="rounded border border-border p-4">
                  <p className="font-medium">
                    {b.state === "active"
                      ? "Đã liên kết"
                      : b.state === "observed"
                        ? "Đã nhận mã, chờ bạn xác nhận"
                        : b.state === "revoked"
                          ? "Đã thu hồi"
                          : b.state === "expired"
                            ? "Mã liên kết đã hết hạn"
                            : "Đang chờ tin nhắn chứa mã"}
                  </p>
                  {b.senderId && (
                    <p className="mt-2 break-all text-sm">
                      Telegram user ID: <code>{b.senderId}</code> · Chat ID:{" "}
                      <code>{b.chatId}</code>
                    </p>
                  )}
                  {b.state === "observed" && (
                    <ConfirmBindingForm
                      submitAction={confirmBindingAction.bind(
                        null,
                        workspaceId,
                        b.id,
                      )}
                      consentText={CONSENT_TEXT.agent_tasks}
                    />
                  )}
                  {(b.state === "active" ||
                    b.state === "observed" ||
                    b.state === "pending") && (
                    <RevokeBindingForm
                      submitAction={revokeBindingAction.bind(
                        null,
                        workspaceId,
                        b.id,
                      )}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="task-commands">
            <h2 id="task-commands" className="text-lg font-semibold">
              Giao việc trong Telegram
            </h2>
            <p className="mt-2">
              Nhắn <code>/task Phân tích yêu cầu sau và đề xuất kế hoạch…</code>{" "}
              hoặc gửi văn bản thường. Dùng <code>/status mã-việc</code>,{" "}
              <code>/cancel mã-việc</code> và <code>/help</code>.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Sửa hoặc chuyển tiếp tin nhắn không thay đổi công việc. Bản nền
              chưa hỗ trợ giao việc qua nhóm, tệp đính kèm, Zalo hay phê duyệt
              công cụ qua chat.
            </p>
          </section>
        </>
      )}
      <section aria-labelledby="task-list">
        <h2 id="task-list" className="text-lg font-semibold">
          Công việc gần đây
        </h2>
        {tasks.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            Chưa có công việc để hiển thị.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {tasks.map((t) => (
              <li key={t.id} className="rounded border border-border p-4">
                <Link
                  href={`/app/${workspaceId}/tasks/${t.id}`}
                  className="break-all font-medium text-primary underline"
                >
                  {t.id}
                </Link>
                <p className="mt-1">{TASK_LABELS[t.state]}</p>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                  {t.prompt?.slice(0, 200) ?? "Nội dung đã hết thời hạn lưu."}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
