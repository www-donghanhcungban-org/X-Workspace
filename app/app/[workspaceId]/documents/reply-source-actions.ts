"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  failedActionState,
  type FormActionState,
} from "@/app/_components/action-state";
import { NotFoundError } from "@/src/auth/errors";
import { REPLY_SOURCE_KINDS, type ReplySourceKind } from "@/src/db/schema";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

/** Tham số bind của Server Action do trình duyệt gửi lại nên vẫn là đầu vào không tin được. */
const Input = z.object({
  target: z.object({ type: z.enum(["evidence", "decision"]), id: z.uuid() }),
  kind: z.enum(REPLY_SOURCE_KINDS).nullable(),
});

/** Cho phép nói một nguồn với khách (`kind`), hoặc đưa về nội bộ (`kind` null). Quyền kiểm ở dịch vụ. */
export async function setReplySourceAction(
  workspaceId: string,
  target: { type: "evidence" | "decision"; id: string },
  kind: ReplySourceKind | null,
  prev: FormActionState,
): Promise<FormActionState> {
  const { user } = await requireWorkspace(workspaceId);
  const runs = prev.runs + 1;
  const parsed = Input.safeParse({ target, kind });
  if (!parsed.success) return failedActionState(runs, new NotFoundError());
  const input = {
    actorId: user.id,
    workspaceId,
    target: parsed.data.target,
  };
  const { replySources } = getContainer().services;
  try {
    if (parsed.data.kind === null) await replySources.withdraw(input);
    else await replySources.allow({ ...input, kind: parsed.data.kind });
  } catch (e) {
    return failedActionState(runs, e);
  }
  // Danh sách nằm ở trang tài liệu và trang dự án.
  revalidatePath(`/app/${workspaceId}`, "layout");
  return {
    message:
      parsed.data.kind === null
        ? "Đã đưa nguồn về nội bộ."
        : "Đã cho phép dùng nguồn này khi trả lời khách.",
    error: false,
    runs,
  };
}
