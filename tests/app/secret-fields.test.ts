import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

import {
  keptFields,
  secretField,
  secretKeys,
} from "@/app/_components/form-schema";

describe("secretField / secretKeys (AUD-A11Y-011)", () => {
  it("chỉ trả các khoá được khai là bí mật", () => {
    const s = z.object({ a: z.string(), b: secretField(z.string()) });
    expect([...secretKeys(s)]).toEqual(["b"]);
    expect([...secretKeys(z.object({ a: z.string() }))]).toEqual([]);
  });

  it("dấu bí mật không mất khi schema được bọc hoặc thêm check sau đó", () => {
    const secret = () => secretField(z.string());
    const s = z.object({
      checked: secret().check(z.minLength(1)),
      optional: z.optional(secret()),
      piped: z.pipe(
        secret(),
        z.transform((v) => v),
      ),
      union: z.union([secret(), z.literal("")]),
      plain: z.optional(z.string()),
    });
    expect([...secretKeys(s)].sort()).toEqual([
      "checked",
      "optional",
      "piped",
      "union",
    ]);
  });

  it("thấy được khoá bí mật qua schema form bọc ngoài object (refine, pipe, union, extend)", () => {
    const base = z.object({ a: z.string(), b: secretField(z.string()) });
    const wrapped = [
      base.check(z.refine(() => true)),
      z.extend(base, { c: z.string() }),
      z.pipe(
        base,
        z.transform((v) => v),
      ),
      z.union([z.object({ a: z.string() }), base]),
    ];
    for (const s of wrapped) expect([...secretKeys(s)]).toEqual(["b"]);
  });

  it("đánh dấu không đổi luật kiểm và không lan sang schema gốc dùng chung", () => {
    const shared = z.string().check(z.minLength(3, "ngắn"));
    const marked = secretField(shared);
    expect(marked.safeParse("ab").success).toBe(false);
    expect(marked.safeParse("abc")).toMatchObject({ data: "abc" });
    expect([...secretKeys(z.object({ a: shared }))]).toEqual([]);
  });

  it("keptFields bỏ khoá bí mật, giữ nguyên phần còn lại và không sửa đầu vào", () => {
    const s = z.object({ a: z.string(), b: secretField(z.string()) });
    const input = { a: "", b: "bi-mat", file: "x" };
    expect(keptFields(s, input)).toEqual({ a: "", file: "x" });
    expect(input.b).toBe("bi-mat");
  });
});

/** Tên trường nghe như bí mật: phải khai `secretField`, kể cả khi ô đang là `type="password"`. */
const SECRET_NAME = /pass(word|wd|phrase)?|secret|token|credential|api_?key/i;

describe("mọi schema form của app khai đủ trường bí mật", () => {
  it("trường có tên như bí mật đều nằm trong secretKeys", async () => {
    const root = path.resolve("app");
    const files = readdirSync(root, { recursive: true, encoding: "utf-8" })
      .filter((f) => f.endsWith("-schema.ts"))
      .sort();
    const declared: string[] = [];
    const missing: string[] = [];
    for (const f of files) {
      const mod = (await import(
        pathToFileURL(path.join(root, f)).href
      )) as Record<string, unknown>;
      for (const [name, value] of Object.entries(mod)) {
        if (!(value instanceof z.ZodMiniObject)) continue;
        const secrets = secretKeys(value);
        for (const key of Object.keys(value.shape)) {
          if (secrets.has(key)) declared.push(`${name}.${key}`);
          else if (SECRET_NAME.test(key)) missing.push(`${f}: ${name}.${key}`);
        }
      }
    }
    expect(missing).toEqual([]);
    // Danh sách tường minh: bỏ nhầm dấu ở một ô thì test đỏ kể cả khi đổi tên ô.
    expect(declared.sort()).toEqual([
      "addConnectionFormSchema.credentials",
      "deleteAccountFormSchema.password",
      "webhookSecretFormSchema.secret",
    ]);
  });
});
