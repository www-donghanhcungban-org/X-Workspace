import { choice, defineResource, money, note, text } from "./define.ts";

export const customers = defineResource({
  name: "customers",
  label: "Khách hàng",
  singular: "khách hàng",
  fields: {
    full_name: text("Họ tên", { max: 120 }),
    phone: text("Điện thoại", { max: 20, format: "tel" }),
    email: text("Email", { format: "email", optional: true }),
    status: choice(
      "Trạng thái",
      { active: "Đang mua", paused: "Tạm ngưng" },
      { tones: { active: "success", paused: "warning" } },
    ),
    debt: money("Công nợ"),
    remark: note("Ghi chú"),
  },
  search: ["full_name", "phone", "email"],
  access: { read: ["owner", "staff", "viewer"], write: ["owner", "staff"], remove: ["owner"] },
});
