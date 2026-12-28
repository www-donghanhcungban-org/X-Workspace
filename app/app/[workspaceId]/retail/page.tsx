import Link from "next/link";
import { notFound } from "next/navigation";
import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { createStoreAction } from "./actions";
import { CreateStoreForm } from "./forms";
export const metadata = { title: "Cửa hàng — X-Workspace" };
export default async function StoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
}) {
  const { workspaceId } = await params;
  const { user } = await requireWorkspace(workspaceId);
  const { after } = await searchParams;
  if (Array.isArray(after)) notFound();
  const base = `/app/${workspaceId}/retail`;
  const result = await getContainer()
    .services.retailStores.list({ workspaceId, actorId: user.id }, after)
    .catch((e: unknown) => {
      if (e instanceof FeatureDisabledError) return null;
      if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound();
      throw e;
    });
  if (!result)
    return (
      <main>
        <h1 className="text-xl font-semibold">Cửa hàng</h1>
        <p>Module cửa hàng bán lẻ đang tắt.</p>
      </main>
    );
  const { stores, next, manage } = result;
  return (
    <main className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Cửa hàng</h1>
        {manage && (
          <Link className="text-primary underline" href={`${base}/import`}>
            Nhập CSV bán lẻ
          </Link>
        )}
      </div>
      {manage && (
        <CreateStoreForm
          submitAction={createStoreAction.bind(null, workspaceId)}
          workspaceId={workspaceId}
        />
      )}
      {stores.length === 0 ? (
        <p>
          {after
            ? "Không còn cửa hàng ở trang này."
            : manage
              ? "Chưa có cửa hàng. Tạo mã trước khi nhập CSV."
              : "Bạn chưa được cấp quyền xem cửa hàng nào đang hoạt động."}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded border border-border">
          {stores.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <h2 className="font-medium break-words">{s.name}</h2>
                <code className="break-all text-sm text-muted-foreground">
                  {s.code}
                </code>
                {!s.active && <span> · Đã ngừng hoạt động</span>}
              </div>
              {manage && (
                <Link
                  className="text-primary underline"
                  href={`${base}/${s.id}`}
                  aria-label={`Phân quyền cho ${s.name} (${s.code})`}
                >
                  Phân quyền
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4">
        {after && (
          <Link className="text-primary underline" href={base}>
            Trang đầu
          </Link>
        )}
        {next && (
          <Link
            className="text-primary underline"
            href={`${base}?after=${next}`}
          >
            Trang tiếp
          </Link>
        )}
      </div>
    </main>
  );
}
