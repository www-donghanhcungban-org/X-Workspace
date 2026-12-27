import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requestLink } from "../src/app/(auth)/actions.ts";
import { POST } from "../src/app/api/auth/[...all]/route.ts";
import { type Auth, getAuth } from "../src/server/auth.ts";
import type { Db } from "../src/server/db.ts";
import { readLink, sendLink } from "../src/server/inbox.ts";
import type { Mail } from "../src/server/mail.ts";
import { count, logged, openDb, refuseInsert, type TestDb, tokenIn } from "./helpers.ts";

// Next giữ yêu cầu và việc chạy sau khi trả lời; thay bằng địa chỉ tự đặt và một hàng đợi để thấy việc nào chạy lúc nào.
const now = vi.hoisted(() => ({
  db: undefined as unknown,
  from: "10.9.0.1",
  later: [] as (() => Promise<void>)[],
  outbox: [] as Mail[],
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": now.from }) }));
vi.mock("next/server", () => ({ after: (job: () => Promise<void>) => void now.later.push(job) }));
vi.mock("../src/server/db.ts", async (original) => ({ ...(await original<object>()), getDb: async () => now.db as Db }));
vi.mock("../src/server/mail.ts", async (original) => ({
  ...(await original<object>()),
  sendMail: async (mail: Mail) => void now.outbox.push(mail),
}));

const ORIGIN = "http://localhost:3000";
const OLD = "mot-cau-dai-de-nho";
const NEXT = "mot-cau-dai-khac-han";
let t: TestDb;
let auth: Auth;
let address = 0;

beforeAll(async () => {
  t = await openDb();
  now.db = t.admin;
  auth = await getAuth();
});
afterAll(() => t.close());
beforeEach(() => {
  now.later = [];
  now.outbox = [];
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await t.admin.deleteFrom("sign_in_attempts").execute();
});

const nextAddress = (): string => `10.8.${++address >> 8}.${address & 255}`;

function call(action: string, body: object, cookie = ""): Promise<Response> {
  const headers = { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": nextAddress(), cookie };
  return POST(new Request(`${ORIGIN}/api/auth/${action}`, { method: "POST", headers, body: JSON.stringify(body) }));
}
/** Gửi form như người dùng; việc chạy sau khi trả lời nằm lại trong `now.later`. */
function ask(email: string, from = nextAddress()) {
  now.from = from;
  const form = new FormData();
  form.set("email", email);
  return requestLink({ status: "idle", email: "" }, form);
}
async function tokenFor(email: string): Promise<string> {
  await sendLink(auth, t.admin, email);
  return tokenIn(now.outbox.at(-1));
}
const reset = (token: string, newPassword: string, more: object = {}, cookie = "") =>
  call("reset-password", { token, newPassword, ...more }, cookie);
const signIn = (email: string, password: string, cookie = "") => call("sign-in/email", { email, password }, cookie);
const cookies = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
/** Chạy `job` một lần ngay trước khi thư viện gọi `target[name]`: một yêu cầu khác chen vào giữa chừng, lần nào cũng đúng chỗ đó. */
function interruptAt(target: object, name: string, job: () => Promise<unknown>): void {
  const methods = target as Record<string, (...args: unknown[]) => unknown>;
  const real = methods[name];
  vi.spyOn(methods, name).mockImplementationOnce(async (...args) => {
    await job();
    return real?.(...args);
  });
}
const sessionsOf = async (email: string) =>
  t.admin
    .selectFrom("session")
    .selectAll()
    .where("userId", "=", String((await userOf(email))?.id))
    .execute();
const userOf = (email: string) => t.admin.selectFrom("user").selectAll().where("email", "=", email).executeTakeFirst();

describe("xin liên kết", () => {
  it("email đã có và chưa có tài khoản nhận cùng câu trả lời, trước khi máy chủ biết có tài khoản hay không", async () => {
    await reset(await tokenFor("an@example.com"), OLD);
    now.outbox = [];
    const before = [await count(t.admin, "user"), await count(t.admin, "verification")];
    const answers = [await ask("an@example.com"), await ask("la@example.com")];
    expect(answers.map((answer) => ({ ...answer, email: undefined }))).toEqual(Array(2).fill({ status: "sent", local: true }));
    // Chưa có gì khác nhau xảy ra: tạo tài khoản, tạo mã và gửi thư đều đang đợi.
    expect([await count(t.admin, "user"), await count(t.admin, "verification")]).toEqual(before);
    expect([now.later.length, now.outbox.length]).toEqual([2, 0]);
    for (const job of now.later) await job();
    expect(now.outbox.map((mail) => mail.to)).toEqual(["an@example.com", "la@example.com"]);
    const plain = now.outbox.map((mail) => mail.text.replaceAll(mail.to, "EMAIL").replace(/token=\w+/, "token=MÃ"));
    expect(plain[0]).toBe(plain[1]);
  });

  it("một hộp thư nhận tối đa ba thư mỗi giờ, dù xin từ nhiều địa chỉ cùng lúc hay viết hoa khác đi", async () => {
    await reset(await tokenFor("binh@example.com"), OLD);
    for (const email of ["binh@example.com", "chua-co@example.com"]) {
      const answers = await Promise.all(Array.from({ length: 20 }, () => ask(email)));
      expect(answers.map((answer) => answer.status).sort()).toEqual([...Array(3).fill("sent"), ...Array(17).fill("wait")]);
      expect(await ask(email.toUpperCase())).toEqual({ status: "wait", email, minutes: 60 });
    }
    expect(now.later).toHaveLength(6);
  });

  it("một địa chỉ mạng xin tối đa hai mươi thư mỗi giờ, dù gửi tới nhiều hộp thư", async () => {
    const statuses: string[] = [];
    for (let n = 0; n < 22; n++) statuses.push((await ask(`nguoi-${n}@example.com`, "203.0.113.7")).status);
    expect(statuses).toEqual([...Array(20).fill("sent"), "wait", "wait"]);
    // Địa chỉ đã hết lượt không dùng hộ được lượt của hộp thư người khác.
    for (let n = 0; n < 5; n++) {
      expect(await ask("nguoi-0@example.com", "203.0.113.7")).toMatchObject({ status: "wait", minutes: 60 });
    }
    expect((await ask("nguoi-0@example.com")).status).toBe("sent");
  });

  it("bộ đếm thư không giữ email hay địa chỉ mạng, và không khoá đăng nhập", async () => {
    await reset(await tokenFor("chi@example.com"), OLD);
    for (let n = 0; n < 5; n++) await ask("chi@example.com", "203.0.113.8");
    expect(JSON.stringify(await t.admin.selectFrom("sign_in_attempts").selectAll().execute())).not.toMatch(/chi@|203\.0/);
    expect((await signIn("chi@example.com", OLD)).status).toBe(200);
  });

  it("email sai mẫu bị từ chối, không tạo tài khoản và không gửi thư", async () => {
    for (const email of [
      "",
      "khong-phai-email",
      "a@example.com, b@example.com",
      "<a@example.com>",
      "a@example.com\nBcc: b@example.com",
    ]) {
      expect((await ask(email)).status, email).toBe("invalid");
    }
    expect(now.later).toEqual([]);
  });

  it("không có đường gửi thư nào khác bỏ qua giới hạn", async () => {
    await reset(await tokenFor("dung@example.com"), OLD);
    now.outbox = [];
    for (const path of [
      "request-password-reset",
      "request-password-reset/",
      "/request-password-reset",
      "request%2Dpassword-reset",
    ]) {
      expect((await call(path, { email: "dung@example.com" })).status, path).toBe(404);
    }
    expect((await call("send-verification-email", { email: "dung@example.com" })).ok).toBe(false);
    expect(now.outbox).toEqual([]);
  });

  it("liên kết trong thư dùng địa chỉ đã cấu hình", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://quanly.example.com");
    await tokenFor("giang@example.com");
    expect(now.outbox[0]?.text).toMatch(/^https:\/\/quanly\.example\.com\/dat-mat-khau\?token=\w+$/m);
  });

  it("không tạo được tài khoản thì nhật ký có mã lỗi, không có email", async () => {
    const restore = await refuseInsert(t.runner, "user", "email");
    try {
      const log = await logged(() => sendLink(auth, t.admin, "ha@example.com"));
      expect(log).toContain("P0001");
      expect(log).not.toContain("ha@example.com");
    } finally {
      await restore();
    }
  });
});

describe("đặt mật khẩu", () => {
  it("không ai chiếm trước được tài khoản bằng email của người khác", async () => {
    const taken = await call("sign-up/email", { email: "nan-nhan@example.com", password: OLD, name: "Kẻ xấu" });
    expect(taken.status).toBe(400);
    // Kẻ xấu xin liên kết cho email đó cũng không có gì: tài khoản chưa có mật khẩu, liên kết nằm ở hộp thư của chủ.
    const token = await tokenFor("nan-nhan@example.com");
    expect((await signIn("nan-nhan@example.com", OLD)).status).toBe(401);
    expect(await userOf("nan-nhan@example.com")).toMatchObject({ name: "", emailVerified: false });
    expect((await reset(token, NEXT, { name: " Nguyễn Văn Chủ " })).status).toBe(200);
    expect(await userOf("nan-nhan@example.com")).toMatchObject({ name: "Nguyễn Văn Chủ", emailVerified: true });
    expect((await signIn("nan-nhan@example.com", OLD)).status).toBe(401);
    expect((await signIn("nan-nhan@example.com", NEXT)).status).toBe(200);
  });

  it("tài khoản cũ chưa xác minh thì mật khẩu đúng cũng không vào được cho tới khi đặt lại qua thư", async () => {
    await reset(await tokenFor("cu@example.com"), OLD);
    await t.admin.updateTable("user").set({ emailVerified: false }).where("email", "=", "cu@example.com").execute();
    const refused = await signIn("cu@example.com", OLD);
    expect([refused.status, (await refused.json()).code]).toEqual([403, "EMAIL_NOT_VERIFIED"]);
    expect((await reset(await tokenFor("cu@example.com"), NEXT)).status).toBe(200);
    expect((await signIn("cu@example.com", NEXT)).status).toBe(200);
  });

  it("liên kết dùng một lần; đặt xong thì các liên kết cũ hơn cũng hết tác dụng", async () => {
    const [first, second, third] = [
      await tokenFor("khoa@example.com"),
      await tokenFor("khoa@example.com"),
      await tokenFor("khoa@example.com"),
    ];
    expect((await Promise.all([reset(first, OLD), reset(first, NEXT)])).map((answer) => answer.status).sort()).toEqual([
      200, 400,
    ]);
    for (const token of [first, second, third]) {
      expect(await readLink(auth, token)).toBeNull();
      expect((await reset(token, NEXT)).status).toBe(400);
    }
  });

  it("đọc liên kết không làm mất nó; liên kết hết hạn hay tự chế thì không đọc được", async () => {
    const token = await tokenFor("lan@example.com");
    for (let n = 0; n < 2; n++) expect(await readLink(auth, token)).toEqual({ email: "lan@example.com", newcomer: true });
    for (const fake of ["", "x", "a\0", "%", "reset-password"]) expect(await readLink(auth, fake)).toBeNull();
    await t.admin
      .updateTable("verification")
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where("identifier", "=", `reset-password:${token}`)
      .execute();
    expect(await readLink(auth, token)).toBeNull();
    expect((await reset(token, OLD)).status).toBe(400);
  });

  it("liên kết chỉ dùng được trong một giờ", async () => {
    await t.admin.deleteFrom("verification").execute();
    await tokenFor("ly@example.com");
    const { expiresAt } = await t.admin.selectFrom("verification").select("expiresAt").executeTakeFirstOrThrow();
    const minutes = (new Date(String(expiresAt)).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(58);
    expect(minutes).toBeLessThanOrEqual(60);
  });

  it("đặt xong thì xin lại được ngay, dù trước đó đã xin hết lượt", async () => {
    for (let n = 0; n < 4; n++) await ask("loan@example.com");
    expect((await ask("loan@example.com")).status).toBe("wait");
    expect((await reset(await tokenFor("loan@example.com"), OLD)).status).toBe(200);
    expect((await ask("loan@example.com")).status).toBe("sent");
  });

  it("mật khẩu bị từ chối thì liên kết vẫn dùng được và họ tên chưa bị ghi", async () => {
    const token = await tokenFor("mai@example.com");
    expect((await reset(token, "ngan", { name: "Mai" })).status).toBe(400);
    expect(await readLink(auth, token)).toEqual({ email: "mai@example.com", newcomer: true });
  });

  it("cơ sở dữ liệu báo lỗi lúc đặt mật khẩu thì nhật ký có mã lỗi, không có chuỗi băm mật khẩu", async () => {
    const token = await tokenFor("minh@example.com");
    const restore = await refuseInsert(t.runner, "account", "password");
    try {
      const log = await logged(async () => expect((await reset(token, OLD)).status).toBe(500));
      expect(log).toContain("P0001");
      expect(log).not.toMatch(/[0-9a-f]{32}/);
    } finally {
      await restore();
    }
  });

  it("thư viện báo lỗi thì nhật ký có mã lỗi, không có câu lỗi chứa email", async () => {
    const { logger } = await auth.$context;
    const error = Object.assign(new Error("trùng minh@example.com"), { code: "23505" });
    const log = await logged(async () => logger.error("Không tạo được", error));
    expect(log).toContain("23505");
    expect(log).not.toContain("minh@example.com");
  });

  it("đặt lại không đổi được họ tên đã có", async () => {
    await reset(await tokenFor("nam@example.com"), OLD, { name: "Nam" });
    await reset(await tokenFor("nam@example.com"), NEXT, { name: "Tên khác" });
    expect(await userOf("nam@example.com")).toMatchObject({ name: "Nam" });
  });

  it("đặt lại mật khẩu thì mọi phiên cũ bị huỷ", async () => {
    await reset(await tokenFor("oanh@example.com"), OLD);
    const session = new Headers({ cookie: cookies(await signIn("oanh@example.com", OLD)) });
    expect(await auth.api.getSession({ headers: session })).not.toBeNull();
    await reset(await tokenFor("oanh@example.com"), NEXT);
    expect(await auth.api.getSession({ headers: session })).toBeNull();
  });

  it("đặt lại bị lỗi giữa chừng sau khi mật khẩu đã đổi thì phiên cũ vẫn bị huỷ", async () => {
    await reset(await tokenFor("oai@example.com"), OLD);
    await signIn("oai@example.com", OLD);
    const token = await tokenFor("oai@example.com");
    const real = t.admin.updateTable.bind(t.admin);
    vi.spyOn(t.admin, "updateTable").mockImplementation((table) => {
      if (String(table) === "user") throw new Error("mất kết nối");
      return real(table as string);
    });
    await logged(async () => expect((await reset(token, NEXT)).status).toBe(500));
    expect(await sessionsOf("oai@example.com")).toEqual([]);
  });

  it("đăng nhập bằng mật khẩu cũ đúng lúc chủ đặt lại thì không còn phiên nào", async () => {
    const { password, internalAdapter } = await auth.$context;
    await reset(await tokenFor("tai@example.com"), OLD);
    // Chủ đặt lại xong trong lúc máy chủ đang so mật khẩu cũ, rồi trong lúc sắp tạo phiên.
    for (const [target, name] of [
      [password, "verify"],
      [internalAdapter, "createSession"],
    ] as const) {
      const token = await tokenFor("tai@example.com");
      interruptAt(target, name, async () => expect((await reset(token, NEXT)).status).toBe(200));
      const late = await signIn("tai@example.com", OLD);
      expect([late.status, (await late.json()).code], name).toEqual([401, "INVALID_EMAIL_OR_PASSWORD"]);
      expect(cookies(late), name).not.toContain("known_device");
      expect(await sessionsOf("tai@example.com"), name).toEqual([]);
      expect((await signIn("tai@example.com", NEXT)).status).toBe(200);
      await reset(await tokenFor("tai@example.com"), OLD);
    }
  });

  it("phiên mở xong ngay trước khi mật khẩu mới được ghi cũng bị huỷ", async () => {
    await reset(await tokenFor("thu@example.com"), OLD);
    const token = await tokenFor("thu@example.com");
    interruptAt((await auth.$context).internalAdapter, "updatePassword", async () =>
      expect((await signIn("thu@example.com", OLD)).status).toBe(200),
    );
    expect((await reset(token, NEXT)).status).toBe(200);
    expect(await sessionsOf("thu@example.com")).toEqual([]);
  });

  it("đổi mật khẩu bằng mật khẩu cũ đúng lúc chủ đặt lại thì mật khẩu của chủ vẫn giữ", async () => {
    const { password, internalAdapter } = await auth.$context;
    const evil = "mat-khau-cua-ke-xau";
    await reset(await tokenFor("tuyet@example.com"), OLD);
    for (const [target, name] of [
      [password, "verify"],
      [internalAdapter, "updateAccount"],
      [internalAdapter, "createSession"],
    ] as const) {
      const session = cookies(await signIn("tuyet@example.com", OLD));
      const token = await tokenFor("tuyet@example.com");
      interruptAt(target, name, async () => expect((await reset(token, NEXT)).status).toBe(200));
      const body = { currentPassword: OLD, newPassword: evil, revokeOtherSessions: true };
      const late = await call("change-password", body, session);
      expect(late.status, name).toBe(401);
      expect(cookies(late), name).not.toContain("known_device");
      expect(await sessionsOf("tuyet@example.com"), name).toEqual([]);
      expect((await signIn("tuyet@example.com", evil)).status, name).toBe(401);
      expect((await signIn("tuyet@example.com", NEXT)).status, name).toBe(200);
      await reset(await tokenFor("tuyet@example.com"), OLD);
    }
  });

  it("tài khoản đang bị khoá mà đặt lại mật khẩu thì vào được ngay, ở máy nào cũng được", async () => {
    await reset(await tokenFor("phuc@example.com"), OLD);
    for (let n = 0; n < 11; n++) await signIn("phuc@example.com", "sai-mat-khau-roi");
    expect((await signIn("phuc@example.com", OLD)).status).toBe(429);
    expect((await reset(await tokenFor("phuc@example.com"), NEXT)).status).toBe(200);
    expect((await signIn("phuc@example.com", NEXT)).status).toBe(200);
  });

  it("người lạ khoá lại ngay sau khi đặt mật khẩu thì máy vừa đặt vẫn vào được, còn máy quen cũ thì không", async () => {
    await reset(await tokenFor("quy@example.com"), OLD);
    const before = cookies(await signIn("quy@example.com", OLD));
    const done = await reset(await tokenFor("quy@example.com"), NEXT, {}, before);
    expect(cookies(done)).toMatch(/known_device=[0-9a-f]{32}\./);
    for (let n = 0; n < 11; n++) await signIn("quy@example.com", "sai-mat-khau-roi");
    expect((await signIn("quy@example.com", NEXT, before)).status).toBe(429);
    expect((await signIn("quy@example.com", NEXT, cookies(done))).status).toBe(200);
  });

  it("đặt lại thất bại thì không mở khoá và không được tính là máy quen", async () => {
    await reset(await tokenFor("son@example.com"), OLD);
    const token = await tokenFor("son@example.com");
    for (let n = 0; n < 11; n++) await signIn("son@example.com", "sai-mat-khau-roi");
    for (const answer of [await reset("tu-che", NEXT), await reset(token, "ngan")]) {
      expect([answer.status, cookies(answer)]).toEqual([400, ""]);
    }
    expect((await signIn("son@example.com", OLD)).status).toBe(429);
  });

  it("đặt mật khẩu không đụng tới người khác", async () => {
    const other = "nguoi-khac@example.com";
    await reset(await tokenFor(other), OLD);
    const session = cookies(await signIn(other, OLD));
    for (let n = 0; n < 4; n++) await ask(other);
    for (let n = 0; n < 11; n++) await signIn(other, "sai-mat-khau-roi");
    await t.admin.updateTable("user").set({ emailVerified: false }).where("email", "=", other).execute();
    const link = await tokenFor(other);
    expect((await reset(await tokenFor("vua-dat@example.com"), OLD)).status).toBe(200);
    expect(await auth.api.getSession({ headers: new Headers({ cookie: session }) })).not.toBeNull();
    expect((await ask(other)).status).toBe("wait");
    expect((await signIn(other, OLD)).status).toBe(429);
    expect(await userOf(other)).toMatchObject({ emailVerified: false });
    expect(await readLink(auth, link)).not.toBeNull();
  });

  it("đổi mật khẩu kèm đăng xuất máy khác: phiên mở bằng mật khẩu cũ ngay trước lúc ghi cũng mất", async () => {
    const { internalAdapter } = await auth.$context;
    const email = "doi-va-thoat@example.com";
    await reset(await tokenFor(email), OLD);
    await reset(await tokenFor("nguoi-ngoai@example.com"), OLD);
    await signIn("nguoi-ngoai@example.com", OLD);
    const mine = cookies(await signIn(email, OLD));
    const late: Response[] = [];
    interruptAt(internalAdapter, "updateAccount", async () => late.push(await signIn(email, OLD)));
    const body = { currentPassword: OLD, newPassword: NEXT, revokeOtherSessions: true };
    const done = await call("change-password", body, mine);
    expect([late[0]?.status, done.status]).toEqual([200, 200]);
    expect(await auth.api.getSession({ headers: new Headers({ cookie: cookies(done) }) })).not.toBeNull();
    expect(await sessionsOf(email)).toHaveLength(1);
    expect(await sessionsOf("nguoi-ngoai@example.com")).toHaveLength(1);
  });
});
