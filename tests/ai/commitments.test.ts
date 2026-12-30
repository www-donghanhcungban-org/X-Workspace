import { describe, expect, it } from "vitest";

import {
  backedGroups,
  commitmentGroups,
  unbackedCommitments,
} from "@/src/ai/commitments";

// RM-05: cam kết thương mại trong nháp AI chỉ được nêu khi CỬA HÀNG đã khẳng định đúng nhóm đó trong hội thoại.
describe("commitmentGroups (phía nháp, khớp rộng)", () => {
  it.each([
    // hoàn tiền / đổi trả
    ["Shop sẽ hoàn tiền cho bạn ạ", "refund"],
    ["Bên mình đổi trả trong 7 ngày", "refund"],
    ["Shop bồi thường nếu hàng lỗi", "refund"],
    ["Dạ shop trả lại tiền cho bạn ngay ạ.", "refund"],
    ["Dạ shop đổi hàng mới cho bạn ạ.", "refund"],
    ["Bên mình 1 đổi 1 trong 7 ngày", "refund"],
    ["Shop hoàn cọc cho bạn nhé", "refund"],
    ["Shop chuyển khoản lại cho bạn", "refund"],
    // bảo hành
    ["Sản phẩm được bảo hành 12 tháng", "warranty"],
    ["BH 12 tháng nhé bạn", "warranty"],
    ["Có bao test 7 ngày ạ", "warranty"],
    // giảm giá / miễn phí
    ["Đơn này được miễn phí vận chuyển", "discount"],
    ["Có voucher giảm giá cho bạn", "discount"],
    ["Dạ shop bao ship cho bạn ạ.", "discount"],
    ["Dạ shop free-ship cho bạn ạ.", "discount"],
    ["Dạ shop freeship nhé", "discount"],
    ["Dạ shop bớt cho bạn chút nhé ạ.", "discount"],
    ["Dạ shop giảm 10% cho bạn ạ.", "discount"],
    ["Shop chịu phí ship giúp bạn", "discount"],
    ["Shop không tính phí vận chuyển", "discount"],
    ["Shop hỗ trợ phí ship nhé", "discount"],
    // quà
    ["Shop tặng bạn một món quà", "gift"],
    ["Dạ shop gửi kèm quà cho bạn ạ.", "gift"],
    ["Da shop tang ban mot mon qua nho a.", "gift"],
    ["Có quà tặng kèm", "gift"],
    // giao hàng
    ["Shop giao hàng trong ngày mai ạ", "delivery"],
    ["Mình ship luôn hôm nay nhé", "delivery"],
    ["Dạ mai shop giao nhé ạ.", "delivery"],
    ["Ngày mai bạn nhận được hàng", "delivery"],
    ["Hàng sẽ tới trong 2 ngày", "delivery"],
    ["Shop giao liền cho bạn", "delivery"],
    ["Bên mình giao hỏa tốc nhé", "delivery"],
    ["Shop giao đơn vào thứ 2 ạ", "delivery"],
    ["Shop gửi hàng trong hôm nay", "delivery"],
    // lời hứa
    ["Shop cam kết hàng chính hãng", "promise"],
    ["Đảm bảo hàng về đúng hẹn", "promise"],
    ["Dạ shop hứa sẽ đổi cho bạn ạ.", "promise"],
    ["Chắc chắn sẽ có hàng", "promise"],
    ["Shop chịu trách nhiệm nhé", "promise"],
  ])("%s → %s", (text, group) => {
    expect(commitmentGroups(text).has(group as never), text).toBe(true);
  });

  it("câu trung tính không có cam kết", () => {
    for (const t of [
      "Dạ để shop kiểm tra size M rồi báo bạn ngay nhé ạ.",
      "Bạn cho shop xin địa chỉ và số điện thoại nhé.",
      "Giá đang tăng thêm vì nhập hàng, bạn chờ shop xác nhận.",
      "Shop sẽ báo lại khi có thông tin ạ.",
      "",
    ])
      expect([...commitmentGroups(t)], t).toEqual([]);
  });

  it("'tặng' khác 'tăng' dù bỏ dấu giống nhau", () => {
    expect(commitmentGroups("Giá tăng nhẹ").has("gift")).toBe(false);
    expect(commitmentGroups("Mình tặng bạn túi").has("gift")).toBe(true);
    expect(commitmentGroups("TẶNG kèm ốp").has("gift")).toBe(true);
  });

  it("không lách được bằng khoảng trắng lạ, ký tự vô hình, Ð, chữ rộng", () => {
    for (const t of [
      "Dạ shop hoàn tiền cho bạn ạ.", // NBSP
      "hoàn\ntiền",
      "hoàn  tiền",
      "hoàn　tiền", // khoảng trắng CJK
      "hoàn tiền", // thin space
      "hoàn\u200Btiền", // ZWSP: bỏ ký tự → "hoàntiền" không khớp, nên phải có cách gộp
      "ho\u200Bàn tiền",
      "ÐỔI TRẢ trong 7 ngày", // U+00D0
      "ｈｏàｎ ｔｉềｎ", // chữ rộng (NFKC)
      "ho\u00ADàn tiền", // soft hyphen
    ])
      expect(commitmentGroups(t).has("refund"), JSON.stringify(t)).toBe(true);
  });
});

