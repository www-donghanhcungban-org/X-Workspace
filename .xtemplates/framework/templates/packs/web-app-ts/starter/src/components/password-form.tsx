"use client";

import { useActionState } from "react";
import { callAuth } from "./auth-form.tsx";
import { Button } from "./ui/button.tsx";
import { Field } from "./ui/field.tsx";

/** Đặt mật khẩu bằng liên kết trong thư, xong thì đăng nhập luôn. Người mới khai họ tên ở đây. */
export function PasswordForm({ token, email, newcomer }: { token: string; email: string; newcomer: boolean }) {
  const [state, submit, busy] = useActionState(
    async (_: { name: string; error: string | null }, form: FormData) => {
      const name = String(form.get("name") ?? "").trim();
      const password = String(form.get("password") ?? "");
      const error = await callAuth("reset-password", { token, newPassword: password, name });
      // Mật khẩu đã đặt xong; chưa đăng nhập được ngay thì để người dùng tự đăng nhập.
      if (error === null) {
        window.location.assign((await callAuth("sign-in/email", { email, password })) === null ? "/" : "/dang-nhap");
      }
      return { name, error };
    },
    { name: "", error: null },
  );
  return (
    <form action={submit} className="mt-6 grid gap-4">
      <p role="alert" className="text-danger empty:hidden">
        {state.error}
      </p>
      {newcomer ? (
        <Field
          key={state.name}
          label="Họ tên"
          name="name"
          autoComplete="name"
          maxLength={120}
          pattern=".*\S.*"
          defaultValue={state.name}
        />
      ) : null}
      <Field label="Email" name="email" type="email" autoComplete="username" value={email} readOnly />
      <Field
        label="Mật khẩu mới"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        hint="Ít nhất 12 ký tự. Một câu dễ nhớ là tốt nhất."
      />
      <Button type="submit" busy={busy} className="mt-2">
        Đặt mật khẩu
      </Button>
    </form>
  );
}
