"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useActionState, useSyncExternalStore } from "react";

import type { FormActionState } from "./action-state";

type FormAction = (
  prev: FormActionState,
  data: FormData,
) => Promise<FormActionState>;

/**
 * Khi mất kết nối, báo lỗi tại form để giữ chữ đang soạn. Lỗi server và chuyển trang
 * có `digest` vẫn đi tiếp đến Next.js. Hàm client cũng tránh việc trình duyệt tự POST
 * trước khi React tải xong mã.
 */
export const online =
  (action: FormAction, lost: string) =>
  async (prev: FormActionState, data: FormData): Promise<FormActionState> => {
    try {
      return await action(prev, data);
    } catch (e) {
      if (e instanceof Error && "digest" in e) throw e;
      return {
        message: unstable_isUnrecognizedActionError(e) ? NEW_VERSION : lost,
        error: true,
        runs: prev.runs + 1,
      };
    }
  };

export const LOST =
  "Mất kết nối tới máy chủ nên chưa rõ thao tác đã chạy hay chưa. Chép lại chữ chưa lưu nếu có, rồi tải lại trang để xem.";

/** Tab mở từ bản cũ cần tải lại vì server không còn nhận mã action đó. */
const NEW_VERSION =
  "Ứng dụng vừa có bản mới nên thao tác chưa chạy. Chép lại chữ chưa lưu nếu có, rồi tải lại trang.";

/** Cho form có khoá yêu cầu (FE-FORM-007): gửi lại nguyên nội dung là an toàn. */
export const RETRY_LOST =
  "Mất kết nối tới máy chủ nên chưa rõ đã lưu hay chưa. Gửi lại nguyên nội dung sẽ không tạo bản thứ hai.";

const never = () => () => {};
/** `false` ở HTML của server và tới khi trang chạy xong mã. */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const initial: FormActionState = { message: null, error: false, runs: 0 };

/**
 * Chỉ cho gửi khi React đã gắn onSubmit để lưu lại giá trị các ô khi có lỗi.
 * Trong lúc đợi phản hồi, ô đang gửi cần chỉ đọc vì React sẽ đặt lại form.
 */
export function useOnlineForm(serverAction: FormAction, lost = LOST) {
  const hydrated = useHydrated();
  const [state, action, pending] = useActionState(
    online(serverAction, lost),
    initial,
  );
  return { state, action, pending, disabled: !hydrated || pending };
}

/**
 * FE-FORM-007: giữ form (và khoá yêu cầu trong đó) khi mất phản hồi, thay vì để biên lỗi gỡ form. Trước khi trang
 * chạy xong mã thì trả nguyên server action để React vẫn gửi được bằng POST thường (D-194).
 */
export function useKeepFormOnLost<S>(
  serverAction: (prev: S, data: FormData) => Promise<S>,
  failed: (prev: S, message: string) => S,
) {
  const hydrated = useHydrated();
  if (!hydrated) return serverAction;
  return async (prev: S, data: FormData): Promise<S> => {
    try {
      return await serverAction(prev, data);
    } catch (e) {
      if (e instanceof Error && "digest" in e) throw e;
      return failed(
        prev,
        unstable_isUnrecognizedActionError(e) ? NEW_VERSION : RETRY_LOST,
      );
    }
  };
}
