import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LinkForm } from "../../../components/link-form.tsx";
import { currentUser } from "../../../server/session.ts";

export const metadata: Metadata = { title: "Tạo tài khoản" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/");
  return <LinkForm title="Tạo tài khoản">Nhập email của bạn. Chúng tôi gửi một liên kết để bạn đặt mật khẩu.</LinkForm>;
}
