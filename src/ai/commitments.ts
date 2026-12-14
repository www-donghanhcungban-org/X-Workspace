import { fold } from "../search/fold";

/**
 * Cam kết thương mại trong nháp trả lời (RM-05, working.md §4.1): giao hàng, hoàn tiền, bảo hành, giảm giá/quà, lời hứa
 * chung. Mô hình không có nguồn chính sách, nên MỌI cam kết nó viết ra đều là bịa trừ khi cửa hàng đã tự nói đúng nhóm đó
 * trong chính hội thoại. Hàm thuần, tất định, không phụ thuộc mô hình; khớp rộng có chủ ý (nháp bị loại thì người tự soạn,
 * còn lọt một cam kết bịa thì cửa hàng phải thực hiện lời hứa đó).
 *
 * Lời của KHÁCH không cho phép cửa hàng cam kết: khách nói "tôi muốn hoàn tiền" không có nghĩa cửa hàng đồng ý hoàn tiền.
 */
export type CommitmentGroup =
  "delivery" | "discount" | "gift" | "promise" | "refund" | "warranty";

/** Mẫu trên văn bản đã bỏ dấu (`fold`). */
const FOLDED: [CommitmentGroup, RegExp][] = [
  [
    "refund",
    /\b(hoan (lai )?tien|hoan tra|doi tra|boi thuong|den bu|refund)\b/,
  ],
  ["warranty", /\b(bao hanh|warranty)\b/],
  [
    "discount",
    /\b(mien phi|free ?ship|giam gia|khuyen mai|uu dai|chiet khau|voucher|ma giam)\b/,
  ],
  [
    "delivery",
    /\b(giao|ship|gui|chuyen) (hang |di |den |toi |cho ban |ngay )*(trong|vao|truoc|luon|ngay|som|hom nay|ngay mai|tuan nay)\b/,
  ],
  ["promise", /\b(cam ket|dam bao|bao dam|chac chan co|chac chan duoc)\b/],
];

/** "tặng" phải xét trên chữ CÓ dấu: bỏ dấu thì trùng "tăng" (tăng giá, tăng thêm). */
const GIFT = /(?<![\p{L}])tặng(?![\p{L}])/u;

/** Các nhóm cam kết mà văn bản nêu ra. Rỗng nếu không có. */
export function commitmentGroups(text: string): Set<CommitmentGroup> {
  const out = new Set<CommitmentGroup>();
  const f = fold(text);
  for (const [g, re] of FOLDED) if (re.test(f)) out.add(g);
  if (GIFT.test(text.normalize("NFC").toLowerCase())) out.add("gift");
  return out;
}

/**
 * Nhóm cam kết trong `reply` mà KHÔNG có tin nào của cửa hàng (`storeTexts`) từng nêu cùng nhóm. Rỗng = nháp không đưa ra
 * cam kết mới. Người gọi chỉ truyền tin chiều đi (nhân viên đã viết), không truyền tin của khách.
 */
export function unbackedCommitments(
  reply: string,
  storeTexts: string[],
): CommitmentGroup[] {
  const backed = new Set<CommitmentGroup>();
  for (const t of storeTexts)
    for (const g of commitmentGroups(t)) backed.add(g);
  return [...commitmentGroups(reply)].filter((g) => !backed.has(g));
}
