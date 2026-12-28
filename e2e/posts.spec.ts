import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");

const PASSWORD = "mat-khau-du-dai-123";
const unique = () => `e2e-${randomUUID()}`;

async function setup(page: Page) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(`${unique()}@example.com`);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill("Shop đăng bài");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
  await page.getByRole("link", { name: "Đăng bài" }).click();
  await expect(page).toHaveURL(/\/posts$/);
}

async function addAccount(page: Page) {
  await page.getByRole("link", { name: "Kết nối", exact: true }).click();
  await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill("Demo");
  await page.getByLabel(/Khoá API/).fill("k");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", { name: "Kết nối Demo" });
  await item.getByText("Thêm tài khoản vào kết nối này").click();
  await item.getByLabel("Mã tài khoản (id bên nhà cung cấp)").fill("page-1");
  await item.getByLabel("Tên hiển thị").fill("Trang Một");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(item.getByText("Trang Một", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Đăng bài" }).click();
  await expect(page).toHaveURL(/\/posts$/);
}

test("chưa có tài khoản: hướng dẫn thêm, không có form", async ({ page }) => {
  await setup(page);
  await expect(page.getByText("Cần ít nhất một tài khoản")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Đăng / hẹn giờ" }),
  ).toHaveCount(0);
});

test("xếp lịch đăng ngay và hẹn giờ tương lai; giờ quá khứ bị từ chối rõ ràng [F-004/AC-01] [F-004/AC-02]", async ({
  page,
}) => {
  await setup(page);
  await addAccount(page);
  const list = page.getByRole("list", { name: "Danh sách bài đăng" });
  const form = page.locator("form", {
    has: page.getByRole("button", { name: "Đăng / hẹn giờ" }),
  });

  await form.getByLabel("Nội dung").fill("Bài đăng ngay lúc này");
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  await expect(list.getByText("Bài đăng ngay lúc này")).toBeVisible();
  await expect(list.getByText("Đã xếp lịch").first()).toBeVisible();
  // form được làm sạch sau khi thành công
  await expect(form.getByLabel("Nội dung")).toHaveValue("");

  // hẹn giờ tương lai (giờ địa phương của trình duyệt → lưu UTC)
  const localTime = (offset: number) =>
    page.evaluate((ms) => {
      const date = new Date(Date.now() + ms);
      const pad = (n: number) => String(n).padStart(2, "0");
      const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
      return { local, timestamp: new Date(local).getTime() };
    }, offset);
  const future = await localTime(3 * 24 * 3600 * 1000);
  await form.getByLabel("Nội dung").fill("Bài hẹn giờ ba ngày sau");
  await form.getByLabel(/Hẹn giờ/).fill(future.local);
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  const item = list
    .getByRole("listitem")
    .filter({ hasText: "Bài hẹn giờ ba ngày sau" });
  await expect(item).toBeVisible();
  const iso = await item.locator("time").getAttribute("datetime");
  expect(Math.abs(new Date(iso!).getTime() - future.timestamp)).toBeLessThan(
    60_000,
  );

  // giờ quá khứ
  const past = await localTime(-3600 * 1000);
  await form.getByLabel("Nội dung").fill("Bài giờ quá khứ");
  await form.getByLabel(/Hẹn giờ/).fill(past.local);
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  await expect(form.locator("p[role=alert]")).toContainText(
    "Giờ hẹn phải ở tương lai",
  );
  await expect(list.getByText("Bài giờ quá khứ")).toHaveCount(0);
});

test("bấm gửi hai lần liên tiếp: nút vô hiệu, chỉ một bài được tạo [UX-STATE-006] [FE-FORM-007]", async ({
  page,
}) => {
  await setup(page);
  await addAccount(page);
  const list = page.getByRole("list", { name: "Danh sách bài đăng" });
  // Định vị theo ô nội dung, không theo nút: chữ trên nút đổi thành "Đang lưu…" khi đang gửi.
  const form = page.locator("form", { has: page.getByLabel("Nội dung") });
  const submit = form.getByRole("button", { name: /Đăng \/ hẹn giờ|Đang lưu/ });

  // Làm chậm máy chủ để cửa sổ "đang gửi" đủ dài mà bấm lần hai; đếm các yêu cầu server action.
  let actionRequests = 0;
  await page.route(/\/posts$/, async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.headers()["next-action"]) {
      actionRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await route.continue();
  });

  await form.getByLabel("Nội dung").fill("Bài chỉ được đăng một lần");
  // Hai lần bấm liên tiếp (chuột kép) trước khi lần gửi đầu kịp xong.
  await submit.dblclick();
  // Trong lúc chờ: nút vô hiệu và nêu trạng thái đang gửi.
  await expect(form.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();

  await expect(
    list.getByText("Bài chỉ được đăng một lần", { exact: true }),
  ).toHaveCount(1);
  await expect(
    form.getByRole("button", { name: "Đăng / hẹn giờ" }),
  ).toBeEnabled();
  // Chờ thêm để bắt yêu cầu muộn nếu có, rồi khẳng định: một yêu cầu, một bài.
  await page.waitForTimeout(2000);
  expect(actionRequests).toBe(1);
  await expect(
    list.getByText("Bài chỉ được đăng một lần", { exact: true }),
  ).toHaveCount(1);
});

test("nội dung chỉ có khoảng trắng bị từ chối", async ({ page }) => {
  await setup(page);
  await addAccount(page);
  const form = page.locator("form", {
    has: page.getByRole("button", { name: "Đăng / hẹn giờ" }),
  });
  // `required` của trình duyệt chấp nhận khoảng trắng; schema dùng chung phải chặn ở client.
  let actionRequests = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      actionRequests += 1;
  });
  await form.getByLabel("Nội dung").fill("   ");
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  await expect(form.locator("p[role=alert]")).toContainText(
    "Nội dung bài đăng không được rỗng",
  );
  // FE-FORM-002: ô nội dung gắn lỗi (aria-invalid) và aria-describedby trỏ đúng phần tử chứa thông điệp.
  const textField = form.getByLabel("Nội dung");
  await expect(textField).toHaveAttribute("aria-invalid", "true");
  const errorId = await textField.getAttribute("aria-describedby");
  expect(errorId).toBeTruthy();
  await expect(page.locator(`[id="${errorId}"]`)).toContainText(
    "Nội dung bài đăng không được rỗng",
  );
  expect(actionRequests).toBe(0);
});

