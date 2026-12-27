import type { ReactNode } from "react";

export interface Column {
  key: string;
  label: string;
  /** Số căn phải để so hàng dễ. */
  numeric?: boolean;
  /** Chữ dài: được ngắt giữa chữ để đường dẫn không đẩy bảng ra ngoài khung. Cột ngắn thì không, kẻo số tiền bị bẻ đôi. */
  long?: boolean;
}
export interface TableRow {
  id: string;
  cells: Record<string, ReactNode>;
  actions?: ReactNode;
}

/**
 * Bảng dữ liệu. Khung chứa hẹp thì mỗi hàng thành một khối có nhãn; đo theo khung chứ không theo màn hình, vì thanh bên chiếm chỗ.
 * Nội dung vẫn quá rộng thì cuộn ngang, không cắt mất nút ở cột cuối.
 */
export function DataTable({ caption, columns, rows }: { caption: string; columns: Column[]; rows: TableRow[] }) {
  const hasActions = rows.some((row) => row.actions);
  return (
    <div className="@container relative overflow-x-auto">
      <table className="block w-full @4xl:table">
        <caption className="sr-only">{caption}</caption>
        <thead className="sr-only @4xl:not-sr-only @4xl:table-header-group">
          <tr className="border-b border-line text-small text-muted">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-4 py-row font-medium ${column.numeric ? "text-right" : "text-left"}`}
              >
                {column.label}
              </th>
            ))}
            {hasActions ? (
              <th scope="col" className="px-4 py-row">
                <span className="sr-only">Thao tác</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="block divide-y divide-line @4xl:table-row-group">
          {rows.map((row) => (
            <tr key={row.id} className="block px-4 py-row @4xl:table-row @4xl:p-0">
              {columns.map((column, index) => (
                <td
                  key={column.key}
                  className={`flex justify-between gap-6 py-1 @4xl:table-cell @4xl:px-4 @4xl:py-row ${column.numeric ? "@4xl:text-right whitespace-nowrap tabular-nums" : ""} ${index === 0 ? "font-semibold @max-4xl:text-lead @4xl:font-medium" : ""}`}
                >
                  {index > 0 ? (
                    <span className="text-muted @4xl:hidden" aria-hidden>
                      {column.label}
                    </span>
                  ) : null}
                  <span
                    className={`min-w-0 ${column.long ? "wrap-anywhere" : "break-words"} ${index > 0 ? "text-right @4xl:text-inherit" : ""}`}
                  >
                    {row.cells[column.key]}
                  </span>
                </td>
              ))}
              {hasActions ? (
                <td className="flex justify-end pt-1 @max-4xl:-mr-4 @4xl:table-cell @4xl:py-0 @4xl:pr-2 @4xl:pl-4 @4xl:text-right">
                  {row.actions}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
