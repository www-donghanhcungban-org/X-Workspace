// Gửi lại `POST /v1/notes` bằng `Idempotency-Key`: một khoá một ghi chú, đúng người và đúng tenant, cả khi tranh chấp.

import { request } from "node:http";
import { type KyselyPlugin, sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser } from "../src/auth.ts";
import { createDb, type Db, withTenant } from "../src/db.ts";
import { noteLockId } from "../src/server.ts";
import {
  call,
  dropDatabase,
  type Fresh,
  freshDatabase,
  loginAs,
  seedTenant,
  serve,
  type Tenant,
} from "./helpers.ts";

let fresh: Fresh;
let db: Db;
let owner: Db;
let base: string;
let close: () => Promise<void>;
let serial = 0;

beforeAll(async () => {
  ({ db, owner } = fresh = await freshDatabase());
  ({ base, close } = await serve(db));
});

afterAll(async () => {
  await close();
  await dropDatabase(fresh);
});

function freshKey(): string {
  serial += 1;
  return `00000000-0000-4000-8000-${String(serial).padStart(12, "0")}`;
}

interface Saved {
  status: number;
  json: Record<string, unknown>;
  retryAfter: string | null;
}

async function save(token: string, body: string, key?: string, at = base): Promise<Saved> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
  if (key !== undefined) headers["idempotency-key"] = key;
  const res = await fetch(`${at}/v1/notes`, { method: "POST", headers, body: JSON.stringify({ body }) });
  return {
    status: res.status,
    json: (await res.json()) as Record<string, unknown>,
    retryAfter: res.headers.get("retry-after"),
  };
}

async function account(label: string): Promise<{ t: Tenant; token: string }> {
  const t = await seedTenant(owner, label);
  return { t, token: await loginAs(base, t) };
}

async function noteIds(t: Tenant): Promise<string[]> {
  const rows = await withTenant(db, t.id, (tx) => tx.selectFrom("notes").select("id").execute());
  return rows.map((r) => r.id);
}

async function advisoryLocks(): Promise<number> {
  const held = await sql<{ n: number }>`
    SELECT count(*)::int AS n FROM pg_locks
    WHERE locktype = 'advisory'
      AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`.execute(db);
  return held.rows[0]?.n ?? -1;
}

// Giữ khoá advisory của một lần tạo như một yêu cầu cùng khoá đang chạy dở, trong lúc `during` chạy.
async function whileInFlight<T>(t: Tenant, key: string, during: () => Promise<T>): Promise<T> {
  return withTenant(db, t.id, async (tx) => {
    await sql`SELECT pg_advisory_xact_lock(${noteLockId(t.id, t.userId, key)}::bigint)`.execute(tx);
    return during();
  });
}

// Dừng một yêu cầu ngay sau lần tra `note_requests` thứ `nth` của nó, để chèn bước của bên kia vào đúng chỗ đó.
function pauseAfterLookup(nth: number) {
  const lookups = new WeakSet<object>();
  let seen = 0;
  let reached = (): void => {};
  let resume = (): void => {};
  const paused = new Promise<void>((ok) => {
    reached = ok;
  });
  const gate = new Promise<void>((ok) => {
    resume = ok;
  });
  const plugin: KyselyPlugin = {
    transformQuery({ node, queryId }) {
      if (node.kind === "SelectQueryNode" && JSON.stringify(node).includes('"note_requests"')) {
        lookups.add(queryId);
      }
      return node;
    },
    async transformResult({ result, queryId }) {
      if (lookups.has(queryId)) {
        seen += 1;
        if (seen === nth) {
          reached();
          await gate;
        }
      }
      return result;
    },
  };
  return { plugin, paused, resume: () => resume() };
}

