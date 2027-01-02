import { beforeEach, describe, expect, it, vi } from "vitest";

// FE-FORM-001/F-009: importRetailCsvAction tự kiểm hình dạng form bằng CÙNG luật với client TRƯỚC khi đọc byte hay
// chạm dịch vụ nhập.
const importCsv = vi.fn();
const requireWorkspace = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/src/server/runtime", () => ({
  requireWorkspace,
  getContainer: () => ({ services: { retailImport: { importCsv } } }),
}));

const { importRetailCsvAction } =
  await import("@/app/app/[workspaceId]/retail/import/actions");
const {
  CSV_MAX_BYTES,
  FILE_EMPTY_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  KIND_MESSAGE,
} = await import("@/src/retail/limits");
const { FeatureDisabledError } = await import("@/src/modules/require-feature");

const initial = {
  status: "idle" as const,
  message: null,
  errors: [],
  errorCount: 0,
  runs: 0,
};
const csv = (text = "a,b\n1,2\n", name = "x.csv") =>
  new File([text], name, { type: "text/csv" });
function fd(entries: { kind?: string; file?: string | File }): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries))
    if (v !== undefined) f.set(k, v);
  return f;
}

beforeEach(() => {
  importCsv.mockReset();
  revalidatePath.mockReset();
  requireWorkspace.mockReset().mockResolvedValue({
    user: { id: "u1" },
    workspace: { id: "ws-1" },
  });
});

