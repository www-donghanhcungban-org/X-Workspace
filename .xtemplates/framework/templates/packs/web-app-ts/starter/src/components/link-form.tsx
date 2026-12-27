"use client";

import Link from "next/link";
import { type ReactNode, useActionState } from "react";
import { type LinkState, requestLink } from "../app/(auth)/actions.ts";
import { Button } from "./ui/button.tsx";
import { Field } from "./ui/field.tsx";

function answer({ status, email, minutes, local }: LinkState): string {
  if (status === "invalid") return "Email chưa đúng, ví dụ ten@congty.vn.";
  if (status === "wait") return `Đã gửi nhiều thư quá. Hãy tìm thư cũ trong hộp thư, hoặc đợi ${minutes} phút rồi thử lại.`;
  if (local) return "Bản dev chưa gửi thư thật. Mở liên kết ở cửa sổ đang chạy pnpm dev, hoặc trong thư mục .data/mail/.";
  return `Liên kết đang được gửi tới ${email}, dùng được trong 1 giờ. Chưa thấy sau vài phút thì xem mục thư rác.`;
}

/** Hỏi email rồi gửi liên kết đặt mật khẩu; đăng ký và quên mật khẩu dùng chung. */
export function LinkForm({ title, children }: { title: string; children: ReactNode }) {
  const [state, submit, busy] = useActionState(requestLink, { status: "idle", email: "" });
  const sent = state.status === "sent";
  return (
    <>
      <h1 className="font-title text-heading font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted">{children}</p>
      <form action={submit} className="mt-6 grid gap-4">
        <p role={sent ? "status" : "alert"} className={sent ? "font-medium" : "text-danger empty:hidden"}>
          {state.status === "idle" ? null : answer(state)}
        </p>
        <Field
          key={state.email}
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          defaultValue={state.email}
        />
        <Button type="submit" busy={busy} className="mt-2">
          Gửi liên kết
        </Button>
      </form>
      <p className="mt-6 text-muted">
        Đã có mật khẩu?{" "}
        <Link className="font-medium text-accent underline underline-offset-4" href="/dang-nhap">
          Đăng nhập
        </Link>
      </p>
    </>
  );
}
