// Contract: (1) contract/openapi.json không đổi KHÔNG tương thích so với contract/baseline.json (bản đã phát hành):
// không bỏ đường/phương thức/mã phản hồi thành công, không bỏ trường bắt buộc của phản hồi, không đổi kiểu, không thêm
// trường bắt buộc vào request. Thêm mới thì được; phát hành bản mới → chép openapi.json đè baseline.json trong cùng PR.
// (2) Phản hồi thật của server có đủ trường bắt buộc đúng kiểu như openapi.json khai.
//
// Giới hạn đã biết (AUD-TEST-086) — bộ so này là tập con của OpenAPI, KHÔNG bắt được:
// - phản hồi: `responseBreaks` chỉ đi theo thuộc tính trong `required` (và `items`) — đổi kiểu/bỏ thuộc tính TUỲ CHỌN mà
//   client cũ vẫn đọc, thu hẹp/đổi `enum`, đổi `format`/`pattern`/`nullable`, thêm giá trị client cũ không biết;
// - request: thắt chặt ràng buộc (`enum`, `maxLength`, `minimum`, `pattern`, `additionalProperties: false`);
// - `oneOf`/`anyOf`/`allOf`, `headers`, tham số path/query, content type khác `application/json`, mã phản hồi mới;
// - `conforms` (khi chạy, ở contract-schema.ts) kiểm trường bắt buộc và `type` của các trường khai báo có mặt, chỉ trên các phản hồi test gọi tới.
// Cần đủ hơn → dùng bộ so OpenAPI chuyên dụng (vd oasdiff) ở CI của dự án; review diff `contract/` vẫn bắt buộc.
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, withTenant } from "../src/db.ts";
import { noteLockId } from "../src/server.ts";
import { conforms, current, type Doc, load, resolve, type Schema, schemaFor } from "./contract-schema.ts";
import {
  call,
  dropDatabase,
  type Fresh,
  freshDatabase,
  loginAs,
  loginBurst,
  seedTenant,
  serve,
} from "./helpers.ts";

const baseline = load("baseline.json");

function bodySchema(
  doc: Doc,
  part: { content?: Record<string, { schema: Schema }> } | undefined,
): Schema | null {
  const s = part?.content?.["application/json"]?.schema;
  return s ? resolve(doc, s) : null;
}

// Trả danh sách vi phạm khi `next` không còn đáp ứng được người dùng của `prev` (phản hồi) — đệ quy theo thuộc tính.
function responseBreaks(prev: Schema | null, next: Schema | null, at: string): string[] {
  if (!prev) return [];
  if (!next) return [`${at}: mất schema`];
  const p = resolve(baseline, prev);
  const n = resolve(current, next);
  if (p.type !== n.type) return [`${at}: đổi kiểu ${p.type} → ${n.type}`];
  const out: string[] = [];
  for (const key of p.required ?? []) {
    if (!(n.required ?? []).includes(key)) out.push(`${at}.${key}: không còn bắt buộc/bị bỏ`);
    out.push(...responseBreaks(p.properties?.[key] ?? null, n.properties?.[key] ?? null, `${at}.${key}`));
  }
  if (p.items) out.push(...responseBreaks(p.items, n.items ?? null, `${at}[]`));
  return out;
}

// Request: client cũ gửi theo `prev` phải còn hợp lệ với `next` — không thêm trường bắt buộc, không đổi kiểu trường đã
// có (kể cả trường tuỳ chọn, đệ quy theo thuộc tính và phần tử mảng).
function requestBreaks(prev: Schema | null, next: Schema | null, at: string): string[] {
  if (!next) return [];
  const n = resolve(current, next);
  const p = prev ? resolve(baseline, prev) : null;
  if (p && p.type !== n.type) return [`${at}: request đổi kiểu ${p.type} → ${n.type}`];
  const added = (n.required ?? []).filter((k) => !(p?.required ?? []).includes(k));
  const out = added.map((k) => `${at}.${k}: request thêm trường bắt buộc`);
  for (const [key, sub] of Object.entries(p?.properties ?? {})) {
    const nextSub = n.properties?.[key];
    if (nextSub) out.push(...requestBreaks(sub, nextSub, `${at}.${key}`));
  }
  if (p?.items && n.items) out.push(...requestBreaks(p.items, n.items, `${at}[]`));
  return out;
}

function breakingChanges(): string[] {
  const out: string[] = [];
  for (const [path, ops] of Object.entries(baseline.paths)) {
    for (const [method, op] of Object.entries(ops)) {
      const next = current.paths[path]?.[method];
      if (!next) {
        out.push(`${method.toUpperCase()} ${path}: bị bỏ`);
        continue;
      }
      const at = `${method.toUpperCase()} ${path}`;
      out.push(
        ...requestBreaks(bodySchema(baseline, op.requestBody), bodySchema(current, next.requestBody), at),
      );
      for (const [code, resp] of Object.entries(op.responses)) {
        if (!next.responses[code]) {
          out.push(`${at} ${code}: mã phản hồi bị bỏ`);
          continue;
        }
        out.push(
          ...responseBreaks(
            bodySchema(baseline, resp),
            bodySchema(current, next.responses[code]),
            `${at} ${code}`,
          ),
        );
      }
    }
  }
  return out;
}

describe("contract tĩnh", () => {
  it("không thay đổi không tương thích so với baseline", () => {
    expect(breakingChanges()).toEqual([]);
  });
});

