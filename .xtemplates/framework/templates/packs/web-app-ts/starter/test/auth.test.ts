import { createHash } from "node:crypto";
import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type Auth, createAuth } from "../src/server/auth.ts";
import { sendLink } from "../src/server/inbox.ts";
import type { Mail } from "../src/server/mail.ts";
import { createOrganization, findMember } from "../src/server/members.ts";
import { count, newActor, openDb, type TestDb, tokenIn } from "./helpers.ts";

const outbox = vi.hoisted(() => [] as Mail[]);
vi.mock("../src/server/mail.ts", async (original) => ({
  ...(await original<object>()),
  sendMail: async (mail: Mail) => void outbox.push(mail),
}));

const ORIGIN = "http://localhost:3000";
const PASSWORD = "mot-cau-dai-de-nho";
let t: TestDb;
let auth: Auth;

beforeAll(async () => {
  t = await openDb();
  auth = createAuth(t.admin);
});
afterAll(() => t.close());

let address = 0;
/** Mỗi lời gọi một địa chỉ riêng để các ca không ăn chung giới hạn số lần thử. */
function call(action: string, body: object, headers: Record<string, string> = {}): Promise<Response> {
  return auth.handler(
    new Request(`${ORIGIN}/api/auth/${action}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "x-forwarded-for": `10.0.${++address >> 8}.${address & 255}`,
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}
const cookieOf = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
/** Xin liên kết, đặt mật khẩu rồi đăng nhập ở cùng trình duyệt. Trả câu trả lời của bước đầu tiên không thành công. */
async function signUp(email: string, password = PASSWORD, on = auth, send = call): Promise<Response> {
  await sendLink(on, t.admin, email);
  const chosen = await send("reset-password", { token: tokenIn(outbox.at(-1)), newPassword: password, name: "An" });
  return chosen.ok ? send("sign-in/email", { email, password }, { cookie: cookieOf(chosen) }) : chosen;
}

describe("đăng nhập", () => {
  it("tạo tài khoản, đăng nhập, đăng xuất thì phiên cũ hết hiệu lực", async () => {
    expect((await signUp("an@example.com")).status).toBe(200);
    const signedIn = await call("sign-in/email", { email: "an@example.com", password: PASSWORD });
    const cookie = cookieOf(signedIn);
    expect(signedIn.headers.getSetCookie().join()).toMatch(/HttpOnly/i);
    expect((await auth.api.getSession({ headers: new Headers({ cookie }) }))?.user.email).toBe("an@example.com");
    expect((await call("sign-out", {}, { cookie })).status).toBe(200);
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
  });

  it("mật khẩu ngắn bị từ chối; sai mật khẩu và email lạ trả lời giống nhau", async () => {
    expect((await signUp("ngan@example.com", "muoi-mot-ky")).status).toBe(400);
    await signUp("binh@example.com");
    const wrong = await call("sign-in/email", { email: "binh@example.com", password: "sai-mat-khau-roi" });
    const unknown = await call("sign-in/email", { email: "khong-co@example.com", password: "sai-mat-khau-roi" });
    expect([wrong.status, await wrong.json()]).toEqual([unknown.status, await unknown.json()]);
  });

  it("mật khẩu không nằm nguyên văn trong cơ sở dữ liệu", async () => {
    await signUp("chi@example.com");
    expect(JSON.stringify(await t.admin.selectFrom("account").selectAll().execute())).not.toContain(PASSWORD);
  });

  it("thử quá nhiều lần từ một địa chỉ thì bị chặn, kể cả khi mật khẩu đúng", async () => {
    await signUp("dung@example.com");
    const from = { "x-forwarded-for": "203.0.113.9" };
    for (let n = 0; n < 5; n++) await call("sign-in/email", { email: "dung@example.com", password: "sai-mat-khau-roi" }, from);
    expect((await call("sign-in/email", { email: "dung@example.com", password: PASSWORD }, from)).status).toBe(429);
  });

  it("yêu cầu có cookie từ trang khác bị từ chối", async () => {
    const cookie = cookieOf(await signUp("giang@example.com"));
    expect((await call("sign-out", {}, { cookie, origin: "https://trang-xau.example" })).status).toBe(403);
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
  });
});

describe("khoá đăng nhập theo tài khoản", () => {
  const signIn = (email: string, password = "sai-mat-khau-roi", cookie = "") =>
    call("sign-in/email", { email, password }, cookie ? { cookie } : {});
  async function fail(email: string, times: number, cookie = ""): Promise<number[]> {
    const statuses: number[] = [];
    for (let n = 0; n < times; n++) statuses.push((await signIn(email, undefined, cookie)).status);
    return statuses;
  }
  const deviceOf = (response: Response): string => /[^ ]*known_device=[^;]+/.exec(cookieOf(response))?.[0] ?? "không có";
  const sessionOf = (response: Response): string => /[^ ]*session_token=[^;]+/.exec(cookieOf(response))?.[0] ?? "không có";
  const NEXT = "mot-cau-dai-khac-han";
  const change = (cookie: string, currentPassword = PASSWORD, more: object = {}) =>
    call("change-password", { currentPassword, newPassword: NEXT, ...more }, { cookie });
  const rows = () => t.admin.selectFrom("sign_in_attempts").selectAll().execute();
  const TEN = Array(10).fill(401);

  // Mỗi ca bắt đầu với bảng đếm trống.
  afterEach(() => t.admin.deleteFrom("sign_in_attempts").execute());

  it("mỗi lần một địa chỉ mạng thì vẫn khoá sau 10 lần, kể cả khi mật khẩu đúng", async () => {
    await signUp("lan@example.com");
    expect(await fail("lan@example.com", 6)).toEqual(TEN.slice(4));
    expect(await fail("LAN@Example.com", 14)).toEqual([...TEN.slice(6), ...Array(10).fill(429)]);
    expect((await signIn("lan@example.com", PASSWORD)).status).toBe(429);
  });

  it("email không có tài khoản bị khoá với câu trả lời giống hệt", async () => {
    await signUp("mai@example.com");
    const seen = [];
    for (const email of ["mai@example.com", "la@example.com"]) {
      const statuses = await fail(email, 10);
      const locked = await signIn(email);
      expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(840);
      const headers = [...locked.headers.keys()].sort();
      seen.push({ statuses, status: locked.status, headers, body: await locked.json() });
    }
    expect(seen[0]).toEqual(seen[1]);
    expect(seen[0]).toMatchObject({ statuses: TEN, status: 429, body: { code: "TOO_MANY_ATTEMPTS" } });
  });

  it("gửi 30 lần cùng lúc thì chỉ 10 lần được so mật khẩu", async () => {
    await signUp("nam@example.com");
    const statuses = await Promise.all(Array.from({ length: 30 }, async () => (await signIn("nam@example.com")).status));
    expect(statuses.sort()).toEqual([...TEN, ...Array(20).fill(429)]);
  });

  it("thử tiếp không kéo dài khoá; hết hạn thì vào được", async () => {
    await signUp("oanh@example.com");
    await fail("oanh@example.com", 10);
    const before = await rows();
    expect(await fail("oanh@example.com", 3)).toEqual([429, 429, 429]);
    expect((await rows()).map((row) => row.expires_at)).toEqual(before.map((row) => row.expires_at));
    await sql`UPDATE sign_in_attempts SET expires_at = now()`.execute(t.admin);
    expect((await signIn("oanh@example.com", PASSWORD)).status).toBe(200);
  });

  it("khoá tính đủ 15 phút từ lần thử thứ 10, không phải từ lần đầu", async () => {
    await fail("ngan-ha@example.com", 1);
    await sql`UPDATE sign_in_attempts SET expires_at = now() + interval '1 minute'`.execute(t.admin);
    expect(await fail("ngan-ha@example.com", 9)).toEqual(TEN.slice(1));
    expect(Number((await signIn("ngan-ha@example.com")).headers.get("retry-after"))).toBeGreaterThan(840);
  });

  it("khoá hết hạn thì vào được dù bảng còn nhiều dòng hết hạn chưa dọn", async () => {
    await signUp("phong@example.com");
    await sql`INSERT INTO sign_in_attempts SELECT lpad(to_hex(i), 64, '0'), 3, now() - interval '1 hour'
      FROM generate_series(1, 1000) i`.execute(t.admin);
    expect(await fail("phong@example.com", 11)).toEqual([...TEN, 429]);
    await sql`UPDATE sign_in_attempts SET expires_at = now() WHERE expires_at > now()`.execute(t.admin);
    expect((await signIn("phong@example.com", PASSWORD)).status).toBe(200);
  });

  it("đăng nhập đúng thì đếm lại từ đầu", async () => {
    await signUp("phuc@example.com");
    for (let round = 0; round < 2; round++) {
      expect(await fail("phuc@example.com", 9)).toEqual(TEN.slice(1));
      expect((await signIn("phuc@example.com", PASSWORD)).status).toBe(200);
    }
    expect(await rows()).toEqual([]);
  });

  it("người lạ làm khoá tài khoản thì chủ vẫn vào được từ máy quen, và người lạ không được thêm lượt", async () => {
    const device = deviceOf(await signUp("quy@example.com"));
    await fail("quy@example.com", 11);
    const back = await signIn("quy@example.com", PASSWORD, device);
    expect([back.status, deviceOf(back)]).toEqual([200, device]);
    expect((await signIn("quy@example.com", PASSWORD)).status).toBe(429);
    expect(await fail("quy@example.com", 11, device)).toEqual([...TEN, 429]);
  });

  it("đóng trình duyệt vẫn là máy quen", async () => {
    const line = (await signUp("quynh@example.com")).headers.getSetCookie().find((text) => text.includes("known_device="));
    expect(line).toMatch(/; Max-Age=34560000(;|$)/);
  });

  it("mã thiết bị tự chế hoặc của tài khoản khác không cho thêm lượt đoán", async () => {
    const other = deviceOf(await signUp("son@example.com"));
    await signUp("tam@example.com");
    const forged = `${other.split("=")[0]}=${"a".repeat(32)}.${"b".repeat(64)}`;
    await fail("tam@example.com", 10);
    for (const cookie of [other, forged, `${forged}é`]) expect(await fail("tam@example.com", 1, cookie)).toEqual([429]);
  });

  it("đổi mật khẩu thì mã thiết bị cũ hết tác dụng", async () => {
    const joined = await signUp("uyen@example.com");
    expect((await change(cookieOf(joined))).status).toBe(200);
    await fail("uyen@example.com", 10);
    expect(await fail("uyen@example.com", 1, deviceOf(joined))).toEqual([429]);
  });

  it("đổi mật khẩu thì máy vừa đổi vẫn là máy quen, dù có đăng xuất máy khác hay không", async () => {
    for (const revoke of [false, true]) {
      const email = `uy-${revoke}@example.com`;
      const joined = await signUp(email);
      await fail(email, 11);
      const changed = await change(cookieOf(joined), PASSWORD, { revokeOtherSessions: revoke });
      expect([changed.status, deviceOf(changed)]).toEqual([200, expect.stringMatching(/known_device=[0-9a-f]{32}\./)]);
      expect((await signIn(email, NEXT, deviceOf(joined))).status).toBe(429);
      expect((await signIn(email, NEXT, deviceOf(changed))).status).toBe(200);
      // Người lạ không được thêm lượt nào.
      expect((await signIn(email, NEXT)).status).toBe(429);
    }
  });

  it("đổi mật khẩu không đăng xuất máy khác, trừ khi gửi revokeOtherSessions", async () => {
    const here = cookieOf(await signUp("van@example.com"));
    const there = new Headers({ cookie: sessionOf(await signIn("van@example.com", PASSWORD)) });
    // Phiên quá một ngày được thư viện làm mới ngay trong yêu cầu này; đó không phải là đăng xuất máy khác.
    const aged = new Date(Date.now() + (7 * 24 - 25) * 60 * 60 * 1000);
    await t.admin.updateTable("session").set({ expiresAt: aged }).execute();
    expect((await change(here)).status).toBe(200);
    expect((await auth.api.getSession({ headers: there }))?.user.email).toBe("van@example.com");
    expect((await change(here, NEXT, { revokeOtherSessions: true })).status).toBe(200);
    expect(await auth.api.getSession({ headers: there })).toBeNull();
  });

  it("người giữ phiên đoán mật khẩu ở chỗ đổi mật khẩu thì ăn chung bộ đếm với đăng nhập", async () => {
    const session = sessionOf(await signUp("vinh@example.com"));
    expect(await fail("vinh@example.com", 4)).toEqual(TEN.slice(6));
    const answers = await Promise.all(Array.from({ length: 30 }, () => change(session, "sai-mat-khau-roi")));
    expect(answers.map((answer) => answer.status).sort()).toEqual([...Array(6).fill(400), ...Array(24).fill(429)]);
    // Đoán sai không được phát mã máy quen, vì mã cho thêm lượt đoán.
    expect(answers.flatMap((answer) => answer.headers.getSetCookie()).join()).not.toContain("known_device");
    const locked = await change(session);
    expect([locked.status, Number(locked.headers.get("retry-after")) > 840]).toEqual([429, true]);
    expect((await signIn("vinh@example.com", PASSWORD)).status).toBe(429);
  });

  it("đổi mật khẩu khi chưa đăng nhập bị từ chối và không đếm vào ai", async () => {
    expect((await change("")).status).toBe(401);
    expect(await rows()).toEqual([]);
  });

  it("không có đường hỏi mật khẩu đúng hay sai ngoài đăng nhập và đổi mật khẩu", async () => {
    const cookie = cookieOf(await signUp("vuong@example.com"));
    expect((await call("verify-password", { password: PASSWORD }, { cookie })).status).toBe(404);
  });

  it("bảng đếm không có email hay mã băm dò ngược được; dòng hết hạn được dọn", async () => {
    await fail("vy@example.com", 1);
    const [row] = await rows();
    const digest = createHash("sha256").update("vy@example.com").digest("hex");
    expect(row?.account_ref).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.account_ref).not.toBe(digest);
    await sql`UPDATE sign_in_attempts SET expires_at = now()`.execute(t.admin);
    await fail("xuan@example.com", 1);
    expect((await rows()).map((left) => left.account_ref)).not.toContain(row?.account_ref);
  });

  it("email không hợp lệ thì báo 400, không lỗi máy chủ", async () => {
    for (const email of [["yen@example.com"], null, "a\0@example.com", ""]) {
      expect((await call("sign-in/email", { email, password: PASSWORD })).status, JSON.stringify(email)).toBe(400);
    }
  });
});

describe("production", () => {
  afterEach(() => vi.unstubAllEnvs());
  function production(url: string): Auth {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", url);
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("SMTP_URL", "smtps://thu.example.com");
    vi.stubEnv("MAIL_FROM", "gui@example.com");
    return createAuth(t.admin);
  }

  it("mọi cookie có __Host-, Secure, HttpOnly; phiên đọc được, đăng xuất thì hết hiệu lực", async () => {
    const live = production("https://app.example.com");
    const send = (action: string, body: object, { cookie = "" }: Record<string, string> = {}) =>
      live.handler(
        new Request(`https://app.example.com/api/auth/${action}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://app.example.com",
            cookie,
            "x-forwarded-for": "192.0.2.1",
          },
          body: JSON.stringify(body),
        }),
      );
    const joined = await signUp("zung@example.com", PASSWORD, live, send);
    const signedIn = await send("sign-in/email", { email: "zung@example.com", password: PASSWORD, rememberMe: false });
    const lines = signedIn.headers.getSetCookie();
    expect(lines.map((line) => line.split("=")[0]).sort()).toEqual(
      ["dont_remember", "known_device", "session_token"].map((name) => `__Host-app.${name}`),
    );
    for (const line of lines) {
      for (const part of [/; Path=\/(;|$)/, /; Secure/, /; HttpOnly/, /; SameSite=Lax/]) expect(line).toMatch(part);
      expect(line).not.toMatch(/Domain=/i);
    }
    const cookie = cookieOf(signedIn);
    const read = () => live.api.getSession({ headers: new Headers({ cookie }) });
    expect((await read())?.user.email).toBe("zung@example.com");
    expect(cookie).not.toContain(/session_token=([^.;]+)/.exec(cookieOf(joined))?.[1]);
    expect((await send("sign-out", {}, { cookie })).status).toBe(200);
    expect(await read()).toBeNull();
  });

  it("địa chỉ công khai không phải https thì không khởi động", () => {
    expect(() => production("http://quanly.example.com")).toThrow(/https/);
    expect(() => production("http://127.0.0.1:3000")).not.toThrow();
  });
});

