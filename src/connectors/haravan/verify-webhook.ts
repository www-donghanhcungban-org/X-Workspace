import { createHmac, timingSafeEqual } from "node:crypto";

/** Giới hạn thử nghiệm; phải xác minh hợp đồng nguồn trước khi mở endpoint. */
export const HARAVAN_WEBHOOK_MAX_BYTES = 2 * 1024 * 1024;
const MAX_SECRET_BYTES = 1024;
const CANONICAL_SHA256_BASE64 = /^[A-Za-z0-9+/]{43}=$/;

/** Chỉ xác minh chữ ký body; không xác minh workspace, thời điểm, topic hay chống phát lại. */
export function verifyHaravanWebhook(
  body: Uint8Array,
  signature: string,
  secret: Uint8Array,
): boolean {
  if (
    !(body instanceof Uint8Array) ||
    body.byteLength > HARAVAN_WEBHOOK_MAX_BYTES ||
    !(secret instanceof Uint8Array) ||
    secret.byteLength === 0 ||
    secret.byteLength > MAX_SECRET_BYTES ||
    typeof signature !== "string" ||
    !CANONICAL_SHA256_BASE64.test(signature)
  )
    return false;
  const actual = Buffer.from(signature, "base64");
  if (actual.length !== 32 || actual.toString("base64") !== signature)
    return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(actual, expected);
}
