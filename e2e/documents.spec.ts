import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");

const PASSWORD = "mat-khau-du-dai-123";

async function setup(page: Page) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill("Shop tài liệu");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
}

test("nhập tài liệu → nhập lại không trùng → tìm thấy; tạo dự án", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  await expect(page).toHaveURL(/\/documents$/);

  await page.getByLabel("Tiêu đề").fill("Chính sách đổi trả");
  await page
    .getByLabel("Nội dung")
    .fill("Khách được đổi trả trong vòng bảy ngày kể từ khi nhận hàng.");
  await page.getByRole("button", { name: "Nhập tài liệu" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã nhập tài liệu" }),
  ).toBeVisible();

  // nhập lại đúng nội dung: báo đã có, không thêm. React 19 xoá trường form sau mỗi lần gửi nên phải điền lại.
  await page.getByLabel("Tiêu đề").fill("Chính sách đổi trả");
  await page
    .getByLabel("Nội dung")
    .fill("Khách được đổi trả trong vòng bảy ngày kể từ khi nhận hàng.");
  await page.getByRole("button", { name: "Nhập tài liệu" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "đã có" }),
  ).toBeVisible();

  // tìm thấy, không phân biệt dấu
  await page.getByRole("link", { name: "Tìm kiếm", exact: true }).click();
  await page.getByLabel("Từ khoá").fill("doi tra");
  await page.getByRole("button", { name: "Tìm", exact: true }).click();
  const list = page.getByRole("list", { name: "Kết quả tìm kiếm" });
  await expect(list).toContainText("Chính sách đổi trả");

  // dự án
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  await page.getByLabel("Tên dự án").fill("Cửa hàng Hoa");
  await page.getByRole("button", { name: "Tạo dự án" }).click();
  await expect(
    page.getByRole("list", { name: "Danh sách dự án" }),
  ).toContainText("Cửa hàng Hoa");

  await page.getByLabel("Bí danh cho Cửa hàng Hoa").fill("Hoa Sài Gòn");
  await page.getByRole("button", { name: "Thêm bí danh" }).click();
  const aliases = page.getByRole("list", { name: "Bí danh của Cửa hàng Hoa" });
  await expect(aliases).toContainText("Hoa Sài Gòn");
  await page.getByLabel("Bí danh cho Cửa hàng Hoa").fill("hoa sài gòn");
  await page.getByRole("button", { name: "Thêm bí danh" }).click();
  // trùng bí danh: lỗi gắn đúng ô bí danh và giá trị đã gõ không bị xoá
  const aliasField = page.getByLabel("Bí danh cho Cửa hàng Hoa");
  await expect(
    page.getByRole("alert").filter({ hasText: "Bí danh đã trùng" }),
  ).toBeVisible();
  await expect(aliasField).toHaveAttribute("aria-invalid", "true");
  await expect(aliasField).toHaveValue("hoa sài gòn");
  await page.getByRole("button", { name: "Xoá bí danh Hoa Sài Gòn" }).click();
  await expect(aliases).toHaveCount(0);
});

test("FE-FORM-001: tiêu đề chỉ khoảng trắng bị chặn ngay theo ô; trùng tên dự án báo đúng ô và giữ giá trị", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();

  const title = page.getByLabel("Tiêu đề");
  await title.fill("   ");
  await page.getByLabel("Nội dung").fill("Nội dung thử");
  await page.getByRole("button", { name: "Nhập tài liệu" }).click();
  await expect(page.getByText("Tiêu đề phải dài 1-200 ký tự")).toBeVisible();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Nội dung")).toHaveValue("Nội dung thử");

  const name = page.getByLabel("Tên dự án");
  for (const expected of ["ok", "dup"]) {
    await name.fill("Dự án trùng");
    await page.getByRole("button", { name: "Tạo dự án" }).click();
    if (expected === "dup") {
      await expect(
        page.getByText(
          "Tên đã trùng với một dự án hoặc bí danh khác trong workspace.",
        ),
      ).toBeVisible();
      await expect(name).toHaveAttribute("aria-invalid", "true");
      await expect(name).toHaveValue("Dự án trùng");
    } else {
      await expect(
        page.getByRole("list", { name: "Danh sách dự án" }),
      ).toContainText("Dự án trùng");
    }
  }
});