describe("contract khi chạy", () => {
  let fresh: Fresh;
  let db: Db;
  let owner: Db;
  let base: string;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, owner } = fresh = await freshDatabase());
    ({ base, close } = await serve(db));
  });

  afterAll(async () => {
    await close();
    await dropDatabase(fresh);
  });

  it("mọi phản hồi khớp schema đã khai", async () => {
    const t = await seedTenant(owner, "c");
    const checks: [string, string, string, unknown?][] = [
      ["/healthz", "get", "/healthz"],
      ["/readyz", "get", "/readyz"],
      ["/v1/login", "post", "/v1/login", { email: t.email, password: t.password }],
      ["/v1/login", "post", "/v1/login", { email: t.email, password: "sai" }],
      ["/v1/notes", "get", "/v1/notes"], // không token → 401
    ];
    const problems: string[] = [];
    for (const [spec, method, path, body] of checks) {
      const r = await call(base, method.toUpperCase(), path, body);
      problems.push(...conforms(schemaFor(spec, method, r.status), r.json, `${method} ${path} ${r.status}`));
    }
    const token = await loginAs(base, t);
    const created = await call(base, "POST", "/v1/notes", { body: "c" }, token);
    problems.push(...conforms(schemaFor("/v1/notes", "post", created.status), created.json, "post notes"));
    const bad = await call(base, "POST", "/v1/notes", { body: "" }, token);
    problems.push(...conforms(schemaFor("/v1/notes", "post", bad.status), bad.json, "post notes 422"));
    const list = await call(base, "GET", "/v1/notes", undefined, token);
    problems.push(...conforms(schemaFor("/v1/notes", "get", list.status), list.json, "get notes"));
    const one = await call(base, "GET", `/v1/notes/${String(created.json.id)}`, undefined, token);
    problems.push(...conforms(schemaFor("/v1/notes/{id}", "get", one.status), one.json, "get note"));
    const missing = await call(
      base,
      "GET",
      "/v1/notes/00000000-0000-4000-8000-000000000000",
      undefined,
      token,
    );
    problems.push(
      ...conforms(schemaFor("/v1/notes/{id}", "get", missing.status), missing.json, "get note 404"),
    );
    for (const [who, status] of [
      [token, 200],
      [undefined, 401],
    ] as const) {
      const left = await call(base, "POST", "/v1/logout", undefined, who);
      expect(left.status).toBe(status);
      problems.push(...conforms(schemaFor("/v1/logout", "post", status), left.json, `post logout ${status}`));
    }
    expect(problems).toEqual([]);
    expect([created.status, bad.status, list.status, one.status, missing.status]).toEqual([
      201, 422, 200, 200, 404,
    ]);
  });

  it("gửi lại ghi chú: 400, 409 và 422 khớp schema đã khai", async () => {
    const t = await seedTenant(owner, "k");
    const token = await loginAs(base, t);
    const key = "00000000-0000-4000-8000-00000000c0de";
    const post = async (body: string, id: string) => {
      const res = await fetch(`${base}/v1/notes`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": id,
        },
        body: JSON.stringify({ body }),
      });
      const json: unknown = await res.json();
      return { status: res.status, problems: conforms(schemaFor("/v1/notes", "post", res.status), json, id) };
    };
    const busy = await withTenant(db, t.id, async (tx) => {
      await sql`SELECT pg_advisory_xact_lock(${noteLockId(t.id, t.userId, key)}::bigint)`.execute(tx);
      return post("k", key);
    });
    const seen = [await post("k", "not-a-uuid"), busy, await post("k", key), await post("khác", key)];
    expect(seen.map((r) => r.status)).toEqual([400, 409, 201, 422]);
    expect(seen.flatMap((r) => r.problems)).toEqual([]);
  });

  // Hợp đồng rộng hơn server thì client sinh từ hợp đồng gửi dạng bị 400; hẹp hơn thì server nhận thứ chưa khai.
  it("pattern của Idempotency-Key trong hợp đồng nhận đúng những dạng server nhận", async () => {
    const t = await seedTenant(owner, "p");
    const token = await loginAs(base, t);
    const header = current.paths["/v1/notes"]?.post?.parameters?.find((p) => p.name === "Idempotency-Key");
    const declared = new RegExp(header?.schema.pattern ?? "(?!)");
    const uuid = "00000000-0000-4000-8000-00000000beef";
    const forms = [
      uuid,
      uuid.toUpperCase(),
      `"${uuid}"`,
      `"${uuid}`,
      `${uuid}"`,
      `'${uuid}'`,
      `{${uuid}}`,
      `${uuid}0`,
      "not-a-uuid",
    ];
    const served: [string, boolean][] = [];
    for (const form of forms) {
      const res = await fetch(`${base}/v1/notes`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": form,
        },
        body: JSON.stringify({ body: "p" }),
      });
      served.push([form, res.status !== 400]);
    }
    expect(served).toEqual(forms.map((form) => [form, declared.test(form)]));
    expect(served.filter(([, ok]) => ok).map(([form]) => form)).toEqual(forms.slice(0, 3));
  });

  it("đăng nhập quá tải (503 busy) khớp schema đã khai", async () => {
    const t = await seedTenant(owner, "d");
    const small = await serve(db, { loginConcurrency: 1 });
    try {
      const busy = (await loginBurst(small.base, t, 4)).filter((r) => r.status === 503);
      expect(busy.length).toBeGreaterThan(0);
      for (const r of busy) {
        expect(conforms(schemaFor("/v1/login", "post", 503), r.json, "post login 503")).toEqual([]);
      }
    } finally {
      await small.close();
    }
  });
});