test("ngày giờ nhập dở không được hiểu thành đăng ngay", async ({ page }) => {
  await setup(page);
  await addAccount(page);
  const form = page.locator("form", { has: page.getByLabel("Nội dung") });
  await form.getByLabel("Nội dung").fill("Không đăng ngay");
  const date = form.locator('input[type="datetime-local"]');
  await date.click({ position: { x: 8, y: 9 } });
  await page.keyboard.press("0");
  await page.keyboard.press("3");
  expect(
    await date.evaluate((el: HTMLInputElement) => el.validity.badInput),
  ).toBe(true);
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  await expect(form.getByText("Nhập đầy đủ ngày và giờ.")).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Danh sách bài đăng" })
      .getByText("Không đăng ngay"),
  ).toHaveCount(0);
});

test("đồng hồ trình duyệt chạy nhanh không chặn lịch còn tương lai trên server", async ({
  page,
}) => {
  await setup(page);
  await addAccount(page);
  const actualNow = Date.now();
  const futureUtc = new Date(actualNow + 5 * 60_000).toISOString().slice(0, 16);
  await page.clock.setFixedTime(new Date(actualNow + 15 * 60_000));
  const form = page.locator("form", { has: page.getByLabel("Nội dung") });
  await form.getByLabel("Nội dung").fill("Lịch theo đồng hồ server");
  await form.getByLabel(/Hẹn giờ/).fill(futureUtc);
  await form.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
  await expect(
    page
      .getByRole("list", { name: "Danh sách bài đăng" })
      .getByText("Lịch theo đồng hồ server"),
  ).toBeVisible();
});

test("người ngoài workspace không xem được trang đăng bài", async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage();
  await setup(a);
  const url = a.url();
  const b = await (await browser.newContext()).newPage();
  await b.goto("/login");
  await b.getByRole("button", { name: "Chưa có tài khoản? Tạo mới" }).click();
  await b.getByLabel("Tên hiển thị").fill("Khác");
  await b.getByLabel("Email").fill(`${unique()}@example.com`);
  await b.getByLabel("Mật khẩu").fill(PASSWORD);
  await b.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(b).toHaveURL(/\/app$/);
  await b.goto(url);
  await expect(
    b.getByRole("heading", { name: "Không tìm thấy trang" }),
  ).toBeVisible();
});

test("T-667: chờ mã trang trước khi cho nhập và gửi bài", async ({ page }) => {
  await setup(page);
  await addAccount(page);
  const scripts = "**/_next/static/**/*.js";
  const gate = Promise.withResolvers<void>();
  await page.route(scripts, async (route) => {
    await gate.promise;
    await route.continue();
  });
  const submit = page.getByRole("button", { name: "Đăng / hẹn giờ" });
  try {
    await page.reload({ waitUntil: "commit" });
    await expect(submit).toBeDisabled();
    await expect(page.getByLabel("Nội dung")).not.toBeEditable();
  } finally {
    gate.resolve();
    await page.unrouteAll({ behavior: "wait" });
  }
  await expect(submit).toBeEnabled();
  await expect(page.getByLabel("Nội dung")).toBeEditable();
});

test("T-667: mất phản hồi sau khi xếp lịch, thử lại chỉ có một bài", async ({
  page,
}) => {
  await setup(page);
  await addAccount(page);
  const text = page.getByLabel("Nội dung");
  const schedule = page.getByLabel(/Hẹn giờ/);
  const content = "Một bài sau hai lần gửi";
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
  await text.fill(content);
  await schedule.fill(date);
  const gate = Promise.withResolvers<void>();
  await page.route("**/posts", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await gate.promise;
    await route.abort();
  });
  try {
    await page.getByRole("button", { name: "Đăng / hẹn giờ" }).click();
    await expect(
      page.getByRole("button", { name: "Đang lưu…" }),
    ).toBeDisabled();
    await expect(text).not.toBeEditable();
    await expect(schedule).not.toBeEditable();
    await expect(page.getByRole("combobox")).toBeDisabled();
  } finally {
    gate.resolve();
  }
  await expect(page.getByText(/chưa rõ bài đã được xếp lịch/)).toBeVisible();
  await page.unroute("**/posts");
  await expect(text).toHaveValue(content);
  await expect(schedule).toHaveValue(date);
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(text).toHaveValue("");
  await page.reload();
  await expect(
    page.getByRole("list", { name: "Danh sách bài đăng" }).getByText(content),
  ).toHaveCount(1);
});
