import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  SOURCE_REQUIRED_MESSAGE,
  decisionFormSchema,
} from "@/app/app/[workspaceId]/projects/[projectId]/decision-schema";
import {
  DECISION_TEXT_MESSAGE,
  MAX_DECISION_TEXT,
} from "@/src/knowledge/limits";

// FE-FORM-001: schema form "Ghi quyết định" khớp luật của `services.knowledge.recordDecision`
// (cùng hằng số, cùng chuẩn hoá NFC + cắt hai đầu).
const decision = (o: Record<string, unknown>) =>
  parseForm(decisionFormSchema, {
    text: "Giữ giá cũ",
    source: "s1",
    supersedes: "",
    ...o,
  });

describe("decisionFormSchema", () => {
  it("nội dung được NFC + cắt hai đầu; xuống dòng và khoảng trắng bên trong giữ nguyên", () => {
    const r = decision({ text: "  Café\n\nhai  dòng  " });
    expect(r.ok && r.data).toEqual({
      text: "Café\n\nhai  dòng",
      source: "s1",
      supersedes: "",
    });
  });

  it("nội dung rỗng hoặc chỉ khoảng trắng bị chặn ở ô text", () => {
    for (const text of ["", "   ", "\n\t "]) {
      const r = decision({ text });
      expect(!r.ok && r.fieldErrors.text, JSON.stringify(text)).toBe(
        DECISION_TEXT_MESSAGE,
      );
    }
  });

  it("trần theo đơn vị UTF-16 như dịch vụ: đúng trần qua, vượt một bị chặn, emoji tính 2", () => {
    expect(decision({ text: "a".repeat(MAX_DECISION_TEXT) }).ok).toBe(true);
    const over = decision({ text: "a".repeat(MAX_DECISION_TEXT + 1) });
    expect(!over.ok && over.fieldErrors.text).toBe(DECISION_TEXT_MESSAGE);
    // 1001 emoji = 2002 đơn vị UTF-16 dù chỉ 1001 code point
    expect(decision({ text: "😀".repeat(1001) }).ok).toBe(false);
    expect(decision({ text: "😀".repeat(1000) }).ok).toBe(true);
  });

  it("trần tính SAU khi cắt: khoảng trắng hai đầu không làm chuỗi vượt trần", () => {
    expect(decision({ text: ` ${"a".repeat(MAX_DECISION_TEXT)} ` }).ok).toBe(
      true,
    );
  });

  it("thiếu bằng chứng nguồn bị chặn ở ô source với thông điệp riêng", () => {
    const r = decision({ source: "" });
    expect(!r.ok && r.fieldErrors).toEqual({ source: SOURCE_REQUIRED_MESSAGE });
  });

  it("supersedes rỗng (không thay) hoặc có giá trị đều qua; schema không đoán định dạng id (dịch vụ kiểm)", () => {
    expect(decision({ supersedes: "" }).ok).toBe(true);
    expect(decision({ supersedes: "không-phải-uuid" }).ok).toBe(true);
  });

  it("mỗi ô lỗi có thông điệp RIÊNG, không mượn của ô khác", () => {
    const r = decision({ text: "", source: "" });
    expect(!r.ok && r.fieldErrors).toEqual({
      text: DECISION_TEXT_MESSAGE,
      source: SOURCE_REQUIRED_MESSAGE,
    });
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    const r = parseForm(decisionFormSchema, {
      text: undefined,
      source: new Blob(["x"]),
      supersedes: 1,
    });
    expect(!r.ok && Object.keys(r.fieldErrors).sort()).toEqual([
      "source",
      "supersedes",
      "text",
    ]);
  });
});
