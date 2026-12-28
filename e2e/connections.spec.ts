import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.E2E_DATABASE_URL, "cần E2E_DATABASE_URL");

const PASSWORD = "mat-khau-du-dai-123";
const unique = () => `e2e-${randomUUID()}`;

async function signUpAndCreateWorkspace(page: Page, name: string) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Chưa có tài khoản? Tạo mới" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người thử");
  await page.getByLabel("Email").fill(`${unique()}@example.com`);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.getByLabel(/Tên workspace/).fill(name);
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
}

test("thêm kết nối demo → thêm tài khoản → khoá không hiện lại → xoá [F-002/AC-02]", async ({
  page,
}) => {
  await signUpAndCreateWorkspace(page, "Shop kết nối");
  await page.getByRole("link", { name: "Kết nối" }).click();
  await expect(page.getByText("Chưa có kết nối nào")).toBeVisible();

  const secret = "sk-khong-duoc-hien-lai-123";
  await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill("Demo chính");
  await page.getByLabel(/Khoá API/).fill(secret);
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", { name: "Kết nối Demo chính" });
  await expect(item).toBeVisible();
  await expect(page.locator("body")).not.toContainText(secret);
  await expect(page.locator(`input[value="${secret}"]`)).toHaveCount(0);

  await item.getByText("Thêm tài khoản vào kết nối này").click();
  await item.getByLabel("Mã tài khoản (id bên nhà cung cấp)").fill("page-1");
  await item.getByLabel("Tên hiển thị").fill("Trang Một");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(item.getByText("Trang Một", { exact: true })).toBeVisible();
  await expect(item.getByText(/facebook · page-1/)).toBeVisible();

  // ConfirmSubmitButton (AUD-XFEAT-005): bấm mở dialog xác nhận, bấm lại nút CÙNG NHÃN bên TRONG dialog mới
  // gửi thật (nhắm đúng dialog đang mở — không dựa vào trình duyệt ẩn nút nền khỏi accessibility tree).
  await item.getByRole("button", { name: "Xoá tài khoản Trang Một" }).click();
  const removeAccountDialog = page.getByRole("dialog", {
    name: "Xác nhận: Xoá tài khoản Trang Một",
  });
  await expect(removeAccountDialog).toBeVisible();
  // UX-STATE-008: dialog nêu đối tượng và hậu quả; Esc đóng mà KHÔNG xoá.
  await expect(removeAccountDialog).toContainText("Trang Một");
  await expect(removeAccountDialog).toContainText(
    "cần thêm lại từ đầu nếu muốn dùng lại",
  );
  await page.keyboard.press("Escape");
  await expect(removeAccountDialog).toBeHidden();
  await expect(item.getByText("Trang Một", { exact: true })).toBeVisible();
  await expect(item.getByText("Chưa có tài khoản nào")).toHaveCount(0);

  await item.getByRole("button", { name: "Xoá tài khoản Trang Một" }).click();
  await expect(removeAccountDialog).toBeVisible();
  await removeAccountDialog
    .getByRole("button", { name: "Xoá tài khoản Trang Một" })
    .click();
  await expect(item.getByText("Chưa có tài khoản nào")).toBeVisible();

  await item.getByRole("button", { name: "Xoá kết nối Demo chính" }).click();
  const confirmDialog = page.getByRole("dialog", {
    name: "Xác nhận: Xoá kết nối Demo chính",
  });
  // Esc ở dialog xoá kết nối cũng không xoá.
  await expect(confirmDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmDialog).toBeHidden();
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Xoá kết nối Demo chính" }).click();
  await expect(confirmDialog).toBeVisible();
  await confirmDialog
    .getByRole("button", { name: "Xoá kết nối Demo chính" })
    .click();
  await expect(page.getByText("Chưa có kết nối nào")).toBeVisible();
});

test("nhãn kết nối trùng báo lỗi rõ, không tạo thêm", async ({ page }) => {
  await signUpAndCreateWorkspace(page, "Shop trùng nhãn");
  await page.getByRole("link", { name: "Kết nối" }).click();
  for (const expected of ["ok", "dup"]) {
    await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill("Cùng nhãn");
    await page.getByLabel(/Khoá API/).fill("k");
    await page.getByRole("button", { name: "Thêm kết nối" }).click();
    if (expected === "dup") {
      const addForm = page.locator("form", {
        has: page.getByRole("button", { name: "Thêm kết nối" }),
      });
      await expect(
        addForm.getByText("Đã có kết nối cùng nguồn và nhãn này"),
      ).toBeVisible();
      // FE-FORM-002: ô nhập gắn lỗi (aria-invalid) và aria-describedby trỏ đúng phần tử chứa thông điệp.
      const labelField = addForm.getByLabel("Nhãn (để phân biệt các kết nối)");
      await expect(labelField).toHaveAttribute("aria-invalid", "true");
      // Lỗi từ server không được xoá những gì người dùng đã gõ (React 19 đặt lại form khi action xong).
      await expect(labelField).toHaveValue("Cùng nhãn");
      // Mật khẩu/khoá không được giữ lại trong DOM: người dùng nhập lại.
      await expect(addForm.getByLabel(/Khoá API/)).toHaveValue("");
      const errorId = await labelField.getAttribute("aria-describedby");
      expect(errorId).toBeTruthy();
      await expect(page.locator(`[id="${errorId}"]`)).toContainText(
        "Đã có kết nối cùng nguồn và nhãn này",
      );
    } else {
      await expect(
        page.getByRole("listitem", { name: "Kết nối Cùng nhãn" }),
      ).toBeVisible();
    }
  }
  await expect(
    page.getByRole("listitem", { name: "Kết nối Cùng nhãn" }),
  ).toHaveCount(1);
});

