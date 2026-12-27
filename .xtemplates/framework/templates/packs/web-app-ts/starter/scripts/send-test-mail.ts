// `pnpm mail:test <email>`: gửi một thư thử bằng đúng cấu hình của ứng dụng, để biết máy chủ thư có nhận không trước khi mở cho khách.
import { mailSettings, sendMail } from "../src/server/mail.ts";

const to = process.argv[2];
try {
  if (!to || !mailSettings()) throw new Error("Dùng: SMTP_URL=… MAIL_FROM=… pnpm mail:test <email nhận thư>");
  await sendMail({ to, subject: "Thư thử", text: "Ứng dụng gửi được thư." });
  console.log(`Máy chủ thư đã nhận thư gửi tới ${to}. Hãy mở hộp thư, xem cả mục thư rác.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