describe("gửi lại ghi chú", () => {
  it("gửi lại sau mất phản hồi chỉ tạo một ghi chú đúng phạm vi", async () => {
    const { t, token } = await account("retry");
    const other = await seedTenant(owner, "other");
    const key = freshKey();
    const first = await save(token, "thử", key);
    expect(first.status).toBe(201);
    // Phiên khác của cùng tài khoản vẫn là cùng người gửi.
    expect(await save(await loginAs(base, t), "thử", key)).toEqual(first);
    expect(await save(token, "khác", key)).toMatchObject({ status: 422, json: { error: "key_reused" } });
    expect((await call(base, "GET", "/v1/notes", undefined, token)).json.notes).toEqual([first.json]);
    const next = await save(token, "thử", freshKey());
    expect(next.status).toBe(201);
    expect(next.json.id).not.toBe(first.json.id);
    const email = "second@example.test";
    const userId = await createUser(owner, t.id, email, t.password);
    for (const u of [other, { ...t, email, userId }]) {
      const own = await save(await loginAs(base, u), "riêng", key);
      expect(own.status).toBe(201);
      expect(own.json.id).not.toBe(first.json.id);
    }
    const rows = await withTenant(db, other.id, (tx) => tx.selectFrom("note_requests").selectAll().execute());
    expect(rows).toHaveLength(1);
  });

  it("không có khoá thì mỗi lần gửi là một ghi chú", async () => {
    const { t, token } = await account("nokey");
    const one = await save(token, "x");
    const two = await save(token, "x");
    expect([one.status, two.status]).toEqual([201, 201]);
    expect(one.json.id).not.toBe(two.json.id);
    expect(await noteIds(t)).toHaveLength(2);
  });

  it("khoá sai dạng → 400 và không tạo gì", async () => {
    const { t, token } = await account("badkey");
    const uuid = freshKey();
    for (const bad of [
      "bad",
      "",
      `{${uuid}}`,
      `"${uuid}`,
      `${uuid}"`,
      `'${uuid}'`,
      `${uuid}0`,
      `${uuid}, ${uuid}`,
    ]) {
      expect(await save(token, "x", bad), bad).toMatchObject({ status: 400, json: { error: "invalid_key" } });
    }
    // Hai dòng header cùng tên: Node nối bằng dấu phẩy, không khoá nào được chọn ngầm.
    const twice = await new Promise<number>((ok, fail) => {
      const req = request(
        `${base}/v1/notes`,
        {
          method: "POST",
          headers: [
            ["authorization", `Bearer ${token}`],
            ["content-type", "application/json"],
            ["idempotency-key", uuid],
            ["idempotency-key", freshKey()],
          ] as unknown as string[],
        },
        (res) => {
          res.resume();
          ok(res.statusCode ?? 0);
        },
      );
      req.on("error", fail);
      req.end(JSON.stringify({ body: "x" }));
    });
    expect(twice).toBe(400);
    expect(await noteIds(t)).toEqual([]);
  });

  it("chữ hoa và dạng có ngoặc kép là cùng một khoá", async () => {
    const { t, token } = await account("forms");
    const key = `abcdef00-0000-4000-8000-${String(Date.now()).padStart(12, "0").slice(-12)}`;
    const first = await save(token, "x", key);
    expect(first.status).toBe(201);
    expect(await save(token, "x", key.toUpperCase())).toEqual(first);
    expect(await save(token, "x", `"${key}"`)).toEqual(first);
    expect(await save(token, "x", `"${key.toUpperCase()}"`)).toEqual(first);
    expect(await noteIds(t)).toHaveLength(1);
    // Khoá advisory cũng theo dạng chữ thường: yêu cầu chữ hoa đang chạy dở chặn được yêu cầu chữ thường.
    const pending = `abcdef00-0000-4000-9000-${key.slice(-12)}`;
    await whileInFlight(t, pending, async () => {
      expect((await save(token, "y", pending.toUpperCase())).status).toBe(409);
    });
  });

  it("cùng khoá đang xử lý → 409 kèm retry-after; yêu cầu đã xong vẫn phát lại được", async () => {
    const { t, token } = await account("busy");
    const key = freshKey();
    await whileInFlight(t, key, async () => {
      expect(await save(token, "x", key)).toEqual({
        status: 409,
        json: { error: "in_progress" },
        retryAfter: "1",
      });
    });
    expect(await noteIds(t)).toEqual([]);
    const first = await save(token, "x", key);
    expect(first.status).toBe(201);
    // Kết quả đã lưu không phụ thuộc khoá: bản trùng khác còn đang chạy không làm lần gửi lại này gặp 409.
    await whileInFlight(t, key, async () => {
      expect(await save(token, "x", key)).toEqual(first);
      expect((await save(token, "khác", key)).status).toBe(422);
    });
    // Khoá của người khác trong cùng tenant không chặn người này.
    const mine = freshKey();
    await whileInFlight({ ...t, userId: t.id }, mine, async () => {
      expect((await save(token, "x", mine)).status).toBe(201);
    });
  });

  it("loạt gửi đồng thời cùng khoá: một ghi chú, chỉ 201 hoặc 409, gửi lại sau đó đều là bản ấy", async () => {
    const { t, token } = await account("burst");
    const key = freshKey();
    const burst = await Promise.all(Array.from({ length: 20 }, () => save(token, "x", key)));
    expect(burst.filter((r) => r.status !== 201 && r.status !== 409)).toEqual([]);
    const ids = await noteIds(t);
    expect(ids).toHaveLength(1);
    expect(new Set(burst.filter((r) => r.status === 201).map((r) => r.json.id))).toEqual(new Set(ids));
    const later = await Promise.all(Array.from({ length: 12 }, () => save(token, "x", key)));
    expect(later.map((r) => [r.status, r.json.id])).toEqual(Array.from({ length: 12 }, () => [201, ids[0]]));
    expect(await noteIds(t)).toEqual(ids);
  });

  it("yêu cầu kia commit giữa lần tra và lúc lấy khoá: nhận lại đúng ghi chú đó", async () => {
    const { t, token } = await account("race");
    const key = freshKey();
    const { plugin, paused, resume } = pauseAfterLookup(1);
    const slow = await serve(db.withPlugin(plugin));
    try {
      const late = save(token, "đua", key, slow.base);
      await paused;
      const first = await save(token, "đua", key);
      expect(first.status).toBe(201);
      resume();
      expect(await late).toEqual(first);
      expect(await noteIds(t)).toEqual([first.json.id]);
    } finally {
      resume();
      await slow.close();
    }
  });

  it("bên ghi không lấy khoá chen vào sau lần tra lại: khoá chính chặn, 409 và không để lại ghi chú thừa", async () => {
    const { t, token } = await account("fence");
    const key = freshKey();
    const { plugin, paused, resume } = pauseAfterLookup(2);
    const slow = await serve(db.withPlugin(plugin));
    try {
      const late = save(token, "rào", key, slow.base);
      await paused;
      const stray = await withTenant(db, t.id, async (tx) => {
        const note = await tx
          .insertInto("notes")
          .values({ body: "rào", created_by: t.userId })
          .returning("id")
          .executeTakeFirstOrThrow();
        await tx
          .insertInto("note_requests")
          .values({ user_id: t.userId, request_id: key, note_id: note.id })
          .execute();
        return note.id;
      });
      resume();
      expect(await late).toEqual({ status: 409, json: { error: "in_progress" }, retryAfter: "1" });
      expect(await noteIds(t)).toEqual([stray]);
      expect(await save(token, "rào", key)).toMatchObject({ status: 201, json: { id: stray } });
    } finally {
      resume();
      await slow.close();
    }
  });

  // SERIALIZABLE có thể trả 40001 thay vì 23505 cho yêu cầu cùng khoá chạy đua: vẫn phải là 409, không phải 500 (AUD-CODE-095).
  for (const level of ["repeatable read", "serializable"]) {
    it(`mức cô lập ${level}: vẫn một ghi chú, không có 500`, async () => {
      await sql
        .raw(`ALTER DATABASE ${fresh.name} SET default_transaction_isolation TO '${level}'`)
        .execute(owner);
      const strict = createDb(fresh.url);
      const served = await serve(strict);
      try {
        const { t, token } = await account("isolation");
        // Lỗi 40001 chỉ xảy ra khi đua đủ sát: nhiều vòng và burst rộng để bài này đỏ gần như chắc chắn khi thiếu bản sửa.
        const rounds = 10;
        for (let round = 0; round < rounds; round += 1) {
          const key = freshKey();
          const burst = await Promise.all(
            Array.from({ length: 16 }, () => save(token, "x", key, served.base)),
          );
          expect(burst.filter((r) => r.status !== 201 && r.status !== 409)).toEqual([]);
          expect((await save(token, "x", key, served.base)).status).toBe(201);
        }
        expect(await noteIds(t)).toHaveLength(rounds);
      } finally {
        await served.close();
        await strict.destroy();
        await sql.raw(`ALTER DATABASE ${fresh.name} RESET default_transaction_isolation`).execute(owner);
      }
    });
  }

  it("không giữ khoá advisory sau khi trả lời, dù 201, 409 hay 422", async () => {
    const { t, token } = await account("locks");
    const key = freshKey();
    expect((await save(token, "x", key)).status).toBe(201);
    expect(await advisoryLocks()).toBe(0);
    expect((await save(token, "khác", key)).status).toBe(422);
    const other = freshKey();
    await whileInFlight(t, other, async () => {
      expect((await save(token, "x", other)).status).toBe(409);
      expect(await advisoryLocks()).toBe(1);
    });
    expect(await advisoryLocks()).toBe(0);
  });

  it("chuỗi PostgreSQL không lưu nguyên vẹn được → 422, gửi lại cùng khoá cũng 422", async () => {
    const { t, token } = await account("text");
    for (const body of ["a\ud800b", "\udc00", "a\u0000b"]) {
      const key = freshKey();
      for (let i = 0; i < 2; i += 1) {
        expect(await save(token, body, key)).toMatchObject({ status: 422, json: { error: "invalid_body" } });
      }
    }
    // Cặp thay thế đủ đôi và ký tự ngoài BMP là chuỗi hợp lệ, lưu và phát lại nguyên vẹn.
    const key = freshKey();
    const fine = await save(token, "ghi chú 📝 \ud83d\ude00", key);
    expect(fine).toMatchObject({ status: 201, json: { body: "ghi chú 📝 😀" } });
    expect(await save(token, "ghi chú 📝 😀", key)).toEqual(fine);
    expect(await noteIds(t)).toHaveLength(1);
  });

  it("xoá ghi chú thì khoá của nó đi theo; khoá ấy tạo được ghi chú mới", async () => {
    const { t, token } = await account("cascade");
    const key = freshKey();
    const first = await save(token, "x", key);
    await withTenant(db, t.id, (tx) =>
      tx.deleteFrom("notes").where("id", "=", String(first.json.id)).execute(),
    );
    expect(await withTenant(db, t.id, (tx) => tx.selectFrom("note_requests").selectAll().execute())).toEqual(
      [],
    );
    const second = await save(token, "x", key);
    expect(second.status).toBe(201);
    expect(second.json.id).not.toBe(first.json.id);
  });

  it("lược đồ: app_rw chỉ đọc và chèn; mọi khoá ngoại có index và ON DELETE tường minh", async () => {
    const grants = await sql<{ privilege: string; granted: boolean }>`
      SELECT p AS privilege, has_table_privilege('app_rw', 'note_requests', p) AS granted
      FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p`.execute(
      owner,
    );
    expect(Object.fromEntries(grants.rows.map((r) => [r.privilege, r.granted]))).toEqual({
      SELECT: true,
      INSERT: true,
      UPDATE: false,
      DELETE: false,
      TRUNCATE: false,
      REFERENCES: false,
      TRIGGER: false,
    });
    // confdeltype: r = RESTRICT, c = CASCADE; `a` (NO ACTION) là mặc định khi không ghi gì.
    const keys = await sql<{ col: string; on_delete: string; indexed: boolean; one_per_parent: boolean }>`
      SELECT a.attname AS col, c.confdeltype AS on_delete,
        EXISTS (SELECT 1 FROM pg_index i
                WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]) AS indexed,
        EXISTS (SELECT 1 FROM pg_index i
                WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
                  AND i.indisunique AND i.indnatts = 1) AS one_per_parent
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.conrelid = 'note_requests'::regclass
      ORDER BY a.attname`.execute(owner);
    expect(keys.rows).toEqual([
      { col: "note_id", on_delete: "c", indexed: true, one_per_parent: true },
      { col: "tenant_id", on_delete: "r", indexed: true, one_per_parent: false },
      { col: "user_id", on_delete: "r", indexed: true, one_per_parent: false },
    ]);
  });
});
