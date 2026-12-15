"use server";

import { redirect } from "next/navigation";

import {
  invalidActionState,
  type FormActionState,
} from "@/app/_components/action-state";
import { formFields, parseForm } from "@/app/_components/form-schema";
import { ConflictError, ForbiddenError } from "@/src/auth/errors";
import { getContainer, requireUser } from "@/src/server/runtime";

import {
  DELETE_ACCOUNT_KEYS,
  deleteAccountFormSchema,
} from "./delete-account-schema";

export type DeleteAccountState = FormActionState;

/**
 * Xoá tài khoản của CHÍNH người đang đăng nhập (CMP-RIGHTS-007): id lấy từ phiên, không từ form; đòi nhập lại mật khẩu
 * và tích xác nhận (schema dùng chung với client, FE-FORM-001). Thành công thì chuyển về đăng nhập (phiên đã bị xoá
 * cùng tài khoản). Mật khẩu sai gắn vào ô mật khẩu; xung đột (còn người khác trong workspace…) là lỗi chung.
 */
export async function deleteAccountAction(
  prev: DeleteAccountState,
  form: FormData,
): Promise<DeleteAccountState> {
  const user = await requireUser();
  const runs = prev.runs + 1;
  const parsed = parseForm(
    deleteAccountFormSchema,
    formFields(form, DELETE_ACCOUNT_KEYS),
  );
  if (!parsed.ok) return invalidActionState(runs, parsed);
  try {
    await getContainer().services.accountRights.deleteAccount({
      userId: user.id,
      password: parsed.data.password,
    });
  } catch (e) {
    if (e instanceof ForbiddenError) {
      const message = "Mật khẩu không đúng.";
      return { message, error: true, runs, fieldErrors: { password: message } };
    }
    if (e instanceof ConflictError)
      return { message: e.message, error: true, runs };
    throw e;
  }
  redirect("/login");
}
