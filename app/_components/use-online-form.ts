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
