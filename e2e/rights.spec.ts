import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { expectNoA11yViolations } from "./helpers/a11y";

test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");

const PASSWORD = "mat-khau-du-dai-123";

async function signUp(page: Page, email: string) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill("Quyền dữ liệu");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
}

test("rights-access: tải dữ liệu của chính mình, không lộ mật khẩu hay mã phiên", async ({
  page,
}) => {
  const email = `rights-${randomUUID()}@example.com`;
  await signUp(page, email);
  await page.getByRole("link", { name: "Tài khoản" }).click();
  await expect(page).toHaveURL(/\/app\/account$/);
  await expectNoA11yViolations(page, "/app/account");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải dữ liệu của tôi" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("du-lieu-cua-toi.json");
  const path = await file.path();
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(path, "utf-8");
  const data = JSON.parse(text) as {
    profile: { email: string };
    memberships: { workspaceName: string; role: string }[];
  };
  expect(data.profile.email).toBe(email);
  expect(data).toMatchObject({
    agentBindings: [],
    agentTasks: [],
    agentHistoryTruncated: false,
  });
  expect(data.memberships).toEqual([
    expect.objectContaining({ workspaceName: "Quyền dữ liệu", role: "owner" }),
  ]);
  expect(text).not.toMatch(/argon2|"token"|"password"/i);

  // Chưa đăng nhập thì không tải được.
  const anon = await page.context().browser()!.newContext();
  const res = await anon.request.post(
    new URL("/app/account/export", page.url()).toString(),
  );
  expect(res.status()).toBe(401);
  await anon.close();
});

test("rights-withdraw-consent: cấp rồi rút đồng ý AI đám mây ở cùng một chỗ, cùng một nút", async ({
  page,
}) => {
  await signUp(page, `rights-${randomUUID()}@example.com`);
  const state = page.locator("[data-consent-state]");
  await expect(page.locator("[data-consent-text]")).toContainText("AI đám mây");
  await expect(state).toContainText("chưa đồng ý");

  await page.getByRole("button", { name: "Đồng ý và bật AI đám mây" }).click();
  await expect(state).toContainText("đã đồng ý");
  await expect(
    page.getByRole("list", { name: "Lịch sử đồng ý" }),
  ).toContainText("Đồng ý lúc");

  await page.getByRole("button", { name: "Rút đồng ý" }).click();
  await expect(state).toContainText("chưa đồng ý");
  const history = page.getByRole("list", { name: "Lịch sử đồng ý" });
  await expect(history).toContainText("Rút đồng ý lúc");
  await expect(history).toContainText("Đồng ý lúc");
});

test("rights-delete: sai mật khẩu bị từ chối; đúng thì xoá tài khoản và không đăng nhập lại được", async ({
  page,
}) => {
  const email = `rights-${randomUUID()}@example.com`;
  await signUp(page, email);
  await page.getByRole("link", { name: "Tài khoản" }).click();

  // Chưa tích ô xác nhận: schema dùng chung chặn ngay ở client, báo đúng ô, không gửi đi (FE-FORM-001).
  const region = page.getByRole("region", { name: "Xoá tài khoản" });
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") posts += 1;
  });
  await page
    .getByLabel("Nhập lại mật khẩu để xác nhận")
    .fill("sai-mat-khau-12345");
  await page.getByRole("button", { name: "Xoá tài khoản" }).click();
  await expect(
    page.getByLabel(/Tôi hiểu việc xoá/),
  ).toHaveAccessibleDescription("Hãy tích ô xác nhận để xoá tài khoản.");
  await expect(region.getByRole("alert")).toContainText("Hãy tích ô xác nhận");
  await expect(page).toHaveURL(/\/app\/account$/);
  expect(posts, "lỗi ở client thì không có request gửi đi").toBe(0);

  await page.getByLabel(/Tôi hiểu việc xoá/).check();
  await page.getByRole("button", { name: "Xoá tài khoản" }).click();
  await expect(region.getByRole("alert")).toContainText("Mật khẩu không đúng");
  await expect(page).toHaveURL(/\/app\/account$/);

  // Sau lỗi server mật khẩu bị xoá (không giữ bí mật), ô xác nhận được giữ: nhập lại mật khẩu là đủ.
  await expect(page.getByLabel(/Tôi hiểu việc xoá/)).toBeChecked();
  await expect(page.getByLabel("Nhập lại mật khẩu để xác nhận")).toHaveValue(
    "",
  );
  await page.getByLabel("Nhập lại mật khẩu để xác nhận").fill(PASSWORD);
  await page.getByRole("button", { name: "Xoá tài khoản" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("#auth-error")).toContainText(
    "Email hoặc mật khẩu không đúng",
  );
});

test("AUD-CODE-032: POST trực tiếp ở Tổng quan trả hết HTML ngay cả khi dữ liệu sai", async ({
  page,
}) => {
  await signUp(page, `rights-${randomUUID()}@example.com`);
  // Chỉ chặn các gói JS. Mã nội tuyến của React vẫn hiển thị HTML được truyền dần.
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();

  async function submit(name: string) {
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST"),
      page.getByRole("button", { name, exact: true }).click(),
    ]);
    expect(response.status()).toBe(200);
    await page.waitForLoadState("load", { timeout: 8000 });
    expect(await response.text()).toContain("</html>");
  }

  const days = page.getByLabel(/Số ngày lưu tin/);
  await days.fill("71");
  await submit("Lưu thời hạn");
  await expect(page.locator("#retention-status")).toHaveText("Đã lưu.");
  await expect(days).toHaveValue("71");

  // Đưa giá trị sai tới bước kiểm tra của máy chủ.
  await days.evaluate((input) => input.removeAttribute("min"));
  await days.fill("0");
  await submit("Lưu thời hạn");
  await expect(days).toHaveAccessibleDescription(/số nguyên 1-36500/);

  await submit("Đồng ý và bật AI đám mây");
  await expect(page.locator("[data-consent-state]")).toContainText("đã đồng ý");
  await submit("Rút đồng ý");
  await expect(page.locator("[data-consent-state]")).toContainText(
    "chưa đồng ý",
  );
  await page.reload();
  await expect(days).toHaveValue("71");
});
