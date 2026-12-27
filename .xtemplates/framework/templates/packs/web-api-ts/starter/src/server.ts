// API HTTP tối giản (node:http, không framework). Hợp đồng: contract/openapi.json — test/contract.test.ts kiểm cả hai
// chiều (không đổi không tương thích so với contract/baseline.json; phản hồi thật có đủ trường bắt buộc).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { sql } from "kysely";
import { type AuditEvent, type AuditSink, auditLine, clientAddress, stdoutSink } from "./audit.ts";
import { authenticate, login, logout, type Principal } from "./auth.ts";
import { createDb, type Db, type Tx, withTenant } from "./db.ts";
import {
  countAttempt,
  type IpPolicy,
  ipPolicyFromEnv,
  type LoginPolicy,
  lockedFor,
  loginPolicyFromEnv,
  sourceRef,
} from "./login-limit.ts";
import { pendingMigrations } from "./migrate.ts";
import { serveNotesUi } from "./notes-ui.ts";
import { canEnterTenant, overPrivileged } from "./roles.ts";

const MAX_BODY = 64 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// `Idempotency-Key` là một UUID. Nhận dạng trần lẫn dạng chuỗi có ngoặc kép của Structured Fields (bản nháp IETF
// idempotency-key-header), không phân biệt hoa thường (RFC 9562 §4). Lưu và khoá theo dạng chữ thường.
const KEY_RE = /^("?)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\1$/i;

// Số `POST /v1/login` chạy scrypt cùng lúc (mỗi lần ~128 MiB + ~0,3 s trên threadpool libuv dùng chung với DNS/fs):
// đầy → 503 `busy` + `retry-after`, không xếp hàng vô hạn (AUD-SEC-532). Ghi đè: env LOGIN_CONCURRENCY.
export const DEFAULT_LOGIN_CONCURRENCY = 2;
const RETRY_AFTER_S = "1";

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Record<string, string>;
  constructor(status: number, code: string, headers: Record<string, string> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

// Semaphore không chờ: `tryAcquire` trả false khi đầy (người gọi trả 503 ngay), `release` gọi đúng một lần mỗi lần lấy.
export class Slots {
  readonly limit: number;
  #used = 0;
  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new Error("số chỗ phải là số nguyên ≥ 1");
    }
    this.limit = limit;
  }
  get used(): number {
    return this.#used;
  }
  tryAcquire(): boolean {
    if (this.#used >= this.limit) return false;
    this.#used += 1;
    return true;
  }
  release(): void {
    if (this.#used < 1) throw new Error("release nhiều hơn acquire");
    this.#used -= 1;
  }
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    ...headers,
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(data);
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) {
      throw new HttpError(413, "body_too_large");
    }
    chunks.push(chunk as Buffer);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // rơi xuống lỗi chung
  }
  throw new HttpError(400, "invalid_json");
}

function bearer(req: IncomingMessage): string {
  const auth = req.headers.authorization ?? "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : "";
}

async function principal(db: Db, req: IncomingMessage): Promise<Principal> {
  const token = bearer(req);
  const who = token ? await authenticate(db, token) : null;
  if (!who) {
    throw new HttpError(401, "unauthorized");
  }
  return who;
}

function text(body: Record<string, unknown>, key: string, max: number, stored = true): string {
  const v = body[key];
  if (typeof v !== "string" || v.length < 1 || v.length > max) {
    throw new HttpError(422, `invalid_${key}`);
  }
  // Nửa cặp thay thế bị đổi thành U+FFFD khi mã hoá UTF-8: từ chối ở mọi trường, kể cả mật khẩu — nếu không
  // "ab\ud800cd", "ab\udfffcd" và "ab\ufffdcd" cho cùng một hash (createUser cũng từ chối, D-898). PostgreSQL không lưu
  // được U+0000: chỉ từ chối ở trường lưu vào DB; mật khẩu chỉ được băm nên khai `stored = false` và nhận NUL (AUD-CODE-094).
  if (!v.isWellFormed() || (stored && v.includes("\u0000"))) {
    throw new HttpError(422, `invalid_${key}`);
  }
  return v;
}

function requestKey(header: string | string[] | undefined): string | undefined {
  if (header === undefined) return undefined;
  const match = typeof header === "string" ? KEY_RE.exec(header) : null;
  if (!match?.[2]) throw new HttpError(400, "invalid_key");
  return match[2].toLowerCase();
}

