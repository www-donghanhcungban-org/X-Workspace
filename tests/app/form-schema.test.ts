import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  fieldErrorsOf,
  formFields,
  formString,
  parseForm,
} from "@/app/_components/form-schema";
import {
  WORKSPACE_NAME_MAX,
  workspaceFormSchema,
} from "@/app/app/workspace-schema";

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
});

describe("fieldErrorsOf / parseForm", () => {
  it("lấy thông điệp ĐẦU TIÊN của mỗi trường", () => {
    const s = z.object({
      a: z.string().min(3, "a ngắn").regex(/^\d+$/, "a phải là số"),
      b: z.string().min(1, "b rỗng"),
    });
    const r = s.safeParse({ a: "x", b: "" });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(fieldErrorsOf(r.error)).toEqual({ a: "a ngắn", b: "b rỗng" });
  });

  it("đầu vào đúng → dữ liệu đã chuẩn hoá; sai → lỗi theo trường", () => {
    expect(parseForm(workspaceFormSchema, { name: "  An  " })).toEqual({
      ok: true,
      data: { name: "An" },
    });
    expect(parseForm(workspaceFormSchema, { name: "  " })).toEqual({
      ok: false,
      fieldErrors: { name: "Tên workspace không được để trống" },
    });
  });
});

describe("workspaceFormSchema — ca biên", () => {
  const name = (s: string) => parseForm(workspaceFormSchema, { name: s });

  it("đúng 100 ký tự qua, 101 ký tự bị chặn (đếm sau khi cắt khoảng trắng)", () => {
    expect(name("a".repeat(WORKSPACE_NAME_MAX)).ok).toBe(true);
    expect(name(` ${"a".repeat(WORKSPACE_NAME_MAX)} `).ok).toBe(true);
    const r = name("a".repeat(WORKSPACE_NAME_MAX + 1));
    expect(r).toEqual({
      ok: false,
      fieldErrors: { name: "Tên workspace tối đa 100 ký tự" },
    });
  });

  it("chuẩn hoá NFC như dịch vụ: chuỗi tổ hợp 'e + dấu' thành một ký tự", () => {
    const decomposed = "é"; // e + U+0301
    const r = name(decomposed);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.name).toBe("é");
  });

  it("thiếu trường hoặc sai kiểu → lỗi, không ném", () => {
    expect(parseForm(workspaceFormSchema, {}).ok).toBe(false);
    expect(parseForm(workspaceFormSchema, { name: 5 }).ok).toBe(false);
  });
});
