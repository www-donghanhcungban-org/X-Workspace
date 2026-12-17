import Link from "next/link";
import type { ReactNode } from "react";

import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { can } from "@/src/auth/permissions";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  // Thành viên xem danh sách đã lọc. Chỉ quản trị nhập CSV.
  const retailOpen =
    can(workspace.role, "retail.store_read") &&
    (
      await getContainer().services.modules.read({
        workspaceId,
        actorId: user.id,
      })
    ).some((s) => s.id === "retail.stores" && s.enabled);
  const base = `/app/${workspace.id}`;
  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label={`Điều hướng ${workspace.name}`}
        className="flex flex-wrap items-center gap-4 border-b border-border pb-3"
      >
        <span className="font-semibold">{workspace.name}</span>
        <Link href={base} className="text-primary underline">
          Tổng quan
        </Link>
        <Link href={`${base}/inbox`} className="text-primary underline">
          Hộp thư
        </Link>
        <Link href={`${base}/conversations`} className="text-primary underline">
          Hội thoại
        </Link>
        <Link href={`${base}/documents`} className="text-primary underline">
          Tài liệu
        </Link>
        <Link href={`${base}/search`} className="text-primary underline">
          Tìm kiếm
        </Link>
        <Link href={`${base}/posts`} className="text-primary underline">
          Đăng bài
        </Link>
        <Link href={`${base}/connections`} className="text-primary underline">
          Kết nối
        </Link>
        <Link href={`${base}/modules`} className="text-primary underline">
          Module
        </Link>
        {retailOpen && (
          <Link href={`${base}/retail`} className="text-primary underline">
            Cửa hàng
          </Link>
        )}
        {retailOpen && can(workspace.role, "retail.scope_manage") && (
          <Link
            href={`${base}/retail/import`}
            className="text-primary underline"
          >
            Nhập CSV bán lẻ
          </Link>
        )}
        {can(workspace.role, "tasks.manage") && (
          <Link href={`${base}/tasks`} className="text-primary underline">
            Giao việc
          </Link>
        )}
      </nav>
      {children}
    </div>
  );
}
