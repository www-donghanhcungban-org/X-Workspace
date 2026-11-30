/**
 * Better Auth trả `X-Retry-After` (không chuẩn) khi vượt hạn mức (BE-REL-006); RFC 6585 §4 đòi header
 * `Retry-After` chuẩn để client/proxy tuân theo được — thêm không ghi đè nếu route khác đã tự đặt.
 */
export async function withStandardRetryAfter(res: Response): Promise<Response> {
  const retry = res.headers.get("x-retry-after");
  if (res.status !== 429 || !retry || res.headers.has("retry-after"))
    return res;
  const headers = new Headers(res.headers);
  headers.set("Retry-After", retry);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