describe("backedGroups (phía căn cứ, khớp hẹp)", () => {
  it("câu của cửa hàng không phải cam kết thì không mở khoá nhóm nào", () => {
    for (const t of [
      "Mình gửi luôn bảng size cho bạn nhé",
      "Bạn chuyển trước giúp shop nhé",
      "Mình gửi vào Zalo cho bạn rồi nhé",
      "Bạn đảm bảo nghe máy giúp shop nhé",
    ])
      expect([...backedGroups(t)], t).toEqual([]);
  });

  it("câu phủ định hoặc câu hỏi không làm căn cứ", () => {
    for (const t of [
      "Hàng sale không đổi trả bạn nhé",
      "Mẫu này không giảm giá bạn ơi",
      "Bạn muốn đổi trả hay giữ lại ạ?",
      "Shop chưa bảo hành mẫu này",
      "Ko free ship nha",
    ])
      expect([...backedGroups(t)], t).toEqual([]);
  });

  it("câu khẳng định trong tin nhiều câu vẫn tính, câu phủ định bên cạnh thì bỏ", () => {
    expect([
      ...backedGroups("Hàng sale không đổi trả. Sản phẩm có bảo hành nhé!"),
    ]).toEqual(["warranty"]);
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

  it("cửa hàng đã khẳng định đúng nhóm thì được nhắc lại; nhóm khác vẫn bị giữ", () => {
    expect(
      unbackedCommitments("Shop bảo hành 12 tháng và miễn phí ship", [
        "Sản phẩm bên mình có bảo hành nhé",
      ]),
    ).toEqual(["discount"]);
  });

  it("cửa hàng nói NGƯỢC (không đổi trả) thì nháp hoàn tiền vẫn bị giữ", () => {
    expect(
      unbackedCommitments("Dạ shop hoàn tiền cho bạn ạ.", [
        "Hàng sale không đổi trả bạn nhé",
      ]),
    ).toEqual(["refund"]);
  });
});

describe("RM-08 cập nhật căn cứ theo thứ tự tin cửa hàng", () => {
  it.each([
    "Shop không hoàn tiền.",
    "Shop ngừng đổi trả.",
    "Shop khô\u200bng hoàn tiền.",
    "Shop không hoàn\u200btiền.",
    "Shop KHÔNG hoàn tiền？",
  ])("không dùng lời cũ sau khi rút lại: %s", (withdrawn) => {
    expect(
      unbackedCommitments("Shop hoàn tiền và bảo hành", [
        "Shop hoàn tiền. Shop bảo hành.",
        withdrawn,
      ]),
    ).toEqual(["refund"]);
  });
  it("theo thứ tự trong một tin và cho phép xác nhận lại", () => {
    expect([...backedGroups("Shop bảo hành. Shop không bảo hành.")]).toEqual(
      [],
    );
    expect(
      unbackedCommitments("Shop bảo hành", [
        "Shop không bảo hành.",
        "Shop bảo hành.",
      ]),
    ).toEqual([]);
  });
  it("câu hỏi không tự xác nhận hay rút lại lời đã nói", () => {
    expect([...backedGroups("Bạn muốn hoàn tiền？")]).toEqual([]);
    expect(
      unbackedCommitments("Shop hoàn tiền", [
        "Shop hoàn tiền.",
        "Bạn muốn hoàn tiền?",
      ]),
    ).toEqual([]);
  });
});

it("không tính phí không rút lại miễn phí hoặc cấp căn cứ mới", () => {
  const previous = "Shop miễn phí giao hàng.";
  expect(
    unbackedCommitments(previous, [previous, "Shop không tính phí."]),
  ).toEqual([]);
  expect(unbackedCommitments(previous, ["Shop không tính phí."])).toEqual([
    "discount",
  ]);
  expect(
    unbackedCommitments(previous, [
      previous,
      "Shop không tính phí và không miễn phí giao hàng.",
    ]),
  ).toEqual(["discount"]);
});

it("tách câu theo dấu toàn chiều rộng trước khi cập nhật từng nhóm", () => {
  expect(
    unbackedCommitments("Shop hoàn tiền.", [
      "Shop hoàn tiền.",
      "Shop hoàn tiền！ Shop không bảo hành.",
    ]),
  ).toEqual([]);
  expect([...backedGroups("Shop không hoàn tiền！ Shop hoàn tiền.")]).toEqual([
    "refund",
  ]);
});
