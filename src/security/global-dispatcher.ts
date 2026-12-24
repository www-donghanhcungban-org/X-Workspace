/**
 * Nạp gói `undici` làm nó thay bộ điều phối của `fetch` toàn cục, nên máy chủ chạy với `NODE_USE_ENV_PROXY` sẽ mất proxy cho AI,
 * GitHub… mà không báo gì. Tệp này phải được import TRƯỚC `undici` để giữ lại bộ cũ, rồi gọi `restoreGlobalDispatcher()`.
 */
const KEY = Symbol.for("undici.globalDispatcher.1");
const slot = globalThis as unknown as Record<symbol, unknown>;
const before = slot[KEY];

export function restoreGlobalDispatcher(): void {
  if (before !== undefined) slot[KEY] = before;
}
