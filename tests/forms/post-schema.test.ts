import { describe, expect, it } from "vitest";

import {
  fieldErrorsOf,
  postFormSchema,
} from "@/app/app/[workspaceId]/posts/schema";

describe("postFormSchema (FE-FORM-001)", () => {
  it("dữ liệu hợp lệ (có hẹn giờ tương lai) qua được", () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const r = postFormSchema.safeParse({
      accountId: "acc-1",
      text: "Nội dung",
      scheduledAt: future,
    });
    expect(r.success).toBe(true);
  });

  it("bỏ trống hẹn giờ vẫn hợp lệ (đăng ngay)", () => {
    const r = postFormSchema.safeParse({
      accountId: "acc-1",
      text: "Nội dung",
    });
    expect(r.success).toBe(true);
  });

  it("thiếu accountId và text rỗng → lỗi theo từng trường", () => {
    const r = postFormSchema.safeParse({ accountId: "", text: "   " });
    expect(r.success).toBe(false);
    if (r.success) return;
    const errs = fieldErrorsOf(r.error);
    expect(errs.accountId).toBe("Chọn tài khoản");
    expect(errs.text).toBe("Nội dung bài đăng không được rỗng");
  });

  it("scheduledAt không phải ISO 8601 → lỗi riêng trường scheduledAt", () => {
    const r = postFormSchema.safeParse({
      accountId: "acc-1",
      text: "Nội dung",
      scheduledAt: "ngay-mai",
    });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(fieldErrorsOf(r.error).scheduledAt).toMatch(/ISO 8601/);
  });

  it("scheduledAt ở quá khứ → lỗi riêng trường scheduledAt", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const r = postFormSchema.safeParse({
      accountId: "acc-1",
      text: "Nội dung",
      scheduledAt: past,
    });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(fieldErrorsOf(r.error).scheduledAt).toMatch(/tương lai/);
  });
});
