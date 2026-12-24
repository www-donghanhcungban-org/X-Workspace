export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Chrome không cho cửa sổ hẹp hơn chừng này (đo trên Chrome 159, 2026-12-24). */
export const MIN_WINDOW_WIDTH = 500;
/** Thấp hơn chừng này thì thanh công cụ chiếm gần hết cửa sổ. */
const COMFORT_HEIGHT = 480;

/** Càng nhỏ càng tốt: tránh chồng lên nhau, tránh quá thấp, tránh quá dẹt, tránh ô trống. */
function cost(screen: Rect, count: number, cols: number): number {
  const rows = Math.ceil(count / cols);
  const w = screen.width / cols;
  const h = screen.height / rows;
  return (
    3 * Math.max(0, MIN_WINDOW_WIDTH / w - 1) +
    2 * Math.max(0, COMFORT_HEIGHT / h - 1) +
    0.5 * Math.abs(Math.log(w / h / 1.1)) +
    0.15 * (cols * rows - count)
  );
}

/**
 * Chia vùng màn hình cho `count` cửa sổ, lấp kín không để trống: hàng cuối ít cửa sổ hơn thì mỗi cửa sổ rộng hơn.
 * Ô hẹp hơn mức tối thiểu của Chrome thì các cửa sổ gối mép đều nhau, không cửa sổ nào tràn khỏi màn hình.
 */
export function tile(screen: Rect, count: number): Rect[] {
  let cols = 1;
  for (let c = 2; c <= count; c++)
    if (cost(screen, count, c) < cost(screen, count, cols)) cols = c;
  const rows = Math.ceil(count / cols);
  const edge = (origin: number, size: number, i: number, n: number) =>
    origin + Math.round((size * i) / n);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, count - row * cols);
    const col = i % cols;
    const top = edge(screen.top, screen.height, row, rows);
    const height = edge(screen.top, screen.height, row + 1, rows) - top;
    const left = edge(screen.left, screen.width, col, inRow);
    const width = edge(screen.left, screen.width, col + 1, inRow) - left;
    if (width >= MIN_WINDOW_WIDTH) return { left, top, width, height };
    const slack = Math.max(0, screen.width - MIN_WINDOW_WIDTH);
    return {
      left:
        screen.left + (inRow > 1 ? Math.round((slack * col) / (inRow - 1)) : 0),
      top,
      width: MIN_WINDOW_WIDTH,
      height,
    };
  });
}
