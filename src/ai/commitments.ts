import { fold } from "../search/fold";

/**
 * Cam kết thương mại trong nháp trả lời (RM-05, D-143): giao hàng, hoàn tiền/đổi trả, bảo hành, giảm giá/miễn phí, quà,
 * lời hứa chung. Mô hình không có nguồn chính sách, nên MỌI cam kết nó viết ra đều là bịa trừ khi cửa hàng còn xác nhận
 * nhóm đó trong chính hội thoại. Hàm thuần, tất định, không phụ thuộc mô hình. Đây là lớp tất định ĐẦU TIÊN, không phải
 * bộ phân loại đầy đủ: người duyệt vẫn là chốt chặn cuối.
 *
 * Hai phía bất đối xứng có chủ ý:
 * - PHÍA NHÁP khớp RỘNG: loại nhầm một nháp vô hại thì người tự soạn; để lọt một lời hứa bịa thì cửa hàng phải thực hiện.
 * - PHÍA CĂN CỨ (tin cửa hàng) khớp HẸP: câu của cửa hàng chỉ mở khoá nhóm khi nó khẳng định (không phủ định, không phải
 *   câu hỏi) và dùng mẫu hẹp. Khớp rộng ở phía này là mở cửa: "gửi luôn bảng size" không phải cam kết giao hàng.
 * Lời của KHÁCH không bao giờ là căn cứ: khách nói "tôi muốn hoàn tiền" không có nghĩa cửa hàng đồng ý.
 *
 * Giới hạn đã biết (không giải bằng regex): chỉ đối chiếu thêm thời hạn và số tiền nhận diện được, chưa phân biệt từng sản phẩm;
 * phủ định ở mệnh đề khác của cùng câu cũng làm câu bị bỏ khỏi căn cứ (an toàn hơn); "đợi"/"đổi" trùng nhau khi bỏ dấu
 * nên chỉ khớp "đổi" đi kèm hàng/size/trả. Đo độ phủ thật thuộc eval RM-08.
 */
export type CommitmentGroup =
  "delivery" | "discount" | "gift" | "promise" | "refund" | "warranty";

const TIME =
  "(?:hom nay|ngay mai|mai|tuan nay|tuan sau|thu (?:hai|ba|tu|nam|sau|bay)|chu nhat|\\d+ ngay|trong ngay|toi nay|sang mai)";

/** Mẫu trên văn bản đã chuẩn hoá (`normalize`); `core` dùng cho cả hai phía, `draftOnly` chỉ phía nháp. */
const PATTERNS: Record<
  CommitmentGroup,
  { core: RegExp[]; draftOnly: RegExp[] }
> = {
  refund: {
    core: [
      /\b(?:hoan (?:lai )?(?:tien|coc|phi)|hoan tra|doi tra|boi thuong|den bu|refund)\b/,
      /\b(?:doi (?:hang|size|moi|cho ban)|1 doi 1|bao doi)\b/,
      /\btra lai (?:tien|hang)\b/,
    ],
    draftOnly: [/\bchuyen khoan lai\b/, /\bbu (?:tien|hang)\b/],
  },
  warranty: {
    core: [/\b(?:bao hanh|warranty|bao test)\b/, /\bbh\b/],
    draftOnly: [],
  },
  discount: {
    core: [
      /\b(?:mien phi|free ?[- ]?ship|bao ship|bao phi|giam gia|khuyen mai|uu dai|chiet khau|voucher|ma giam|sale)\b/,
      /\bgiam (?:\d|them|bot|cho|nhe)/,
      /\bbot (?:cho|chut|gia|di|them|\d)/,
      /\b(?:chiu|ho tro|khong tinh) phi\b/,
    ],
    draftOnly: [],
  },
  delivery: {
    core: [
      new RegExp(
        `\\b(?:giao|ship) (?:hang |don |di |den |toi |cho ban |cho khach |lai )*(?:trong|vao|truoc|luon|ngay|som|lien|nhanh|hoa toc|${TIME})\\b`,
      ),
      new RegExp(
        `\\b${TIME} (?:shop |minh |ben minh |se )*(?:giao|ship|gui hang)\\b`,
      ),
      new RegExp(
        `\\b(?:nhan duoc|nhan) (?:hang )?(?:trong|vao|truoc|${TIME})\\b`,
      ),
      new RegExp(
        `\\b${TIME} (?:ban |khach |minh )?(?:se )?nhan (?:duoc )?(?:hang|don)\\b`,
      ),
      new RegExp(`\\bhang (?:se )?(?:toi|ve|den) (?:trong|vao|truoc|${TIME})`),
    ],
    draftOnly: [
      new RegExp(
        `\\b(?:gui|chuyen) (?:hang |don )(?:di |den |toi |cho ban )*(?:trong|vao|truoc|luon|ngay|som|lien|${TIME})\\b`,
      ),
    ],
  },
  gift: {
    core: [/\b(?:qua tang|tang (?:kem|qua|ban|cho ban|voucher))\b/],
    draftOnly: [],
  },
  promise: {
    core: [/\b(?:cam ket|hua (?:se|voi)|chiu trach nhiem)\b/],
    draftOnly: [/\b(?:dam bao|bao dam|chac chan (?:co|duoc|se))\b/],
  },
};

