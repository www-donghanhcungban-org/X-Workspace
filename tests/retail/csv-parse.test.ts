import { describe, expect, it } from "vitest";

import {
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
  parseRetailCsv,
  splitCsv,
} from "@/src/retail/csv";

const NOW = new Date("2026-12-14T10:00:00Z");
const enc = (s: string) => new TextEncoder().encode(s);
const sales = (text: string) => parseRetailCsv("sales", enc(text), NOW);
const stock = (text: string) => parseRetailCsv("stock", enc(text), NOW);

const H = "store_code,date,sku,quantity,revenue\n";

/** Kết quả lỗi gọn: "dòng:cột:lý do" để so khớp ngắn. */
const errs = (r: ReturnType<typeof sales>) =>
  r.ok ? [] : r.errors.map((e) => `${e.line}:${e.column ?? "-"}`);

describe("tách CSV (RFC 4180)", () => {
  it("ô có ngoặc kép chứa dấu phẩy, xuống dòng và ngoặc kép lồng", () => {
    const r = splitCsv('a,"b,c","d\ne","f""g"\n');
    expect(r).toEqual({
      records: [{ line: 1, fields: ["a", "b,c", "d\ne", 'f"g'] }],
    });
  });

  it("CRLF và bản ghi cuối không có xuống dòng; số dòng tính theo dòng vật lý", () => {
    const r = splitCsv('a,b\r\n"x\ny",z\r\nlast,1');
    expect(r).toEqual({
      records: [
        { line: 1, fields: ["a", "b"] },
        { line: 2, fields: ["x\ny", "z"] },
        { line: 4, fields: ["last", "1"] },
      ],
    });
  });

  it("ngoặc kép chưa đóng, hoặc nằm giữa ô không bao → lỗi kèm số dòng, không đoán", () => {
    expect(splitCsv('a,"b\n')).toEqual({
      error: { line: 1, reason: "ngoặc kép chưa được đóng" },
    });
    expect(splitCsv('a\nb"c,d')).toMatchObject({ error: { line: 2 } });
    expect(splitCsv('"a"x,b')).toMatchObject({ error: { line: 1 } });
  });
});

