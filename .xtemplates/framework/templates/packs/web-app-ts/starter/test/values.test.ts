import { describe, expect, it } from "vitest";
import { choice, date, defineResource, money, note, text } from "../src/resources/define.ts";
import { fromRow, parseValues, show, toInput, toneOf } from "../src/resources/values.ts";

const sample = defineResource({
  name: "sample",
  label: "Mẫu",
  singular: "mẫu",
  fields: {
    title: text("Tên", { max: 5 }),
    phone: text("Điện thoại", { format: "tel", optional: true }),
    price: money("Giá"),
    day: date("Ngày", { optional: true }),
    kind: choice("Loại", { a: "Một", b: "Hai" }),
    memo: note("Ghi chú"),
  },
  search: [],
  access: { read: [], write: [], remove: [] },
});
const parse = (more: Record<string, string>) => parseValues(sample, { title: "abc", price: "0", kind: "a", ...more });
const errorsOf = (more: Record<string, string>): string[] => {
  const result = parse(more);
  return result.ok ? [] : Object.keys(result.errors);
};

describe("kiểm dữ liệu nhập", () => {
  it.each([
    ["1.250.000", 1_250_000],
    ["1250000 ₫", 1_250_000],
    ["0", 0],
  ])("số tiền %s", (raw, expected) => {
    const result = parse({ price: raw });
    expect(result.ok && result.values.price).toBe(expected);
  });

  it.each([{ price: "-1" }, { price: "1,5" }, { price: "9".repeat(16) }, { price: "" }])("từ chối tiền %o", (more) => {
    expect(errorsOf(more)).toEqual(["price"]);
  });

  it("số tiền có phần lẻ bị từ chối, không bị nhân lên", () => {
    for (const price of ["1250000.00", "1250.75", "1.5", "1.25", "1..250", ".250", "1.2500"]) {
      expect(errorsOf({ price }), price).toEqual(["price"]);
    }
  });

  it("từ chối ngày không có thật, chữ quá dài, lựa chọn lạ, số điện thoại sai", () => {
    expect(errorsOf({ day: "2027-02-30" })).toEqual(["day"]);
    expect(errorsOf({ title: "quá dài rồi" })).toEqual(["title"]);
    expect(errorsOf({ kind: "toString" })).toEqual(["kind"]);
    expect(errorsOf({ phone: "abc" })).toEqual(["phone"]);
  });
});

describe("hiển thị", () => {
  it("giá trị lưu quay lại đúng ô nhập và đọc được", () => {
    const values = fromRow(sample, { title: "abc", price: "1250000", day: "2027-01-31", kind: "b" });
    const { price, day, kind, memo } = sample.fields;
    if (!price || !day || !kind || !memo) throw new Error("thiếu trường");
    expect([show(price, values.price), show(day, values.day), show(kind, values.kind), show(memo, values.memo)]).toEqual([
      "1.250.000 ₫",
      "31/01/2027",
      "Hai",
      "—",
    ]);
    const again = parse({ price: toInput(price, values.price), day: toInput(day, values.day) });
    expect(again.ok && [again.values.price, again.values.day]).toEqual([1_250_000, "2027-01-31"]);
  });
});

describe("nhãn trạng thái", () => {
  const tinted = choice("Trạng thái", { open: "Mở", done: "Xong", constructor: "Khác" }, { tones: { done: "success" } });

  it("chỉ lựa chọn có khai sắc thái mới thành nhãn; khai báo cũ giữ chữ thường", () => {
    const { kind, title } = sample.fields;
    if (!kind || !title) throw new Error("thiếu trường");
    expect([toneOf(kind, "a"), toneOf(title, "abc")]).toEqual([null, null]);
    expect([toneOf(tinted, "done"), toneOf(tinted, "open"), toneOf(tinted, "constructor")]).toEqual([
      "success",
      "neutral",
      "neutral",
    ]);
    expect([toneOf(tinted, null), toneOf(tinted, undefined)]).toEqual([null, null]);
    expect(show(tinted, "done")).toBe("Xong");
  });

  it("từ chối sắc thái cho khoá không có trong lựa chọn", () => {
    const declare = () =>
      defineResource({
        name: "sample",
        label: "Mẫu",
        singular: "mẫu",
        fields: { state: choice("Trạng thái", { open: "Mở" }, { tones: { opne: "danger" } }) },
        search: [],
        access: { read: [], write: [], remove: [] },
      });
    expect(declare).toThrow(/opne/);
  });
});
