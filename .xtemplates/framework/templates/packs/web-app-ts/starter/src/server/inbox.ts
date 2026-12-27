// Hộp thư trước: đăng ký và quên mật khẩu là cùng một việc, gửi liên kết đặt mật khẩu tới hộp thư rồi mới có mật khẩu.
// - Không ai chiếm trước được tài khoản bằng email của người khác, vì chỉ người đọc được thư mới đặt được mật khẩu.
// - Câu trả lời không phụ thuộc email có tài khoản hay không: mọi việc cần biết điều đó chạy sau khi đã trả lời.
import "server-only";
import { randomUUID } from "node:crypto";
import type { Auth } from "./auth.ts";
import type { Db } from "./db.ts";
import { sendMail } from "./mail.ts";
import { countAttempt, mac } from "./sign-in-lock.ts";

export const LINK_SECONDS = 60 * 60;
// Hạn đếm bằng hạn của liên kết và tính từ thư cuối: người lạ xin hết lượt thì trong hộp thư của chủ vẫn còn liên kết dùng được.
const PER_RECIPIENT = 3;
const PER_ADDRESS = 20;

/** Đếm một thư sắp gửi. Trả số giây phải đợi, hoặc 0 khi được gửi. Email chưa có tài khoản cũng bị đếm như email đã có. */
export async function countMail(auth: Auth, db: Db, email: string, address: string): Promise<number> {
  const { secret } = await auth.$context;
  const wait = await countAttempt(db, mac(secret, "mail-from", address), PER_ADDRESS, LINK_SECONDS);
  return wait || countAttempt(db, mac(secret, "mail-to", email), PER_RECIPIENT, LINK_SECONDS);
}

export function logFailure(event: string, error: unknown): void {
  // Câu lỗi của máy chủ thư và của cơ sở dữ liệu có thể chứa email: chỉ ghi mã.
  console.error(JSON.stringify({ event, code: error instanceof Error && "code" in error ? String(error.code) : "unknown" }));
}

/** Tạo tài khoản chưa có mật khẩu nếu email còn mới, rồi gửi liên kết. Chạy sau khi đã trả lời nên lỗi chỉ có trong nhật ký. */
export async function sendLink(auth: Auth, db: Db, email: string): Promise<void> {
  try {
    await db
      .insertInto("user")
      .values({ id: randomUUID(), name: "", email, emailVerified: false })
      .onConflict((conflict) => conflict.column("email").doNothing())
      .execute();
    await auth.api.requestPasswordReset({ body: { email } });
  } catch (error) {
    logFailure("link_failed", error);
  }
}

/** Better Auth gọi hàm này khi đã có mã. Tên miền trong thư lấy từ cấu hình: lấy theo yêu cầu thì ai giả `Host` sẽ nhận được mã. */
export async function deliverLink(email: string, token: string): Promise<void> {
  const site = process.env.BETTER_AUTH_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
  const link = new URL(`/dat-mat-khau?token=${token}`, site);
  const text = `Có người vừa yêu cầu đặt mật khẩu cho ${email} tại ${link.host}.

Mở liên kết này để đặt mật khẩu. Liên kết dùng một lần và hết hạn sau 1 giờ:
${link.href}

Nếu bạn không yêu cầu thì bỏ qua thư này, tài khoản không thay đổi gì.
`;
  try {
    await sendMail({ to: email, subject: `Đặt mật khẩu tại ${link.host}`, text });
  } catch (error) {
    logFailure("mail_failed", error);
  }
}

/** Người giữ liên kết là ai, và đã khai họ tên chưa. Liên kết sai, đã dùng hoặc hết hạn thì trả `null`. */
export async function readLink(auth: Auth, token: string): Promise<{ email: string; newcomer: boolean } | null> {
  if (!/^\w+$/.test(token)) return null;
  const { internalAdapter } = await auth.$context;
  const found = await internalAdapter.findVerificationValue(`reset-password:${token}`);
  const user = found && found.expiresAt > new Date() ? await internalAdapter.findUserById(found.value) : null;
  return user && { email: user.email, newcomer: user.name === "" };
}

/** Đặt được mật khẩu nghĩa là đọc được thư. Các liên kết khác còn hạn bị bỏ, kẻo thư cũ đổi được mật khẩu mới. */
export async function confirmMailbox(db: Db, key: string, user: { id: string; email: string }): Promise<void> {
  await db.updateTable("user").set({ emailVerified: true }).where("id", "=", user.id).execute();
  // Thư viện xoá phiên trước khi ghi mật khẩu mới, nên phiên mở bằng mật khẩu cũ giữa hai bước đó phải xoá ở đây.
  await db.deleteFrom("session").where("userId", "=", user.id).execute();
  await db.deleteFrom("verification").where("value", "=", user.id).where("identifier", "like", "reset-password:%").execute();
  // Thư cũ không còn dùng được nữa, nên cho xin lại ngay.
  await db
    .deleteFrom("sign_in_attempts")
    .where("account_ref", "=", mac(key, "mail-to", user.email))
    .execute();
}
