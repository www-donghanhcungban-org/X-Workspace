// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ImportForm } from "@/app/app/[workspaceId]/retail/import/forms";

// FE-FORM-001 + FE-FORM-002 cho form nhập CSV bán lẻ: luật hình dạng tệp/loại dùng chung với server chặn ở client, lỗi
// theo ô (loại, tệp), lỗi chung chỉ mô tả, và khôi phục lựa chọn loại sau lỗi server (D-149).
const importAction = vi.fn();

const idle = { errors: [], errorCount: 0, runs: 1 };
const kind = () => screen.getByLabelText("Loại dữ liệu") as HTMLSelectElement;
const file = () => screen.getByLabelText(/Tệp CSV/) as HTMLInputElement;
const submit = () => {
  const form = file().form;
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};
const choose = (f: File) =>
  fireEvent.change(file(), { target: { files: [f] } });
const csv = () => new File(["a,b\n1,2\n"], "x.csv", { type: "text/csv" });

beforeEach(() => {
  importAction.mockReset().mockResolvedValue({
    status: "imported",
    message: "Đã nhập 2 dòng.",
    ...idle,
  });
});

describe("ImportForm", () => {
  it("chưa có lỗi: hai ô có nhãn, không aria-invalid / aria-describedby; chỉ một ô tệp .csv", () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    expect(screen.getAllByLabelText(/.+/)).toHaveLength(2);
    for (const el of [kind(), file()]) {
      expect(el).not.toHaveAttribute("aria-invalid");
      expect(el).not.toHaveAttribute("aria-describedby");
    }
    expect(file()).toHaveAttribute("type", "file");
    expect(file()).toHaveAttribute("accept", ".csv,text/csv");
    expect(kind().value).toBe("sales");
  });

  it("tệp rỗng: báo ngay ở ô tệp (không ở ô loại), KHÔNG gọi action", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() =>
      expect(file()).toHaveAccessibleDescription(
        "Chọn một tệp CSV có nội dung.",
      ),
    );
    expect(file()).toHaveAttribute("aria-invalid", "true");
    expect(kind()).not.toHaveAttribute("aria-invalid");
    expect(importAction).not.toHaveBeenCalled();
  });

  it("tệp quá 5 MB: báo ngay ở ô tệp, KHÔNG gọi action (không tải lên)", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "lon.csv"));
    submit();
    await waitFor(() =>
      expect(file()).toHaveAccessibleDescription("Tệp quá lớn (tối đa 5 MB)."),
    );
    expect(importAction).not.toHaveBeenCalled();
  });

  it("hợp lệ: action nhận loại và tệp; lời báo thành công hiện, không có lỗi", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    fireEvent.change(kind(), { target: { value: "stock" } });
    choose(csv());
    submit();
    await waitFor(() => expect(importAction).toHaveBeenCalledTimes(1));
    const sent = importAction.mock.calls[0]![2] as FormData;
    expect(sent.get("kind")).toBe("stock");
    // (jsdom dựng FormData từ danh sách tệp nội bộ nên không thấy tệp giả lập ở đây; E2E kiểm tệp thật.)
    expect(sent.has("file")).toBe(true);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã nhập 2 dòng."),
    );
    expect(file()).not.toHaveAttribute("aria-invalid");
  });

  it("lỗi theo ô từ server (loại sai): ô loại bị đánh dấu, lựa chọn đã chọn được GIỮ", async () => {
    importAction.mockResolvedValue({
      status: "error",
      message: "Chọn loại dữ liệu cần nhập.",
      fieldErrors: { kind: "Chọn loại dữ liệu cần nhập." },
      ...idle,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    fireEvent.change(kind(), { target: { value: "stock" } });
    choose(csv());
    submit();
    await waitFor(() =>
      expect(kind()).toHaveAccessibleDescription("Chọn loại dữ liệu cần nhập."),
    );
    expect(kind()).toHaveAttribute("aria-invalid", "true");
    expect(kind().value).toBe("stock");
    expect(file()).not.toHaveAttribute("aria-invalid");
  });

  it("loại đã hợp lệ ở lần thử tệp rỗng: không hiện lại lỗi loại cũ từ server", async () => {
    importAction.mockResolvedValueOnce({
      status: "error",
      message: "Loại cũ không hợp lệ",
      fieldErrors: { kind: "Loại cũ không hợp lệ" },
      ...idle,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() =>
      expect(kind()).toHaveAccessibleDescription("Loại cũ không hợp lệ"),
    );
    fireEvent.change(kind(), { target: { value: "stock" } });
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    expect(kind()).not.toHaveAttribute("aria-invalid");
    expect(kind()).not.toHaveAttribute("aria-describedby");
    expect(kind().value).toBe("stock");
    expect(importAction).toHaveBeenCalledTimes(1);
  });

  it("loại và tệp cùng sai ở lần thử mới: vẫn hiện cả hai lỗi client", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    fireEvent.change(kind(), { target: { value: "bogus" } });
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    expect(kind()).toHaveAttribute("aria-invalid", "true");
    expect(kind()).toHaveAccessibleDescription("Chọn loại dữ liệu cần nhập.");
    expect(importAction).not.toHaveBeenCalled();
  });

  it("tệp có dòng không hợp lệ: lỗi gắn ô tệp, bảng lỗi theo dòng hiện, ô loại giữ nguyên lựa chọn", async () => {
    const MSG = "Tệp có dòng không hợp lệ nên chưa nhập gì.";
    importAction.mockResolvedValue({
      status: "rejected",
      message: MSG,
      fieldErrors: { file: MSG },
      errors: [{ line: 3, column: "sku", reason: "Thiếu mã hàng" }],
      errorCount: 1,
      runs: 1,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    fireEvent.change(kind(), { target: { value: "stock" } });
    choose(csv());
    submit();
    await waitFor(() => expect(file()).toHaveAccessibleDescription(MSG));
    expect(file()).toHaveAttribute("aria-invalid", "true");
    expect(kind()).not.toHaveAttribute("aria-invalid");
    expect(kind().value).toBe("stock");
    expect(screen.getByText("Thiếu mã hàng")).toBeVisible();
  });

  it("lỗi chung từ server (module tắt): các ô chỉ được MÔ TẢ, không bị đánh dấu sai", async () => {
    const GENERAL = "Module cửa hàng bán lẻ đang tắt.";
    importAction.mockResolvedValue({
      status: "error",
      message: GENERAL,
      ...idle,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() => expect(file()).toHaveAccessibleDescription(GENERAL));
    expect(kind()).toHaveAccessibleDescription(GENERAL);
    expect(file()).not.toHaveAttribute("aria-invalid");
    expect(kind()).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(GENERAL);
  });

  it("thành công rồi gửi tệp sai ở client: lời báo thành công cũ biến mất", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã nhập 2 dòng."),
    );
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Đã nhập 2 dòng.")).toBeNull();
    expect(importAction).toHaveBeenCalledTimes(1);
  });

  it("lỗi tệp ở client rồi chọn tệp hợp lệ gửi lại: lỗi biến mất, action chạy, lời báo thành công hiện", async () => {
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    choose(csv());
    submit();
    await waitFor(() => expect(importAction).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã nhập 2 dòng."),
    );
    expect(file()).not.toHaveAttribute("aria-invalid");
    expect(file()).not.toHaveAttribute("aria-describedby");
  });

  it("server từ chối tệp (kèm bảng lỗi) rồi chọn tệp rỗng: ô tệp hiện thông điệp MỚI của client, bảng lỗi của tệp trước ẩn", async () => {
    const SERVER = "Tệp có dòng không hợp lệ nên chưa nhập gì.";
    importAction.mockResolvedValue({
      status: "rejected",
      message: SERVER,
      fieldErrors: { file: SERVER },
      errors: [{ line: 3, column: "sku", reason: "Thiếu mã hàng" }],
      errorCount: 1,
      runs: 1,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() => expect(file()).toHaveAccessibleDescription(SERVER));
    expect(screen.getByText("Thiếu mã hàng")).toBeVisible();
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() =>
      expect(file()).toHaveAccessibleDescription(
        "Chọn một tệp CSV có nội dung.",
      ),
    );
    expect(screen.queryByText("Thiếu mã hàng")).toBeNull();
    expect(importAction).toHaveBeenCalledTimes(1);
  });

  it("lỗi chung của server (module tắt) rồi chọn tệp rỗng: lỗi chung cũ không còn che ô nào", async () => {
    const GENERAL = "Module cửa hàng bán lẻ đang tắt.";
    importAction.mockResolvedValue({
      status: "error",
      message: GENERAL,
      ...idle,
    });
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() => expect(kind()).toHaveAccessibleDescription(GENERAL));
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    expect(file()).toHaveAccessibleDescription("Chọn một tệp CSV có nội dung.");
    expect(kind()).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText(GENERAL)).toBeNull();
  });

  const rejectedWithTable = {
    status: "rejected",
    message: "Tệp có dòng không hợp lệ nên chưa nhập gì.",
    fieldErrors: { file: "Tệp có dòng không hợp lệ nên chưa nhập gì." },
    errors: [{ line: 3, column: "sku", reason: "Thiếu mã hàng" }],
    errorCount: 1,
    runs: 1,
  };

  it("bảng lỗi của lần trước ẩn trong lúc lần gửi kế còn chạy (không hiện lại sau lỗi client)", async () => {
    importAction.mockResolvedValueOnce(rejectedWithTable);
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() =>
      expect(screen.getByText("Thiếu mã hàng")).toBeVisible(),
    );
    choose(new File([], "rong.csv"));
    submit();
    await waitFor(() => expect(file()).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Thiếu mã hàng")).toBeNull();
    // Lần gửi hợp lệ kế tiếp treo: kết quả cũ không được hiện lại trong lúc chờ.
    let release: (v: unknown) => void = () => {};
    importAction.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    choose(csv());
    submit();
    try {
      await waitFor(() => expect(importAction).toHaveBeenCalledTimes(2));
      expect(screen.queryByText("Thiếu mã hàng")).toBeNull();
    } finally {
      // Giải phóng action đang treo KỂ CẢ khi assert ném, để không rò sang test sau (React gắn action treo vào các
      // transition kế tiếp và làm test sau đỏ sai chỗ).
      release({
        status: "imported",
        message: "Đã nhập 2 dòng.",
        ...idle,
      });
    }
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Đã nhập 2 dòng."),
    );
  });

  it("schema client báo lỗi ô loại: bảng lỗi cũ của server cũng ẩn", async () => {
    importAction.mockResolvedValueOnce(rejectedWithTable);
    render(<ImportForm submitAction={importAction.bind(null, "ws-1")} />);
    choose(csv());
    submit();
    await waitFor(() =>
      expect(screen.getByText("Thiếu mã hàng")).toBeVisible(),
    );
    // Giá trị không có trong danh sách: select đưa về rỗng, schema chung từ chối ở client.
    fireEvent.change(kind(), { target: { value: "bogus" } });
    choose(csv());
    submit();
    await waitFor(() => expect(kind()).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByText("Thiếu mã hàng")).toBeNull();
    expect(importAction).toHaveBeenCalledTimes(1);
  });
});