describe("kiểm tệp doanh số", () => {
  it("tệp đúng → các dòng đã chuẩn hoá, kèm số dòng; chấp nhận BOM và CRLF", () => {
    const r = sales(
      `\uFEFFstore_code,date,sku,quantity,revenue\r\n a ,2026-12-13, SKU-1 ,3,150000\r\nb,2026-12-14,SKU-2,-1,-50000\r\n`,
    );
    // Cột lệch khoảng trắng: mã cửa hàng " a " bị cắt khoảng trắng nhưng phải khớp định dạng.
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.rows).toEqual([
      {
        line: 2,
        storeCode: "a",
        day: "2026-12-13",
        sku: "SKU-1",
        quantity: 3,
        revenue: BigInt(150000),
      },
      {
        line: 3,
        storeCode: "b",
        day: "2026-12-14",
        sku: "SKU-2",
        quantity: -1,
        revenue: BigInt(-50000),
      },
    ]);
  });

  it("cột đảo thứ tự vẫn nhận; -0 thành 0", () => {
    const r = sales(
      "revenue,sku,date,quantity,store_code\n-0,S,2026-12-01,-0,a\n",
    );
    expect(r).toMatchObject({
      ok: true,
      rows: [{ quantity: 0, revenue: BigInt(0) }],
    });
  });

  it("tệp rỗng, chỉ tiêu đề, chỉ dòng trống → từ chối cả tệp", () => {
    for (const text of ["", H, `${H}\n\n`])
      expect(sales(text)).toMatchObject({ ok: false, errorCount: 0 });
    expect(sales("")).toMatchObject({ fileError: "Tệp rỗng." });
    expect(sales(H)).toMatchObject({
      fileError: "Tệp chỉ có tiêu đề, không có dòng dữ liệu.",
    });
  });

  it("tiêu đề thiếu, thừa, trùng hoặc của loại khác → từ chối, nói rõ cột nào", () => {
    expect(
      sales("store_code,date,sku,quantity\na,2026-12-01,S,1\n"),
    ).toMatchObject({
      ok: false,
      fileError: expect.stringContaining("Thiếu: revenue"),
    });
    expect(
      sales(
        "store_code,date,sku,quantity,revenue,extra\na,2026-12-01,S,1,1,x\n",
      ),
    ).toMatchObject({ fileError: expect.stringContaining("Thừa: extra") });
    expect(
      sales("store_code,date,sku,quantity,revenue,sku\na,2026-12-01,S,1,1,S\n"),
    ).toMatchObject({ fileError: expect.stringContaining("Trùng: sku") });
    // Tệp tồn nộp như tệp doanh số.
    expect(
      sales("store_code,date,sku,on_hand\na,2026-12-01,S,1\n"),
    ).toMatchObject({
      ok: false,
      fileError: expect.stringContaining("Thiếu:"),
    });
  });

  it("dòng sai báo theo số dòng và cột; đếm đủ tổng lỗi dù chỉ trả tối đa 100", () => {
    const bad = Array.from({ length: 150 }, () => "a,2026-12-01,S,x,1").map(
      (l, i) => `${l.replace("S,", `S${i},`)}`,
    );
    const r = sales(H + bad.join("\n"));
    expect(r).toMatchObject({ ok: false, fileError: null, errorCount: 150 });
    if (r.ok) return;
    expect(r.errors).toHaveLength(100);
    expect(r.errors[0]).toMatchObject({ line: 2, column: "quantity" });
  });

  it("số: thập phân, phân cách nghìn, chữ, vượt biên, quá dài → lỗi đúng cột", () => {
    const cases: [string, string][] = [
      ["a,2026-12-01,S,1.5,1", "quantity"],
      ["a,2026-12-01,S,1,1.000", "revenue"],
      ["a,2026-12-01,S,1,1,5", "-"],
      ["a,2026-12-01,S,abc,1", "quantity"],
      ["a,2026-12-01,S,1000001,1", "quantity"],
      ["a,2026-12-01,S,-1000001,1", "quantity"],
      ["a,2026-12-01,S,1,-100000000001", "revenue"],
      ["a,2026-12-01,S,1,0.1", "revenue"],
      ["a,2026-12-01,S,1,-0.5", "revenue"],
      ["a,2026-12-01,S,1,100000000001", "revenue"],
      ["a,2026-12-01,S,1,9999999999999999", "revenue"],
      ["a,2026-12-01,S,,1", "quantity"],
    ];
    for (const [row, col] of cases)
      expect(errs(sales(H + row)), row).toEqual([`2:${col}`]);
    // Đúng biên thì nhận.
    expect(sales(H + "a,2026-12-01,S,1000000,100000000000")).toMatchObject({
      ok: true,
    });
    expect(sales(H + "a,2026-12-01,S,-1000000,-100000000000")).toMatchObject({
      ok: true,
    });
  });

  it("ngày: sai định dạng, không tồn tại, trước 2000, tương lai > 1 ngày UTC; biên được nhận", () => {
    const bad = [
      "2026/12/01",
      "2026-1-1",
      "2026-02-30",
      "1999-12-31",
      "2026-12-16",
      "",
    ];
    for (const d of bad)
      expect(errs(sales(`${H}a,${d},S,1,1`)), d).toEqual(["2:date"]);
    for (const d of ["2000-01-01", "2026-12-15", "2024-02-29"])
      expect(sales(`${H}a,${d},S,1,1`), d).toMatchObject({ ok: true });
    // Ngày nhuận không tồn tại.
    expect(errs(sales(`${H}a,2025-02-29,S,1,1`))).toEqual(["2:date"]);
  });

  it("sku: rỗng, 65 ký tự, ký tự điều khiển, bắt đầu bằng = + - @ → lỗi; 64 ký tự nhận", () => {
    for (const sku of [
      "",
      "x".repeat(65),
      "a\u0007b",
      "=SUM(A1)",
      "+1",
      "-1",
      "@x",
    ])
      expect(
        errs(sales(`${H}a,2026-12-01,"${sku}",1,1`)),
        JSON.stringify(sku),
      ).toEqual(["2:sku"]);
    expect(sales(`${H}a,2026-12-01,${"x".repeat(64)},1,1`)).toMatchObject({
      ok: true,
    });
    // Công thức nằm giữa chuỗi thì không nguy hiểm khi mở.
    expect(sales(`${H}a,2026-12-01,A=B,1,1`)).toMatchObject({ ok: true });
  });

  it("mã cửa hàng sai định dạng → lỗi cột store_code (hoa, rỗng, ký tự lạ)", () => {
    for (const code of ["A", "", "cửa-hàng", "-a", "a b", "x".repeat(65)])
      expect(errs(sales(`${H}${code},2026-12-01,S,1,1`)), code).toEqual([
        "2:store_code",
      ]);
  });

  it("số cột lệch và dòng trống giữa tệp → lỗi dòng; dòng trống cuối tệp bị bỏ qua", () => {
    const r = sales(`${H}a,2026-12-01,S,1\n\na,2026-12-01,T,1,1\n\n\n`);
    expect(r).toMatchObject({ ok: false, errorCount: 2 });
    if (r.ok) return;
    expect(r.errors.map((e) => [e.line, e.reason])).toEqual([
      [2, "có 4 cột, tiêu đề có 5"],
      [3, "dòng trống"],
    ]);
  });

  it("khoá (cửa hàng, ngày, sku) trùng trong tệp → lỗi ở dòng sau, trỏ về dòng đầu", () => {
    const r = sales(
      `${H}a,2026-12-01,S,1,1\nb,2026-12-01,S,1,1\na,2026-12-01,S,2,2\n`,
    );
    expect(r).toMatchObject({ ok: false, errorCount: 1 });
    if (r.ok) return;
    expect(r.errors[0]).toEqual({
      line: 4,
      column: null,
      reason: "trùng khoá (cửa hàng, ngày, sku) với dòng 2",
    });
  });

  it("số dòng dữ liệu vượt trần → từ chối cả tệp; đúng trần thì nhận", () => {
    const row = (i: number) => `a,2026-12-01,S${i},1,1`;
    const ok =
      H + Array.from({ length: CSV_MAX_ROWS }, (_, i) => row(i)).join("\n");
    expect(sales(ok)).toMatchObject({ ok: true });
    expect(sales(`${ok}\n${row(CSV_MAX_ROWS)}`)).toMatchObject({
      ok: false,
      fileError: expect.stringContaining("quá"),
    });
  });

  it("quá 5 MB và UTF-8 hỏng → từ chối cả tệp, không phân tích", () => {
    expect(
      parseRetailCsv("sales", new Uint8Array(CSV_MAX_BYTES + 1), NOW),
    ).toMatchObject({ ok: false, fileError: "Tệp quá lớn (tối đa 5 MB)." });
    expect(
      parseRetailCsv("sales", new Uint8Array([0x61, 0xff, 0xfe, 0x0a]), NOW),
    ).toMatchObject({ ok: false, fileError: "Tệp không phải UTF-8 hợp lệ." });
  });

  it("ngoặc kép hỏng → từ chối cả tệp kèm số dòng", () => {
    expect(sales(`${H}a,2026-12-01,"S,1,1\n`)).toMatchObject({
      ok: false,
      fileError: "Dòng 2: ngoặc kép chưa được đóng.",
    });
  });
});