describe("tổ chức", () => {
  it("người tạo là chủ; bấm hai lần chỉ có một tổ chức", async () => {
    await signUp("hoa@example.com");
    const user = await t.admin.selectFrom("user").select("id").where("email", "=", "hoa@example.com").executeTakeFirstOrThrow();
    const id = String(user.id);
    expect(await findMember(t.admin, id)).toBeNull();
    const before = await count(t.admin, "organizations");
    await Promise.all([createOrganization(t.admin, id, "Cửa hàng Hoa"), createOrganization(t.admin, id, "Cửa hàng Hoa")]);
    expect(await count(t.admin, "organizations")).toBe(before + 1);
    expect(await findMember(t.admin, id)).toMatchObject({ role: "owner", orgName: "Cửa hàng Hoa" });
  });

  it("được thêm vào tổ chức khác thì làm việc ở đó; đổi vai trò có hiệu lực ngay", async () => {
    await signUp("khanh@example.com");
    const user = await t.admin.selectFrom("user").select("id").where("email", "=", "khanh@example.com").executeTakeFirstOrThrow();
    const id = String(user.id);
    await createOrganization(t.admin, id, "Lỡ tay tạo");
    const company = await newActor(t.admin);
    await t.admin.insertInto("members").values({ org_id: company.orgId, user_id: id, role: "staff" }).execute();
    expect(await findMember(t.admin, id)).toMatchObject({ orgId: company.orgId, role: "staff" });
    await t.admin
      .updateTable("members")
      .set({ role: "viewer" })
      .where("org_id", "=", company.orgId)
      .where("user_id", "=", id)
      .execute();
    expect(await findMember(t.admin, id)).toMatchObject({ role: "viewer" });
  });
});
