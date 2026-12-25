// Server prototype: chỉ loopback, chỉ tệp tĩnh, không có route API và không cần cơ sở dữ liệu. Nó phục vụ đúng các tệp
// giao diện của sản phẩm dưới cùng chính sách bảo mật nội dung với bản thật, để thứ được duyệt là thứ sẽ chạy.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrototypeServer, DEFAULT_PORT, portFromEnv } from "../prototype/server.ts";
import { serveNotesUi } from "../src/notes-ui.ts";

const file = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

function listen(server: ReturnType<typeof createServer>): Promise<number> {
  return new Promise((ready) => {
    server.listen(0, "127.0.0.1", () => ready((server.address() as AddressInfo).port));
  });
}

function close(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((closed) => server.close(() => closed()));
}

// fetch không cho đặt header Host; dùng node:http để giả một trang lạ trỏ tên miền của nó về 127.0.0.1.
function statusWithHost(port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/", headers: { host } }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("server prototype", () => {
  const server = createPrototypeServer();
  let port: number;
  let base: string;

  beforeAll(async () => {
    port = await listen(server);
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await close(server);
  });

  it("phục vụ nguyên văn giao diện của sản phẩm, chỉ đổi điểm vào sang boot.js", async () => {
    const expected: [string, string, string][] = [
      ["/", "../src/notes-ui/index.html", "text/html; charset=utf-8"],
      ["/notes.css", "../src/notes-ui/app.css", "text/css; charset=utf-8"],
      ["/app.js", "../src/notes-ui/app.js", "text/javascript; charset=utf-8"],
      ["/notes.js", "../prototype/boot.js", "text/javascript; charset=utf-8"],
      ["/prototype/mock-api.js", "../prototype/mock-api.js", "text/javascript; charset=utf-8"],
      ["/prototype/prototype.css", "../prototype/prototype.css", "text/css; charset=utf-8"],
    ];
    for (const [path, source, type] of expected) {
      const response = await fetch(base + path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-type"), path).toBe(type);
      expect(await response.text(), path).toBe(file(source));
    }
    expect((await fetch(`${base}/?scenario=empty`)).status).toBe(200); // kịch bản đọc ở trình duyệt, không ở server
  });

  it("dùng đúng chính sách bảo mật nội dung của bản thật", async () => {
    const production = createServer((req, res) => {
      serveNotesUi(req.method, "/", res);
    });
    const productionPort = await listen(production);
    try {
      const real = await fetch(`http://127.0.0.1:${productionPort}/`);
      const preview = await fetch(`${base}/notes.js`);
      for (const header of [
        "content-security-policy",
        "x-content-type-options",
        "referrer-policy",
        "cache-control",
      ]) {
        expect(preview.headers.get(header), header).toBe(real.headers.get(header));
        expect(preview.headers.get(header), header).toBeTruthy();
      }
    } finally {
      await close(production);
    }
  });

  it("không có route API hay tệp nào ngoài bảng đã khai", async () => {
    for (const path of [
      "/v1/notes",
      "/v1/login",
      "/prototype/server.ts",
      "/package.json",
      "/prototype/../package.json",
      "/%2e%2e/package.json",
      "/prototype.js",
      "/favicon.ico",
    ]) {
      expect((await fetch(base + path)).status, path).toBe(404);
    }
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      expect((await fetch(`${base}/v1/notes`, { method, body: "{}" })).status, method).toBe(405);
    }
  });

  it("báo rõ đây là prototype ở /healthz và trả HEAD không kèm thân", async () => {
    const health = await fetch(`${base}/healthz`);
    expect(await health.json()).toEqual({ status: "ok", mode: "prototype" });
    const head = await fetch(`${base}/`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(Number(head.headers.get("content-length"))).toBe(
      Buffer.byteLength(file("../src/notes-ui/index.html")),
    );
    expect(await head.text()).toBe("");
  });

  it("từ chối tên máy không phải loopback để trang web khác không đọc được prototype qua DNS rebinding", async () => {
    expect(await statusWithHost(port, `127.0.0.1:${port}`)).toBe(200);
    expect(await statusWithHost(port, `localhost:${port}`)).toBe(200);
    expect(await statusWithHost(port, `[::1]:${port}`)).toBe(200);
    for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1", `127.0.0.1:${port + 1}`]) {
      expect(await statusWithHost(port, host), host).toBe(421);
    }
  });
});

describe("cổng của server prototype", () => {
  it("mặc định 4173, nhận PORT hợp lệ và từ chối giá trị sai", () => {
    expect(DEFAULT_PORT).toBe(4173);
    expect(portFromEnv({})).toBe(4173);
    expect(portFromEnv({ PORT: "" })).toBe(4173);
    expect(portFromEnv({ PORT: "8080" })).toBe(8080);
    expect(portFromEnv({ PORT: "65535" })).toBe(65535);
    for (const PORT of ["0", "65536", "-1", "8080x", "1e3", " 80"]) {
      expect(() => portFromEnv({ PORT }), PORT).toThrow("PORT phải là số nguyên");
    }
  });

  it("pnpm prototype khởi động không cần DATABASE_URL và chỉ nghe trên loopback", async () => {
    const probe = createServer();
    const port = await listen(probe);
    await close(probe);
    const env = { ...process.env };
    delete env.DATABASE_URL;
    delete env.MIGRATION_DATABASE_URL;
    delete env.PG_TOOLS_CONTAINER;
    const child = spawn(process.execPath, ["prototype/server.ts"], {
      env: { ...env, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    try {
      const line = await new Promise<string>((resolve, reject) => {
        let output = "";
        child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          output += chunk;
          if (output.includes("\n")) resolve(output.trim());
        });
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
          output += chunk;
        });
        child.on("exit", (code) => reject(new Error(`server prototype thoát sớm (${code}): ${output}`)));
        child.on("error", reject);
      });
      expect(line).toBe(`Prototype (dữ liệu mẫu, không backend): http://127.0.0.1:${port}/`);
      const health = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(await health.json()).toEqual({ status: "ok", mode: "prototype" });
    } finally {
      child.kill();
    }
  });
});
