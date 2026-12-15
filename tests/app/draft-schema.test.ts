import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import { draftFormSchema } from "@/app/app/[workspaceId]/conversations/[conversationId]/draft-schema";
import {
  DRAFT_TEXT_MESSAGE,
  MAX_DRAFT_CHARS,
  normalizeDraftText,
} from "@/src/actions/limits";

// FE-FORM-001: schema form nháp khớp luật của `services.drafts` (cùng hằng số, cùng chuẩn hoá NFC + cắt hai đầu).
const draft = (text: unknown) => parseForm(draftFormSchema, { text });

describe("draftFormSchema", () => {
  it("nội dung được NFC + cắt hai đầu; xuống dòng và khoảng trắng bên trong giữ nguyên", () => {
    const r = draft("  Café\n\nhai  dòng  ");
    expect(r.ok && r.data).toEqual({ text: "Café\n\nhai  dòng" });
    expect(normalizeDraftText("  Café ")).toBe("Café");
  });

  it("rỗng hoặc chỉ khoảng trắng bị chặn ở ô text", () => {
    for (const text of ["", "   ", "\n\t "]) {
      const r = draft(text);
      expect(!r.ok && r.fieldErrors.text, JSON.stringify(text)).toBe(
        DRAFT_TEXT_MESSAGE,
      );
    }
  });

  it("trần theo UTF-16 như dịch vụ: đúng trần qua, vượt một bị chặn, emoji tính 2, trần tính SAU khi cắt", () => {
    expect(draft("a".repeat(MAX_DRAFT_CHARS)).ok).toBe(true);
    const over = draft("a".repeat(MAX_DRAFT_CHARS + 1));
    expect(!over.ok && over.fieldErrors.text).toBe(DRAFT_TEXT_MESSAGE);
    expect(draft("😀".repeat(MAX_DRAFT_CHARS / 2 + 1)).ok).toBe(false);
    expect(draft("😀".repeat(MAX_DRAFT_CHARS / 2)).ok).toBe(true);
    expect(draft(` ${"a".repeat(MAX_DRAFT_CHARS)} `).ok).toBe(true);
  });

  it("thông điệp nêu đúng trần", () => {
    expect(DRAFT_TEXT_MESSAGE).toBe("Nội dung phải dài 1-4000 ký tự");
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    for (const text of [undefined, 1, new Blob(["x"])]) {
      const r = draft(text);
      expect(!r.ok && Object.keys(r.fieldErrors)).toEqual(["text"]);
    }
  });
});
