/** RFC 9110 §10.2.3: không biến đầu vào không hiểu được thành lần thử sớm hơn. */
export type RetryAfterDecision =
  { kind: "wait"; seconds: number } | { kind: "manual" };

const MAX_SECONDS = 24 * 60 * 60;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const LONG_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Trả thời gian HTTP hợp lệ, gồm hai định dạng lỗi thời mà RFC yêu cầu chấp nhận. */
function httpDate(value: string, now: Date): number | null {
  const imf =
    /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/.exec(
      value,
    );
  const old =
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (\d{2})-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/.exec(
      value,
    );
  const asc =
    /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) ( [1-9]|[12]\d|3[01]) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/.exec(
      value,
    );
  if (!imf && !old && !asc) return null;
  const day = Number(asc ? asc[3] : (imf ?? old)![2]);
  const month = MONTHS.indexOf(
    (asc ? asc[2] : (imf ?? old)![3]) as (typeof MONTHS)[number],
  );
  let year = Number(asc ? asc[7] : (imf ?? old)![4]);
  if (old) {
    year += Math.floor((now.getUTCFullYear() + 50) / 100) * 100;
  }
  const hour = Number(asc ? asc[4] : (imf ?? old)![5]);
  const minute = Number(asc ? asc[5] : (imf ?? old)![6]);
  const second = Number(asc ? asc[6] : (imf ?? old)![7]);
  // RFC 9110 §5.6.7 cho phép 23:59:60. Date không biểu diễn được giây
  // nhuận nên kiểm ngày và thứ tại giây 59 trước khi cộng thêm một giây.
  const leap = second === 60;
  if (leap && (hour !== 23 || minute !== 59)) return null;
  const offset = leap ? 1000 : 0;
  const baseSecond = leap ? 59 : second;
  if (old) {
    const boundary = new Date(now.getTime());
    boundary.setUTCFullYear(now.getUTCFullYear() + 50);
    const candidate = new Date(0);
    candidate.setUTCHours(hour, minute, baseSecond, 0);
    candidate.setUTCFullYear(year, month, day);
    if (candidate.getTime() + offset > boundary.getTime()) year -= 100;
  }

  if (year < 1601 || month < 0 || hour > 23 || minute > 59 || second > 60)
    return null;
  const date = new Date(0);
  date.setUTCHours(hour, minute, baseSecond, 0);
  date.setUTCFullYear(year, month, day);
  const weekday = old
    ? LONG_DAYS.indexOf(old[1] as (typeof LONG_DAYS)[number])
    : DAYS.indexOf((imf ?? asc)![1] as (typeof DAYS)[number]);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day ||
    date.getUTCDay() !== weekday
  )
    return null;
  const at = date.getTime() + offset;
  if (leap && new Date(at).getUTCDate() !== 1) return null;
  return at;
}

/** now phải do DB cấp dưới khóa; cần lưu trạng thái manual bền vững trước khi ngừng job. */
export function parseRetryAfter(
  header: string | null,
  now: Date,
): RetryAfterDecision {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()))
    return { kind: "manual" };
  if (header === null) return { kind: "wait", seconds: 60 };
  if (typeof header !== "string" || header.length > 128)
    return { kind: "manual" };
  const value = header.replace(/^[ \t]+|[ \t]+$/g, "");
  if (/^\d+$/.test(value)) {
    const n = BigInt(value);
    if (n > BigInt(MAX_SECONDS)) return { kind: "manual" };
    return { kind: "wait", seconds: Math.max(1, Number(n)) };
  }
  const at = httpDate(value, now);
  if (at === null) return { kind: "manual" };
  const seconds = Math.max(1, Math.ceil((at - now.getTime()) / 1000));
  return seconds > MAX_SECONDS ? { kind: "manual" } : { kind: "wait", seconds };
}