describe("kiểm tệp tồn kho", () => {
  it("on_hand: số nguyên không âm tới 10.000.000", () => {
    const h = "store_code,date,sku,on_hand\n";
    expect(
      stock(`${h}a,2026-12-01,S,0\nb,2026-12-01,S,10000000\n`),
    ).toMatchObject({
      ok: true,
      rows: [{ onHand: 0 }, { onHand: 10_000_000 }],
    });
    for (const v of ["-1", "10000001", "1.5", ""])
      expect(
        errs(stock(`${h}a,2026-12-01,S,${v}`) as ReturnType<typeof sales>),
        v,
      ).toEqual(["2:on_hand"]);
  });
});

it.each([
  new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  enc("<?php ?>"),
  enc("PK\x03\x04"),
  enc("a,b\n1,2"),
])("BE-FILE-001: đổi đuôi không biến nội dung thành CSV bán lẻ", (bytes) => {
  for (const kind of ["sales", "stock"] as const)
    expect(parseRetailCsv(kind, bytes, NOW).ok).toBe(false);
});

it("QA-UNIT-004: cộng ba phần mười của 10 đồng bằng đơn vị nhỏ nhất", () => {
  const result = sales(
    H + ["A", "B", "C"].map((sku) => `a,2026-12-01,${sku},1,1`).join("\n"),
  );
  if (!result.ok) throw new Error("Tệp doanh thu bị từ chối");
  const sum = result.rows.reduce((total, row) => {
    if (!("revenue" in row)) throw new Error("Thiếu doanh thu");
    return total + row.revenue;
  }, BigInt(0));
  expect(sum).toBe(BigInt(3));
});

it.each(["0.01", "-0.01", "1e3", "0xFF", "2.665", "-2.665", "1".repeat(1000)])(
  "không làm tròn hay đổi cơ số doanh thu %s",
  (value) => {
    expect(errs(sales(H + `a,2026-12-01,S,1,${value}`))).toEqual(["2:revenue"]);
  },
);
