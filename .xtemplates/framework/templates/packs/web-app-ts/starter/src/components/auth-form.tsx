"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "./ui/button.tsx";
import { Field } from "./ui/field.tsx";

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Email hoặc mật khẩu chưa đúng.",
  INVALID_EMAIL: "Email chưa đúng, ví dụ ten@congty.vn.",
  PASSWORD_TOO_SHORT: "Mật khẩu cần ít nhất 12 ký tự.",
  PASSWORD_TOO_LONG: "Mật khẩu tối đa 128 ký tự.",
  INVALID_TOKEN: "Liên kết đã dùng hoặc hết hạn. Hãy xin liên kết mới ở màn Quên mật khẩu.",
  EMAIL_NOT_VERIFIED: "Email chưa được xác minh. Bấm Quên mật khẩu để nhận liên kết đặt lại.",
};

/** Gọi qua HTTP để giới hạn số lần thử của máy chủ có hiệu lực. Trả `null` khi thành công, ngược lại là lời báo lỗi. */
export async function callAuth(action: string, body: Record<string, string | boolean>): Promise<string | null> {
  try {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    if (response.status === 429) {
      const minutes = Math.ceil(Number(response.headers.get("retry-after")) / 60);
      return `Bạn đã thử quá nhiều lần. Hãy đợi ${minutes > 0 ? `${minutes} phút` : "ít lâu"} rồi thử lại.`;
    }
    const { code } = (await response.json()) as { code?: string };
    return MESSAGES[code ?? ""] ?? "Chưa thực hiện được. Hãy kiểm tra lại thông tin.";
  } catch {
    return "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.";
  }
}

const LINK = "font-medium text-accent underline underline-offset-4";

export function SignInForm() {
  const [state, submit, busy] = useActionState(
    async (_: { email: string; error: string | null }, form: FormData) => {
      const email = String(form.get("email") ?? "").trim();
      const error = await callAuth("sign-in/email", { email, password: String(form.get("password") ?? "") });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cố ý tải lại cả trang để bỏ trạng thái phiên cũ
      if (error === null) window.location.assign("/");
      return { email, error };
    },
    { email: "", error: null },
  );
  return (
    <>
      <h1 className="font-title text-heading font-semibold tracking-tight">Đăng nhập</h1>
      <form action={submit} className="mt-6 grid gap-4">
        <p role="alert" className="text-danger empty:hidden">
          {state.error}
        </p>
        <Field key={state.email} label="Email" name="email" type="email" autoComplete="username" defaultValue={state.email} />
        <Field label="Mật khẩu" name="password" type="password" autoComplete="current-password" />
        <Button type="submit" busy={busy} className="mt-2">
          Đăng nhập
        </Button>
      </form>
      <p className="mt-6 text-muted">
        <Link className={LINK} href="/quen-mat-khau">
          Quên mật khẩu?
        </Link>
      </p>
      <p className="mt-2 text-muted">
        Chưa có tài khoản?{" "}
        <Link className={LINK} href="/dang-ky">
          Tạo tài khoản
        </Link>
      </p>
    </>
  );
}
