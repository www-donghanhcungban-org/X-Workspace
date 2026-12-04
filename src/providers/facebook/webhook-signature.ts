import { createHmac, timingSafeEqual } from "node:crypto";

/** Xác thực trên bytes gốc trước khi phân tích nội dung webhook của Meta. */
export function verifyFacebookWebhookSignature(
  body: Uint8Array,
  signature: string | null,
  appSecret: string,
): boolean {
  if (
    appSecret.length === 0 ||
    signature === null ||
    !/^sha256=[0-9a-f]{64}$/.test(signature)
  ) {
    return false;
  }
  const received = Buffer.from(signature.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(body).digest();
  return timingSafeEqual(received, expected);
}
