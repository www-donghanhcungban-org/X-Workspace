import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import { askFormSchema } from "@/app/app/[workspaceId]/search/ask-schema";
import {
  MAX_QUESTION_CHARS,
  QUESTION_MESSAGE,
  normalizeQuestion,
} from "@/src/ai/limits";

// FE-FORM-001: schema form hỏi đáp khớp luật của `services.answers` (cùng hằng số, cùng chuẩn hoá NFC + cắt hai đầu).
const ask = (question: unknown) => parseForm(askFormSchema, { question });

describe("askFormSchema", () => {
  it("câu hỏi được NFC + cắt hai đầu; xuống dòng và khoảng trắng bên trong giữ nguyên", () => {
    const r = ask("  Café\nmở  cửa mấy giờ?  ");
    expect(r.ok && r.data).toEqual({ question: "Café\nmở  cửa mấy giờ?" });
    expect(normalizeQuestion("  Café ")).toBe("Café");
  });

  it("NFC thật sự được áp: chuỗi tách dấu (NFD) thành dạng dựng sẵn, và trần tính SAU NFC như dịch vụ", () => {
    const nfd = "Café"; // "e" + dấu sắc rời
    const r = ask(nfd);
    expect(r.ok && r.data.question).toBe("Café");
    expect(r.ok && r.data.question.length).toBe(4);
    // 600 chữ é tách dấu = 1200 đơn vị thô, còn 600 sau NFC → phải qua
    expect(ask("é".repeat(600)).ok).toBe(true);
    // 1001 chữ é tách dấu vẫn vượt trần sau NFC
    expect(ask("é".repeat(MAX_QUESTION_CHARS + 1)).ok).toBe(false);
  });

  it("rỗng hoặc chỉ khoảng trắng bị chặn ở ô question", () => {
    for (const q of ["", "   ", "\n\t "]) {
      const r = ask(q);
      expect(!r.ok && r.fieldErrors.question, JSON.stringify(q)).toBe(
        QUESTION_MESSAGE,
      );
    }
  });

  it("trần theo UTF-16 như dịch vụ: đúng trần qua, vượt một bị chặn, emoji tính 2, trần tính SAU khi cắt", () => {
    expect(ask("a".repeat(MAX_QUESTION_CHARS)).ok).toBe(true);
    const over = ask("a".repeat(MAX_QUESTION_CHARS + 1));
    expect(!over.ok && over.fieldErrors.question).toBe(QUESTION_MESSAGE);
    expect(ask("😀".repeat(MAX_QUESTION_CHARS / 2 + 1)).ok).toBe(false);
    expect(ask("😀".repeat(MAX_QUESTION_CHARS / 2)).ok).toBe(true);
    expect(ask(` ${"a".repeat(MAX_QUESTION_CHARS)} `).ok).toBe(true);
  });

  it("thông điệp nêu đúng trần", () => {
    expect(QUESTION_MESSAGE).toBe("Câu hỏi phải dài 1-1000 ký tự");
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    for (const q of [undefined, 1, new Blob(["x"])]) {
      const r = ask(q);
      expect(!r.ok && Object.keys(r.fieldErrors)).toEqual(["question"]);
    }
  });
});
