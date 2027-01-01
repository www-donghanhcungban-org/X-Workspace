import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

import { waitHydrated } from "./helpers/hydration";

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

for (const percent of [50, 90]) {
  test(`AUD-CODE-107: còn ${percent}% phản hồi, gửi lại quyết định không trùng`, async ({
    page,
  }) => {
    await setup(page);
    const workspaceId = page.url().split("/").at(-1)!;
    await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
    await page.getByLabel("Tiêu đề").fill("Họp");
    await page.getByLabel("Nội dung").fill("Biên bản thử");
    await page.getByRole("button", { name: "Nhập tài liệu" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Đã nhập tài liệu" }),
    ).toBeVisible();

    const projectId = randomUUID();
    const client = new pg.Client({
      connectionString: process.env.E2E_DATABASE_URL,
    });
    await client.connect();
    try {
      await client.query(
        "insert into projects (id,workspace_id,name,name_key) values ($1,$2,'Shop','shop')",
        [projectId, workspaceId],
      );
      await client.query(
        `insert into project_links(workspace_id,project_id,target_type,evidence_item_id,created_by)
        select e.workspace_id,$1,'evidence',e.id,m.user_id from evidence_items e join members m using(workspace_id) where e.workspace_id=$2`,
        [projectId, workspaceId],
      );
      await page.goto(`/app/${workspaceId}/projects/${projectId}`);
      const field = page.getByLabel("Nội dung quyết định");
      await waitHydrated(field);
      const text = "Chốt giá hôm nay";
      await field.fill(text);
      let writes = 0;
      let reads = 0;
      await page.route("**/projects/**", async (route) => {
        // AUD-CODE-112: sau xác nhận, đọc lại RSC lỗi có thể làm mất bản đang gõ.
        if (writes && route.request().method() === "GET") {
          reads++;
          return route.abort();
        }
        if (route.request().method() !== "POST") return route.fallback();
        if (++writes > 1) return route.continue();
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        const body = await response.body();
        await route.fulfill({
          response,
          body: body.subarray(0, Math.floor((body.length * percent) / 100)),
        });
      });
      const save = page.getByRole("button", { name: "Ghi quyết định" });
      await save.click();
      await expect(page.getByText(/Gửi lại nguyên nội dung/)).toBeVisible();
      await expect(field).toHaveValue(text);
      expect(writes).toBe(1);
      const saved = async () =>
        (
          await client.query(
            "select id, text from decisions where project_id=$1",
            [projectId],
          )
        ).rows;
      const beforeRetry = await saved();
      expect(beforeRetry).toEqual([{ id: expect.any(String), text }]);
      await save.click();
      const records = page
        .getByRole("list", { name: "Danh sách quyết định" })
        .getByRole("listitem");
      await expect(records).toHaveCount(1);
      await expect(records).toContainText(text);
      await field.fill("Quyết định kế tiếp chưa gửi");
      const replace = page.getByLabel(/Thay quyết định/);
      await expect(replace).toContainText(text);
      await expect(field).toHaveValue("Quyết định kế tiếp chưa gửi");
      expect(reads).toBe(0);
      await page.unroute("**/projects/**");
      await page.reload();
      await expect(records).toHaveCount(1);
      expect(writes).toBe(2);
      expect(await saved()).toEqual(beforeRetry);
    } finally {
      await client.end();
    }
  });
}

test("FE-FORM-007 tạo dự án chỉ ghi một lần khi nhấp đúp và mất nửa phản hồi", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  await expect(page).toHaveURL(/\/documents$/);
  const field = page.getByLabel("Tên dự án");
  const save = page.locator("form", { has: field }).getByRole("button");
  await expect(save).toBeEnabled();
  const name = "Dự án " + randomUUID();
  await field.fill(name);
  let writes = 0;
  const release = Promise.withResolvers<void>();
  await page.route("**/documents**", async (route) => {
    if (route.request().method() !== "POST" || ++writes !== 1)
      return route.continue();
    const response = await route.fetch();
    const body = await response.body();
    await release.promise;
    await route.fulfill({
      response,
      body: body.subarray(0, Math.floor(body.length / 2)),
    });
  });
  try {
    await save.dblclick();
    await expect(save).toBeDisabled();
    await expect(save).toHaveText("Đang tạo…");
    await expect(field).toHaveAttribute("readonly", "");
  } finally {
    release.resolve();
  }
  await expect(page.getByText(/Gửi lại nguyên nội dung/)).toBeVisible();
  await expect(field).toHaveValue(name);
  expect(writes).toBe(1);
  const client = new pg.Client({
    connectionString: process.env.E2E_DATABASE_URL,
  });
  await client.connect();
  try {
    const saved = async () =>
      (await client.query("select id from projects where name=$1", [name]))
        .rows;
    const before = await saved();
    expect(before).toEqual([{ id: expect.any(String) }]);
    await save.click();
    const link = page.getByRole("link", { name, exact: true });
    await expect(link).toHaveCount(1);
    await expect(field).toHaveValue("");
    await page.reload();
    await expect(link).toHaveCount(1);
    expect(writes).toBe(2);
    expect(await saved()).toEqual(before);
  } finally {
    await client.end();
  }
});

test("AUD-CODE-114 và AUD-CODE-116 giữ danh sách và thứ tự khi Quay lại và tải lại", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Tài liệu", exact: true }).click();
  const list = page.getByRole("list", { name: "Danh sách dự án" });
  for (const name of ["Đ", "Du"]) {
    await page.getByLabel("Tên dự án").fill(name);
    await page.getByRole("button", { name: "Tạo dự án" }).click();
    await expect(list.getByRole("link", { name, exact: true })).toBeVisible();
  }
  const links = list.getByRole("link");
  const names = await links.allTextContents();
  expect(names).toHaveLength(2);
  await links.first().click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await page.goBack();
  await expect(links).toHaveText(names);
  await page.reload();
  await expect(links).toHaveText(names);
});
