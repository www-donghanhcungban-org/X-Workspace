import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { expectNoA11yViolations } from "./helpers/a11y";
import { waitHydrated } from "./helpers/hydration";

test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");

const PASSWORD = "mat-khau-du-dai-123";

async function setupWithRetail(page: Page) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill("Cửa hàng nhập CSV");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
  const base = new URL(page.url()).pathname;

  // Module bán lẻ tắt mặc định: bật ở trang Module rồi mới có form nhập.
  await page.goto(`${base}/modules`);
  const item = page.getByRole("listitem").filter({
    hasText: "Bán lẻ: cửa hàng và dữ liệu bán hàng",
  });
  await item.getByRole("button", { name: "Bật" }).click();
  await expect(item.getByText("Đang bật")).toBeVisible();
  await page.goto(`${base}/retail/import`);
  await expect(page.getByLabel("Loại dữ liệu")).toBeVisible();
}

test("AUD-CODE-032: nhập CSV trả lỗi và giữ loại khi chưa tải JavaScript", async ({
  page,
}) => {
  await setupWithRetail(page);
  await page.route("**/*.js*", (route) => route.abort());
  await page.reload();
  const kind = page.getByLabel("Loại dữ liệu");
  await kind.selectOption("stock");
  const file = page.getByLabel(/Tệp CSV/);
  await file.setInputFiles({
    name: "sai.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("cot_la,khong_dung\n1,2\n"),
  });
  const posted = page.waitForResponse(
    (response) =>
      response.request().isNavigationRequest() &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Nhập tệp" }).click();
  const result = await posted;
  expect(result.ok()).toBe(true);
  expect(await result.text()).toContain("</html>");
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(kind).toHaveValue("stock");
});

test("FE-FORM-001: nhập CSV chặn tệp rỗng ở client, báo tệp sai ở đúng ô tệp và giữ loại đã chọn", async ({
  page,
}) => {
  await setupWithRetail(page);
  const kind = page.getByLabel("Loại dữ liệu");
  const file = page.getByLabel(/Tệp CSV/);
  const importBtn = page.getByRole("button", { name: "Nhập tệp" });
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") posts += 1;
  });

  // Tệp rỗng: luật dùng chung chặn ngay ở client, báo ở ô tệp, không có request gửi đi.
  await waitHydrated(kind);
  await kind.selectOption("stock");
  await file.setInputFiles({
    name: "rong.csv",
    mimeType: "text/csv",
    buffer: Buffer.alloc(0),
  });
  await importBtn.click();
  await expect(file).toHaveAccessibleDescription(
    "Chọn một tệp CSV có nội dung.",
  );
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(kind).not.toHaveAttribute("aria-invalid", "true");
  expect(posts, "lỗi ở client thì không có request gửi đi").toBe(0);

  // Tệp sai tiêu đề: server từ chối cả tệp; lỗi gắn ô tệp, bảng lỗi theo dòng/cột (nếu có), loại đã chọn được giữ.
  await file.setInputFiles({
    name: "sai.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("cot_la,khong_dung\n1,2\n", "utf8"),
  });
  await importBtn.click();
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(file).toHaveAccessibleDescription(/\S/);
  // Lời nhắn này do SERVER trả (khác thông điệp chặn ở client) và request đã thật sự đi.
  await expect(file).not.toHaveAccessibleDescription(
    "Chọn một tệp CSV có nội dung.",
  );
  await expect.poll(() => posts).toBe(1);
  await expect(kind).not.toHaveAttribute("aria-invalid", "true");
  await expect(kind).toHaveValue("stock");
});

test("RET-01: tạo cửa hàng, xem quyền và nhập tồn kho theo mã vừa tạo", async ({
  page,
}) => {
  await setupWithRetail(page);
  await page.getByRole("link", { name: "Xem hoặc tạo mã cửa hàng" }).click();
  const code = page.getByLabel("Mã cửa hàng", { exact: true });
  await code.fill("HN-01");
  await page.getByLabel("Tên cửa hàng").fill("Hà Nội 1");
  await page.getByRole("button", { name: "Tạo cửa hàng" }).click();
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await code.fill("hn-01");
  await page.getByRole("button", { name: "Tạo cửa hàng" }).click();
  await expect(page.getByText("Đã tạo cửa hàng hn-01.")).toBeVisible();
  await page
    .getByRole("link", { name: "Phân quyền cho Hà Nội 1 (hn-01)" })
    .click();
  await expect(
    page.getByRole("heading", { name: /Phân quyền · Hà Nội 1/ }),
  ).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Nhập CSV bán lẻ" })
    .click();
  await page.getByLabel("Loại dữ liệu").selectOption("stock");
  await page.getByLabel(/Tệp CSV/).setInputFiles({
    name: "ton.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "store_code,date,sku,on_hand\nhn-01,2026-01-01,SKU-1,0\n",
    ),
  });
  await page.getByRole("button", { name: "Nhập tệp" }).click();
  await expect(page.getByText("Đã nhập 1 dòng.")).toBeVisible();
});

