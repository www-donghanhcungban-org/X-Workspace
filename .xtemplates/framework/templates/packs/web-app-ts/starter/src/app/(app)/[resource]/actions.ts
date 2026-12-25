"use server";

import { revalidatePath } from "next/cache";
import type { ShownOrgId } from "../../../components/shown-org.tsx";
import { findResource } from "../../../resources/index.ts";
import { getDb } from "../../../server/db.ts";
import { type Outcome, removeRecord, saveRecord } from "../../../server/records.ts";
import { requireMember } from "../../../server/session.ts";

export interface FormState {
  status: Outcome["status"] | "idle" | "failed";
  values: Record<string, string>;
  errors?: Record<string, string>;
}

// Server Action là địa chỉ công khai: mọi tham số do trình duyệt gửi, nên kiểm lại phiên, quyền và kiểu ở đây.
async function guarded(
  resourceName: unknown,
  sameOrg: boolean,
  run: (name: string) => Promise<Outcome>,
): Promise<Outcome | { status: "failed" }> {
  if (typeof resourceName !== "string" || !findResource(resourceName)) return { status: "forbidden" };
  // Trang mở từ trước khi người dùng chuyển tổ chức: từ chối, kẻo dữ liệu của tổ chức cũ được ghi sang tổ chức mới.
  if (!sameOrg) return { status: "conflict" };
  try {
    const outcome = await run(resourceName);
    if (outcome.status === "ok") revalidatePath(`/${resourceName}`);
    return outcome;
  } catch (error) {
    // Không ghi nội dung lỗi của cơ sở dữ liệu: nó có thể chứa giá trị người dùng vừa nhập.
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
    console.error(JSON.stringify({ event: "record_action_failed", resource: resourceName, code }));
    return { status: "failed" };
  }
}

/** `openedIn` lấy từ `useShownOrg()`, không lấy từ trang: kiểu `ShownOrgId` giữ điều đó. */
export async function saveAction(
  resourceName: string,
  openedIn: ShownOrgId,
  target: { id: string; version: number } | null,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const member = await requireMember();
  const resource = findResource(resourceName);
  const values: Record<string, string> = {};
  for (const key of Object.keys(resource?.fields ?? {})) {
    const value = form.get(key);
    values[key] = typeof value === "string" ? value : "";
  }
  const safeTarget = target ? { id: String(target.id), version: Number(target.version) } : undefined;
  const outcome = await guarded(resourceName, openedIn === member.orgId, async () =>
    resource ? saveRecord(await getDb(), member, resource, values, safeTarget) : { status: "forbidden" },
  );
  return { ...outcome, values };
}

export async function removeAction(resourceName: string, openedIn: ShownOrgId, id: string): Promise<FormState> {
  const member = await requireMember();
  const resource = findResource(resourceName);
  const outcome = await guarded(resourceName, openedIn === member.orgId, async () =>
    resource ? removeRecord(await getDb(), member, resource, String(id)) : { status: "forbidden" },
  );
  return { ...outcome, values: {} };
}
