import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "../../../components/auth-form.tsx";
import { currentUser } from "../../../server/session.ts";

export const metadata: Metadata = { title: "Tạo tài khoản" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/");
  return <AuthForm mode="sign-up" />;
}
