// Điểm vào của bản prototype: server prototype phục vụ tệp này ở /notes.js thay cho app.js.
// Giả lập đặt ở tầng fetch nên app.js chạy nguyên văn, không có nhánh riêng cho prototype; khi có backend thì chỉ cần
// chạy server thật. Mọi thứ dưới đây nằm ngoài src/ nên không vào bản dựng (scripts/build.ts).
import { createMockApi, DEMO_ACCESS, DEMO_EMAIL } from "/prototype/mock-api.js";

const api = createMockApi(window.localStorage, {
  scenario: new URL(location.href).searchParams.get("scenario"),
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith("/v1/")) {
    throw new TypeError("Prototype chỉ giả lập /v1 trên chính origin này và không gọi mạng.");
  }
  if (api.delayMs) await wait(api.delayMs);
  const result = api.handle({
    method: (init.method ?? "GET").toUpperCase(),
    path: url.pathname,
    key: new Headers(init.headers).get("idempotency-key") ?? undefined,
    authorization: new Headers(init.headers).get("authorization") ?? "",
    body: typeof init.body === "string" ? init.body : null,
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};

function showBanner() {
  const styles = document.createElement("link");
  styles.rel = "stylesheet";
  styles.href = "/prototype/prototype.css";
  document.head.append(styles);

  const bar = document.createElement("aside");
  bar.className = "prototype-bar";
  bar.setAttribute("aria-label", "Chế độ prototype");
  const note = document.createElement("p");
  const lead = document.createElement("strong");
  lead.textContent = "Chế độ prototype.";
  note.append(
    lead,
    " Dữ liệu mẫu chỉ lưu trong trình duyệt này; chưa có backend, tài khoản thật hay dịch vụ bên ngoài." +
      " Đừng nhập thông tin thật.",
  );
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "quiet";
  reset.textContent = "Đặt lại demo";
  reset.addEventListener("click", () => {
    api.reset();
    location.reload();
  });
  bar.append(note, reset);
  document.body.prepend(bar);
}

// Tài khoản demo điền sẵn; ô mật khẩu chỉ đọc để không ai gõ mật khẩu thật vào bản xem thử.
function fillDemoAccount() {
  const email = document.getElementById("email");
  const access = document.getElementById("password");
  email.value = DEMO_EMAIL;
  access.value = DEMO_ACCESS;
  access.readOnly = true;
}

showBanner();
await import("/app.js");
fillDemoAccount();
document.getElementById("login-form").addEventListener("reset", () => setTimeout(fillDemoAccount));
