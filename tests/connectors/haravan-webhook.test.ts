import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  HARAVAN_WEBHOOK_MAX_BYTES,
  verifyHaravanWebhook,
} from "@/src/connectors/haravan/verify-webhook";

const bytes = (s: string) => new TextEncoder().encode(s);
const body = bytes("The quick brown fox jumps over the lazy dog");
const key = bytes("key");
const signature = "97yD9DBThCSxMpjmqm+xQ+9NWaFJRhdZl0edvC0aPNg=";
describe("xác minh chữ ký Haravan trên bytes gốc", () => {
  it("chấp nhận vector HMAC-SHA256 cố định và từ chối khi dữ liệu, chữ ký hoặc khóa thay đổi", () => {
    expect(verifyHaravanWebhook(body, signature, key)).toBe(true);
    expect(
      verifyHaravanWebhook(
        bytes("The quick brown fox jumps over the lazy dog\n"),
        signature,
        key,
      ),
    ).toBe(false);
    expect(verifyHaravanWebhook(body, signature.replace(/^9/, "8"), key)).toBe(
      false,
    );
    expect(verifyHaravanWebhook(body, signature, bytes("other"))).toBe(false);
  });
  it("từ chối base64 không chuẩn, thiếu chữ ký và khóa trống", () => {
    for (const invalid of [
      "",
      signature.slice(0, -1),
      `${signature}\n`,
      signature.replace("+", "-"),
      "!".repeat(43) + "=",
    ])
      expect(verifyHaravanWebhook(body, invalid, key)).toBe(false);
    expect(verifyHaravanWebhook(body, signature, new Uint8Array())).toBe(false);
    expect(verifyHaravanWebhook(body, signature, new Uint8Array(1025))).toBe(
      false,
    );
  });
  it("từ chối body vượt trần trước khi kiểm chữ ký", () => {
    const oversized = new Uint8Array(HARAVAN_WEBHOOK_MAX_BYTES + 1);
    const oversizedSignature = createHmac("sha256", key)
      .update(oversized)
      .digest("base64");
    expect(
      verifyHaravanWebhook(
        new Uint8Array(HARAVAN_WEBHOOK_MAX_BYTES),
        "/AKi948l1trWfQnptdhctfaZJwNS6gjLJ/hJTIXpv3U=",
        key,
      ),
    ).toBe(true);
    expect(verifyHaravanWebhook(oversized, oversizedSignature, key)).toBe(
      false,
    );
  });
});

it("từ chối base64 không chuẩn dù giải mã ra cùng bytes", () => {
  const noncanonical = signature.slice(0, -2) + "h=";
  expect(Buffer.from(noncanonical, "base64")).toEqual(
    Buffer.from(signature, "base64"),
  );
  expect(verifyHaravanWebhook(body, noncanonical, key)).toBe(false);
});
