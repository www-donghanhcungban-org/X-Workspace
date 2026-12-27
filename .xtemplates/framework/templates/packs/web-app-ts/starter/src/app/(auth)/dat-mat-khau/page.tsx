import type { Metadata } from "next";
import Link from "next/link";
import { PasswordForm } from "../../../components/password-form.tsx";
import { getAuth } from "../../../server/auth.ts";
import { readLink } from "../../../server/inbox.ts";

export const metadata: Metadata = { title: "Đặt mật khẩu" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const token = String((await searchParams).token ?? "");
  // Chỉ đọc, không dùng mất liên kết: máy quét thư mở trước liên kết thì người nhận vẫn đặt được mật khẩu.
  const owner = await readLink(await getAuth(), token);
  return (
    <>
      <h1 className="font-title text-heading font-semibold tracking-tight">
        {owner ? "Đặt mật khẩu" : "Liên kết không dùng được"}
      </h1>
      {owner ? (
        <PasswordForm token={token} {...owner} />
      ) : (
        <p className="mt-2 text-muted">
          Liên kết đã dùng hoặc đã quá 1 giờ.{" "}
          <Link className="font-medium text-accent underline underline-offset-4" href="/quen-mat-khau">
            Gửi liên kết mới
          </Link>
        </p>
      )}
    </>
  );
}
