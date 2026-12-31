// Chạy `node src/server.ts` thật: SIGTERM phải để yêu cầu đang chạy xong rồi mới thoát, và `HOST` chọn địa chỉ nghe.
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { dropDatabase, type Fresh, freshDatabase, loginAs, seedTenant, type Tenant } from "./helpers.ts";

let fresh: Fresh;
let tenant: Tenant;
const children: ChildProcess[] = [];

beforeAll(async () => {
  fresh = await freshDatabase();
  tenant = await seedTenant(fresh.owner, "shutdown");
});
afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
});
afterAll(async () => {
  await dropDatabase(fresh);
});

async function start(host: string, url = fresh.url) {
  const child = spawn(process.execPath, ["src/server.ts"], {
    env: { ...process.env, DATABASE_URL: url, HOST: host, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  children.push(child);
  const exited = once(child, "exit") as Promise<[number | null, NodeJS.Signals | null]>;
  let out = "";
  const port = await new Promise<number>((ok, fail) => {
    child.stdout?.on("data", (chunk) => {
      out += chunk;
      const found = /^nghe .*:(\d+)$/m.exec(out);
      if (found) ok(Number(found[1]));
    });
    child.once("exit", (code) => fail(new Error(`server thoát ${code} trước khi nghe`)));
  });
  return { child, port, exited, base: `http://${host}:${port}` };
}

function refused(port: number, host: string): Promise<boolean> {
  return new Promise((done) => {
    const probe = connect(port, host);
    // Một lần bắt tay TCP trùng lúc đóng cổng có thể chờ lâu hơn cả expect.poll.
    // Hết hạn chỉ cho phép thử tiếp, không chứng minh cổng đã đóng.
    const retry = () => {
      probe.destroy();
      done(false);
    };
    probe.setTimeout(150, retry);
    probe.once("connect", retry);
    probe.once("error", (error: NodeJS.ErrnoException) => done(error.code === "ECONNREFUSED"));
  });
}

// Gửi đầu yêu cầu POST rồi dừng: `100 Continue` báo server đã nhận và đang chờ phần thân.
async function halfPost(port: number, token: string, body: string) {
  const socket: Socket = connect(port, "127.0.0.1");
  let received = "";
  socket.on("data", (chunk) => {
    received += chunk;
  });
  socket.on("error", () => {});
  const closed = once(socket, "close");
  await once(socket, "connect");
  socket.write(
    `POST /v1/notes HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${token}\r\n` +
      `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nExpect: 100-continue\r\n\r\n`,
  );
  while (!received.includes("100 Continue")) await once(socket, "data");
  return { socket, closed, received: () => received };
}

it("SIGTERM khi POST đang chạy: yêu cầu xong, /readyz 503, không nhận kết nối mới, thoát 0", async () => {
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, tenant);
  const body = JSON.stringify({ body: "ghi chú gửi dở lúc tắt" });
  const post = await halfPost(app.port, token, body);
  app.child.kill("SIGTERM");
  await expect.poll(() => refused(app.port, "127.0.0.1")).toBe(true);
  expect(app.child.exitCode).toBeNull();
  const sent = Date.now();
  // /readyz đi trên chính kết nối đang mở (kết nối mới đã bị từ chối).
  post.socket.write(`${body}GET /readyz HTTP/1.1\r\nHost: x\r\n\r\n`);
  await post.closed;
  expect(post.received()).toContain("HTTP/1.1 201");
  expect(post.received()).toContain("HTTP/1.1 503");
  expect(post.received()).toContain('{"status":"not_ready","reason":"shutting_down"}');
  expect(await app.exited).toEqual([0, null]);
  // Kết nối keep-alive vừa rảnh phải được đóng ngay, không đợi hết 5 s của Node.
  expect(Date.now() - sent).toBeLessThan(3_000);
  const saved = await fresh.owner
    .selectFrom("notes")
    .select("id")
    .where("body", "=", "ghi chú gửi dở lúc tắt")
    .execute();
  expect(saved).toHaveLength(1);
});

it("yêu cầu không bao giờ xong không giữ tiến trình quá hạn chờ", async () => {
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, tenant);
  await halfPost(app.port, token, '{"body":"không gửi"}');
  const sent = Date.now();
  app.child.kill("SIGTERM");
  expect(await app.exited).toEqual([0, null]);
  // Hạn chờ 8 s, ngắn hơn 10 s mà `docker stop` đợi trước khi SIGKILL.
  expect(Date.now() - sent).toBeGreaterThan(7_000);
  expect(Date.now() - sent).toBeLessThan(10_000);
});

it("kết nối mở sẵn chưa gửi gì không giữ tiến trình", async () => {
  const app = await start("127.0.0.1");
  const silent = connect(app.port, "127.0.0.1").on("error", () => {});
  await once(silent, "connect");
  // Kết nối được nhận theo thứ tự, nên khi yêu cầu này có phản hồi thì server đã giữ `silent`.
  await fetch(`${app.base}/healthz`);
  const sent = Date.now();
  app.child.kill("SIGTERM");
  expect(await app.exited).toEqual([0, null]);
  expect(Date.now() - sent).toBeLessThan(3_000);
});

it("client đọc chậm vẫn nhận đủ phản hồi đang gửi dở lúc tắt", async () => {
  const heavy = await seedTenant(fresh.owner, "slow");
  // U+0001 thành 6 byte trong JSON: phản hồi ~6 MB, lớn hơn bộ đệm TCP nên phần còn lại nằm trong tiến trình.
  const body = "\u0001".repeat(10_000);
  await fresh.owner
    .insertInto("notes")
    .values(Array.from({ length: 100 }, () => ({ tenant_id: heavy.id, created_by: heavy.userId, body })))
    .execute();
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, heavy);
  const socket = connect(app.port, "127.0.0.1").on("error", () => {});
  const chunks: Buffer[] = [];
  socket.on("data", (chunk) => chunks.push(chunk));
  const closed = once(socket, "close");
  socket.write(`GET /v1/notes HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${token}\r\n\r\n`);
  await once(socket, "data");
  socket.pause();
  app.child.kill("SIGTERM");
  await expect.poll(() => refused(app.port, "127.0.0.1")).toBe(true);
  await new Promise((done) => setTimeout(done, 500));
  const resumed = Date.now();
  socket.resume();
  await closed;
  const received = Buffer.concat(chunks);
  expect(received.length).toBeGreaterThan(6_000_000);
  expect(received.subarray(-7).toString()).toBe("\r\n0\r\n\r\n");
  expect(await app.exited).toEqual([0, null]);
  expect(Date.now() - resumed).toBeLessThan(3_000);
});

