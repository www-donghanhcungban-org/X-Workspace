import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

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
  await page.getByLabel(/Tên workspace/).fill("Shop hội thoại");
  await page.getByRole("button", { name: "Tạo workspace" }).click();
  await expect(page).toHaveURL(/\/app\/[0-9a-f-]{36}$/);
  await page.getByRole("link", { name: "Kết nối" }).click();
  await page.getByLabel("Nhãn (để phân biệt các kết nối)").fill("Demo");
  await page.getByLabel(/Khoá API/).fill("k");
  await page.getByRole("button", { name: "Thêm kết nối" }).click();
  const item = page.getByRole("listitem", { name: "Kết nối Demo" });
  await item.getByText("Thêm tài khoản vào kết nối này").click();
  await item.getByLabel("Mã tài khoản (id bên nhà cung cấp)").fill("page-1");
  await item.getByLabel("Tên hiển thị").fill("Trang Một");
  await item.getByRole("button", { name: "Thêm tài khoản" }).click();
  await expect(item.getByText("Trang Một", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Hộp thư" }).click();
  await page.getByRole("button", { name: "Đồng bộ Trang Một" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã nhập" }),
  ).toContainText(/Đã nhập \d+ tin mới/);
}

test("hội thoại → soạn nháp → sửa tạo phiên bản mới → yêu cầu gửi bị chặn vì gửi đang tắt", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  const list = page.getByRole("list", { name: "Danh sách hội thoại" });
  await expect(list.getByRole("listitem")).not.toHaveCount(0);
  await list.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/conversations\/[0-9a-f-]{36}$/);

  // gửi tin đang tắt (mặc định): trang nói rõ, vẫn soạn được nháp
  await expect(page.getByRole("note")).toContainText("Gửi tin đang tắt");
  await page.getByLabel("Soạn trả lời").fill("Dạ còn hàng ạ");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  // Lưu xong trang dựng lại biên soạn theo phiên bản mới: nhãn đổi sang "phiên bản 1" là dấu hiệu đã lưu.
  await expect(page.getByLabel("Nháp (phiên bản 1)")).toHaveValue(
    "Dạ còn hàng ạ",
  );

  await page.getByLabel("Nháp (phiên bản 1)").fill("Dạ còn hàng, mời bạn ạ");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue(
    "Dạ còn hàng, mời bạn ạ",
  );

  // sửa mà chưa lưu: không gửi được, vì tin đi là bản đã lưu
  const send = page.getByRole("button", { name: "Yêu cầu gửi" });
  await page.getByLabel("Nháp (phiên bản 2)").fill("Bản chưa lưu");
  await expect(send).toBeDisabled();
  await expect(send).toHaveAccessibleDescription(/Lưu nháp trước/);
  await page.getByLabel("Nháp (phiên bản 2)").fill("Dạ còn hàng, mời bạn ạ");
  await expect(send).toBeEnabled();

  // mã của trang chưa tải xong: không gõ, không gửi được (trình duyệt tự gửi form thì khách nhận bản cũ)
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload({ waitUntil: "commit" });
  const saved = page.getByLabel("Nháp (phiên bản 2)");
  await expect(saved).toHaveValue("Dạ còn hàng, mời bạn ạ");
  await expect(saved).not.toBeEditable();
  await expect(send).toBeDisabled();
  release();
  await expect(send).toBeEnabled();
  await expect(saved).toBeEditable();
  await page.unroute("**/_next/static/**/*.js");

  // yêu cầu gửi: bị chặn, không có gì ra ngoài; lịch sử ghi trạng thái
  await page.getByRole("button", { name: "Yêu cầu gửi" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: /chưa bật gửi|tắt/ }),
  ).toBeVisible();
  const history = page.getByRole("region", { name: "Lịch sử gửi" });
  await expect(history).toContainText("Bị chặn, chưa gửi");

  // sửa tiếp sau khi bị chặn: lời báo cũ nhường chỗ cho lời nhắc, lưu xong thì gửi lại được
  await page.getByLabel("Nháp (phiên bản 2)").fill("Dạ còn, mời bạn ghé ạ");
  await expect(
    page.getByRole("status").filter({ hasText: /chưa bật gửi|tắt/ }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 3)")).toBeEditable();
  await expect(send).toBeEnabled();
});

test("FE-FORM-001: nháp chỉ khoảng trắng bị chặn ngay theo ô; nháp bị sửa ở tab khác báo xung đột và giữ bản đang soạn", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  await expect(page).toHaveURL(/\/conversations\/[0-9a-f-]{36}$/);

  const draft = page.getByLabel("Soạn trả lời");
  await draft.fill("   ");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByText("Nội dung phải dài 1-4000 ký tự")).toBeVisible();
  await expect(draft).toHaveAttribute("aria-invalid", "true");

  await draft.fill("Bản đầu");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 1)")).toHaveValue("Bản đầu");

  // tab thứ hai cùng phiên đăng nhập, cùng thấy phiên bản 1
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(other.getByLabel("Nháp (phiên bản 1)")).toHaveValue("Bản đầu");
  // Trang tải đầy đủ: chờ hydrate xong rồi mới điền, kẻo `fill` (chọn hết → chèn) bị hydrate chen giữa.
  await waitHydrated(other.getByLabel("Nháp (phiên bản 1)"));

  // tab đầu lưu phiên bản 2 trước
  await page.getByLabel("Nháp (phiên bản 1)").fill("Bản của tab một");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue(
    "Bản của tab một",
  );

  // tab hai còn dựa vào phiên bản 1: xung đột, và chữ đang soạn KHÔNG bị mất
  await other.getByLabel("Nháp (phiên bản 1)").fill("Bản của tab hai");
  await other.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(
    other
      .getByRole("status")
      .filter({ hasText: "Nháp vừa được người khác sửa" }),
  ).toBeVisible();
  await expect(other.getByLabel("Nháp (phiên bản 1)")).toHaveValue(
    "Bản của tab hai",
  );
});

