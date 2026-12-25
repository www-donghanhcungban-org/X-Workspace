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
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Email này đã có tài khoản. Hãy đăng nhập.",
};

/** Gọi qua HTTP để giới hạn số lần thử của máy chủ có hiệu lực. Trả `null` khi thành công, ngược lại là lời báo lỗi. */
export async function callAuth(action: string, body: Record<string, string>): Promise<string | null> {
  try {
    const response = await fetch(`/api/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    if (response.status === 429) return "Bạn đã thử quá nhiều lần. Hãy đợi ít lâu rồi thử lại.";
    const { code } = (await response.json()) as { code?: string };
    return MESSAGES[code ?? ""] ?? "Chưa thực hiện được. Hãy kiểm tra lại thông tin.";
  } catch {
    return "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.";
  }
}

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const creating = mode === "sign-up";
  const [state, submit, busy] = useActionState(
    async (_: { email: string; name: string; error: string | null }, form: FormData) => {
      const read = (key: string): string => String(form.get(key) ?? "");
      const email = read("email").trim();
      const name = read("name").trim();
      const error = await callAuth(`${mode}/email`, { email, password: read("password"), ...(creating ? { name } : {}) });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cố ý tải lại cả trang để bỏ trạng thái phiên cũ
      if (error === null) window.location.assign("/");
      return { email, name, error };
    },
    { email: "", name: "", error: null },
  );
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{creating ? "Tạo tài khoản" : "Đăng nhập"}</h1>
      <form action={submit} className="mt-6 grid gap-4">
        <p role="alert" className="text-danger empty:hidden">
          {state.error}
        </p>
        {creating ? (
          <Field
            key={`n${state.name}`}
            label="Họ tên"
            name="name"
            autoComplete="name"
            maxLength={120}
            defaultValue={state.name}
          />
        ) : null}
        <Field
          key={`e${state.email}`}
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
        />
        <Field
          label="Mật khẩu"
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? 12 : undefined}
          hint={creating ? "Ít nhất 12 ký tự. Một câu dễ nhớ là tốt nhất." : undefined}
        />
        <Button type="submit" busy={busy} className="mt-2">
          {creating ? "Tạo tài khoản" : "Đăng nhập"}
        </Button>
      </form>
      <p className="mt-6 text-muted">
        {creating ? "Đã có tài khoản? " : "Chưa có tài khoản? "}
        <Link className="font-medium text-accent underline underline-offset-4" href={creating ? "/dang-nhap" : "/dang-ky"}>
          {creating ? "Đăng nhập" : "Tạo tài khoản"}
        </Link>
      </p>
    </>
  );
}
