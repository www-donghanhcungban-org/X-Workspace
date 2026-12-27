import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordForm, RemoveButton } from "../../../components/record-form.tsx";
import { Badge } from "../../../components/ui/badge.tsx";
import { Button, buttonClass } from "../../../components/ui/button.tsx";
import { Field } from "../../../components/ui/field.tsx";
import { DataTable } from "../../../components/ui/table.tsx";
import { allows } from "../../../resources/define.ts";
import { findResource } from "../../../resources/index.ts";
import { show, toneOf } from "../../../resources/values.ts";
import { getDb } from "../../../server/db.ts";
import { listRecords } from "../../../server/records.ts";
import { requireMember } from "../../../server/session.ts";

interface Props {
  params: Promise<{ resource: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}
const one = (value: string | string[] | undefined): string => (Array.isArray(value) ? value[0] : value) ?? "";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: findResource((await params).resource)?.label ?? "Không tìm thấy" };
}

export default async function ResourcePage({ params, searchParams }: Props) {
  const [{ resource: name }, query, member] = await Promise.all([params, searchParams, requireMember()]);
  const resource = findResource(name);
  if (!resource || !allows(resource, "read", member.role)) notFound();
  const search = one(query.q);
  const list = await listRecords(await getDb(), member, resource, { search, page: Number(one(query.page)) });
  // Chưa có gì để đếm hay tìm: màn trống chỉ nên có một việc để làm.
  const untouched = list.total === 0 && !search;
  const canWrite = allows(resource, "write", member.role);
  const canRemove = allows(resource, "remove", member.role);
  // Ghi chú dài làm bảng khó đọc nên xem trong form; người chỉ xem không có form thì đọc ở bảng.
  const shown = Object.entries(resource.fields).filter(([, field]) => field.kind !== "note" || !canWrite);
  const pageLink = (page: number): string =>
    `/${name}?${new URLSearchParams({ ...(search ? { q: search } : {}), page: String(page) })}`;

  return (
    <div className="grid gap-section">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-title text-title font-semibold tracking-tight">{resource.label}</h1>
          {untouched ? null : (
            <p className="mt-1 text-muted">
              {list.total} {resource.singular}
              {search ? ` khớp “${search}”` : ""}
            </p>
          )}
        </div>
        {canWrite ? <RecordForm resource={resource} /> : null}
      </header>
      {resource.search.length > 0 && !untouched ? (
        <search>
          <Form action={`/${name}`} className="flex items-end gap-3">
            <div className="grow sm:max-w-sm">
              <Field
                label={`Tìm ${resource.singular}`}
                type="search"
                name="q"
                defaultValue={search}
                optionalMark={false}
                optional
              />
            </div>
            <Button type="submit" tone="quiet">
              Tìm
            </Button>
          </Form>
        </search>
      ) : null}
      <section
        aria-label={`Danh sách ${resource.singular}`}
        className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
      >
        {list.records.length > 0 ? (
          <DataTable
            caption={resource.label}
            columns={shown.map(([key, field]) => ({
              key,
              label: field.label,
              numeric: field.kind === "money",
              long: field.kind === "note",
            }))}
            rows={list.records.map((record) => ({
              id: record.id,
              cells: Object.fromEntries(
                shown.map(([key, field]) => {
                  const tone = toneOf(field, record.values[key]);
                  const text = show(field, record.values[key]);
                  return [
                    key,
                    tone ? (
                      <Badge key={key} tone={tone}>
                        {text}
                      </Badge>
                    ) : (
                      text
                    ),
                  ];
                }),
              ),
              actions:
                canWrite || canRemove ? (
                  <span className="inline-flex">
                    {canWrite ? <RecordForm resource={resource} record={record} /> : null}
                    {canRemove ? <RemoveButton resource={resource} record={record} /> : null}
                  </span>
                ) : null,
            }))}
          />
        ) : (
          <div className="px-6 py-16 text-center">
            <p className="text-lead font-medium">{search ? "Không có kết quả" : `Chưa có ${resource.singular} nào`}</p>
            <p className="mt-1 text-muted">
              {search
                ? "Thử từ ngắn hơn hoặc xoá ô tìm."
                : canWrite
                  ? "Bấm nút Thêm ở trên để bắt đầu."
                  : "Người có quyền ghi sẽ thêm ở đây."}
            </p>
          </div>
        )}
      </section>
      {list.pages > 1 ? (
        <nav aria-label="Phân trang" className="flex items-center justify-between">
          {list.page > 1 ? (
            <Link className={buttonClass("quiet")} href={pageLink(list.page - 1)}>
              Trang trước
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Trang {list.page} trên {list.pages}
          </span>
          {list.page < list.pages ? (
            <Link className={buttonClass("quiet")} href={pageLink(list.page + 1)}>
              Trang sau
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
