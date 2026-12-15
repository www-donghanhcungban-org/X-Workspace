import { createHmac } from "node:crypto";

import { eq, sql } from "drizzle-orm";

import { loginThrottle } from "../db/schema";
import type { Db } from "./members";

/** Số lần sai liên tiếp được phép trước khi bắt đầu trì hoãn. */
const FREE_FAILURES = 4;
const MAX_LOCK_SECONDS = 900;
const RESET_AFTER_HOURS = 24;

/**
 * Thời gian khoá (giây) sau `failures` lần sai liên tiếp: 0 đến lần thứ 4, rồi 1, 2, 4, 8… giây, trần
 * 15 phút. Trần thấp cố ý: kẻ tấn công có thể cố tình khoá một email, nên khoá không được kéo dài vô hạn;
 * dò mật khẩu bị hạn chế còn ≤ ~100 lần/giờ cho mỗi email.
 */
export function lockSeconds(failures: number): number {
  if (failures <= FREE_FAILURES) return 0;
  const exp = Math.min(failures - FREE_FAILURES - 1, 20); // chặn tràn số mũ
  return Math.min(2 ** exp, MAX_LOCK_SECONDS);
}

/**
 * Băm khoá của bộ đếm: HMAC-SHA256 của chuỗi đã chuẩn hoá. Có `purpose` thì khoá HMAC là dẫn xuất riêng của mục đích đó
 * (HMAC(secret, "throttle-purpose:<purpose>")), nên băm của hai mục đích khác nhau không bao giờ trùng dù chuỗi vào y hệt.
 */
export function throttleKeyHash(
  { secret, purpose }: { secret: string; purpose?: string },
  value: string,
): string {
  const key =
    purpose === undefined
      ? secret
      : createHmac("sha256", secret)
          .update(`throttle-purpose:${purpose}`)
          .digest();
  return createHmac("sha256", key)
    .update(value.normalize("NFC").trim().toLowerCase())
    .digest("hex");
}

/**
 * Giới hạn đăng nhập thất bại theo TÀI KHOẢN, bổ sung cho giới hạn theo IP (BE-AUTH-003). Đếm cả email
 * chưa đăng ký và khoá theo cùng một cách, nên phản hồi không cho biết email nào tồn tại.
 */
export function createLoginThrottle({
  db,
  secret,
  purpose,
}: {
  db: Db;
  secret: string;
  /**
   * Miền khoá riêng cho một mục đích khác đăng nhập (vd xoá tài khoản). BẮT BUỘC khi dùng chung bảng `login_throttle`:
   * hook đăng nhập đếm MỌI chuỗi 1-320 ký tự trong thân request (kể cả chuỗi không phải email) bằng khoá không có
   * `purpose`, nên nếu hai mục đích chung không gian HMAC thì kẻ gửi `{"email":"<khoá của mục đích kia>"}` kích được bộ
   * đếm đó từ ngoài. `purpose` đổi KHOÁ HMAC (không chỉ tiền tố chuỗi) nên hai miền không giao nhau; bỏ trống = miền
   * đăng nhập cũ (hàng đang có giữ nguyên).
   */
  purpose?: string;
}) {
  const keyOf = (email: string) => throttleKeyHash({ secret, purpose }, email);

  const lockedNow = sql`${loginThrottle.lockedUntil} > now()`;

  /** Tăng đếm một lần sai trong MỘT câu lệnh; `onlyIfUnlocked` thì dòng đang khoá giữ nguyên và không trả gì. */
  function bump(email: string, onlyIfUnlocked: boolean) {
    const stale = sql`${loginThrottle.updatedAt} < now() - make_interval(hours => ${RESET_AFTER_HOURS})`;
    const next = sql`(case when ${stale} then 1 else ${loginThrottle.failures} + 1 end)`;
    return db
      .insert(loginThrottle)
      .values({ keyHash: keyOf(email), failures: 1 })
      .onConflictDoUpdate({
        target: loginThrottle.keyHash,
        set: {
          failures: next,
          lockedUntil: sql`case when ${next} > ${FREE_FAILURES}
              then now() + make_interval(secs => least(2 ^ least(${next} - ${FREE_FAILURES} - 1, 20), ${MAX_LOCK_SECONDS}))
              else null end`,
          updatedAt: sql`now()`,
        },
        ...(onlyIfUnlocked && {
          setWhere: sql`not coalesce(${lockedNow}, false)`,
        }),
      })
      .returning({ keyHash: loginThrottle.keyHash });
  }

  return {
    async isLocked(email: string): Promise<boolean> {
      const [row] = await db
        .select({ locked: sql<boolean>`${lockedNow}` })
        .from(loginThrottle)
        .where(eq(loginThrottle.keyHash, keyOf(email)));
      return row?.locked === true;
    },

    /**
     * Giữ chỗ một lần thử TRƯỚC khi kiểm mật khẩu: nếu chưa khoá thì tính ngay là một lần sai (đăng nhập đúng sẽ xoá bộ
     * đếm qua `recordSuccess`) và trả `true`; đang khoá thì không đổi gì và trả `false`. Kiểm khoá và tăng đếm nằm trong
     * MỘT câu `insert … on conflict do update … where`, nên N request song song (nhiều IP) chỉ có đúng số lần còn lại
     * trước ngưỡng lọt qua — không còn khe "kiểm rồi mới ghi" giữa `isLocked` và `recordFailure`.
     */
    async tryAttempt(email: string): Promise<boolean> {
      const rows = await bump(email, true);
      return rows.length > 0;
    },

    /** Một câu lệnh nguyên tử: nhiều lần sai song song không làm mất lần đếm. Tăng cả khi đang khoá. */
    async recordFailure(email: string): Promise<void> {
      await bump(email, false);
    },

    async recordSuccess(email: string): Promise<void> {
      await db
        .delete(loginThrottle)
        .where(eq(loginThrottle.keyHash, keyOf(email)));
    },
  };
}

/** Kiểu của bộ giới hạn thử mật khẩu; dịch vụ khác (vd xoá tài khoản) chỉ nhận phần nó dùng. */
export type LoginThrottle = ReturnType<typeof createLoginThrottle>;
