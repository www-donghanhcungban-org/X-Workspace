import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAuth } from "../src/server/auth.ts";
import type { Db } from "../src/server/db.ts";
import { deliverLink } from "../src/server/inbox.ts";
import { mailSettings, sendMail } from "../src/server/mail.ts";
import { logged } from "./helpers.ts";

const MAIL = { to: "an@example.com", subject: "Đặt mật khẩu", text: "Mở liên kết: http://localhost:3000/x" };
it("không nhận tham số URL ghi đè chính sách TLS", () => {
  for (const query of ["requireTLS=false", "tls.rejectUnauthorized=false", "host=localhost"]) {
    vi.stubEnv("SMTP_URL", `smtp://mail.example.com:587/?${query}`);
    expect(mailSettings).toThrow(/SMTP_URL/);
  }
});

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "mail-"));
  vi.spyOn(process, "cwd").mockReturnValue(folder);
  vi.stubEnv("SMTP_URL", undefined);
  vi.stubEnv("MAIL_FROM", "Cửa hàng <gui@example.com>");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true });
});

/** Máy chủ thư tối giản, không có TLS. Trả các dòng nhận được. */
async function mailServer(host: string): Promise<{ url: string; lines: string[]; close(): void }> {
  const lines: string[] = [];
  const server = net.createServer((socket) => {
    let body = false;
    socket.write("220 thu\r\n");
    socket.on("error", () => undefined);
    socket.on("data", (chunk) => {
      for (const line of chunk.toString().split("\r\n").slice(0, -1)) {
        lines.push(line);
        if (body && line !== ".") continue;
        body = line === "DATA";
        const replies: Record<string, string> = { DATA: "354 gui di", QUIT: "221 chao", STARTTLS: "502 khong co" };
        socket.write(`${replies[line] ?? "250 ok"}\r\n`);
      }
    });
  });
  await new Promise<void>((ready) => server.listen(0, host, ready));
  return { url: `smtp://${host}:${(server.address() as net.AddressInfo).port}`, lines, close: () => server.close() };
}

it("bản dev không có SMTP_URL thì ghi thư vào .data/mail và in liên kết ra terminal", async () => {
  expect(await logged(() => sendMail(MAIL))).toContain("http://localhost:3000/x");
  const [name] = await readdir(path.join(folder, ".data/mail"));
  expect(await readFile(path.join(folder, ".data/mail", String(name)), "utf8")).toMatch(/^Tới: an@example\.com\n[\s\S]*3000\/x$/);
});

it("có SMTP_URL thì gửi thật tới đúng người nhận", async () => {
  const server = await mailServer("127.0.0.1");
  vi.stubEnv("SMTP_URL", server.url);
  try {
    await sendMail(MAIL);
  } finally {
    server.close();
  }
  expect(server.lines.filter((line) => /^(MAIL FROM|RCPT TO)/.test(line))).toEqual([
    "MAIL FROM:<gui@example.com>",
    "RCPT TO:<an@example.com>",
  ]);
});

it("máy chủ thư ở máy khác mà không mã hoá thì không gửi", async () => {
  const server = await mailServer("127.0.0.2");
  vi.stubEnv("SMTP_URL", server.url);
  try {
    await expect(sendMail(MAIL)).rejects.toThrow();
  } finally {
    server.close();
  }
  expect(server.lines.join("\n")).not.toContain("an@example.com");
});

it("không gửi được thì nhật ký có mã lỗi, không có email", async () => {
  vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:1");
  const log = await logged(() => deliverLink("an@example.com", "abc"));
  expect(log).toContain('"event":"mail_failed","code":"ESOCKET"');
  expect(log).not.toMatch(/an@example|abc/);
});

it("production thiếu cấu hình gửi thư thì không khởi động, và câu lỗi không lộ mật khẩu", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.com");
  vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
  const start = () => createAuth({} as Db);
  expect(start).toThrow(/Thiếu SMTP_URL/);
  vi.stubEnv("SMTP_URL", "user:mat-khau@thu.example.com");
  expect(start).toThrow(/^SMTP_URL phải có dạng smtps:\/\/… hoặc smtp:\/\/…$/);
  vi.stubEnv("SMTP_URL", "smtps://user:mat-khau@thu.example.com");
  vi.stubEnv("MAIL_FROM", "");
  expect(start).toThrow(/Thiếu MAIL_FROM/);
  for (const from of ["Quản lý cửa hàng", "Quản lý <>", "gui@", "<gui@example.com"]) {
    vi.stubEnv("MAIL_FROM", from);
    expect(start, from).toThrow(/MAIL_FROM phải có địa chỉ email/);
  }
  for (const from of ["gui@example.com", "Cửa hàng <gui@example.com>", '"A @ B" <gui@example.com>']) {
    vi.stubEnv("MAIL_FROM", from);
    expect(start, from).not.toThrow();
  }
});

it("SMTP_URL có ký tự đặc biệt chưa mã hoá thì không khởi động, và câu lỗi không lộ mật khẩu", () => {
  for (const secret of ["bi/mat", "bi#mat", "bi?mat", "12/mat", "12#mat", "12?mat"]) {
    vi.stubEnv("SMTP_URL", `smtps://ten:${secret}@thu.example.com`);
    expect(mailSettings, secret).toThrow(/^SMTP_URL không đọc được: [^@]*ví dụ \/ thành %2F$/);
  }
  vi.stubEnv("SMTP_URL", "smtps://");
  expect(mailSettings).toThrow();
  for (const url of [
    "smtps://ten:bi%2Fmat@thu.example.com",
    "smtps://ten:bi%mat@thu.example.com",
    "smtp://10.0.0.2:587",
    "smtps://ten:a@b@thu.example.com/?name=may",
  ]) {
    vi.stubEnv("SMTP_URL", url);
    expect(mailSettings()?.url).toBe(url);
  }
});
