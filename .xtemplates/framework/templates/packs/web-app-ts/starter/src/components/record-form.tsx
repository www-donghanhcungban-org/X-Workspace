"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { type FormState, removeAction, saveAction } from "../app/(app)/[resource]/actions.ts";
import type { Field as Definition, Resource } from "../resources/define.ts";
import { toInput } from "../resources/values.ts";
import type { StoredRecord } from "../server/records.ts";
import { useShownOrg } from "./shown-org.tsx";
import { Button } from "./ui/button.tsx";
import { Dialog } from "./ui/dialog.tsx";
import { Field } from "./ui/field.tsx";

const START: FormState = { status: "idle", values: {} };
const MESSAGES: Partial<Record<FormState["status"], string>> = {
  forbidden: "Bạn không có quyền làm việc này.",
  conflict: "Dữ liệu này hoặc tổ chức của bạn vừa thay đổi. Hãy đóng lại, tải lại trang rồi thử lại.",
  invalid: "Có ô chưa hợp lệ. Hãy sửa các ô được đánh dấu.",
  failed: "Chưa lưu được vì lỗi hệ thống. Hãy thử lại sau ít phút.",
};

const Alert = ({ status }: { status: FormState["status"] }) => (
  <p role="alert" className="text-danger empty:hidden">
    {MESSAGES[status]}
  </p>
);

function control(name: string, field: Definition, value: string) {
  const shared = { name, label: field.label, hint: field.hint, optional: field.optional, defaultValue: value };
  if (field.kind === "note") return { ...shared, as: "textarea" as const, maxLength: field.max };
  if (field.kind === "choice") {
    const blank: Record<string, string> = field.optional ? { "": "Chưa chọn" } : {};
    return { ...shared, as: "select" as const, options: { ...blank, ...field.options } };
  }
  if (field.kind === "money") return { ...shared, inputMode: "numeric" as const, autoComplete: "off" };
  if (field.kind === "date") return { ...shared, type: "date" };
  return { ...shared, type: field.format ?? "text", maxLength: field.max };
}

/** Nút mở form thêm hoặc sửa; form dựng hoàn toàn từ khai báo tài nguyên. */
export function RecordForm({ resource, record }: { resource: Resource; record?: StoredRecord }) {
  const [open, setOpen] = useState(false);
  const verb = record ? "Sửa" : "Thêm";
  return (
    <>
      {record ? (
        <Button tone="ghost" onClick={() => setOpen(true)} aria-label={`Sửa ${name(resource, record)}`}>
          <Pencil className="size-4" aria-hidden /> Sửa
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden /> Thêm {resource.singular}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen} title={`${verb} ${resource.singular}`}>
        <FormBody resource={resource} onDone={() => setOpen(false)} {...(record ? { record } : {})} />
      </Dialog>
    </>
  );
}

const name = (resource: Resource, record: StoredRecord): string =>
  String(record.values[Object.keys(resource.fields)[0] ?? ""] ?? resource.singular);

interface BodyProps {
  resource: Resource;
  record?: StoredRecord;
  onDone: () => void;
}

function FormBody({ resource, record, onDone }: BodyProps) {
  const orgId = useShownOrg();
  const target = record ? { id: record.id, version: record.version } : null;
  const [state, submit, busy] = useActionState(async (previous: FormState, form: FormData) => {
    const next = await saveAction(resource.name, orgId, target, previous, form);
    if (next.status === "ok") onDone();
    return next;
  }, START);
  return (
    <form action={submit} className="-mb-panel grid gap-4" noValidate>
      <Alert status={state.status} />
      {Object.entries(resource.fields).map(([key, field]) => (
        <Field
          key={`${key}:${state.values[key] ?? ""}`}
          {...control(key, field, state.values[key] ?? toInput(field, record?.values[key]))}
          error={state.errors?.[key]}
        />
      ))}
      {/* Dính đáy hộp thoại: form dài vẫn luôn thấy nút Lưu. */}
      <div className="sticky -bottom-panel -mx-panel grid border-t border-line bg-surface px-panel py-4">
        <Button type="submit" busy={busy}>
          {busy ? "Đang lưu…" : "Lưu"}
        </Button>
      </div>
    </form>
  );
}

export function RemoveButton({ resource, record }: { resource: Resource; record: StoredRecord }) {
  const orgId = useShownOrg();
  const [open, setOpen] = useState(false);
  const [state, submit, busy] = useActionState(async () => {
    const next = await removeAction(resource.name, orgId, record.id);
    if (next.status === "ok") setOpen(false);
    return next;
  }, START);
  const label = name(resource, record);
  return (
    <>
      <Button tone="ghost" className="text-muted" onClick={() => setOpen(true)} aria-label={`Xoá ${label}`}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={`Xoá ${label}?`} description="Không khôi phục được sau khi xoá.">
        <form action={submit} className="grid gap-4">
          <Alert status={state.status} />
          <div className="flex justify-end gap-3">
            <Button tone="quiet" onClick={() => setOpen(false)}>
              Giữ lại
            </Button>
            <Button type="submit" tone="danger" busy={busy}>
              Xoá
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
