// Máy chủ, cổng và database của một chuỗi kết nối, không kèm tài khoản: dùng để so hai chuỗi và in ra cho người đọc.
export function dbTarget(url: string): string {
  const { hostname, port, pathname } = new URL(url);
  const host = ["localhost", "[::1]"].includes(hostname) ? "127.0.0.1" : hostname;
  return `${host}:${port || "5432"}${pathname}`;
}