for (const percent of [0, 50, 90]) {
  test(`FE-FORM-007: mất phản hồi sau khi nhập tồn kho, gửi lại không thêm lô (nhận ${percent}%)`, async ({
    page,
  }) => {
    await setupWithRetail(page);
    await page.getByRole("link", { name: "Xem hoặc tạo mã cửa hàng" }).click();
    await page.getByLabel("Mã cửa hàng", { exact: true }).fill("hn-02");
    await page.getByLabel("Tên cửa hàng").fill("Hà Nội 2");
    await page.getByRole("button", { name: "Tạo cửa hàng" }).click();
    await expect(page.getByText("Đã tạo cửa hàng hn-02.")).toBeVisible();
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Nhập CSV bán lẻ" })
      .click();
    const kind = page.getByLabel("Loại dữ liệu");
    const file = page.getByLabel(/Tệp CSV/);
    const submit = page.getByRole("button", { name: "Nhập tệp" });
    const csv = {
      name: "ton.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "store_code,date,sku,on_hand\nhn-02,2026-01-01,SKU-2,0\n",
      ),
    };
    await expect(submit).toBeEnabled();
    await kind.selectOption("stock");
    await file.setInputFiles(csv);
    let posts = 0;
    await page.route("**/retail/import", async (route) => {
      if (route.request().method() !== "POST" || ++posts !== 1)
        return route.continue();
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      if (!percent) return route.abort();
      const body = await response.body();
      await route.fulfill({
        response,
        body: body.subarray(0, Math.floor((body.length * percent) / 100)),
      });
    });
    await submit.evaluate((button) => {
      if (!(button instanceof HTMLButtonElement))
        throw new Error("Thiếu nút nhập");
      button.form!.requestSubmit();
      button.form!.requestSubmit();
    });
    await expect(page.getByText(/Chọn lại cùng tệp CSV/)).toBeVisible();
    expect(posts).toBe(1);
    await expect(kind).toHaveValue("stock");
    await expect(file).toHaveValue("");
    await expectNoA11yViolations(page, "Nhập CSV khi mất phản hồi");
    await file.setInputFiles(csv);
    await file.focus();
    await page.keyboard.press("Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Tệp này đã được nhập trước đó/)).toBeVisible();
    expect(posts).toBe(2);
  });
}
test("FE-FORM-007: ô chọn tệp và lỗi CSV vừa màn hình 320px khi tăng cỡ chữ", async ({
  page,
}) => {
  await setupWithRetail(page);
  await page.setViewportSize({ width: 320, height: 800 });
  const submit = page.getByRole("button", { name: "Nhập tệp" });
  await expect(submit).toBeEnabled();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const samples = page.getByRole("group", { name: /^Mẫu CSV / });
  await expect(samples).toHaveCount(2);
  const sales = page.getByRole("group", {
    name: /^Mẫu CSV doanh số theo ngày,/,
  });
  await expect(sales.locator("pre")).toHaveJSProperty(
    "textContent",
    "store_code,date,sku,quantity,revenue\nch01,2026-01-15,SKU-001,3,450000\n",
  );
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const file = page.getByLabel(/Tệp CSV/);
  await file.setInputFiles({
    name: "a".repeat(64) + ".csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "store_code,date,sku,quantity,revenue\nhn-02,2026-01-01,x,1,abc\n",
    ),
  });
  await submit.click();
  await expect(file).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("cell", { name: "revenue" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

for (const percent of [0, 10, 50, 90]) {
  test(`FE-FORM-007: tạo cửa hàng khi mất phản hồi và gửi lại (nhận ${percent}%)`, async ({
    page,
  }) => {
    await setupWithRetail(page);
    await page.goto(page.url().replace(/\/import$/, ""));
    const code = page.getByLabel("Mã cửa hàng", { exact: true });
    const name = page.getByLabel("Tên cửa hàng", { exact: true });
    const submit = page.getByRole("button", { name: "Tạo cửa hàng" });
    await expect(submit).toBeEnabled();
    await code.fill("hn-01");
    await name.fill("Hà Nội");
    let posts = 0;
    await page.route("**/retail", async (route) => {
      if (route.request().method() !== "POST" || ++posts !== 1)
        return route.continue();
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      if (!percent) return route.abort();
      const body = await response.body();
      await route.fulfill({
        response,
        body: body.subarray(0, Math.floor((body.length * percent) / 100)),
      });
    });
    await submit.evaluate((button) => {
      if (!(button instanceof HTMLButtonElement))
        throw new Error("Thiếu nút tạo");
      button.click();
      button.click();
    });
    await expect(page.getByText(/Mất kết nối tới máy chủ/)).toBeVisible();
    expect(posts).toBe(1);
    await expect(code).toHaveValue("hn-01");
    await expect(name).toHaveValue("Hà Nội");
    await expectNoA11yViolations(page, "Tạo cửa hàng khi mất phản hồi");
    await name.focus();
    await page.keyboard.press("Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Đã tạo cửa hàng hn-01/)).toBeVisible();
    expect(posts).toBe(2);
    await page.reload();
    await expect(page.getByText("Hà Nội", { exact: true })).toHaveCount(1);
  });
}
test("FE-FORM-007: khi tăng cỡ chữ, mã dài và biên nhận vẫn vừa màn hình 320px", async ({
  page,
}) => {
  await setupWithRetail(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(page.url().replace(/\/import$/, ""));
  const submit = page.getByRole("button", { name: "Tạo cửa hàng" });
  await expect(submit).toBeEnabled();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const code = "h".repeat(64);
  await page.getByLabel("Mã cửa hàng", { exact: true }).fill(code);
  await page.getByLabel("Tên cửa hàng", { exact: true }).fill("Hà Nội");
  await submit.click();
  await expect(page.getByText(`Đã tạo cửa hàng ${code}`)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
