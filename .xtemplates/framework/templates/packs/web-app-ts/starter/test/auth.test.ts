import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Auth, createAuth } from "../src/server/auth.ts";
import { createOrganization, findMember } from "../src/server/members.ts";
import { count, logged, newActor, openDb, refuseInsert, type TestDb } from "./helpers.ts";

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
      headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": `10.0.0.${++address}`, ...headers },
      body: JSON.stringify(body),
    }),
  );
}
const cookieOf = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
const signUp = (email: string, password = PASSWORD) => call("sign-up/email", { email, password, name: "An" });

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

  it("tạo quá nhiều tài khoản từ một địa chỉ thì bị chặn", async () => {
    const from = { "x-forwarded-for": "203.0.113.10" };
    const attempt = () => call("sign-up/email", { email: "lien-tuc@example.com", password: "ngan", name: "An" }, from);
    for (let n = 0; n < 10; n++) expect((await attempt()).status).toBe(400);
    expect((await attempt()).status).toBe(429);
  });

  it("cơ sở dữ liệu từ chối đăng ký thì nhật ký có mã lỗi, không có email", async () => {
    const restore = await refuseInsert(t.runner, "user", "email");
    try {
      const log = await logged(async () => expect((await signUp("trung@example.com")).ok).toBe(false));
      expect(log).toContain("P0001");
      expect(log).not.toContain("trung@example.com");
    } finally {
      await restore();
    }
  });

  it("yêu cầu có cookie từ trang khác bị từ chối", async () => {
    const cookie = cookieOf(await signUp("giang@example.com"));
    expect((await call("sign-out", {}, { cookie, origin: "https://trang-xau.example" })).status).toBe(403);
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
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