it("đang tắt: báo Connection: close và bỏ qua SIGTERM lần hai", async () => {
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, tenant);
  const body = JSON.stringify({ body: "ghi chú lúc nhận hai SIGTERM" });
  const post = await halfPost(app.port, token, body);
  app.child.kill("SIGTERM");
  await expect.poll(() => refused(app.port, "127.0.0.1")).toBe(true);
  app.child.kill("SIGTERM");
  await new Promise((done) => setTimeout(done, 200));
  post.socket.write(body);
  await post.closed;
  expect(post.received()).toContain("HTTP/1.1 201");
  expect(post.received()).toMatch(/\r\nConnection: close\r\n/i);
  expect(await app.exited).toEqual([0, null]);
});

it("hai POST nối đuôi: yêu cầu trước xong không cắt yêu cầu sau còn đang gửi thân", async () => {
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, tenant);
  const body = JSON.stringify({ body: "ghi chú nối đuôi" });
  const post = await halfPost(app.port, token, body);
  app.child.kill("SIGTERM");
  await expect.poll(() => refused(app.port, "127.0.0.1")).toBe(true);
  post.socket.write(
    `${body}POST /v1/notes HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${token}\r\n` +
      `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n`,
  );
  await expect.poll(post.received).toContain("HTTP/1.1 201");
  await new Promise((done) => setTimeout(done, 300));
  post.socket.write(body);
  await post.closed;
  expect(post.received().split("HTTP/1.1 201")).toHaveLength(3);
  expect(await app.exited).toEqual([0, null]);
});

it("đang tắt: trang giao diện cũng báo Connection: close", async () => {
  const app = await start("127.0.0.1");
  const token = await loginAs(app.base, tenant);
  const body = JSON.stringify({ body: "ghi chú trước trang giao diện" });
  const post = await halfPost(app.port, token, body);
  app.child.kill("SIGTERM");
  await expect.poll(() => refused(app.port, "127.0.0.1")).toBe(true);
  post.socket.write(`${body}GET / HTTP/1.1\r\nHost: x\r\n\r\n`);
  await post.closed;
  const page = post.received().split("HTTP/1.1 200")[1];
  expect(page).toMatch(/\r\nConnection: close\r\n/i);
  expect(await app.exited).toEqual([0, null]);
});

it("tắt êm đóng pool: mỗi kết nối database được chào tạm biệt trước khi đóng", async () => {
  // Proxy ghi lại byte cuối mỗi kết nối gửi tới PostgreSQL: đóng pool thì đó là thông điệp Terminate ('X', dài 4).
  const target = new URL(fresh.url);
  const tails: Promise<string>[] = [];
  const proxy = createServer((client) => {
    const db = connect(Number(target.port || 5432), target.hostname);
    let tail = Buffer.alloc(0);
    client.on("data", (chunk: Buffer) => {
      tail = Buffer.concat([tail, chunk]).subarray(-5);
    });
    tails.push(new Promise((done) => client.once("close", () => done(tail.toString("hex")))));
    client.on("error", () => db.destroy());
    db.on("error", () => client.destroy());
    client.pipe(db).pipe(client);
  });
  await new Promise<void>((ok) => proxy.listen(0, "127.0.0.1", ok));
  try {
    const url = new URL(fresh.url);
    url.hostname = "127.0.0.1";
    url.port = String((proxy.address() as AddressInfo).port);
    const app = await start("127.0.0.1", url.toString());
    await loginAs(app.base, tenant);
    app.child.kill("SIGTERM");
    expect(await app.exited).toEqual([0, null]);
    expect(tails.length).toBeGreaterThan(0);
    for (const tail of await Promise.all(tails)) expect(tail).toBe("5800000004");
  } finally {
    proxy.close();
  }
});

it("HOST chọn địa chỉ nghe", async () => {
  const app = await start("127.0.0.2");
  expect((await fetch(`${app.base}/healthz`)).status).toBe(200);
  expect(await refused(app.port, "127.0.0.1")).toBe(true);
});