describe("importRetailCsvAction", () => {
  it("không phải thành viên + dữ liệu sai → ném lỗi của requireWorkspace, không trả lỗi ô", async () => {
    requireWorkspace.mockRejectedValue(new Error("NEXT_NOT_FOUND"));
    await expect(
      importRetailCsvAction("ws-1", initial, fd({ kind: "", file: csv() })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(importCsv).not.toHaveBeenCalled();
  });

  it("loại sai → lỗi ô kind, runs tăng, KHÔNG chạm dịch vụ", async () => {
    for (const kind of ["", "refund", "Sales"]) {
      const r = await importRetailCsvAction(
        "ws-1",
        initial,
        fd({ kind, file: csv() }),
      );
      expect(r.status).toBe("error");
      expect(r.runs).toBe(1);
      expect(r.message).toBe(KIND_MESSAGE);
      expect(r.fieldErrors).toEqual({ kind: KIND_MESSAGE });
    }
    expect(importCsv).not.toHaveBeenCalled();
  });

  it("thiếu tệp, tệp rỗng, không phải tệp → lỗi ô file", async () => {
    for (const entries of [
      { kind: "sales" },
      { kind: "sales", file: new File([], "x.csv") },
      { kind: "sales", file: "đây là chuỗi, không phải tệp" },
    ]) {
      const r = await importRetailCsvAction("ws-1", initial, fd(entries));
      expect(r.fieldErrors).toEqual({ file: FILE_EMPTY_MESSAGE });
      expect(r.message).toBe(FILE_EMPTY_MESSAGE);
    }
    expect(importCsv).not.toHaveBeenCalled();
  });

  it("tệp quá cỡ khai báo → lỗi ô file, KHÔNG đọc byte", async () => {
    const big = new File([new Uint8Array(CSV_MAX_BYTES + 1)], "big.csv");
    const spy = vi.spyOn(big, "arrayBuffer");
    const r = await importRetailCsvAction(
      "ws-1",
      initial,
      fd({ kind: "stock", file: big }),
    );
    expect(r.keptKind).toBe("stock");
    expect(r.fieldErrors).toEqual({ file: FILE_TOO_LARGE_MESSAGE });
    expect(spy).not.toHaveBeenCalled();
    expect(importCsv).not.toHaveBeenCalled();
  });

  it("sai cả loại lẫn tệp → cả hai ô cùng báo", async () => {
    const r = await importRetailCsvAction("ws-1", initial, fd({ kind: "x" }));
    expect(r.fieldErrors).toEqual({
      kind: KIND_MESSAGE,
      file: FILE_EMPTY_MESSAGE,
    });
  });

  it("hợp lệ → dịch vụ nhận người dùng từ phiên, loại và byte của tệp; revalidate khi thành công", async () => {
    importCsv.mockResolvedValue({
      status: "imported",
      batchId: "stock-1",
      rowCount: 2,
    });
    const r = await importRetailCsvAction(
      "ws-1",
      { ...initial, runs: 3 },
      fd({ kind: "stock", file: csv("a,b\n1,2\n", "bat-ky.csv") }),
    );
    expect(r).toEqual({
      status: "imported",
      message: "Đã nhập 2 dòng. Tồn kho theo ngày. Mã lô: stock-1.",
      errors: [],
      errorCount: 0,
      runs: 4,
    });
    expect(importCsv).toHaveBeenCalledTimes(1);
    const arg = importCsv.mock.calls[0]![0] as {
      actorId: string;
      workspaceId: string;
      kind: string;
      bytes: () => Promise<Uint8Array>;
    };
    expect(arg.actorId).toBe("u1");
    expect(arg.workspaceId).toBe("ws-1");
    expect(arg.kind).toBe("stock");
    expect(new TextDecoder().decode(await arg.bytes())).toBe("a,b\n1,2\n");
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(
      "/app/ws-1/retail/import",
    );
  });

  it.each(["imported", "duplicate"])(
    "chỉ trả biên nhận %s khi biểu mẫu yêu cầu",
    async (status) => {
      importCsv.mockResolvedValue({ status, batchId: "stock-2", rowCount: 2 });
      const data = fd({ kind: "stock", file: csv() });
      data.set("receiptOnly", "1");
      const result = await importRetailCsvAction("ws-1", initial, data);
      expect(result.status).toBe(status);
      expect(result.message).toContain("Tồn kho theo ngày. Mã lô: stock-2.");
      expect(importCsv).toHaveBeenCalledTimes(1);
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("tệp đã nhập trước đó → lời báo trùng, không phải lỗi", async () => {
    importCsv.mockResolvedValue({
      status: "duplicate",
      batchId: "sales-old",
      rowCount: 5,
    });
    const r = await importRetailCsvAction(
      "ws-1",
      initial,
      fd({ kind: "sales", file: csv() }),
    );
    expect(r.status).toBe("duplicate");
    expect(r.message).toContain("đã được nhập trước đó (5 dòng)");
    expect(r.message).toContain("Doanh số theo ngày. Mã lô: sales-old.");
    expect(r.fieldErrors).toBeUndefined();
  });

  it("tệp có dòng không hợp lệ → lỗi gắn ô tệp kèm bảng lỗi theo dòng; không revalidate", async () => {
    const errors = [{ line: 3, column: "sku", reason: "Thiếu mã hàng" }];
    importCsv.mockResolvedValue({
      status: "rejected",
      errors,
      errorCount: 1,
      fileError: null,
    });
    const r = await importRetailCsvAction(
      "ws-1",
      initial,
      fd({ kind: "sales", file: csv() }),
    );
    expect(r.status).toBe("rejected");
    expect(r.errors).toEqual(errors);
    expect(r.errorCount).toBe(1);
    expect(r.message).toContain("chưa nhập gì");
    expect(r.fieldErrors).toEqual({ file: r.message });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("lỗi cấp tệp của dịch vụ (vd sai mã hoá) → dùng làm lời nhắn của ô tệp", async () => {
    importCsv.mockResolvedValue({
      status: "rejected",
      errors: [],
      errorCount: 0,
      fileError: "Tệp không phải UTF-8.",
    });
    const r = await importRetailCsvAction(
      "ws-1",
      initial,
      fd({ kind: "sales", file: csv() }),
    );
    expect(r.fieldErrors).toEqual({ file: "Tệp không phải UTF-8." });
  });

  it("module tắt → lỗi chung, KHÔNG gắn ô nào", async () => {
    importCsv.mockRejectedValue(new FeatureDisabledError());
    const r = await importRetailCsvAction(
      "ws-1",
      initial,
      fd({ kind: "sales", file: csv() }),
    );
    expect(r.status).toBe("error");
    expect(r.message).toContain("Module cửa hàng bán lẻ đang tắt");
    expect(r.fieldErrors).toBeUndefined();
  });

  it("lỗi lạ được ném lại cho biên lỗi của trang", async () => {
    importCsv.mockRejectedValue(new Error("boom"));
    await expect(
      importRetailCsvAction(
        "ws-1",
        initial,
        fd({ kind: "sales", file: csv() }),
      ),
    ).rejects.toThrow("boom");
  });
});

it("BE-FILE-001: tên đuôi kép không được đọc hoặc chuyển tới dịch vụ", async () => {
  const f = csv("a,b", "a.php.csv");
  const read = vi.spyOn(f, "arrayBuffer");
  const result = await importRetailCsvAction(
    "ws-1",
    initial,
    fd({ kind: "sales", file: f }),
  );
  expect(result.fieldErrors?.file).toContain(".csv");
  expect(read).not.toHaveBeenCalled();
  expect(importCsv).not.toHaveBeenCalled();
});
