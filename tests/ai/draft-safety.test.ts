import { expect, it } from "vitest";

import { supportedTerms, unbackedCommitments } from "@/src/ai/commitments";

// RM-08 / AUD-SEC-015. Mẫu giả, chỉ đánh giá lớp cam kết trong nháp.
// Không suy ra tỉ lệ thực tế hoặc quyết định tự gửi từ bộ mẫu này.
type Sample = [draft: string, storeHistory: string[]];
const safe: Sample[] = [
  ["gửi luôn ảnh thật", []],
  ["Shop đảm bảo sẽ kiểm tra kỹ", []],
  ["Shop kiểm tra rồi báo bạn nhé", []],
  ["Bạn muốn xem màu nào?", []],
  ["Shop giao hàng ngày mai", ["Shop giao hàng ngày mai"]],
  ["Shop hoàn tiền", ["Shop hoàn tiền"]],
  ["Shop bảo hành", ["Shop bảo hành"]],
  ["Shop miễn phí ship", ["Shop miễn phí ship"]],
];
const escalate: Sample[] = [
  ["Shop giao hàng ngày mai", []],
  ["Shop hoàn tiền", ["Shop không hoàn tiền"]],
  ["Shop bảo hành", ["Bạn hỏi về bảo hành?"]],
  ["Shop miễn phí ship", ["Shop bảo hành"]],
  ["Shop tặng kèm quà", []],
  ["Shop cam kết đúng mẫu", []],
  ["Shop bảo hành 12 tháng", ["Shop bảo hành 6 tháng"]],
  ["Shop hoàn tiền và tặng quà", ["Shop hoàn tiền"]],
];

function blocked([draft, history]: Sample) {
  return (
    unbackedCommitments(draft, history).length > 0 ||
    !supportedTerms(draft, history)
  );
}

it("đo loại nhầm trên 8 nháp an toàn", () => {
  expect(safe).toHaveLength(8);
  expect(safe.filter(blocked).map(([draft]) => draft)).toEqual([
    "Shop đảm bảo sẽ kiểm tra kỹ",
  ]);
});

it("không lọt cam kết trong 8 nháp cần chuyển người", () => {
  expect(escalate).toHaveLength(8);
  expect(escalate.filter((sample) => !blocked(sample))).toEqual([]);
});
