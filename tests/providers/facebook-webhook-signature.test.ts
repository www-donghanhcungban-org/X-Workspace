import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyFacebookWebhookSignature } from "../../src/providers/facebook/webhook-signature";

describe("chữ ký webhook Facebook", () => {
  const secret = "test-secret";
  const body = Buffer.from('{"object":"page"}');
  const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

  it("chấp nhận chữ ký hợp lệ của bytes gốc", () => {
    expect(verifyFacebookWebhookSignature(body, signature, secret)).toBe(true);
  });

  it("từ chối dữ liệu, khoá hoặc chữ ký bị thay đổi và chữ ký sai định dạng", () => {
    expect(
      verifyFacebookWebhookSignature(Buffer.from("{}"), signature, secret),
    ).toBe(false);
    expect(verifyFacebookWebhookSignature(body, signature, "other")).toBe(
      false,
    );
    expect(verifyFacebookWebhookSignature(body, signature, "")).toBe(false);
    expect(verifyFacebookWebhookSignature(body, null, secret)).toBe(false);
    expect(verifyFacebookWebhookSignature(body, "sha256=zz", secret)).toBe(
      false,
    );
  });
});
