import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { customers } from "../src/resources/customers.ts";
import { withOrg } from "../src/server/db.ts";
import { type Actor, Forbidden, listRecords, PAGE_SIZE, removeRecord, saveRecord } from "../src/server/records.ts";
import { count, newActor, openDb, type TestDb } from "./helpers.ts";

const GOOD = { full_name: "Nguyễn Thị Hoà", phone: "0901 234 567", email: "", status: "active", debt: "1.250.000", remark: "" };
const NO_ID = "00000000-0000-4000-8000-000000000000";
let t: TestDb;
let owner: Actor;
let stranger: Actor;

beforeAll(async () => {
  t = await openDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  owner = await newActor(t.admin);
  stranger = await newActor(t.admin);
});

const add = (values: Record<string, string> = {}, actor = owner) => saveRecord(t.admin, actor, customers, { ...GOOD, ...values });
const list = (actor = owner, query = {}) => listRecords(t.admin, actor, customers, query);
async function only(actor = owner) {
  const [record] = (await list(actor)).records;
  if (!record) throw new Error("chưa có bản ghi");
  return record;
}

describe("thêm, sửa, xoá", () => {
  it("lưu đúng giá trị và đọc lại được", async () => {
    expect(await add()).toEqual({ status: "ok" });
    const record = await only();
    expect(record.version).toBe(1);
    expect(record.values).toEqual({
      full_name: "Nguyễn Thị Hoà",
      phone: "0901 234 567",
      email: null,
      status: "active",
      debt: 1_250_000,
      remark: null,
    });
  });

  it("báo lỗi theo từng ô và không ghi gì", async () => {
    const outcome = await add({ full_name: "  ", debt: "-5", status: "la", email: "sai" });
    expect(outcome.status).toBe("invalid");
    expect(Object.keys("errors" in outcome ? outcome.errors : {}).sort()).toEqual(["debt", "email", "full_name", "status"]);
    expect((await list()).total).toBe(0);
  });

  it("bỏ qua khoá lạ gửi kèm form", async () => {
    expect(await add({ org_id: stranger.orgId, id: NO_ID, version: "99" })).toEqual({ status: "ok" });
    expect((await list(stranger)).total).toBe(0);
    expect((await only()).id).not.toBe(NO_ID);
  });

  it("hai người cùng sửa thì người sau bị báo, không đè", async () => {
    await add();
    const { id, version } = await only();
    expect(await saveRecord(t.admin, owner, customers, { ...GOOD, debt: "1" }, { id, version })).toEqual({ status: "ok" });
    expect(await saveRecord(t.admin, owner, customers, { ...GOOD, debt: "2" }, { id, version })).toEqual({ status: "conflict" });
    expect((await only()).values.debt).toBe(1);
    const both = [1, 2].map((debt) =>
      saveRecord(t.admin, owner, customers, { ...GOOD, debt: `${debt}0` }, { id, version: version + 1 }),
    );
    expect((await Promise.all(both)).map((outcome) => outcome.status).sort()).toEqual(["conflict", "ok"]);
  });

  it("mã, phiên bản hay ký tự lạ do yêu cầu tự chế không gây lỗi hệ thống", async () => {
    expect((await add({ full_name: "a\0b" })).status).toBe("invalid");
    expect((await list(owner, { search: "a\0b", page: 1e300 })).page).toBe(1);
    expect(await saveRecord(t.admin, owner, customers, GOOD, { id: NO_ID, version: 2 ** 40 })).toEqual({ status: "conflict" });
    expect(await saveRecord(t.admin, owner, customers, GOOD, { id: "x' OR 1=1", version: 1 })).toEqual({ status: "conflict" });
    expect(await saveRecord(t.admin, owner, customers, GOOD, { id: NO_ID, version: Number.NaN })).toEqual({ status: "conflict" });
    expect(await removeRecord(t.admin, owner, customers, "x")).toEqual({ status: "conflict" });
  });

  it("nhật ký ghi đúng trường đã đổi, không ghi giá trị; lưu mà không đổi gì thì không ghi", async () => {
    await add();
    const { id, version } = await only();
    const edited = { ...GOOD, debt: "7", email: "hoa@example.com" };
    await saveRecord(t.admin, owner, customers, edited, { id, version });
    await saveRecord(t.admin, owner, customers, edited, { id, version: version + 1 });
    expect((await only()).version).toBe(version + 1);
    await removeRecord(t.admin, owner, customers, id);
    const rows = await t.admin.selectFrom("audit_log").selectAll().where("org_id", "=", owner.orgId).orderBy("id").execute();
    expect(rows.map((row) => row.action)).toEqual(["create", "update", "remove"]);
    expect(rows.map((row) => row.changed)).toEqual([["full_name", "phone", "status", "debt"], ["email", "debt"], []]);
    expect(rows.every((row) => row.actor_id === owner.userId && row.record_id === id)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("Nguyễn");
  });
});

describe("cô lập tổ chức", () => {
  it("tổ chức khác không thấy, không sửa, không xoá được", async () => {
    await add();
    const { id, version } = await only();
    expect((await list(stranger)).total).toBe(0);
    expect(await saveRecord(t.admin, stranger, customers, GOOD, { id, version })).toEqual({ status: "conflict" });
    expect(await removeRecord(t.admin, stranger, customers, id)).toEqual({ status: "conflict" });
    expect((await list()).total).toBe(1);
  });

  it("không ghi được dòng mang mã tổ chức khác", async () => {
    const values = { org_id: stranger.orgId, full_name: "A", phone: "0901234567", status: "active", debt: 0 };
    await expect(withOrg(t.admin, owner.orgId, (tx) => tx.insertInto("customers").values(values).execute())).rejects.toThrow(
      /row-level security/,
    );
  });

  it("quên đặt tổ chức thì lỗi, không trả danh sách rỗng", async () => {
    await add();
    const forgetful = t.admin.transaction().execute(async (tx) => {
      await sql`SET LOCAL ROLE app_rw`.execute(tx);
      return tx.selectFrom("customers").selectAll().execute();
    });
    await expect(forgetful).rejects.toThrow(/app\.org_id/);
  });

  it("ngữ cảnh tổ chức không sót lại sau transaction", async () => {
    await withOrg(t.admin, owner.orgId, async () => undefined);
    const { rows } = await sql<{ v: string | null }>`SELECT current_setting('app.org_id', true) AS v`.execute(t.admin);
    expect(rows[0]?.v || null).toBeNull();
  });

  it("ứng dụng không sửa, không xoá được nhật ký", async () => {
    await add();
    for (const run of [sql`DELETE FROM audit_log`, sql`UPDATE audit_log SET actor_id = 'x'`]) {
      await expect(withOrg(t.admin, owner.orgId, (tx) => run.execute(tx))).rejects.toThrow(/permission denied/);
    }
    expect(await count(t.admin, "audit_log")).toBeGreaterThan(0);
  });
});

describe("quyền theo vai trò", () => {
  it("chỉ chủ xoá được; người xem không ghi được", async () => {
    await add();
    const { id, version } = await only();
    const staff: Actor = { ...owner, role: "staff" };
    const viewer: Actor = { ...owner, role: "viewer" };
    expect(await removeRecord(t.admin, staff, customers, id)).toEqual({ status: "forbidden" });
    expect(await add({}, viewer)).toEqual({ status: "forbidden" });
    expect(await saveRecord(t.admin, viewer, customers, GOOD, { id, version })).toEqual({ status: "forbidden" });
    expect((await list(viewer)).total).toBe(1);
    expect(await saveRecord(t.admin, staff, customers, GOOD, { id, version })).toEqual({ status: "ok" });
    expect(await removeRecord(t.admin, owner, customers, id)).toEqual({ status: "ok" });
  });

  it("không có quyền xem thì đọc bị từ chối", async () => {
    const hidden = { ...customers, access: { ...customers.access, read: [] } };
    await expect(listRecords(t.admin, owner, hidden)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("tìm và phân trang", () => {
  it("ký tự đại diện trong ô tìm được hiểu là chữ thường", async () => {
    await add({ full_name: "Giảm 50% cuối năm" });
    await add({ full_name: "Trần Văn An" });
    expect((await list(owner, { search: "50%" })).total).toBe(1);
    expect((await list(owner, { search: "%" })).total).toBe(1);
    expect((await list(owner, { search: "_" })).total).toBe(0);
    expect((await list(owner, { search: "văn an" })).total).toBe(1);
  });

  it("đủ mọi bản ghi, không trùng giữa các trang; trang ngoài khoảng về trang cuối", async () => {
    for (let n = 0; n < PAGE_SIZE + 3; n++) await add({ full_name: `Khách ${n}` });
    const first = await list();
    const last = await list(owner, { page: 99 });
    expect([first.pages, last.page, last.records.length]).toEqual([2, 2, 3]);
    expect(new Set([...first.records, ...last.records].map((record) => record.id)).size).toBe(PAGE_SIZE + 3);
    expect((await list(owner, { page: Number.NaN })).page).toBe(1);
  });
});
