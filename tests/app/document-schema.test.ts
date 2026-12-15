import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  DOCUMENT_EMPTY_MESSAGE,
  DOCUMENT_TITLE_MESSAGE,
  DOCUMENT_TOO_LARGE_MESSAGE,
  MAX_DOCUMENT_TITLE,
  aliasFormSchema,
  importDocumentFormSchema,
  projectFormSchema,
} from "@/app/app/[workspaceId]/documents/document-schema";
import { MAX_EVIDENCE_BYTES, evidenceBytes } from "@/src/evidence/limits";
import { MAX_NAME } from "@/src/knowledge/limits";

// FE-FORM-001: schema ba form ở trang Tài liệu khớp luật của dịch vụ (cùng hằng số, cùng chuẩn hoá).
const doc = (o: Record<string, unknown>) =>
  parseForm(importDocumentFormSchema, { title: "Tiêu đề", content: "x", ...o });
const project = (name: unknown) => parseForm(projectFormSchema, { name });
const alias = (a: unknown) => parseForm(aliasFormSchema, { alias: a });

describe("importDocumentFormSchema", () => {
  it("tiêu đề được NFC + cắt khoảng trắng; nội dung giữ NGUYÊN VĂN", () => {
    const r = doc({ title: "  Café  ", content: "  dòng 1\n\ndòng 2  " });
    expect(r.ok && r.data).toEqual({
      title: "Café",
      content: "  dòng 1\n\ndòng 2  ",
    });
  });

  it("tiêu đề rỗng / chỉ khoảng trắng / quá 200 UTF-16 bị chặn ở ô title; đúng 200 qua", () => {
    for (const title of ["", "   ", "a".repeat(MAX_DOCUMENT_TITLE + 1)]) {
      const r = doc({ title });
      expect(!r.ok && r.fieldErrors.title, title.slice(0, 5)).toBe(
        DOCUMENT_TITLE_MESSAGE,
      );
    }
    expect(doc({ title: "a".repeat(MAX_DOCUMENT_TITLE) }).ok).toBe(true);
    expect(doc({ title: ` ${"a".repeat(MAX_DOCUMENT_TITLE)} ` }).ok).toBe(true);
    // emoji = 2 đơn vị UTF-16: 101 emoji = 202 > 200 dù chỉ 101 code point
    expect(doc({ title: "😀".repeat(101) }).ok).toBe(false);
  });

  it("nội dung rỗng bị chặn ở ô content; chỉ khoảng trắng thì qua (dịch vụ cũng nhận)", () => {
    const empty = doc({ content: "" });
    expect(!empty.ok && empty.fieldErrors.content).toBe(DOCUMENT_EMPTY_MESSAGE);
    expect(doc({ content: "   " }).ok).toBe(true);
  });

  it("trần byte UTF-8 (không phải số ký tự): đúng trần qua, vượt một byte bị chặn", () => {
    expect(doc({ content: "a".repeat(MAX_EVIDENCE_BYTES) }).ok).toBe(true);
    const over = doc({ content: "a".repeat(MAX_EVIDENCE_BYTES + 1) });
    expect(!over.ok && over.fieldErrors.content).toBe(
      DOCUMENT_TOO_LARGE_MESSAGE,
    );
    // "é" 2 byte: một nửa trần ký tự đã vượt trần byte
    const wide = doc({ content: "é".repeat(MAX_EVIDENCE_BYTES / 2 + 1) });
    expect(wide.ok).toBe(false);
  });

  it("đếm byte SAU NFC như dịch vụ: NFD sát trần vẫn qua, không bị đếm dôi", () => {
    // "e" + U+0301 = 3 byte ở dạng NFD nhưng "é" = 2 byte sau NFC
    const nfd = "é";
    expect(evidenceBytes(nfd)).toBe(2);
    expect(doc({ content: nfd.repeat(MAX_EVIDENCE_BYTES / 2) }).ok).toBe(true);
    const over = doc({ content: nfd.repeat(MAX_EVIDENCE_BYTES / 2 + 1) });
    expect(!over.ok && over.fieldErrors.content).toBe(
      DOCUMENT_TOO_LARGE_MESSAGE,
    );
  });

  it("mỗi ô lỗi có thông điệp RIÊNG, không mượn của ô khác", () => {
    const r = doc({ title: "", content: "" });
    expect(!r.ok && r.fieldErrors).toEqual({
      title: DOCUMENT_TITLE_MESSAGE,
      content: DOCUMENT_EMPTY_MESSAGE,
    });
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    const r = parseForm(importDocumentFormSchema, {
      title: undefined,
      content: new Blob(["x"]),
    });
    expect(!r.ok && Object.keys(r.fieldErrors).sort()).toEqual([
      "content",
      "title",
    ]);
  });
});

describe("projectFormSchema / aliasFormSchema — như cleanName của dịch vụ", () => {
  it("NFC, cắt và GỘP khoảng trắng liên tiếp thành một dấu cách", () => {
    const p = project("  Cửa   hàng\t\nHoa  ");
    expect(p.ok && p.data.name).toBe("Cửa hàng Hoa");
    const a = alias(" Hoa  Sài   Gòn ");
    expect(a.ok && a.data.alias).toBe("Hoa Sài Gòn");
  });

  it("rỗng / chỉ khoảng trắng / quá MAX_NAME bị chặn với thông điệp đúng từng loại; đúng MAX_NAME qua", () => {
    for (const bad of ["", "   ", "a".repeat(MAX_NAME + 1)]) {
      const p = project(bad);
      expect(!p.ok && p.fieldErrors.name).toBe(
        `Tên dự án phải dài 1-${MAX_NAME} ký tự`,
      );
      const a = alias(bad);
      expect(!a.ok && a.fieldErrors.alias).toBe(
        `Bí danh phải dài 1-${MAX_NAME} ký tự`,
      );
    }
    expect(project("a".repeat(MAX_NAME)).ok).toBe(true);
    // độ dài đếm SAU khi gộp khoảng trắng: thô 105 ký tự (50 + 6 dấu cách + 49) nhưng chuẩn hoá còn 100 nên qua
    expect(project(`${"a".repeat(50)}      ${"b".repeat(49)}`).ok).toBe(true);
  });
});
