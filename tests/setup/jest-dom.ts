import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import "@testing-library/jest-dom/vitest";

// vitest không bật `globals: true` (import tường minh) nên @testing-library/react không tự phát hiện
// framework để đăng ký dọn DOM sau mỗi test — đăng ký tay, không thì test component sau còn thấy DOM của
// test trước (nhiều phần tử trùng, `getByRole` báo "tìm thấy nhiều hơn một").
afterEach(() => {
  cleanup();
});

// jsdom chưa cài đặt hành vi modal thật của <dialog> (UX-STATE-008): showModal/close không tồn tại. Giả
// lập tối thiểu đủ cho test — bật/tắt thuộc tính `open` + bắn sự kiện `close`, không mô phỏng focus trap
// hay backdrop (trình duyệt thật lo phần đó).
if (typeof HTMLDialogElement !== "undefined") {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}