test("FE-FORM-001: nháp nhiều dòng sát trần 4000 ký tự lưu được (multipart đổi LF thành CRLF, server vẫn đếm theo LF)", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  await expect(page).toHaveURL(/\/conversations\/[0-9a-f-]{36}$/);

  // 3999 ký tự theo LF (qua kiểm client và maxlength); nếu server đếm theo CRLF thì thành 5998 và bị từ chối.
  const text = "a\n".repeat(1999) + "a";
  const draft = page.getByLabel("Soạn trả lời");
  await waitHydrated(draft);
  await draft.fill(text);
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 1)")).toHaveValue(text);
  await expect(page.getByText("Nội dung phải dài 1-4000 ký tự")).toHaveCount(0);
});

test("trang soạn tin: mất mạng lúc lưu không mất chữ; bỏ nháp còn chữ chưa lưu thì hỏi lại; bấm sớm khi mã chưa tải xong vẫn chạy", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  const list = page.getByRole("list", { name: "Danh sách hội thoại" });
  await list.getByRole("link").first().click();

  // server đã lưu nhưng phản hồi mất trên đường về; bấm lại không được tạo nháp thứ hai (kiểm ở cuối ca: bỏ nháp là hết nháp)
  // chỉ tính POST: thanh bên tải trước trang khác bằng GET cùng lúc
  let lost = false;
  await page.route("**/app/**", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await page.getByLabel("Soạn trả lời").fill("Bản đã lưu");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "chưa chắc nháp đã lưu" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  const box = page.getByLabel("Nháp (phiên bản 1)");
  await expect(box).toHaveValue("Bản đã lưu");
  await page.unroute("**/app/**");

  // mất mạng: lời nhắn tại chỗ, chữ còn nguyên; có mạng lại thì lưu được
  await page.route("**/app/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await box.fill("Bản gõ lúc mất mạng");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "chưa chắc nháp đã lưu" }),
  ).toBeVisible();
  await expect(box).toHaveValue("Bản gõ lúc mất mạng");
  await page.unroute("**/app/**");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  const box2 = page.getByLabel("Nháp (phiên bản 2)");
  await expect(box2).toHaveValue("Bản gõ lúc mất mạng");

  // chỉ dùng bàn phím: Tab, Tab, Enter không được làm mất chữ
  await box2.fill("Chữ chưa lưu");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Chữ chưa lưu trong ô soạn sẽ mất");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(box2).toHaveValue("Chữ chưa lưu");

  // bấm khi mã chưa tải xong: không có trang treo, thao tác chạy khi mã tải xong
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/_next/static/**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.reload({ waitUntil: "commit" });
  await page.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(box2).toHaveValue("Bản gõ lúc mất mạng");
  release();
  await expect(page.getByLabel("Soạn trả lời")).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Nhờ AI gợi ý nháp" }),
  ).toBeEnabled();
});

test("AUD-CODE-034: phản hồi lưu nháp bị cắt không thay trang hội thoại bằng màn lỗi", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  const box = page.getByLabel("Soạn trả lời");
  await waitHydrated(box);
  const text = "Nội dung vẫn ở đây sau khi phản hồi bị cắt.";
  await box.fill(text);
  let writes = 0;
  await page.route("**/app/**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    writes++;
    const response = await route.fetch();
    const body = await response.body();
    expect(body.length).toBeGreaterThan(1);
    await route.fulfill({
      response,
      body: body.subarray(0, Math.min(4000, Math.floor(body.length / 2))),
    });
  });
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "chưa chắc nháp đã lưu" }),
  ).toBeVisible();
  await expect(box).toHaveValue(text);
  await page.reload();
  await expect(page.getByLabel("Nháp (phiên bản 1)")).toHaveValue(text);
  expect(writes).toBe(1);
});

test("AUD-CODE-067: sau phản hồi lưu đầy đủ, mất đường đọc không làm mất trạng thái", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  const box = page.getByLabel("Soạn trả lời");
  await waitHydrated(box);
  const current = new URL(page.url()).pathname;
  let writes = 0;
  let reads = 0;
  await page.route("**/app/**", async (route) => {
    if (new URL(route.request().url()).pathname !== current)
      return route.fallback();
    if (route.request().method() === "POST") {
      writes++;
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      return route.fulfill({ response });
    }
    if (writes > 0 && route.request().method() === "GET") {
      reads++;
      return route.abort();
    }
    return route.fallback();
  });
  await box.fill("Bản A");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  const v1 = page.getByLabel("Nháp (phiên bản 1)");
  await expect(v1).toHaveValue("Bản A");
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu nháp phiên bản 1" }),
  ).toBeVisible();
  expect(writes).toBe(1);
  const draftId = await page.locator('input[name="draftId"]').inputValue();
  expect(draftId).toMatch(/^[a-f0-9-]{36}$/);
  await v1.fill("Bản B");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue("Bản B");
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu nháp phiên bản 2" }),
  ).toBeVisible();
  expect(writes).toBe(2);
  await expect(page.locator('input[name="draftId"]')).toHaveValue(draftId);
  expect(reads).toBe(0);
  await page.unroute("**/app/**");
  await page.reload();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue("Bản B");
});

test("AUD-CODE-068: phản hồi lưu đến muộn không cho bỏ phiên bản mới hơn của tab khác", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  await waitHydrated(page.getByLabel("Soạn trả lời"));
  await page.getByLabel("Soạn trả lời").fill("Bản v1");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByLabel("Nháp (phiên bản 1)")).toHaveValue("Bản v1");
  const current = page.url();
  let committed!: () => void;
  let release!: () => void;
  const saved = new Promise<void>((r) => {
    committed = r;
  });
  const held = new Promise<void>((r) => {
    release = r;
  });
  let delayed = false;
  let calls = 0;
  await page.route("**/app/**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    calls++;
    if (delayed) return route.continue();
    delayed = true;
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    committed();
    await held;
    await route.fulfill({ response });
  });
  await page.getByLabel("Nháp (phiên bản 1)").fill("Bản v2");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await saved;
  const other = await page.context().newPage();
  await other.goto(current);
  await expect(other.getByLabel("Nháp (phiên bản 2)")).toHaveValue("Bản v2");
  await waitHydrated(other.getByLabel("Nháp (phiên bản 2)"));
  await other.getByLabel("Nháp (phiên bản 2)").fill("Bản v3");
  await other.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(other.getByLabel("Nháp (phiên bản 3)")).toHaveValue("Bản v3");
  release();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue("Bản v2");
  await page.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Nháp vừa được người khác sửa" }),
  ).toBeVisible();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue("Bản v2");
  expect(calls).toBe(2);
  await other.reload();
  await expect(other.getByLabel("Nháp (phiên bản 3)")).toHaveValue("Bản v3");
  await other.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(other.getByLabel("Soạn trả lời")).toBeVisible();
});

test("AUD-CODE-036: sửa chữ sau khi mất phản hồi tạo nháp vẫn chỉ còn một nháp", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  const list = page.getByRole("list", { name: "Danh sách hội thoại" });
  await list.getByRole("link").first().click();
  const box = page.getByLabel("Soạn trả lời");
  const save = page.getByRole("button", { name: "Lưu nháp" });
  await box.fill("Nội dung đầu");
  await page.route("**/conversations/*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort();
  });
  await save.click();
  await expect(page.getByText(/chưa chắc nháp đã lưu/)).toBeVisible();
  await page.unroute("**/conversations/*");
  await box.fill("Đã sửa sau lần mất phản hồi");
  await save.click();
  await expect(page.getByLabel("Nháp (phiên bản 2)")).toHaveValue(
    "Đã sửa sau lần mất phản hồi",
  );
  await page.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(box).toHaveValue("");
  await page.reload();
  await expect(box).toHaveValue("");
});

test("AUD-CODE-066: hai tab lưu cùng chữ, mất phản hồi rồi sửa ở tab sau", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Hội thoại", exact: true }).click();
  await page
    .getByRole("list", { name: "Danh sách hội thoại" })
    .getByRole("link")
    .first()
    .click();
  const first = page.getByLabel("Soạn trả lời");
  await waitHydrated(first);
  const other = await page.context().newPage();
  await other.goto(page.url());
  const second = other.getByLabel("Soạn trả lời");
  await waitHydrated(second);
  await first.fill("Nội dung chung");
  await second.fill("Nội dung chung");
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  const saved = page.getByLabel("Nháp (phiên bản 1)");
  await expect(saved).toHaveValue("Nội dung chung");

  const save = other.getByRole("button", { name: "Lưu nháp" });
  await other.route("**/conversations/*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort();
  });
  await save.click();
  await expect(other.getByText(/chưa chắc nháp đã lưu/)).toBeVisible();
  await other.unroute("**/conversations/*");

  await second.fill("Bản sửa ở tab thứ hai");
  await save.click();
  await expect(
    other
      .getByRole("status")
      .filter({ hasText: /đã có nháp đang mở.*chép lại chữ đang soạn/ }),
  ).toBeVisible();
  await expect(second).toHaveValue("Bản sửa ở tab thứ hai");
  await expect(second).toBeEditable();
  await page.reload();
  await expect(saved).toHaveValue("Nội dung chung");
  await page.getByRole("button", { name: "Bỏ nháp" }).click();
  await expect(first).toHaveValue("");
  await other.close();
});
