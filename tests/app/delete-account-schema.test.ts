import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  CONFIRM_REQUIRED_MESSAGE,
  PASSWORD_REQUIRED_MESSAGE,
  deleteAccountFormSchema,
} from "@/app/app/account/delete-account-schema";

// FE-FORM-001: schema form xoá tài khoản. Mật khẩu KHÔNG bị cắt/chuẩn hoá; ô tích phải đúng giá trị "on".
const del = (input: unknown) => parseForm(deleteAccountFormSchema, input);

describe("deleteAccountFormSchema", () => {
  it("hợp lệ: mật khẩu giữ NGUYÊN (khoảng trắng đầu/cuối, NFD không bị đổi)", () => {
    const password = "  Pasś word  ";
    const r = del({ password, confirm: "on" });
    expect(r.ok && r.data).toEqual({ password, confirm: "on" });
  });

  it("thiếu mật khẩu và chưa tích: lỗi ở CẢ HAI ô, mỗi ô thông điệp riêng", () => {
    const r = del({ password: "", confirm: "" });
    expect(!r.ok && r.fieldErrors).toEqual({
      password: PASSWORD_REQUIRED_MESSAGE,
      confirm: CONFIRM_REQUIRED_MESSAGE,
    });
  });

  it("mật khẩu toàn khoảng trắng vẫn là mật khẩu (đúng/sai do dịch vụ kiểm)", () => {
    expect(del({ password: "   ", confirm: "on" }).ok).toBe(true);
  });

  it("ô tích chỉ nhận đúng 'on' (giá trị khác bị từ chối)", () => {
    for (const confirm of ["off", "true", "1", "ON", " on"]) {
      const r = del({ password: "x", confirm });
      expect(!r.ok && r.fieldErrors.confirm, confirm).toBe(
        CONFIRM_REQUIRED_MESSAGE,
      );
    }
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    const r = del({ password: undefined, confirm: 1 });
    expect(!r.ok && r.fieldErrors).toEqual({
      password: PASSWORD_REQUIRED_MESSAGE,
      confirm: CONFIRM_REQUIRED_MESSAGE,
    });
  });
});