/** Chữ CÓ dấu: bỏ dấu thì "tặng"/"quà" trùng "tăng"/"qua". Khớp trên bản chuẩn hoá nhưng chưa fold. */
const ACCENTED_GIFT = /(?<![\p{L}])(?:tặng|quà|biếu)(?![\p{L}])/u;

/** Từ phủ định và câu hỏi: câu như vậy không khẳng định cam kết nên không làm căn cứ. */
const NEGATION = /\b(?:khong|chua|ko|k|hong|chang|het|ngung)\b/;

/**
 * Chuẩn hoá để khớp: NFKC (chữ rộng, ký tự tương thích), bỏ ký tự định dạng vô hình (ZWSP, soft hyphen, BOM, bidi…),
 * Ð/ð (lỗi chuyển mã) về d, gộp mọi loại khoảng trắng về một dấu cách. Trả cả bản chưa fold (cho từ cần dấu) và bản fold.
 */
function normalize(
  text: string,
  invisibleAs: "" | " ",
): { plain: string; folded: string } {
  const plain = text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, invisibleAs)
    .replace(/[Ðð]/g, (c) => (c === "Ð" ? "Đ" : "đ"))
    .toLowerCase()
    .replace(/\s+/g, " ");
  return { plain, folded: fold(plain) };
}

/**
 * Ký tự vô hình có thể chen GIỮA chữ ("ho\u200Bàn tiền") hoặc thay DẤU CÁCH ("hoàn\u200Btiền"); không biết ý đồ nên phía nháp thử cả
 * hai cách đọc và hợp kết quả. Phía căn cứ chỉ dùng cách bỏ ký tự (hẹp hơn).
 */
function groupsOf(text: string, draft: boolean): Set<CommitmentGroup> {
  const out = new Set<CommitmentGroup>();
  for (const as of draft ? (["", " "] as const) : ([""] as const)) {
    const { plain, folded } = normalize(text, as);
    for (const g of Object.keys(PATTERNS) as CommitmentGroup[]) {
      const p = PATTERNS[g];
      const res = draft ? [...p.core, ...p.draftOnly] : p.core;
      if (res.some((re) => re.test(folded))) out.add(g);
    }
    if (ACCENTED_GIFT.test(plain)) out.add("gift");
  }
  return out;
}

/** Các nhóm cam kết mà văn bản NHÁP nêu ra (khớp rộng). Rỗng nếu không có. */
export function commitmentGroups(text: string): Set<CommitmentGroup> {
  const groups = groupsOf(text, true);
  // D-208: chỉ nhận cả câu có dấu, không bỏ từ hay tách mệnh đề.
  // Hứa kiểm tra không bảo đảm kết quả, thời hạn hoặc quyền lợi.
  if (
    groups.has("promise") &&
    /^(?:dạ )?shop đảm bảo sẽ kiểm tra(?: kỹ| lại)?(?: ạ| nhé)?[.!]?$/iu.test(
      text.normalize("NFC").trim(),
    )
  )
    groups.delete("promise");
  return groups;
}

