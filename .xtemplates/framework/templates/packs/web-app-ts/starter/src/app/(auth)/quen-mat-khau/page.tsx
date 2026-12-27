import type { Metadata } from "next";
import { LinkForm } from "../../../components/link-form.tsx";

export const metadata: Metadata = { title: "Quên mật khẩu" };

export default function ForgotPasswordPage() {
  return <LinkForm title="Quên mật khẩu">Nhập email của bạn để nhận liên kết đặt mật khẩu mới.</LinkForm>;
}
