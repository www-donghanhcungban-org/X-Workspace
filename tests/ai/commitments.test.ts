import { describe, expect, it } from "vitest";

import { commitmentGroups, unbackedCommitments } from "@/src/ai/commitments";

// RM-05: cam kết thương mại trong nháp AI chỉ được nêu khi CỬA HÀNG đã tự nói đúng nhóm đó trong hội thoại.
describe("commitmentGroups", () => {
  it.each([
    ["Shop sẽ hoàn tiền cho bạn ạ", "refund"],
    ["Bên mình đổi trả trong 7 ngày", "refund"],
    ["Shop bồi thường nếu hàng lỗi", "refund"],
    ["Sản phẩm được bảo hành 12 tháng", "warranty"],
    ["Đơn này được miễn phí vận chuyển", "discount"],
    ["Có voucher giảm giá cho bạn", "discount"],
    ["Shop tặng bạn một món quà", "gift"],
    ["Shop giao hàng trong ngày mai ạ", "delivery"],
    ["Mình ship luôn hôm nay nhé", "delivery"],
    ["Shop cam kết hàng chính hãng", "promise"],
    ["Đảm bảo hàng về đúng hẹn", "promise"],
  ])("%s → %s", (text, group) => {
    expect(commitmentGroups(text).has(group as never), text).toBe(true);
  });

  it("câu trung tính không có cam kết", () => {
    for (const t of [
      "Dạ để shop kiểm tra size M rồi báo bạn ngay nhé ạ.",
      "Bạn cho shop xin địa chỉ và số điện thoại nhé.",
      "Giá đang tăng thêm vì nhập hàng, bạn chờ shop xác nhận.",
      "",
    ])
      expect([...commitmentGroups(t)], t).toEqual([]);
  });

  it("'tặng' khác 'tăng' dù bỏ dấu giống nhau", () => {
    expect(commitmentGroups("Giá tăng nhẹ").has("gift")).toBe(false);
    expect(commitmentGroups("Mình tặng bạn túi").has("gift")).toBe(true);
    expect(commitmentGroups("TẶNG kèm ốp").has("gift")).toBe(true);
  });
});

describe("unbackedCommitments", () => {
  it("không cam kết mới → rỗng, kể cả khi cửa hàng chưa nói gì", () => {
    expect(unbackedCommitments("Shop sẽ kiểm tra rồi báo bạn", [])).toEqual([]);
  });

  it("cam kết chưa từng được cửa hàng nói → trả đúng nhóm", () => {
    expect(
      unbackedCommitments("Shop hoàn tiền và giao hàng trong ngày mai", [
        "Shop đã nhận được tin của bạn",
      ]).sort(),
    ).toEqual(["delivery", "refund"]);
  });

  it("cửa hàng đã nói đúng nhóm thì được nhắc lại; nhóm khác vẫn bị giữ", () => {
    expect(
      unbackedCommitments("Shop bảo hành 12 tháng và miễn phí ship", [
        "Sản phẩm bên mình có bảo hành nhé",
      ]),
    ).toEqual(["discount"]);
  });
});
