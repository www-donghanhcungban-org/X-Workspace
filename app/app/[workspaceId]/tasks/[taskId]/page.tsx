import Link from "next/link";
import { notFound } from "next/navigation";

import { NotFoundError } from "@/src/auth/errors";
import { can } from "@/src/auth/permissions";
import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { isTaskTerminal, TASK_LABELS } from "@/src/tasks/labels";

import { cancelTaskAction } from "../actions";
import { CancelTaskForm, RefreshTasksButton } from "../forms";

export const metadata = { title: "Chi tiết công việc — X-Workspace" };

export default async function TaskPage({
  params,
}: {
  params: Promise<{ workspaceId: string; taskId: string }>;
}) {
  const { workspaceId, taskId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  if (!can(workspace.role, "tasks.manage")) notFound();
  const task = await getContainer()
    .services.tasks.getTask({ actorId: user.id, workspaceId, taskId })
    .catch((e: unknown) => {
      if (e instanceof NotFoundError) notFound();
      throw e;
    });
  return (
    <main className="flex flex-col gap-5">
      <Link
        href={`/app/${workspaceId}/tasks`}
        className="self-start text-primary underline"
      >
        Về danh sách giao việc
      </Link>
      <h1 className="break-all text-xl font-semibold">Công việc {task.id}</h1>
      <p role="status">{TASK_LABELS[task.state]}</p>
      {task.cancelRequestedAt && !isTaskTerminal(task.state) && (
        <p>Đã ghi nhận yêu cầu dừng. Đang chờ xác nhận trạng thái thực thi.</p>
      )}
      <RefreshTasksButton />
      <section aria-labelledby="task-input">
        <h2 id="task-input" className="text-lg font-semibold">
          Yêu cầu đã giao
        </h2>
        <pre className="mt-2 whitespace-pre-wrap break-words rounded bg-muted p-4 font-sans">
          {task.prompt ?? "Nội dung đã hết thời hạn lưu."}
        </pre>
      </section>
      {task.output && (
        <section aria-labelledby="task-output">
          <h2 id="task-output" className="text-lg font-semibold">
            Kết quả Hermes trả về
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Đây là báo cáo của agent. Hãy đối chiếu bằng chứng và kết quả kiểm
            tra trước khi xem công việc đã được nghiệm thu.
          </p>
          <pre className="mt-2 whitespace-pre-wrap break-words rounded border border-border p-4 font-sans">
            {task.output}
          </pre>
        </section>
      )}
      {task.errorCode && (
        <p className="text-sm text-muted-foreground">
          Mã tình trạng: <code>{task.errorCode}</code>. Người vận hành có thể
          đối chiếu bằng mã việc.
        </p>
      )}
      {task.state === "waiting_approval" && (
        <p>
          Hermes đang chờ phê duyệt. Bản nền chưa phê duyệt công cụ qua
          X-Workspace; hãy kiểm tra đúng run trong runtime đã cấu hình hoặc yêu
          cầu dừng.
        </p>
      )}
      {(task.state === "admission_unknown" ||
        task.state === "runtime_unknown") && (
        <p>
          Chưa đủ bằng chứng về lần chạy này. Không gửi lại cùng công việc trước
          khi người vận hành đối soát runtime.
        </p>
      )}
      {!isTaskTerminal(task.state) && (
        <CancelTaskForm
          submitAction={cancelTaskAction.bind(null, workspaceId, task.id)}
        />
      )}
    </main>
  );
}
