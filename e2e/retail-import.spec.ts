import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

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
