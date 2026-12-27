import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "../../../components/ui/button.tsx";
import { Field } from "../../../components/ui/field.tsx";
import { getDb } from "../../../server/db.ts";
import { createOrganization } from "../../../server/members.ts";
import { currentMember, currentUser } from "../../../server/session.ts";

export const metadata: Metadata = { title: "Tạo tổ chức" };

async function create(form: FormData): Promise<void> {
  "use server";
  const user = await currentUser();
  if (!user) redirect("/dang-nhap");
  const name = String(form.get("name") ?? "").trim();
  // Ô nhập đã chặn rỗng và quá dài; tới đây mà vẫn sai là yêu cầu tự chế nên chỉ quay lại form.
  if (name.length < 1 || name.length > 120) redirect("/tao-to-chuc");
  await createOrganization(await getDb(), user.id, name);
  redirect("/");
}

export default async function CreateOrganizationPage() {
  if (!(await currentUser())) redirect("/dang-nhap");
  if (await currentMember()) redirect("/");
  return (
    <>
      <h1 className="font-title text-heading font-semibold tracking-tight">Đặt tên tổ chức</h1>
      <p className="mt-2 text-muted">Dữ liệu của mỗi tổ chức tách riêng. Bạn sẽ là chủ của tổ chức này.</p>
      <form action={create} className="mt-6 grid gap-4">
        <Field label="Tên tổ chức" name="name" maxLength={120} pattern=".*\S.*" autoComplete="organization" />
        <Button type="submit" className="mt-2">
          Bắt đầu
        </Button>
      </form>
    </>
  );
}
