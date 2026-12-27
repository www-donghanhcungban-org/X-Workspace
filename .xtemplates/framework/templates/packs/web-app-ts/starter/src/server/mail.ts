// Gửi thư. Có SMTP_URL thì gửi thật; máy dev không có thì ghi thư vào `.data/mail/` và in ra terminal.
// Không nhập `server-only` vì `scripts/send-test-mail.ts` chạy tệp này bằng Node.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createTransport } from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

const TIMEOUT = 10_000;

/** Mật khẩu có `/`, `#` hay `?` chưa mã hoá thì phần còn lại của địa chỉ, gồm cả `@`, rơi ra sau tên máy chủ. */
function readable(address: string): boolean {
  try {
    const { hostname, pathname, search, hash } = new URL(address);
    return hostname !== "" && !`${pathname}${search}${hash}`.includes("@");
  } catch {
    return false;
  }
}

/** Trả `null` khi được phép không gửi thật. Thiếu cấu hình ở production thì lỗi ngay lúc khởi động, không đợi người đầu tiên đăng ký. */
export function mailSettings(): { url: string; from: string } | null {
  const { SMTP_URL: url, MAIL_FROM: from } = process.env;
  if (!url) {
    if (process.env.NODE_ENV !== "production") return null;
    throw new Error("Thiếu SMTP_URL (máy chủ gửi thư): không gửi được thư thì không ai đăng ký hay đặt lại mật khẩu được");
  }
  // Không đưa giá trị vào câu lỗi: nó chứa mật khẩu của máy chủ thư.
  if (!/^smtps?:\/\/./.test(url)) throw new Error("SMTP_URL phải có dạng smtps://… hoặc smtp://…");
  if (!readable(url)) {
    throw new Error("SMTP_URL không đọc được: ký tự đặc biệt trong mật khẩu phải mã hoá phần trăm, ví dụ / thành %2F");
  }
  const query = new URL(url).search;
  if (query && !/^\?name=[a-z0-9.-]+$/i.test(query)) {
    throw new Error("SMTP_URL chỉ nhận tham số name để tránh ghi đè cấu hình TLS");
  }
  if (!from) throw new Error("Thiếu MAIL_FROM (địa chỉ người gửi)");
  if (!/^[^\s<>@]+@[^\s<>@]+$|<[^\s<>@]+@[^\s<>@]+>$/.test(from)) {
    throw new Error("MAIL_FROM phải có địa chỉ email, ví dụ Quản lý <khong-tra-loi@congty.vn>");
  }
  return { url, from };
}

export async function sendMail({ to, subject, text }: Mail): Promise<void> {
  const settings = mailSettings();
  if (!settings) {
    const folder = path.join(process.cwd(), ".data/mail");
    await mkdir(folder, { recursive: true });
    const content = `Tới: ${to}\nTiêu đề: ${subject}\n\n${text}`;
    await writeFile(path.join(folder, `${Date.now()}-${randomBytes(4).toString("hex")}.txt`), content);
    console.info(`Bản dev chưa gửi thư thật. Thư vừa ghi vào .data/mail/:\n${content}`);
    return;
  }
  const { url, from } = settings;
  const local = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  // Thư chứa liên kết đặt mật khẩu, nên ra khỏi máy là phải mã hoá: máy chủ thư không có TLS thì lỗi, không gửi dạng rõ.
  const transport = createTransport({
    url,
    requireTLS: !local,
    connectionTimeout: TIMEOUT,
    greetingTimeout: TIMEOUT,
    socketTimeout: TIMEOUT,
  });
  await transport.sendMail({ from, to: { name: "", address: to }, subject, text });
}
