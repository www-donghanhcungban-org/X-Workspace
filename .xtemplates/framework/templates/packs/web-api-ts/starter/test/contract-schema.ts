// Bộ so dùng chung khi đối chiếu contract/openapi.json: contract.test.ts kiểm server thật, prototype.test.ts kiểm bộ
// giả lập của prototype. Một bộ so cho cả hai để hai phía không hiểu hợp đồng theo hai cách.
// Giới hạn của bộ so (AUD-TEST-086) ghi ở đầu contract.test.ts.
import { readFileSync } from "node:fs";

export type Schema = {
  $ref?: string;
  type?: string;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
};
export type Op = {
  parameters?: { name: string; in: string; schema: { pattern?: string } }[];
  requestBody?: { content: Record<string, { schema: Schema }> };
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
};
export type Doc = {
  paths: Record<string, Record<string, Op>>;
  components: { schemas: Record<string, Schema> };
};

export const load = (f: string): Doc =>
  JSON.parse(readFileSync(new URL(`../contract/${f}`, import.meta.url), "utf8")) as Doc;
export const current = load("openapi.json");

export function resolve(doc: Doc, s: Schema): Schema {
  return s.$ref ? resolve(doc, doc.components.schemas[s.$ref.split("/").pop() ?? ""] ?? {}) : s;
}

export function conforms(schema: Schema, value: unknown, at: string): string[] {
  const s = resolve(current, schema);
  const kind = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  if (s.type && s.type !== kind) return [`${at}: cần ${s.type}, nhận ${kind}`];
  const out: string[] = [];
  if (kind === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of s.required ?? []) {
      if (!Object.hasOwn(obj, key)) out.push(`${at}.${key}: thiếu`);
    }
    for (const [key, field] of Object.entries(s.properties ?? {})) {
      if (Object.hasOwn(obj, key)) out.push(...conforms(field, obj[key], `${at}.${key}`));
    }
  }
  if (s.items && Array.isArray(value)) {
    for (const [i, v] of value.entries()) out.push(...conforms(s.items, v, `${at}[${i}]`));
  }
  return out;
}

export function schemaFor(path: string, method: string, status: number): Schema {
  const s = current.paths[path]?.[method]?.responses[String(status)]?.content?.["application/json"]?.schema;
  if (!s) throw new Error(`${method} ${path} ${status}: không có trong contract`);
  return s;
}
