import { beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, exportMyData } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  exportMyData: vi.fn(),
}));
vi.mock("@/src/server/runtime", () => ({
  currentUser,
  getContainer: () => ({ services: { accountRights: { exportMyData } } }),
}));
import { POST } from "@/app/app/account/export/route";

describe("BE-FILE-005: xuất dữ liệu chỉ theo phiên", () => {
  beforeEach(() => {
    currentUser.mockReset();
    exportMyData.mockReset();
  });
  const request = () =>
    new Request("https://example.test/app/account/export?userId=A", {
      method: "POST",
      body: new URLSearchParams({ userId: "A" }),
    });
  // Next truyền request lúc chạy, kể cả khi route không khai báo tham số.
  const download: (r: Request) => Promise<Response> = POST;
  it("không có phiên thì không đọc dữ liệu hay lưu cache", async () => {
    currentUser.mockResolvedValue(null);
    const response = await download(request());
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(exportMyData).not.toHaveBeenCalled();
  });
  it("phiên B gửi ID A trong URL và biểu mẫu chỉ nhận dữ liệu của B", async () => {
    currentUser.mockResolvedValue({ id: "B" });
    exportMyData.mockImplementation(async ({ userId }: { userId: string }) => ({
      userId,
    }));
    const response = await download(request());
    expect(response.status).toBe(200);
    expect(exportMyData).toHaveBeenCalledExactlyOnceWith({ userId: "B" });
    expect(await response.json()).toEqual({ userId: "B" });
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toMatch(/^attachment;/);
  });
});
