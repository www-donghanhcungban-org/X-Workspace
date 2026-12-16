import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  addAccountFormSchema,
  addConnectionFormSchema,
  webhookSecretFormSchema,
} from "@/app/app/[workspaceId]/connections/connection-schema";
import { MAX_ACCOUNT_FIELD } from "@/src/accounts/limits";
import {
  MAX_WEBHOOK_SECRET,
  MIN_WEBHOOK_SECRET,
  WEBHOOK_SECRET_MESSAGE,
  isValidWebhookSecret,
} from "@/src/connections/limits";

// FE-FORM-001: schema ba form ở trang Kết nối khớp luật của dịch vụ (cùng hằng số, cùng thông điệp).
const conn = (o: Record<string, unknown>) =>
  parseForm(addConnectionFormSchema, {
    provider: "demo",
    label: "Nhãn",
    credentials: "khoa",
    ...o,
  });
const secret = (s: unknown) =>
  parseForm(webhookSecretFormSchema, { secret: s });
const acct = (o: Record<string, unknown>) =>
  parseForm(addAccountFormSchema, {
    platform: "facebook",
    externalId: "123",
    displayName: "Trang",
    ...o,
  });

describe("addConnectionFormSchema", () => {
  it("hợp lệ: nhãn được NFC + cắt khoảng trắng, khoá giữ NGUYÊN VĂN", () => {
    const r = conn({
      label: "  Café  ",
      credentials: "  khoá có khoảng trắng ",
    });
    expect(r.ok && r.data).toEqual({
      provider: "demo",
      label: "Café",
      credentials: "  khoá có khoảng trắng ",
    });
  });

  it("nhãn chỉ có khoảng trắng / rỗng → lỗi ở ô label, khớp dịch vụ", () => {
    for (const label of ["", "   ", " \t"]) {
      const r = conn({ label });
      expect(!r.ok && r.fieldErrors.label, JSON.stringify(label)).toBe(
        "Nhãn không được rỗng",
      );
    }
  });

  it("khoá toàn khoảng trắng / rỗng → lỗi ở ô credentials", () => {
    for (const credentials of ["", "   "]) {
      const r = conn({ credentials });
      expect(!r.ok && r.fieldErrors.credentials).toBe("Khoá không được rỗng");
    }
  });

  it("chưa chọn nguồn → lỗi ở ô provider; mỗi ô lỗi có thông điệp RIÊNG (không mượn của ô khác)", () => {
    const r = conn({ provider: "", label: "", credentials: "" });
    expect(!r.ok && r.fieldErrors).toEqual({
      provider: "Chọn nguồn dữ liệu",
      label: "Nhãn không được rỗng",
      credentials: "Khoá không được rỗng",
    });
  });

  it("không phải chuỗi (tệp, thiếu) → lỗi ô, không ném", () => {
    const r = parseForm(addConnectionFormSchema, {
      provider: new Blob(["x"]),
      label: undefined,
      credentials: 5,
    });
    expect(!r.ok && Object.keys(r.fieldErrors).sort()).toEqual([
      "credentials",
      "label",
      "provider",
    ]);
  });
});

describe("webhookSecretFormSchema — cùng hàm kiểm với dịch vụ", () => {
  it("biên độ dài: đúng MIN và MAX qua, thiếu một / thừa một bị chặn", () => {
    expect(secret("a".repeat(MIN_WEBHOOK_SECRET)).ok).toBe(true);
    expect(secret("a".repeat(MAX_WEBHOOK_SECRET)).ok).toBe(true);
    const short = secret("a".repeat(MIN_WEBHOOK_SECRET - 1));
    expect(!short.ok && short.fieldErrors.secret).toBe(WEBHOOK_SECRET_MESSAGE);
    expect(secret("a".repeat(MAX_WEBHOOK_SECRET + 1)).ok).toBe(false);
  });

  it("mọi khoảng trắng (đầu, cuối, giữa, NBSP) đều bị chặn, KHÔNG tự cắt", () => {
    const body = "a".repeat(MIN_WEBHOOK_SECRET);
    for (const s of [
      ` ${body}`,
      `${body} `,
      `${body}\n`,
      `${body} x`,
      `${body} `,
    ])
      expect(secret(s).ok, JSON.stringify(s)).toBe(false);
  });

  it("schema và isValidWebhookSecret không thể lệch nhau", () => {
    const body = "a".repeat(MIN_WEBHOOK_SECRET);
    for (const s of ["", body, ` ${body}`, "a".repeat(300), `${body} `])
      expect(secret(s).ok, JSON.stringify(s)).toBe(isValidWebhookSecret(s));
  });
});

describe("addAccountFormSchema", () => {
  it("hợp lệ: mã và tên được NFC + cắt khoảng trắng", () => {
    const r = acct({ externalId: " 123 ", displayName: " Café " });
    expect(r.ok && r.data).toEqual({
      platform: "facebook",
      externalId: "123",
      displayName: "Café",
    });
  });

  it("đúng 200 đơn vị UTF-16 qua, 201 bị chặn (đếm sau khi cắt); rỗng bị chặn", () => {
    expect(acct({ externalId: "a".repeat(MAX_ACCOUNT_FIELD) }).ok).toBe(true);
    expect(acct({ externalId: ` ${"a".repeat(MAX_ACCOUNT_FIELD)} ` }).ok).toBe(
      true,
    );
    const over = acct({ externalId: "a".repeat(MAX_ACCOUNT_FIELD + 1) });
    expect(!over.ok && over.fieldErrors.externalId).toBe(
      "Mã tài khoản phải dài 1-200 ký tự",
    );
    // emoji = 2 đơn vị UTF-16: 101 emoji = 202 > 200 dù chỉ 101 code point
    const emoji = acct({ displayName: "😀".repeat(101) });
    expect(!emoji.ok && emoji.fieldErrors.displayName).toBe(
      "Tên hiển thị phải dài 1-200 ký tự",
    );
    const empty = acct({ displayName: "   " });
    expect(!empty.ok && empty.fieldErrors.displayName).toBe(
      "Tên hiển thị phải dài 1-200 ký tự",
    );
  });

  it("chưa chọn nền tảng → lỗi ô platform", () => {
    const r = acct({ platform: "" });
    expect(!r.ok && r.fieldErrors.platform).toBe("Chọn nền tảng");
  });
});