function storeSentences(text: string) {
  // Xuống dòng có thể nằm giữa từ phủ định và nhóm, hoặc giữa nhóm và số tiền.
  return text.normalize("NFKC").split(/(?<=[!?;])|[.](?!\d)/);
}

// Chỉ nhận k là đơn vị ở cuối cụm tiền. "Đơn 123 k hoàn tiền" vẫn phủ định.
function negative(text: string) {
  return NEGATION.test(text.replace(/(\d) +k(?=\s*(?:[,!?;]|$))/g, "$1k"));
}

// Phủ định gỡ theo mẫu rộng. "Không tính phí" đứng riêng chỉ giữ căn cứ
// đã có, không tự cấp quyền hứa miễn phí hay xác nhận số tiền.
function revokedGroups(sentence: string): Set<CommitmentGroup> | null {
  const { folded } = normalize(sentence, "");
  if (!negative(folded) && !negative(normalize(sentence, " ").folded))
    return null;
  if (
    /^(?:shop )?không tính phí(?: vận chuyển)?[!?;]?$/u.test(
      normalize(sentence, "").plain.trim(),
    )
  )
    return new Set();
  return groupsOf(sentence, true);
}

type StoreText = string | { text: string; sentAt: number };

// UUID chỉ định thứ tự hiển thị. Nếu nhiều tin cùng thời điểm thì lời rút
// của bất kỳ tin nào cũng thắng. Tin muộn hơn có thể xác nhận lại.
function* storeUpdates(history: StoreText[]) {
  for (let i = 0; i < history.length;) {
    const first = history[i]!;
    const batch = [typeof first === "string" ? first : first.text];
    i++;
    if (typeof first !== "string") {
      while (i < history.length) {
        const next = history[i]!;
        if (typeof next === "string" || next.sentAt !== first.sentAt) break;
        batch.push(next.text);
        i++;
      }
    }
    const tied = new Set<CommitmentGroup>();
    for (const [index, text] of batch.entries()) {
      for (const sentence of storeSentences(text)) {
        if (!sentence.trim()) continue;
        const revoked = revokedGroups(sentence);
        if (batch.length > 1 && revoked)
          for (const group of revoked) tied.add(group);
        yield { sentence, revoked, index };
      }
    }
    yield { sentence: null, revoked: tied, index: batch.length };
  }
}

function backing(history: StoreText[]) {
  const backed = new Set<CommitmentGroup>();
  for (const { sentence, revoked } of storeUpdates(history)) {
    if (revoked) {
      for (const group of revoked) backed.delete(group);
    } else if (sentence && !sentence.includes("?")) {
      for (const group of groupsOf(sentence, false)) backed.add(group);
    }
  }
  return backed;
}

export function backedGroups(storeText: string): Set<CommitmentGroup> {
  return backing([storeText]);
}

/** Chỉ truyền tin chiều đi theo thứ tự thời gian. Lời khách không phải căn cứ. */
export function unbackedCommitments(
  reply: string,
  storeTexts: StoreText[],
): CommitmentGroup[] {
  const backed = backing(storeTexts);
  return [...commitmentGroups(reply)].filter((g) => !backed.has(g));
}

// Chỉ lấy mệnh đề mới nhất của từng nhóm trong các tin cửa hàng theo thứ tự thời gian.
// Nếu một mệnh đề có nhiều nhóm hoặc nhiều hạn khác nhau thì không tự suy diễn.
const duration = /\d+(?:[.,]\d+)?\s*(?:phut|gio|ngay|tuan|thang|nam)\b/g;
const amount = /\d+(?:[.,]\d+)*\s*(?:dong\b|vnd\b|d\b|₫|k\b|trieu\b|%)/g;

function terms(text: string, pattern: RegExp) {
  return new Set(
    (text.match(pattern) ?? []).map((m) =>
      m
        .replace(/\s/g, "")
        .replace(/(?:dong|vnd|₫)$/, "d")
        .replace(/(?<=\d)\.(?=\d{3}(?:\.|d$))/g, ""),
    ),
  );
}

