/** IP chỉ được lấy từ header do proxy tin cậy ghi đè. */
export function trustedClientIp(
  headers: Pick<Headers, "get"> | undefined,
  headerName: string | undefined,
): string | null {
  if (!headers || !headerName) return null;
  const address = headers.get(headerName)?.split(",")[0]?.trim();
  return address === "" ? null : (address ?? null);
}
