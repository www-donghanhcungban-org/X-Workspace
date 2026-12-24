/**
 * Nhịp làm việc của agent: mọi khoảng chờ đều ngẫu nhiên nhưng có biên. Hàm thuần, nguồn ngẫu nhiên và đồng hồ được
 * truyền vào nên test tất định. Căn cứ số liệu: docs/research/2026-12-24-companion-windows.md.
 */
export type Rng = () => number;

export interface Range {
  min: number;
  max: number;
}

/** Giờ làm việc trong ngày, tính bằng phút từ 0 giờ theo giờ máy. `start > end` nghĩa là ca qua nửa đêm. */
export interface WorkingHours {
  start: number;
  end: number;
}

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

/** Đọc thầm trung bình 238 từ/phút, đa số người lớn trong khoảng 175-300 (Brysbaert 2019). */
export const READ_WPM = { mean: 238, min: 175, max: 300 } as const;
/** Nghỉ 5-10 phút sau mỗi khoảng một giờ làm (OSHA, HSE). */
const WORK_STRETCH: Range = { min: 45 * MINUTE, max: 70 * MINUTE };
const BREAK: Range = { min: 5 * MINUTE, max: 10 * MINUTE };
/** Trần đọc một mục: tin rất dài thì lướt, không đứng yên nhiều phút. */
const MAX_READ_MS = 45 * SECOND;

export const uniform = (rng: Rng, { min, max }: Range): number =>
  min + (max - min) * rng();

/** Chuẩn tắc N(0,1) theo Box-Muller; `1 - rng()` tránh log(0). */
function normal(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/**
 * Log-normal cắt trong [min, max]: phần lớn khoảng ngắn, thỉnh thoảng có khoảng dài, giống khoảng cách giữa các việc của
 * người (Stouffer và cộng sự 2006). Trung vị là trung bình nhân của hai biên. Lấy mẫu lại thay vì kẹp để không dồn cục ở biên.
 */
export function humanInterval(rng: Rng, range: Range): number {
  const { min, max } = range;
  if (min >= max) return min;
  const mu = (Math.log(min) + Math.log(max)) / 2;
  const sigma = (Math.log(max) - Math.log(min)) / 4;
  for (let i = 0; i < 20; i++) {
    const v = Math.exp(mu + sigma * normal(rng));
    if (v >= min && v <= max) return v;
  }
  return uniform(rng, range);
}

/** Tính cách riêng của mỗi cửa sổ, để các cửa sổ không chạy đồng loạt cùng nhịp. */
export interface Persona {
  wpm: number;
}

export function createPersona(rng: Rng): Persona {
  const wpm = READ_WPM.mean * Math.exp(0.12 * normal(rng));
  return { wpm: Math.min(READ_WPM.max, Math.max(READ_WPM.min, wpm)) };
}

/** Thời gian đọc theo độ dài. Tiếng Việt đếm theo âm tiết cách nhau bằng khoảng trắng (giả định, chưa có chuẩn riêng). */
export function readMs(rng: Rng, persona: Persona, text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  const look = uniform(rng, { min: 400, max: 1_200 });
  const reading = (words / persona.wpm) * MINUTE * Math.exp(0.15 * normal(rng));
  return Math.min(MAX_READ_MS, look + reading);
}

export const nextStretchMs = (rng: Rng) => uniform(rng, WORK_STRETCH);
export const breakMs = (rng: Rng) => uniform(rng, BREAK);

/** 0 nếu đang trong giờ làm; nếu không thì số ms tới giờ làm kế tiếp, cộng trễ ngẫu nhiên tới 10 phút. */
export function msUntilWork(
  rng: Rng,
  now: Date,
  hours: WorkingHours | null,
): number {
  if (!hours) return 0;
  const minute = now.getHours() * 60 + now.getMinutes();
  const { start, end } = hours;
  const working =
    start < end
      ? minute >= start && minute < end
      : minute >= start || minute < end;
  if (working) return 0;
  // Dựng bằng thành phần lịch để đúng cả ngày đổi giờ mùa hè.
  const next = new Date(now);
  next.setHours(0, start, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return (
    next.getTime() - now.getTime() + uniform(rng, { min: 0, max: 10 * MINUTE })
  );
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Đường chuột cong từ `from` tới `to`: Bézier bậc ba, nhanh ở giữa và chậm dần khi tới đích; số bước theo quãng đường.
 * Điểm cuối luôn đúng bằng `to`.
 */
export function mousePath(rng: Rng, from: Point, to: Point): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return [to];
  const steps = Math.round(Math.min(60, 8 + 6 * Math.log2(1 + distance / 20)));
  const bend = () => uniform(rng, { min: -0.18, max: 0.18 });
  const control = (t: number, k: number): Point => ({
    x: from.x + dx * t - dy * k,
    y: from.y + dy * t + dx * k,
  });
  const a = control(0.3, bend());
  const b = control(0.7, bend());
  return Array.from({ length: steps }, (_, i) => {
    const u = (i + 1) / steps;
    if (u === 1) return to;
    const t = u * u * (3 - 2 * u);
    const s = 1 - t;
    const mix = (p0: number, p1: number, p2: number, p3: number) =>
      s ** 3 * p0 + 3 * s * s * t * p1 + 3 * s * t * t * p2 + t ** 3 * p3;
    return {
      x: mix(from.x, a.x, b.x, to.x),
      y: mix(from.y, a.y, b.y, to.y),
    };
  });
}
