/** Kiểm cấu hình lúc khởi động: thiếu khoá hoặc dùng nhầm tài khoản quản trị thì dừng ngay, không đợi khách đầu tiên. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV === "production") await (await import("./server/startup.ts")).refuseUnsafeStart();
  }
}