test("FE-FORM-001: nhãn / tên chỉ có khoảng trắng bị chặn ngay theo từng ô, sửa lại thì lưu được", async ({
  page,
}) => {
  await signUpAndCreateWorkspace(page, "Shop kiểm form");
  await page.getByRole("link", { name: "Kết nối" }).click();

  const label = page.getByLabel("Nhãn (để phân biệt các kết nối)");
  const key = page.getByLabel(/Khoá API/);
  await label.fill("   ");
  await key.fill("khoa");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  await expect(page.getByText("Nhãn không được rỗng")).toBeVisible();
  await expect(label).toHaveAttribute("aria-invalid", "true");
  await expect(key).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("listitem", { name: /^Kết nối / })).toHaveCount(
    0,
  );

  await label.fill("Nhãn hợp lệ");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", { name: "Kết nối Nhãn hợp lệ" });
  await expect(item).toBeVisible();

  await item.getByText("Thêm tài khoản vào kết nối này").click();
  await item.getByLabel("Mã tài khoản (id bên nhà cung cấp)").fill("page-1");
  const name = item.getByLabel("Tên hiển thị");
  await name.fill("   ");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(
    item.getByText("Tên hiển thị phải dài 1-200 ký tự"),
  ).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill("Trang hợp lệ");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(item.getByText("Trang hợp lệ", { exact: true })).toBeVisible();
});

test("lỗi trùng tài khoản: nền tảng đã chọn (không phải lựa chọn đầu) và mã còn nguyên, lần gửi lại đúng nền tảng", async ({
  page,
}) => {
  await signUpAndCreateWorkspace(page, "Shop trùng tài khoản");
  await page.getByRole("link", { name: "Kết nối" }).click();
  await page
    .getByLabel("Nhãn (để phân biệt các kết nối)")
    .fill("Kết nối chọn nền tảng");
  await page.getByLabel(/Khoá API/).fill("khoa");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", {
    name: "Kết nối Kết nối chọn nền tảng",
  });
  await expect(item).toBeVisible();
  await item.getByText("Thêm tài khoản vào kết nối này").click();

  const platform = item.getByRole("combobox", { name: "Nền tảng" });
  const externalId = item.getByLabel("Mã tài khoản (id bên nhà cung cấp)");
  for (const expected of ["ok", "dup"]) {
    await platform.selectOption("instagram");
    await externalId.fill("trung-1");
    await item.getByLabel("Tên hiển thị").fill("Tài khoản IG");
    await item.getByRole("button", { name: "Thêm tài khoản" }).click();
    if (expected === "dup") {
      await expect(
        item.getByText("Tài khoản này đã được thêm vào kết nối"),
      ).toBeVisible();
      await expect(externalId).toHaveAttribute("aria-invalid", "true");
      await expect(platform).toHaveValue("instagram");
      await expect(externalId).toHaveValue("trung-1");
      await expect(item.getByLabel("Tên hiển thị")).toHaveValue("Tài khoản IG");
    } else {
      await expect(item.getByText(/instagram · trung-1/)).toBeVisible();
    }
  }
});

test("người khác không mở được trang kết nối của workspace mình", async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage();
  await signUpAndCreateWorkspace(a, "Riêng A");
  await a.getByRole("link", { name: "Kết nối" }).click();
  const url = a.url();
  const b = await (await browser.newContext()).newPage();
  await signUpAndCreateWorkspace(b, "Của B");
  await b.goto(url);
  await expect(
    b.getByRole("heading", { name: "Không tìm thấy trang" }),
  ).toBeVisible();
});

test("AUD-CODE-032: gửi trước khi tải mã chỉ thêm tài khoản vào kết nối đã chọn", async ({
  page,
}) => {
  await signUpAndCreateWorkspace(page, "Thử hai kết nối");
  await page.getByRole("link", { name: "Kết nối" }).click();
  const connection = (label: string) =>
    page.getByRole("listitem", { name: `Kết nối ${label}`, exact: true });
  for (const label of ["Đầu", "Sau"]) {
    await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill(label);
    await page.getByLabel(/Khoá API/).fill("khoa-demo");
    await page.getByRole("button", { name: "Thêm kết nối" }).click();
    await expect(connection(label)).toBeVisible();
  }

  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.reload();
  const selected = connection("Sau");
  await selected.getByText("Thêm tài khoản vào kết nối này").click();
  await selected
    .getByLabel("Mã tài khoản (id bên nhà cung cấp)")
    .fill("page-2");
  await selected.getByLabel("Tên hiển thị").fill("Trang Hai");
  await selected.getByRole("button", { name: "Thêm tài khoản" }).click();
  await page.waitForLoadState("load", { timeout: 8000 });
  await expect(selected.getByText("Trang Hai", { exact: true })).toBeVisible();
  await expect(connection("Đầu")).toContainText("Chưa có tài khoản nào");
});