// Số 64 bit của khoá advisory cho một lần tạo, tính ở ứng dụng để không dựa vào hàm băm nội bộ của PostgreSQL.
// Hai phạm vi trùng số chỉ làm một bên nhận 409 oan; tra cứu luôn dùng đủ tenant, người dùng và khoá.
export function noteLockId(tenantId: string, userId: string, key: string): string {
  const scope = `notes:${tenantId}:${userId}:${key}`;
  return createHash("sha256").update(scope).digest().readBigInt64BE(0).toString();
}

// Ghi chú đã tạo bằng khoá này của chính người gọi (RLS giới hạn theo tenant). Cùng khoá mà khác nội dung là lỗi client.
async function replayed(tx: Tx, who: Principal, key: string, body: string) {
  const old = await tx
    .selectFrom("note_requests")
    .innerJoin("notes", "notes.id", "note_requests.note_id")
    .select(["notes.id", "notes.body", "notes.created_at"])
    .where("note_requests.user_id", "=", who.userId)
    .where("note_requests.request_id", "=", key)
    .executeTakeFirst();
  if (old && old.body !== body) throw new HttpError(422, "key_reused");
  return old;
}

function inProgress(): HttpError {
  return new HttpError(409, "in_progress", { "retry-after": RETRY_AFTER_S });
}

function isDuplicateRequest(err: unknown): boolean {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  return e?.code === "23505" && e.constraint === "note_requests_pkey";
}

// Ở mức cô lập SERIALIZABLE, hai yêu cầu cùng khoá chạy đua có thể nhận 40001 thay vì 23505 (AUD-CODE-095). Transaction
// đã lùi hết, nên với yêu cầu có khoá thì trả cùng 409 để client gửi lại nhận bản đã lưu.
function isSerializationFailure(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === "40001";
}

interface Ctx {
  db: Db;
  loginSlots: Slots;
  loginPolicy: LoginPolicy;
  loginIp: IpPolicy;
  audit: (req: IncomingMessage, event: AuditEvent) => void;
}

type Handler = (ctx: Ctx, req: IncomingMessage, id: string) => Promise<[number, unknown]>;

const IP_LOCKED = { outcome: "denied", reason: "ip_locked" } as const;

function refuseSource({ audit }: Ctx, req: IncomingMessage, waitSeconds: number): never {
  audit(req, { event: "auth.login", ...IP_LOCKED });
  throw new HttpError(429, "too_many_attempts", { "retry-after": String(waitSeconds) });
}

// Đếm theo địa chỉ sau khi đã giữ chỗ, trước mọi việc khác: lần bị trả 503 không tính vào trần, nên người thử lại theo
// Retry-After không tự khoá địa chỉ của mình; nguồn đã bị chặn không đụng bộ đếm tài khoản và không chạy scrypt.
async function limitSource(ctx: Ctx, req: IncomingMessage, source: string): Promise<void> {
  const { lockSeconds } = ctx.loginPolicy;
  const attempt = await countAttempt(ctx.db, source, { maxAttempts: ctx.loginIp.maxAttempts, lockSeconds });
  if (!attempt.allowed) refuseSource(ctx, req, attempt.waitSeconds);
  if (attempt.startsLock) ctx.audit(req, { event: "auth.lockout", ...IP_LOCKED, lock_seconds: lockSeconds });
}

