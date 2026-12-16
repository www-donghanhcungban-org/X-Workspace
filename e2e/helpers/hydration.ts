import type { Locator } from "@playwright/test";

/**
 * Chờ React đã hydrate phần tử này (React gắn `__reactProps$…` lên nút DOM khi hydrate xong).
 *
 * Cần khi điền một `<textarea>` có sẵn chữ do server dựng ở trang vừa tải đầy đủ (`goto`): `fill()` là "chọn hết rồi
 * chèn chữ"; nếu hydrate thay nút chữ con của textarea GIỮA hai bước đó thì vùng chọn mất, chữ mới bị chèn vào ĐẦU
 * chữ cũ ("Bản của tab haiBản đầu") — lỗi chập chờn ~1–2% ở test hai tab của form nháp (#168). Điều hướng bằng
 * liên kết trong ứng dụng không hydrate lại nên không cần.
 */
export async function waitHydrated(locator: Locator): Promise<void> {
  await locator.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () =>
          Object.keys(el).some((k) => k.startsWith("__reactProps$"));
        if (ready()) return resolve();
        const timer = setInterval(() => {
          if (ready()) {
            clearInterval(timer);
            resolve();
          }
        }, 20);
      }),
  );
}
