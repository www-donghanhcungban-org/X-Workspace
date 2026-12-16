import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

import {
  FIELD_ERRORS_SUMMARY,
  GENERIC_FIELD_ERROR,
  GENERIC_FORM_ERROR,
  formFields,
  formString,
  hasFieldErrors,
  invalidFormState,
  parseForm,
  shownFormErrors,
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

  it("CRLF và CR đơn (multipart đổi LF thành CRLF) về LF; LF giữ nguyên", () => {
    const fd = new FormData();
    fd.set("a", "x\r\ny\rz\nw");
    expect(formString(fd, "a")).toBe("x\ny\nz\nw");
    expect(formFields(fd, ["a"])).toEqual({ a: "x\ny\nz\nw" });
    fd.set("b", "\r\n\r\n");
    expect(formString(fd, "b")).toBe("\n\n");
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

  it("đầu vào không phải object (lỗi gốc, không có path) → formError tiếng Việt, không phải fieldErrors rỗng im lặng", () => {
    const s = z.object({ a: z.string() });
    expect(parseForm(s, null)).toEqual({
      ok: false,
      fieldErrors: {},
      formError: GENERIC_FORM_ERROR,
    });
  });

  it("trường mà schema không tự đặt thông điệp → thông điệp tiếng Việt chung, không lộ 'Invalid input'", () => {
    const s = z.object({ a: z.string(), b: z.string() });
    expect(parseForm(s, { a: "x" })).toEqual({
      ok: false,
      fieldErrors: { b: GENERIC_FIELD_ERROR },
      formError: undefined,
    });
  });

  it("thông điệp schema tự đặt luôn thắng thông điệp chung", () => {
    const s = z.object({ a: z.string("Nhập a") });
    expect(parseForm(s, {})).toMatchObject({ fieldErrors: { a: "Nhập a" } });
  });

  it("đầu vào đúng → dữ liệu đã chuẩn hoá", () => {
    expect(parseForm(workspaceFormSchema, { name: "  An  " })).toEqual({
      ok: true,
      data: { name: "An" },
    });
  });
});

describe("invalidFormState / hasFieldErrors", () => {
  it("fieldErrors rỗng → không có fieldErrors (form phân biệt có/không lỗi theo ô); formError được giữ", () => {
    expect(
      invalidFormState({
        ok: false,
        fieldErrors: {},
        formError: "Lỗi cấp form",
      }),
    ).toEqual({
      error: "Lỗi cấp form",
      fieldErrors: undefined,
      formError: "Lỗi cấp form",
    });
  });

  it("có lỗi theo ô → tóm tắt chung; lỗi cấp form (nếu có) vẫn đi kèm", () => {
    expect(invalidFormState({ ok: false, fieldErrors: { a: "x" } })).toEqual({
      error: FIELD_ERRORS_SUMMARY,
      fieldErrors: { a: "x" },
      formError: undefined,
    });
    expect(
      invalidFormState({
        ok: false,
        fieldErrors: { a: "x" },
        formError: "Hai ô phải giống nhau",
      }).formError,
    ).toBe("Hai ô phải giống nhau");
  });

  it("hasFieldErrors", () => {
    expect(hasFieldErrors(undefined)).toBe(false);
    expect(hasFieldErrors({})).toBe(false);
    expect(hasFieldErrors({ a: "x" })).toBe(true);
  });
});

describe("shownFormErrors — gộp lỗi client và server", () => {
  const server = {
    error: "Vui lòng sửa các trường bị đánh dấu.",
    fieldErrors: { a: "Lỗi cũ từ server" },
  };

  it("lỗi client được ưu tiên và che lỗi server", () => {
    expect(
      shownFormErrors({
        client: { fieldErrors: { a: "Lỗi client" } },
        server,
        pending: false,
      }),
    ).toEqual({ fieldErrors: { a: "Lỗi client" }, general: null });
  });

  it("lỗi cấp form phía client (không thuộc ô nào) hiện ở dòng chung, cả khi đồng thời có lỗi theo ô", () => {
    expect(
      shownFormErrors({
        client: { fieldErrors: {}, formError: "Hai ô phải giống nhau" },
        server,
        pending: false,
      }),
    ).toEqual({ fieldErrors: {}, general: "Hai ô phải giống nhau" });
    expect(
      shownFormErrors({
        client: { fieldErrors: { a: "x" }, formError: "Hai ô phải giống nhau" },
        server,
        pending: false,
      }),
    ).toEqual({ fieldErrors: { a: "x" }, general: "Hai ô phải giống nhau" });
  });

  it("đang chờ server: không hiện lỗi server cũ", () => {
    expect(shownFormErrors({ server, pending: true })).toEqual({
      fieldErrors: {},
      general: null,
    });
  });

  it("lỗi chung của server chỉ hiện khi không có lỗi theo ô; lỗi cấp form luôn hiện", () => {
    expect(
      shownFormErrors({
        server: { error: "Quá giới hạn 20 workspace" },
        pending: false,
      }),
    ).toEqual({ fieldErrors: {}, general: "Quá giới hạn 20 workspace" });
    expect(
      shownFormErrors({
        server: { error: "tóm tắt", fieldErrors: { a: "x" } },
        pending: false,
      }),
    ).toEqual({ fieldErrors: { a: "x" }, general: null });
    expect(
      shownFormErrors({
        server: {
          error: "tóm tắt",
          fieldErrors: { a: "x" },
          formError: "Hai ô phải giống nhau",
        },
        pending: false,
      }),
    ).toEqual({
      fieldErrors: { a: "x" },
      general: "Hai ô phải giống nhau",
    });
  });

  it("lỗi rơi vào khoá mà form không có chỗ hiện được gom vào dòng chung (client và server), không nuốt mất", () => {
    expect(
      shownFormErrors({
        client: { fieldErrors: { a: "Lỗi ô a", hidden: "Lỗi ô ẩn" } },
        server,
        pending: false,
        displayKeys: ["a"],
      }),
    ).toEqual({ fieldErrors: { a: "Lỗi ô a" }, general: "Lỗi ô ẩn" });
    expect(
      shownFormErrors({
        server: { error: "tóm tắt", fieldErrors: { hidden: "Lỗi ô ẩn" } },
        pending: false,
        displayKeys: ["a"],
      }),
    ).toEqual({ fieldErrors: {}, general: "Lỗi ô ẩn" });
  });

  it("lỗi cấp form có sẵn được nối với lỗi khoá ẩn (không bên nào bị nuốt); không truyền displayKeys = giữ nguyên", () => {
    expect(
      shownFormErrors({
        client: {
          fieldErrors: { hidden: "Lỗi ô ẩn" },
          formError: "Hai ô phải giống nhau",
        },
        server,
        pending: false,
        displayKeys: [],
      }),
    ).toEqual({
      fieldErrors: {},
      general: "Hai ô phải giống nhau Lỗi ô ẩn",
    });
    expect(
      shownFormErrors({
        client: { fieldErrors: { hidden: "Lỗi ô ẩn" } },
        server,
        pending: false,
      }),
    ).toEqual({ fieldErrors: { hidden: "Lỗi ô ẩn" }, general: null });
  });

  it("khoá ẩn trùng thông điệp (với nhau hoặc với lỗi cấp form) chỉ hiện một lần; thông điệp rỗng bị bỏ", () => {
    expect(
      shownFormErrors({
        client: {
          fieldErrors: { h1: "Trùng", h2: "Trùng", h3: "" },
          formError: "Trùng",
        },
        server,
        pending: false,
        displayKeys: [],
      }),
    ).toEqual({ fieldErrors: {}, general: "Trùng" });
    expect(
      shownFormErrors({
        client: { fieldErrors: { h1: "Một", h2: "Một" } },
        server,
        pending: false,
        displayKeys: [],
      }),
    ).toEqual({ fieldErrors: {}, general: "Một" });
  });

  it("fieldErrors rỗng từ server coi như không có (không nuốt lỗi chung)", () => {
    expect(
      shownFormErrors({
        server: { error: "Lỗi cấp form từ server", fieldErrors: {} },
        pending: false,
      }),
    ).toEqual({ fieldErrors: {}, general: "Lỗi cấp form từ server" });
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