const postLogin: Handler = async (ctx, req) => {
  const { db, loginSlots, loginPolicy, loginIp, audit } = ctx;
  // Đọc + kiểm body trước khi giữ chỗ: client gửi chậm không chiếm chỗ của scrypt.
  const body = await readJson(req);
  const email = text(body, "email", 320);
  const password = text(body, "password", 1000, false);
  // Mã thiết bị cũ hoặc hỏng không phải lỗi của người dùng: bỏ qua và đếm như người lạ.
  const device = typeof body.deviceToken === "string" ? body.deviceToken : "";
  // Địa chỉ đang bị khoá dừng ở đây, trước khi giữ chỗ: nếu không, nó gọi liên tục là chiếm hết chỗ của người khác.
  const source = await sourceRef(db, clientAddress(req, loginIp.trustProxy));
  const wait = await lockedFor(db, source, loginIp.maxAttempts);
  if (wait > 0) refuseSource(ctx, req, wait);
  if (!loginSlots.tryAcquire()) {
    throw new HttpError(503, "busy", { "retry-after": RETRY_AFTER_S });
  }
  let result: Awaited<ReturnType<typeof login>>;
  try {
    await limitSource(ctx, req, source);
    result = await login(db, email, password, loginPolicy, device);
  } finally {
    loginSlots.release();
  }
  const who = {
    event: "auth.login",
    account_ref: result.accountRef,
    known_device: result.knownDevice,
  } as const;
  if (result.outcome === "locked") {
    audit(req, { ...who, outcome: "denied", reason: "locked" });
    throw new HttpError(429, "too_many_attempts", { "retry-after": String(result.retryAfterS) });
  }
  if (result.outcome === "failure") {
    audit(req, { ...who, outcome: "denied", reason: "invalid_credentials" });
    if (result.lockSeconds > 0) {
      audit(req, { ...who, event: "auth.lockout", outcome: "denied", lock_seconds: result.lockSeconds });
    }
    throw new HttpError(401, "invalid_credentials");
  }
  audit(req, { ...who, outcome: "success", actor: result.userId });
  const { token, draftScope, deviceToken } = result;
  return [200, { token, draftScope, deviceToken }];
};

// Lũy đẳng: token đã huỷ hoặc không còn trong DB cũng nhận 200, nên client gửi lại được sau khi mất phản hồi.
const postLogout: Handler = async ({ db, audit }, req) => {
  const token = bearer(req);
  if (!token) {
    throw new HttpError(401, "unauthorized");
  }
  const userId = await logout(db, token);
  if (userId) audit(req, { event: "auth.logout", outcome: "success", actor: userId });
  return [200, { status: "signed_out" }];
};

const listNotes: Handler = async ({ db }, req) => {
  const who = await principal(db, req);
  const notes = await withTenant(db, who.tenantId, (tx) =>
    tx
      .selectFrom("notes")
      .select(["id", "body", "created_at"])
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .limit(100)
      .execute(),
  );
  return [200, { notes }];
};

const createNote: Handler = async ({ db }, req) => {
  const who = await principal(db, req);
  const body = text(await readJson(req), "body", 10000);
  const key = requestKey(req.headers["idempotency-key"]);
  const note = await withTenant(db, who.tenantId, async (tx) => {
    if (key) {
      // Tra trước khi khoá: lần gửi lại của yêu cầu đã xong luôn nhận lại kết quả, không bao giờ gặp 409.
      const done = await replayed(tx, who, key, body);
      if (done) return done;
      // Khoá giữ tới hết transaction và chỉ để báo bận ngay thay vì chờ ở khoá chính. Yêu cầu cùng khoá có thể vừa
      // commit giữa lần tra trên và lúc lấy được khoá, nên tra lại.
      const lockId = noteLockId(who.tenantId, who.userId, key);
      const lock = await sql<{
        ok: boolean;
      }>`SELECT pg_try_advisory_xact_lock(${lockId}::bigint) AS ok`.execute(tx);
      if (!lock.rows[0]?.ok) throw inProgress();
      const raced = await replayed(tx, who, key, body);
      if (raced) return raced;
    }
    const created = await tx
      .insertInto("notes")
      .values({ body, created_by: who.userId })
      .returning(["id", "body", "created_at"])
      .executeTakeFirstOrThrow();
    if (key) {
      try {
        await tx
          .insertInto("note_requests")
          .values({ user_id: who.userId, request_id: key, note_id: created.id })
          .execute();
      } catch (err) {
        // Khoá chính là hàng rào cuối: mức cô lập cao hơn READ COMMITTED không thấy hàng vừa commit ở lần tra lại,
        // hoặc có mã ghi bảng mà không lấy khoá. Transaction lùi cả ghi chú vừa chèn; client gửi lại sẽ nhận bản đã lưu.
        if (isDuplicateRequest(err)) throw inProgress();
        throw err;
      }
    }
    return created;
  }).catch((err: unknown) => {
    if (key && isSerializationFailure(err)) throw inProgress();
    throw err;
  });
  return [201, note];
};

const getNote: Handler = async ({ db }, req, id) => {
  const who = await principal(db, req);
  const note = UUID_RE.test(id)
    ? await withTenant(db, who.tenantId, (tx) =>
        tx.selectFrom("notes").select(["id", "body", "created_at"]).where("id", "=", id).executeTakeFirst(),
      )
    : undefined;
  if (!note) {
    throw new HttpError(404, "not_found"); // tenant khác cũng là 404: không lộ id có tồn tại
  }
  return [200, note];
};

