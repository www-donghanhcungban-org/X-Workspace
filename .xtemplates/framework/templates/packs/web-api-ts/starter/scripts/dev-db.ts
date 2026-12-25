// `pnpm db:dev`: dựng cơ sở dữ liệu cho `pnpm dev`, chạy lại được nhiều lần.
// Chưa đặt MIGRATION_DATABASE_URL: chạy PostgreSQL trong Docker, chỉ nghe loopback, mật khẩu ngẫu nhiên ghi vào `.env`
// (gitignore). Đã đặt: dùng máy chủ đó, tạo database nếu thiếu. Cả hai đường đều chạy migration bằng tài khoản quản trị
// rồi tạo tài khoản riêng cho ứng dụng; DATABASE_URL trong `.env` là tài khoản riêng đó.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { parseEnv } from "node:util";
import { dbTarget } from "./db-target.ts";

// Cùng ảnh với bản preview (ops/dev/compose.yaml).
const IMAGE = "postgres:17.11-trixie@sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3";
const ENV_FILE = ".env";
const AGAIN = "rồi chạy lại `pnpm db:dev`.";

type Values = Record<string, string | undefined>;

function readEnv(): Values {
  return existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
}

// Chỉ nối khoá còn thiếu: không sửa dòng người dùng đã viết.
function addEnv(values: Values): void {
  const have = readEnv();
  const lines = Object.entries(values).filter(([key]) => have[key] === undefined);
  if (lines.length === 0) return;
  const old = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, "utf8") : "";
  const head = old === "" || old.endsWith("\n") ? "" : "\n";
  appendFileSync(ENV_FILE, head + lines.map(([key, value]) => `${key}=${value}\n`).join(""), { mode: 0o600 });
  chmodSync(ENV_FILE, 0o600);
}

const projectId = () => createHash("sha256").update(process.cwd()).digest("hex").slice(0, 10);

// `.env` do bản cũ của lệnh này ghi: DATABASE_URL là tài khoản quản trị của container. Đổi tên đúng dòng đó.
function splitOldEnv(saved: Values): Values {
  if (!saved.XT_DEV_DB_CONTAINER || saved.MIGRATION_DATABASE_URL || !saved.DATABASE_URL) return saved;
  if (new URL(saved.DATABASE_URL).username !== "postgres") return saved;
  const text = readFileSync(ENV_FILE, "utf8").replace(/^DATABASE_URL=/m, "MIGRATION_DATABASE_URL=");
  writeFileSync(ENV_FILE, text);
  return readEnv();
}

// Mỗi database một tài khoản: src/roles.ts không đổi mật khẩu của tài khoản đang thuộc database khác.
function appName(url: string): string {
  const id = createHash("sha256")
    .update(`${process.cwd()}\n${dbTarget(url)}`)
    .digest("hex");
  return `xt_app_${id.slice(0, 10)}`;
}

function appUrl(ownerUrl: string): string {
  const url = new URL(ownerUrl);
  url.username = appName(ownerUrl);
  url.password = randomBytes(24).toString("hex");
  return url.toString();
}

// Tài khoản ứng dụng phải ở đúng database vừa dựng, nếu không `pnpm dev` mở nhầm database cũ. Chỉ thay dòng do lệnh này
// ghi (nhận ra qua tên tài khoản); chuỗi người dùng tự đặt thì dừng và nêu cả hai database.
function runtimeUrl(ownerUrl: string, given: string | undefined, saved: string | undefined): string {
  const runtime = given || saved;
  if (!runtime) return appUrl(ownerUrl);
  if (dbTarget(runtime) === dbTarget(ownerUrl)) return runtime;
  if (!given && new URL(runtime).username === appName(runtime)) return appUrl(ownerUrl);
  throw new Error(
    `DATABASE_URL đang trỏ tới ${dbTarget(runtime)} còn MIGRATION_DATABASE_URL trỏ tới ${dbTarget(ownerUrl)}: sửa hoặc bỏ một biến ${AGAIN}`,
  );
}

function saveAppUrl(url: string): void {
  if (readEnv().DATABASE_URL !== undefined) {
    const line = /^[ \t]*(?:export[ \t]+)?DATABASE_URL[ \t]*=.*$/gm;
    const text = readFileSync(ENV_FILE, "utf8").replace(line, () => `DATABASE_URL=${url}`);
    writeFileSync(ENV_FILE, text);
  }
  addEnv({ DATABASE_URL: url });
}

