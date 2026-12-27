import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "../../../components/auth-form.tsx";
import { currentUser } from "../../../server/session.ts";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function SignInPage() {
  if (await currentUser()) redirect("/");
  return <SignInForm />;
}