function route(method: string, path: string): [Handler, string] | null {
  if (method === "POST" && path === "/v1/login") return [postLogin, ""];
  if (method === "POST" && path === "/v1/logout") return [postLogout, ""];
  if (method === "GET" && path === "/v1/notes") return [listNotes, ""];
  if (method === "POST" && path === "/v1/notes") return [createNote, ""];
  const m = /^\/v1\/notes\/([^/]+)$/.exec(path);
  if (method === "GET" && m?.[1]) return [getNote, m[1]];
  return null;
}

function parsePath(url: string | undefined): string {
  try {
    return new URL(url ?? "/", "http://localhost").pathname;
  } catch {
    throw new HttpError(400, "invalid_url");
  }
}

export function loginConcurrencyFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.LOGIN_CONCURRENCY;
  if (raw === undefined || raw === "") return DEFAULT_LOGIN_CONCURRENCY;
  if (!/^\d+$/.test(raw) || Number(raw) < 1) {
    throw new Error("LOGIN_CONCURRENCY phải là số nguyên ≥ 1");
  }
  return Number(raw);
}

const UNSAFE_ROLE =
  "DATABASE_URL đang dùng tài khoản quản trị hoặc tài khoản sở hữu bảng nên RLS không bảo vệ được dữ liệu. " +
  "Tạo tài khoản riêng cho ứng dụng bằng `node src/roles.ts` rồi chạy lại.";

const NO_TENANT_ROLE =
  "Tài khoản DB không đổi sang được vai trò app_rw nên mọi yêu cầu theo tenant sẽ hỏng (thường gặp sau khi khôi phục " +
  "sang cụm mới). Chạy lại `node src/roles.ts`.";

// `/healthz` chỉ nói tiến trình còn sống; `/readyz` nói đã phục vụ được: nối được database bằng tài khoản đúng quyền và
// đủ migration. Lý do sai tài khoản chỉ ghi log, không trả ra ngoài.
async function notReady(db: Db): Promise<"database" | "migrations" | null> {
  try {
    if (await overPrivileged(db)) throw new Error(UNSAFE_ROLE);
    if (!(await canEnterTenant(db))) throw new Error(NO_TENANT_ROLE);
    return (await pendingMigrations(db)).length === 0 ? null : "migrations";
  } catch (err) {
    console.error(err);
    return "database";
  }
}

export interface AppOptions {
  loginConcurrency?: number;
  loginPolicy?: LoginPolicy;
  loginIp?: IpPolicy;
  audit?: AuditSink;
  buildDigest?: string;
  liveAssets?: boolean;
}

