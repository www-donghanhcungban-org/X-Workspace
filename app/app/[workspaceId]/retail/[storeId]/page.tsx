import Link from "next/link";
import { notFound } from "next/navigation";
import { ForbiddenError, NotFoundError } from "@/src/auth/errors";
import { FeatureDisabledError } from "@/src/modules/require-feature";
import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { setStoreGrantAction } from "../actions";
import { GrantButton } from "../forms";
export const metadata = { title: "Phân quyền cửa hàng — X-Workspace" };
export default async function AccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string; storeId: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
}) {
  const { workspaceId, storeId } = await params;
  const { user } = await requireWorkspace(workspaceId);
  const { after } = await searchParams;
  if (Array.isArray(after)) notFound();
  const base = `/app/${workspaceId}/retail`;
  const { store, people, next } = await getContainer()
    .services.retailStores.access(
      { workspaceId, actorId: user.id },
      storeId,
      after,
    )
    .catch((e: unknown) => {
      if (
        e instanceof FeatureDisabledError ||
        e instanceof NotFoundError ||
        e instanceof ForbiddenError
      )
        notFound();
      throw e;
    });
  return (
    <main className="flex flex-col gap-4">
      <Link href={base} className="text-primary underline">
        Danh sách cửa hàng
      </Link>
      <h1 className="break-words text-xl font-semibold">
        Phân quyền · {store.name} ({store.code})
      </h1>
      <p>
        Chủ và quản trị viên xem được mọi cửa hàng. Thu hồi quyền trực tiếp vẫn
        giữ quyền được cấp qua vùng.
      </p>
      {!store.active && (
        <p>Cửa hàng đã ngừng hoạt động. Bạn chỉ có thể thu hồi quyền.</p>
      )}
      {people.length === 0 ? (
        <p>Không có thành viên thường trên trang này.</p>
      ) : (
        <ul className="divide-y divide-border rounded border border-border">
          {people.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0 break-words">
                <strong>{p.name}</strong>
                <p className="text-sm text-muted-foreground">{p.email}</p>
                <p className="text-sm">
                  {p.grant ? "Đã cấp trực tiếp" : "Chưa cấp trực tiếp"}
                </p>
              </div>
              {(store.active || p.grant) && (
                <GrantButton
                  submitAction={setStoreGrantAction.bind(
                    null,
                    workspaceId,
                    storeId,
                    p.id,
                    !p.grant,
                  )}
                  granted={!!p.grant}
                  name={p.email}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {after && (
        <Link href={`${base}/${storeId}`} className="text-primary underline">
          Trang đầu
        </Link>
      )}
      {next && (
        <Link
          href={`${base}/${storeId}?after=${encodeURIComponent(next)}`}
          className="text-primary underline"
        >
          Trang tiếp
        </Link>
      )}
    </main>
  );
}
