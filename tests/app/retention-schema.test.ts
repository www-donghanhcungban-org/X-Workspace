import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  RETENTION_DAYS_MESSAGE,
  parseRetentionDays,
  retentionFormSchema,
} from "@/app/app/[workspaceId]/retention-schema";
import { MAX_RETENTION_DAYS } from "@/src/db/limits";
import { MAX_RETENTION_DAYS as FROM_SCHEMA } from "@/src/db/schema";

// FE-FORM-001: schema form thời hạn lưu tin khớp luật của `setRetention` (một nguồn hằng số, không lệch).
describe("parseRetentionDays", () => {
  it("hằng số trần là MỘT nguồn giữa lược đồ DB và schema form", () => {
    expect(FROM_SCHEMA).toBe(MAX_RETENTION_DAYS);
  });

  it("bỏ trống hoặc chỉ khoảng trắng → null (dùng mặc định)", () => {
    expect(parseRetentionDays("")).toBeNull();
    expect(parseRetentionDays("   ")).toBeNull();
  });

  it("số nguyên 1..36500 → số đó; ngoài khoảng hoặc không nguyên → không hợp lệ", () => {
    expect(parseRetentionDays("1")).toBe(1);
    expect(parseRetentionDays(" 365 ")).toBe(365);
    expect(parseRetentionDays(String(MAX_RETENTION_DAYS))).toBe(
      MAX_RETENTION_DAYS,
    );
    for (const bad of [
      "0",
      "-1",
      String(MAX_RETENTION_DAYS + 1),
      "1.5",
      "abc",
      "NaN",
      "Infinity",
    ])
      expect(parseRetentionDays(bad), bad).toBeUndefined();
  });

  it("giữ hành vi cũ của action: dạng số khoa học vẫn được chấp nhận nếu ra số nguyên hợp lệ", () => {
    expect(parseRetentionDays("1e2")).toBe(100);
  });
});

describe("retentionFormSchema", () => {
  const parse = (days: unknown, forever: unknown = "") =>
    parseForm(retentionFormSchema, { days, forever });

  it("hợp lệ: bỏ trống hoặc số nguyên, tick hoặc không", () => {
    expect(parse("", "").ok).toBe(true);
    expect(parse("30", "on").ok).toBe(true);
  });

  it("số ngày sai → lỗi theo ô days với thông điệp của dịch vụ", () => {
    expect(parse("0")).toMatchObject({
      ok: false,
      fieldErrors: { days: RETENTION_DAYS_MESSAGE },
    });
    expect(parse("36501")).toMatchObject({ ok: false });
    expect(parse("abc")).toMatchObject({ ok: false });
  });

  it("giá trị ô tick lạ → lỗi theo ô forever", () => {
    expect(parse("30", "yes")).toMatchObject({
      ok: false,
      fieldErrors: { forever: "Giá trị giữ vô thời hạn không hợp lệ" },
    });
  });

  it("thiếu trường hoặc sai kiểu → lỗi tiếng Việt, không ném", () => {
    const r = parseForm(retentionFormSchema, {});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.fieldErrors.days).toBe("Số ngày lưu phải là văn bản");
      expect(r.fieldErrors.forever).toBe(
        "Giá trị giữ vô thời hạn không hợp lệ",
      );
    }
  });
});