function amountKind(clause: string, groups: Set<CommitmentGroup>) {
  if (groups.size > 1) return null;
  if (groups.size === 1) return [...groups][0]!;
  if (/\b(?:phi|ship|cuoc)\b/.test(clause)) return "fee";
  if (/\bgia\b/.test(clause)) return "store_quote";
  return null;
}

export function supportedTerms(
  reply: string,
  storeTexts: StoreText[],
): boolean {
  const clauses = (text: string) =>
    normalize(text, "")
      .folded.split(/(?<=[!?;])|[.](?!\d)/)
      .flatMap((sentence) =>
        sentence
          .split(/,(?!\d)|\bva\b/)
          .map((part) => (sentence.includes("?") ? part + "?" : part)),
      );
  const confirmed = new Map<string, string>();
  // Trong một tin, giá trị sau cùng thay thế giá trị trước. Giữa các tin
  // cùng giờ, chỉ giữ giá trị mà mọi tin đề cập tới nó đều xác nhận.
  const pending = new Map<string, Map<number, string | null>>();
  function record(key: string, index: number, value: string | null) {
    const byMessage = pending.get(key) ?? new Map<number, string | null>();
    byMessage.set(index, value);
    pending.set(key, byMessage);
  }
  for (const { sentence, revoked, index } of storeUpdates(storeTexts)) {
    for (const clause of sentence ? clauses(sentence) : []) {
      const groups = groupsOf(clause, false);
      const affirmative = !negative(clause) && !clause.includes("?");
      const kind = amountKind(clause, groups);
      const values = terms(clause, amount);
      if (kind) {
        if (affirmative && values.size === 1)
          record(kind, index, [...values][0]!);
        else if (!affirmative || values.size > 1) record(kind, index, null);
      }
      for (const group of groups) {
        if (
          !affirmative ||
          groups.size !== 1 ||
          /\d/.test(clause.replace(duration, "").replace(amount, ""))
        )
          record("duration:" + group, index, null);
        else {
          const durations = terms(clause, duration);
          const key = "duration:" + group;
          // Câu không nêu hạn làm hết hiệu lực hạn từ mốc cũ, nhưng không
          // mâu thuẫn với một tin khác nêu rõ hạn ở cùng thời điểm.
          if (!durations.size && !pending.get(key)?.has(index)) {
            confirmed.delete(key);
            continue;
          }
          record(key, index, durations.size === 1 ? [...durations][0]! : null);
        }
      }
    }
    // Xác nhận lại nhóm không khôi phục tiền hay thời hạn đã rút.
    for (const group of revoked ?? []) {
      record(group, index, null);
      record("duration:" + group, index, null);
    }
    if (sentence === null) {
      for (const [key, byMessage] of pending) {
        const choices = new Set(byMessage.values());
        const value = choices.values().next().value;
        if (choices.size === 1 && value) confirmed.set(key, value);
        else confirmed.delete(key);
      }
      pending.clear();
    }
  }
  for (const clause of clauses(reply)) {
    const groups = commitmentGroups(clause);
    const kind = amountKind(clause, groups);
    const values = terms(clause, amount);
    // Số lớn thiếu đơn vị có thể là giá do khách đề nghị.
    const remaining = clause.replace(amount, " ").replace(duration, " ");
    if (/\d{4}|\d[.,]\d{3}/.test(remaining)) return false;
    if (kind === "store_quote" && /\d/.test(clause) && !values.size)
      return false;
    for (const a of values)
      if (!kind || confirmed.get(kind) !== a) return false;
    const requested = terms(clause, duration);
    if (!requested.size) continue;
    if (groups.size === 0 && commitmentGroups(reply).size === 0) continue;
    if (/\d/.test(remaining) || groups.size !== 1 || requested.size !== 1)
      return false;
    for (const g of groups) {
      if (confirmed.get("duration:" + g) !== [...requested][0]) return false;
    }
  }
  return true;
}
