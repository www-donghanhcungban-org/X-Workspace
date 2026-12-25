import { notFound, redirect } from "next/navigation";
import { allows } from "../resources/define.ts";
import { resources } from "../resources/index.ts";
import { requireMember } from "../server/session.ts";

/** Trang đầu là tài nguyên đầu tiên mà người dùng được xem. */
export default async function HomePage() {
  const member = await requireMember();
  const first = resources.find((resource) => allows(resource, "read", member.role));
  if (!first) notFound();
  redirect(`/${first.name}`);
}