test("FE-FORM-001: bí danh ở trang dự án — chặn khoảng trắng theo ô; trùng báo đúng ô và giữ giá trị", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  await page.getByLabel("Tên dự án").fill("Cửa hàng Lan");
  await page.getByRole("button", { name: "Tạo dự án" }).click();
  await page.getByRole("link", { name: "Cửa hàng Lan" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);

  const alias = page.getByLabel("Bí danh mới");
  await alias.fill("   ");
  await page.getByRole("button", { name: "Thêm bí danh" }).click();
  await expect(page.getByText("Bí danh phải dài 1-100 ký tự")).toBeVisible();
  await expect(alias).toHaveAttribute("aria-invalid", "true");

  await alias.fill("Lan Hồ Chí Minh");
  await page.getByRole("button", { name: "Thêm bí danh" }).click();
  await expect(
    page.getByRole("list", { name: "Danh sách bí danh" }),
  ).toContainText("Lan Hồ Chí Minh");

  // trùng bí danh: lỗi gắn đúng ô và giá trị đã gõ không bị xoá
  await alias.fill("lan hồ chí minh");
  await page.getByRole("button", { name: "Thêm bí danh" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Bí danh đã trùng" }),
  ).toBeVisible();
  await expect(alias).toHaveAttribute("aria-invalid", "true");
  await expect(alias).toHaveValue("lan hồ chí minh");

  await page
    .getByRole("button", { name: "Bỏ bí danh Lan Hồ Chí Minh" })
    .click();
  await expect(page.getByText("Chưa có bí danh.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Chưa có bí danh.")).toBeVisible();
});

for (const route of ["documents", "modules"]) {
  test(`AUD-CODE-032: ${route} chặn gửi trước khi mã tải xong, sau đó gửi được`, async ({
    page,
  }) => {
    await setup(page);
    const scripts = "**/_next/static/**/*.js";
    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route(scripts, async (request) => {
      await promise;
      await request.continue();
    });
    const documents = route === "documents";
    const button = page.getByRole("button", {
      name: documents ? "Nhập tài liệu" : "Bật",
      exact: true,
    });
    try {
      await page.goto(`${page.url()}/${route}`, { waitUntil: "commit" });
      await expect(button).toBeDisabled();
      if (documents) {
        await page.getByLabel("Tiêu đề").fill("Tài liệu nhập sớm");
        await page.getByLabel("Nội dung").fill("Nội dung gõ khi mạng chậm");
        await page.getByLabel("Tiêu đề").press("Enter");
        await expect(
          page.getByRole("button", { name: "Tạo dự án" }),
        ).toBeDisabled();
      }
    } finally {
      resolve();
      await page.unrouteAll({ behavior: "wait" });
    }
    await expect(button).toBeEnabled();
    await button.click();
    await expect(
      page.getByRole("status").filter({
        hasText: documents ? "Đã nhập tài liệu" : "Đã bật module",
      }),
    ).toBeVisible();
  });
}

test("AUD-CODE-033: mất mạng khi nhập tài liệu vẫn giữ chữ, có thể gửi lại", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  const title = page.getByLabel("Tiêu đề");
  const content = page.getByLabel("Nội dung");
  const submit = page.getByRole("button", { name: "Nhập tài liệu" });

  await title.fill("Chính sách");
  await content.fill("Đổi trả\ntrong bảy ngày");
  await page.route("**/documents", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await submit.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Mất kết nối" }),
  ).toBeVisible();
  await expect(title).toHaveValue("Chính sách");
  await expect(content).toHaveValue("Đổi trả\ntrong bảy ngày");

  await page.unroute("**/documents");
  await submit.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã nhập tài liệu" }),
  ).toBeVisible();
  await expect(content).toHaveValue("");
});
