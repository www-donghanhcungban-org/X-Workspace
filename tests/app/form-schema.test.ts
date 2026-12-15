import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

import {
  GENERIC_FORM_ERROR,
  formFields,
  formString,
  parseForm,
} from "@/app/_components/form-schema";
import {
  WORKSPACE_NAME_MAX,
  workspaceFormSchema,
} from "@/app/app/workspace-schema";
import { WORKSPACE_NAME_MAX as SERVICE_NAME_MAX } from "@/src/workspaces/limits";

// FE-FORM-001: lõi dùng chung của form có schema (client kiểm trước khi gửi, server kiểm lại).
describe("formString / formFields", () => {
  it("trường thiếu hoặc là tệp → chuỗi rỗng, không phải 'null' hay '[object File]'", () => {
    const fd = new FormData();
    fd.set("a", "x");
    fd.set("f", new File(["z"], "z.txt"));
    expect(formString(fd, "a")).toBe("x");
    expect(formString(fd, "thieu")).toBe("");
    expect(formString(fd, "f")).toBe("");
    expect(formFields(fd, ["a", "thieu"])).toEqual({ a: "x", thieu: "" });
  });

  it("chỉ lấy các khoá được yêu cầu (không lọt trường thừa vào schema)", () => {
    const fd = new FormData();
    fd.set("name", "A");
    fd.set("isAdmin", "true");
    expect(formFields(fd, ["name"])).toEqual({ name: "A" });
  });

  it("khoá lặp lấy giá trị ĐẦU — client và server cùng dùng hàm này nên thấy cùng một giá trị", () => {
    const fd = new FormData();
    fd.append("name", "   ");
    fd.append("name", "Hợp lệ");
    expect(formString(fd, "name")).toBe("   ");
    expect(parseForm(workspaceFormSchema, formFields(fd, ["name"])).ok).toBe(
      false,
    );
  });
});

describe("parseForm", () => {
  it("lấy thông điệp ĐẦU TIÊN của mỗi trường", () => {
    const s = z.object({
      a: z
        .string()
        .check(z.minLength(3, "a ngắn"), z.regex(/^\d+$/, "a phải là số")),
      b: z.string().check(z.minLength(1, "b rỗng")),
    });
    expect(parseForm(s, { a: "x", b: "" })).toMatchObject({
      ok: false,
      fieldErrors: { a: "a ngắn", b: "b rỗng" },
    });
  });

  it("lỗi cấp object (refine không thuộc trường nào) thành formError — không im lặng", () => {
    const s = z
      .object({ a: z.string(), b: z.string() })
      .check(z.refine((v) => v.a === v.b, "Hai ô phải giống nhau"));
    expect(parseForm(s, { a: "1", b: "2" })).toEqual({
      ok: false,
      fieldErrors: {},
      formError: "Hai ô phải giống nhau",
    });
  });

  it("từ chối thì LUÔN có gì đó để hiện: lỗi theo trường hoặc formError", () => {
    const s = z.object({ a: z.string(), b: z.string() });
    for (const input of [{}, { a: 1 }, null, "chuỗi", []]) {
      const r = parseForm(s, input);
      expect(r.ok, JSON.stringify(input)).toBe(false);
      if (!r.ok)
        expect(
          Object.keys(r.fieldErrors).length > 0 || r.formError !== undefined,
          JSON.stringify(input),
        ).toBe(true);
    }
  });

  it("đầu vào không phải object (lỗi gốc, không có path) → formError, không phải fieldErrors rỗng im lặng", () => {
    const s = z.object({ a: z.string() });
    expect(parseForm(s, null)).toMatchObject({ ok: false, fieldErrors: {} });
    const r = parseForm(s, null);
    if (!r.ok)
      expect([GENERIC_FORM_ERROR, "Invalid input"]).toContain(r.formError);
  });

  it("đầu vào đúng → dữ liệu đã chuẩn hoá", () => {
    expect(parseForm(workspaceFormSchema, { name: "  An  " })).toEqual({
      ok: true,
      data: { name: "An" },
    });
  });
});

describe("workspaceFormSchema — ca biên, khớp luật của dịch vụ", () => {
  const name = (s: unknown) => parseForm(workspaceFormSchema, { name: s });

  it("hằng số tối đa là MỘT nguồn với dịch vụ", () => {
    expect(WORKSPACE_NAME_MAX).toBe(SERVICE_NAME_MAX);
  });

  it("đúng 100 đơn vị UTF-16 qua, 101 bị chặn (đếm sau khi cắt khoảng trắng)", () => {
    expect(name("a".repeat(WORKSPACE_NAME_MAX)).ok).toBe(true);
    expect(name(` ${"a".repeat(WORKSPACE_NAME_MAX)} `).ok).toBe(true);
    expect(name("a".repeat(WORKSPACE_NAME_MAX + 1))).toMatchObject({
      ok: false,
      fieldErrors: { name: "Tên workspace tối đa 100 ký tự" },
    });
  });

  it("ký tự ngoài BMP đếm hai đơn vị như dịch vụ: 50 emoji qua (100), 51 emoji bị chặn (102)", () => {
    expect(name("😀".repeat(50)).ok).toBe(true);
    expect(name("😀".repeat(51))).toMatchObject({
      ok: false,
      fieldErrors: { name: "Tên workspace tối đa 100 ký tự" },
    });
  });

  it("chuẩn hoá NFC như dịch vụ: 'e' + dấu sắc rời thành MỘT ký tự dựng sẵn", () => {
    const decomposed = "é";
    expect(decomposed).toHaveLength(2);
    const r = name(decomposed);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.name).toBe("é");
      expect(r.data.name).toHaveLength(1);
    }
  });

  it("chỉ khoảng trắng hoặc rỗng → báo không được để trống", () => {
    for (const s of ["", "   ", "\t\n"])
      expect(name(s)).toMatchObject({
        ok: false,
        fieldErrors: { name: "Tên workspace không được để trống" },
      });
  });

  it("thiếu trường hoặc sai kiểu → lỗi tiếng Việt theo ô, không ném", () => {
    expect(parseForm(workspaceFormSchema, {})).toMatchObject({
      ok: false,
      fieldErrors: { name: "Tên workspace phải là văn bản" },
    });
    expect(name(5)).toMatchObject({
      ok: false,
      fieldErrors: { name: "Tên workspace phải là văn bản" },
    });
  });
});
