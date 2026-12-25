// Sinh câu SQL tạo bảng từ khai báo. Kết quả được commit thành migration; máy không tự sửa bảng lúc chạy.
import type { Field, Resource } from "../resources/define.ts";

const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`;

const TYPES: Record<Field["kind"], string> = { text: "text", note: "text", money: "bigint", date: "date", choice: "text" };

function check(name: string, field: Field): string {
  if (field.kind === "money") return `${name} BETWEEN 0 AND 999999999999999`;
  if (field.kind === "choice") return `${name} IN (${Object.keys(field.options).map(quote).join(", ")})`;
  return field.kind === "date" ? "" : `length(${name}) BETWEEN 1 AND ${field.max}`;
}

export function createTable(resource: Resource): string {
  const table = resource.name;
  const columns = Object.entries(resource.fields).map(([name, field]) => {
    const rule = check(`"${name}"`, field);
    return `  "${name}" ${TYPES[field.kind]}${field.optional ? "" : " NOT NULL"}${rule ? ` CHECK (${rule})` : ""},`;
  });
  return `-- ${resource.label}: sinh bằng \`pnpm db:new ${table}\`.
CREATE TABLE "${table}" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT app.current_org() REFERENCES organizations (id) ON DELETE CASCADE,
${columns.join("\n")}
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ${table}_org_recent ON "${table}" (org_id, created_at DESC, id);
ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;
CREATE POLICY ${table}_same_org ON "${table}" USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO app_rw;
`;
}