function docker(args: string[], env: Values = {}): void {
  execFileSync("docker", args, { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"] });
}

function dockerWorks(args: string[]): boolean {
  try {
    docker(args);
    return true;
  } catch {
    return false;
  }
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

async function startContainer(saved: Values): Promise<string> {
  if (!dockerWorks(["version"])) {
    throw new Error(
      `Không dùng được Docker: bật Docker Engine hoặc đặt MIGRATION_DATABASE_URL tới PostgreSQL 17 có sẵn, ${AGAIN}`,
    );
  }
  const name = saved.XT_DEV_DB_CONTAINER ?? `xt-dev-db-${projectId()}`;
  const old = saved.MIGRATION_DATABASE_URL ? new URL(saved.MIGRATION_DATABASE_URL) : null;
  const password = old ? old.password : randomBytes(24).toString("hex");
  const port = old ? old.port : String(await freePort());
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/xt_preview`;
  // Ghi trước khi dựng: volume giữ mật khẩu của lần đầu, lần chạy sau phải dùng đúng nó.
  addEnv({ XT_DEV_DB_CONTAINER: name, MIGRATION_DATABASE_URL: url });
  if (dockerWorks(["container", "inspect", name])) {
    docker(["start", name]);
  } else {
    const run = ["run", "--detach", "--name", name, "--publish", `127.0.0.1:${port}:5432`];
    const data = ["--volume", `${name}:/var/lib/postgresql/data`];
    const env = ["--env", "POSTGRES_PASSWORD", "--env", "POSTGRES_DB=xt_preview"];
    docker([...run, ...env, ...data, IMAGE], { POSTGRES_PASSWORD: password });
  }
  const ready = ["exec", name, "pg_isready", "--quiet", "-h", "127.0.0.1", "-U", "postgres"];
  for (let attempt = 0; !dockerWorks(ready); attempt++) {
    if (attempt === 60) throw new Error(`PostgreSQL chưa sẵn sàng: xem \`docker logs ${name}\`, ${AGAIN}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return url;
}

async function migrateUp(url: string): Promise<void> {
  const { createDb } = await import("../src/db.ts");
  const { createDatabase, migrate } = await import("../src/migrate.ts");
  const run = async () => {
    const db = createDb(url, 1);
    try {
      await migrate(db as never, "up");
    } finally {
      await db.destroy();
    }
  };
  try {
    await run();
  } catch (err) {
    if ((err as { code?: unknown }).code !== "3D000") throw err;
    await createDatabase(url);
    await run();
  }
}

async function appLogin(ownerUrl: string, url: string): Promise<void> {
  const { createDb } = await import("../src/db.ts");
  const { ensureAppLogin } = await import("../src/roles.ts");
  const owner = createDb(ownerUrl, 1);
  try {
    await ensureAppLogin(owner, url);
  } finally {
    await owner.destroy();
  }
}

// Tài khoản demo chỉ cho database `xt_preview` trên máy này (seed.mjs cũng chặn như vậy).
function seedDemo(url: string): boolean {
  const { pathname, hostname } = new URL(url);
  const local = hostname === "127.0.0.1" || hostname === "localhost";
  if (pathname !== "/xt_preview" || !local || !existsSync("ops/dev/seed.mjs")) return false;
  addEnv({
    XT_DEMO_OWNER_PASSWORD: randomBytes(18).toString("hex"),
    XT_DEMO_GUEST_PASSWORD: randomBytes(18).toString("hex"),
  });
  const env = { ...process.env, ...readEnv(), MIGRATION_DATABASE_URL: url, XT_PREVIEW_BUILD: "1" };
  execFileSync(process.execPath, ["ops/dev/seed.mjs"], { env, stdio: ["ignore", "ignore", "pipe"] });
  return true;
}

async function main(): Promise<void> {
  const saved = splitOldEnv(readEnv());
  const given = process.env.MIGRATION_DATABASE_URL || saved.MIGRATION_DATABASE_URL;
  const runtime = process.env.DATABASE_URL || saved.DATABASE_URL;
  if (!given && runtime) {
    throw new Error(`Đặt tài khoản quản trị vào MIGRATION_DATABASE_URL thay cho DATABASE_URL, ${AGAIN}`);
  }
  const ours = !given || (saved.XT_DEV_DB_CONTAINER !== undefined && given === saved.MIGRATION_DATABASE_URL);
  const url = ours ? await startContainer(saved) : given;
  const app = runtimeUrl(url, process.env.DATABASE_URL, saved.DATABASE_URL);
  await migrateUp(url);
  await appLogin(url, app);
  if (app !== runtime) saveAppUrl(app);
  const login = seedDemo(url)
    ? " Đăng nhập: owner@example.test, mật khẩu ở dòng XT_DEMO_OWNER_PASSWORD trong tệp .env."
    : "";
  const hint =
    ours || saved.MIGRATION_DATABASE_URL === url
      ? ""
      : " Giữ MIGRATION_DATABASE_URL trong môi trường khi chạy migration.";
  console.log(`Cơ sở dữ liệu dev đã sẵn sàng, chạy tiếp \`pnpm dev\`.${login}${hint}`);
}

// Một câu, không kèm URL hay stack. Lỗi của Docker chỉ lấy dòng đầu; mật khẩu đi qua env nên không nằm trong đó.
function sentence(err: unknown): string {
  const { code, stderr, message, name } = err as Error & { code?: unknown; stderr?: unknown };
  if (name === "RoleError") return `${message}, ${AGAIN}`;
  if (stderr) {
    const first = String(stderr).trim().split("\n")[0];
    return `Lệnh dựng cơ sở dữ liệu lỗi (${first}): sửa theo thông báo ${AGAIN}`;
  }
  if (typeof code === "string")
    return `Không dựng được cơ sở dữ liệu (${code}): kiểm MIGRATION_DATABASE_URL ${AGAIN}`;
  return message?.includes("pnpm db:dev")
    ? message
    : `Không dựng được cơ sở dữ liệu: kiểm MIGRATION_DATABASE_URL và DATABASE_URL ${AGAIN}`;
}

try {
  await main();
} catch (err) {
  console.error(sentence(err));
  process.exitCode = 1;
}
