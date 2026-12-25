import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth.ts";
import { getDb } from "./db.ts";
import { findMember, type Member } from "./members.ts";

export const currentUser = cache(async (): Promise<{ id: string; name: string } | null> => {
  // Đọc header trước: Next nhờ đó biết trang phụ thuộc yêu cầu và không dựng sẵn lúc build.
  const requestHeaders = await headers();
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  return session ? { id: session.user.id, name: session.user.name } : null;
});

export const currentMember = cache(async (): Promise<Member | null> => {
  const user = await currentUser();
  return user ? findMember(await getDb(), user.id) : null;
});

/** Dùng ở mọi trang và Server Action cần đăng nhập; không dựa vào layout hay proxy để chặn. */
export async function requireMember(): Promise<Member> {
  if (!(await currentUser())) redirect("/dang-nhap");
  return (await currentMember()) ?? redirect("/tao-to-chuc");
}