export function createApp(db: Db, opts: AppOptions = {}): Server {
  const sink = opts.audit ?? stdoutSink;
  const loginIp = opts.loginIp ?? ipPolicyFromEnv();
  const ctx: Ctx = {
    db,
    loginSlots: new Slots(opts.loginConcurrency ?? loginConcurrencyFromEnv()),
    loginPolicy: opts.loginPolicy ?? loginPolicyFromEnv(),
    loginIp,
    audit: (req, event) => sink(auditLine(req, event, loginIp.trustProxy)),
  };
  // Không phục vụ /v1 cho tới khi biết chắc tài khoản DB chịu RLS: lúc khởi động database có thể chưa nối được nên lần
  // kiểm ở đó không đủ. Kiểm đạt một lần thì thôi hỏi lại.
  let vetted = false;
  const vet = async () => {
    if (vetted) return;
    if (await overPrivileged(db)) throw new Error(UNSAFE_ROLE);
    vetted = true;
  };
  const server = createServer(async (req, res) => {
    conns.set(req.socket, res);
    // `close` đến sau khi phản hồi đã rời bộ đệm của Node: lúc đó kết nối mới rảnh, đang tắt thì đóng ngay.
    res.once("close", () => {
      if (conns.get(req.socket) !== res) return;
      conns.set(req.socket, undefined);
      if (!server.listening) server.closeIdleConnections();
    });
    // Đang tắt: phản hồi cho yêu cầu mới nhất của kết nối báo `Connection: close` để client không gửi tiếp vào đó.
    const closing = () => {
      if (!server.listening && conns.get(req.socket) === res) res.shouldKeepAlive = false;
    };
    const reply = (status: number, body: unknown, headers?: Record<string, string>) => {
      closing();
      send(res, status, body, headers);
    };
    // Mọi bước, kể cả parse URL, nằm trong try: llhttp nhận request-target mà WHATWG URL không parse được
    // (`GET http://[::1 HTTP/1.1`) — lỗi lọt ra ngoài handler async là unhandled rejection, Node thoát.
    try {
      const path = parsePath(req.url);
      closing();
      if (serveNotesUi(req.method, path, res, opts.liveAssets)) return;
      if (req.method === "GET" && path === "/healthz") {
        reply(200, { status: "ok", ...(opts.buildDigest ? { digest: opts.buildDigest } : {}) });
        return;
      }
      if (req.method === "GET" && path === "/readyz") {
        const reason = server.listening ? await notReady(db) : "shutting_down";
        reply(reason ? 503 : 200, reason ? { status: "not_ready", reason } : { status: "ready" });
        return;
      }
      const found = route(req.method ?? "", path);
      if (!found) {
        throw new HttpError(404, "not_found");
      }
      await vet();
      const [status, body] = await found[0](ctx, req, found[1]);
      reply(status, body);
    } catch (err) {
      if (err instanceof HttpError) {
        reply(err.status, { error: err.code }, err.headers);
      } else {
        console.error(err);
        reply(500, { error: "internal" });
      }
    }
  });
  // Kết nối đang mở → phản hồi còn dở trên đó (`undefined`: rảnh). Thay `closeIdleConnections` mà `server.close()` gọi:
  // bản của Node coi là rảnh ngay sau `res.end()` dù dữ liệu còn trong bộ đệm, và bỏ sót kết nối chưa gửi byte nào.
  const conns = new Map<Socket, ServerResponse | undefined>();
  server.on("connection", (socket) => {
    conns.set(socket, undefined);
    socket.once("close", () => conns.delete(socket));
  });
  server.closeIdleConnections = () => {
    for (const [socket, res] of conns) if (!res) socket.destroy();
  };
  return server;
}

// Thời gian chờ yêu cầu dở khi tắt: ngắn hơn 10 s mà `docker stop` đợi trước khi SIGKILL.
const SHUTDOWN_GRACE_MS = 8_000;

// SIGTERM: ngừng nhận kết nối mới, chờ yêu cầu dở xong rồi đóng pool; quá hạn thì cắt. Cả hai đường đều thoát 0.
export function stopOnSigterm(server: Server, db: Pick<Db, "destroy">): void {
  let stopping = false;
  // `on`, không phải `once`: SIGTERM gửi thêm không được giết ngang tiến trình, đã có hạn chờ.
  process.on("SIGTERM", () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => {
      console.error(`Quá ${SHUTDOWN_GRACE_MS} ms vẫn còn yêu cầu dở: thoát.`);
      process.exit(0);
    }, SHUTDOWN_GRACE_MS);
    server.close(() => void db.destroy().finally(() => process.exit(0)));
  });
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("thiếu DATABASE_URL");
    process.exit(2);
  }
  const port = Number(process.env.PORT ?? 3000);
  const opts: AppOptions = {};
  if (process.env.XT_PREVIEW_BUILD === "1") {
    opts.buildDigest = readFileSync(new URL("../.build-digest", import.meta.url), "utf8").trim();
    if (!/^[a-f0-9]{64}$/.test(opts.buildDigest)) throw new Error("Digest bản dev không hợp lệ");
  }
  const db = createDb(url);
  // Database chưa nối được thì vẫn mở cổng: `/readyz` báo 503, và /v1 chỉ phục vụ sau khi tài khoản được kiểm (createApp).
  const unsafe = await overPrivileged(db).catch((err: unknown) => {
    console.error("Chưa kiểm được tài khoản trong DATABASE_URL, sẽ kiểm lại trước yêu cầu đầu tiên.", err);
    return false;
  });
  if (unsafe) {
    console.error(UNSAFE_ROLE);
    process.exit(2);
  }
  const server = createApp(db, opts);
  stopOnSigterm(server, db);
  // Không đặt HOST thì nghe mọi địa chỉ, như trước (bản dev trong Docker cần thế).
  const host = process.env.HOST || undefined;
  server.listen(port, host, () =>
    console.log(`nghe ${host ?? ""}:${(server.address() as AddressInfo).port}`),
  );
}
