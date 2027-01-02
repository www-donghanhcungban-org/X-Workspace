import Link from "next/link";

import { can } from "@/src/auth/permissions";
import { RETAIL_IMPORT_KINDS } from "@/src/db/schema";
import { CSV_COLUMNS } from "@/src/retail/csv";
import { csvTemplate } from "@/src/retail/csv-template";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { importRetailCsvAction } from "./actions";
import { ImportForm } from "./forms";

export const metadata = { title: "Nhập CSV bán lẻ — X-Workspace" };

const KIND_LABEL = {
  sales: "Doanh số theo ngày",
  stock: "Tồn kho theo ngày",
} as const;

export default async function RetailImportPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const states = await getContainer().services.modules.read({
    workspaceId,
    actorId: user.id,
  });
  const enabled = states.some((s) => s.id === "retail.stores" && s.enabled);
  const canImport = can(workspace.role, "retail.scope_manage");
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Nhập CSV bán lẻ</h1>
      {!enabled ? (
        <p>
          Module cửa hàng bán lẻ đang tắt.{" "}
          <Link
            href={`/app/${workspaceId}/modules`}
            className="text-primary underline"
          >
            Bật ở mục Module
          </Link>{" "}
          để nhập dữ liệu.
        </p>
      ) : !canImport ? (
        <p className="text-muted-foreground">
          Chỉ chủ hoặc quản trị workspace nhập được dữ liệu cửa hàng.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Nhập doanh số hoặc tồn kho theo cửa hàng, ngày và mã hàng. Nếu có
            một dòng sai, cả tệp bị từ chối và không có gì được ghi; sửa tệp rồi
            gửi lại. Nhập lại đúng tệp đã nhập thì không tạo trùng. Mã cửa hàng
            phải là mã đã khai ở workspace và còn hoạt động. Ngày theo dạng
            YYYY-MM-DD; số lượng, tồn và doanh thu là số nguyên (doanh thu tính
            bằng đồng). Cùng cửa hàng, ngày và mã hàng đã có thì được cập nhật
            theo tệp mới.
          </p>
          <Link
            className="text-primary underline"
            href={`/app/${workspaceId}/retail`}
          >
            Xem hoặc tạo mã cửa hàng
          </Link>
          <section aria-labelledby="retail-template" className="text-sm">
            <h2 id="retail-template" className="font-medium">
              Tệp mẫu
            </h2>
            <p className="text-muted-foreground">
              Dòng đầu là tiêu đề, đúng tên và đủ các cột. Chép mẫu dưới đây vào
              bảng tính rồi thay bằng dữ liệu thật.
            </p>
            {RETAIL_IMPORT_KINDS.map((kind) => (
              <div
                key={kind}
                role="group"
                aria-label={`Mẫu CSV ${KIND_LABEL[kind].toLowerCase()}, cột ${CSV_COLUMNS[kind].join(", ")}`}
                className="mt-2"
              >
                <p>{KIND_LABEL[kind]}</p>
                <pre className="rounded border border-border p-2 wrap-anywhere whitespace-pre-wrap">
                  {csvTemplate(kind)}
                </pre>
              </div>
            ))}
          </section>
          <ImportForm
            submitAction={importRetailCsvAction.bind(null, workspaceId)}
          />
        </>
      )}
    </main>
  );
}
