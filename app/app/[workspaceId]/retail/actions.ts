"use server";
import { revalidatePath } from "next/cache";
import { formFields, parseForm } from "@/app/_components/form-schema";
import { requestIdOf } from "@/app/_components/request-id";
import type { ActionOutcome } from "@/app/_components/use-action-form";
import { describeActionError } from "@/src/actions/labels";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { STORE_FIELDS, storeSchema } from "@/src/retail/store-schema";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

export interface StoreResult extends ActionOutcome {
  message?: string;
  storeId?: string;
}
function fail(e: unknown): StoreResult {
  return {
    status: "error",
    error:
      e instanceof FeatureDisabledError
        ? "Module cửa hàng đang tắt."
        : describeActionError(e),
  };
}
export async function createStoreAction(
  workspaceId: string,
  _prev: StoreResult,
  form: FormData,
): Promise<StoreResult> {
  const { user } = await requireWorkspace(workspaceId);
  const parsed = parseForm(storeSchema, formFields(form, STORE_FIELDS));
  if (!parsed.ok)
    return {
      status: "error",
      error: null,
      fieldErrors: parsed.fieldErrors,
      formError: parsed.formError,
    };
  try {
    const request = requestIdOf(form);
    const store = await getContainer().services.retailStores.create(
      { workspaceId, actorId: user.id, ...request },
      parsed.data,
    );
    // D-266: cây trang bị cắt có thể gỡ cả form và khóa gửi lại.
    if (!request.requestId) revalidatePath(`/app/${workspaceId}/retail`);
    return {
      status: "ok",
      error: null,
      message: `Đã tạo cửa hàng ${store.code}.`,
      storeId: store.id,
    };
  } catch (e) {
    return fail(e);
  }
}
export async function setStoreGrantAction(
  workspaceId: string,
  storeId: string,
  userId: string,
  enabled: boolean,
): Promise<StoreResult> {
  const { user } = await requireWorkspace(workspaceId);
  try {
    await getContainer().services.retailStores.grant(
      { workspaceId, actorId: user.id },
      storeId,
      userId,
      enabled,
    );
    revalidatePath(`/app/${workspaceId}/retail`, "layout");
    return {
      status: "ok",
      error: null,
      message: enabled
        ? "Đã cấp quyền trực tiếp."
        : "Đã thu hồi quyền trực tiếp.",
    };
  } catch (e) {
    return fail(e);
  }
}
