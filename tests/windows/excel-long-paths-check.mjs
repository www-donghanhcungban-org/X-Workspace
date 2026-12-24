// Chạy thật excel-long-paths.ps1 trên Windows với đường dẫn dài thật (job `excel-paths-windows`).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

assert.equal(process.platform, "win32", "chỉ chạy trên Windows");

const ps1 = fileURLToPath(
  new URL("../../scripts/excel-long-paths.ps1", import.meta.url),
);
const tmp = fs.realpathSync.native(
  // Không dùng %TEMP%: nó nằm trong AppData, nơi script cố ý không quét.
  fs.mkdtempSync(path.join(process.env.RUNNER_TEMP ?? os.homedir(), "xl-")),
);
const data = path.join(tmp, "dữ liệu");
const linkRoot = path.join(path.parse(tmp).root, "XLT");
const env = { ...process.env, LOCALAPPDATA: path.join(tmp, "log") };

const run = (args, input = "") => {
  const out = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      ps1,
      "-Quiet",
      "-LinkRoot",
      linkRoot,
      ...args,
    ],
    { env, input, encoding: "utf-8" },
  );
  console.log(out);
};
const list = (dir) =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name))
    .sort();
const links = () => (fs.existsSync(linkRoot) ? fs.readdirSync(linkRoot) : []);

// Tên dài trong thư mục ngắn, thư mục sâu, ký tự mà cmd/PowerShell dễ hiểu nhầm, và một file bình thường.
const files = [
  path.join(data, `Báo cáo ${"n".repeat(225)}.xlsx`),
  path.join(
    data,
    ...Array.from(
      { length: 5 },
      (_, i) => `Dự án & [${i}] 100% ${"d".repeat(32)}`,
    ),
    "bảng kê.xlsm",
  ),
];
const normal = path.join(data, "ngắn.xlsx");
for (const f of [...files, normal]) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `nội dung ${path.basename(f)}`);
}
for (const f of files) assert.ok(f.length > 259, `${f.length}`);
const before = list(data);

// 1. Tự động: tạo lối tắt, không đổi tên file nào; mở được bằng đường dẫn ngắn.
run(["-Auto", "-Path", data]);
assert.deepEqual(list(data), before, "chế độ tự động không được đổi tên file");
assert.equal(links().length, 2);
const viaLinks = links()
  .flatMap((l) => {
    const root = path.join(linkRoot, l);
    return fs
      .readdirSync(fs.realpathSync(root), { recursive: true })
      .map((r) => path.join(root, r));
  })
  .filter((p) => p.length <= 259);
for (const f of files) {
  const short = viaLinks.find((p) => path.basename(p) === path.basename(f));
  assert.ok(short, `thiếu đường dẫn ngắn cho ${path.basename(f)}`);
  assert.equal(fs.readFileSync(short, "utf-8"), `nội dung ${path.basename(f)}`);
}

// 2. Chạy lại: dùng lại lối tắt cũ.
run(["-Auto", "-Path", data]);
assert.equal(links().length, 2, "chạy lại không được tạo thêm lối tắt");

// 3. Hoàn tác: chỉ mất lối tắt, dữ liệu còn nguyên.
run(["-Undo"]);
assert.equal(links().length, 0);
assert.deepEqual(list(data), before);

// 4. Sửa có xác nhận: từ chối thì không đổi, đồng ý thì đổi tên, hoàn tác trả lại.
run(["-Path", data], "k\r\n");
assert.deepEqual(list(data), before);
run(["-Path", data], "c\r\n");
assert.ok(!fs.existsSync(files[0]), "tên quá dài phải được rút ngắn");
assert.equal(list(data).length, before.length);
assert.ok(fs.existsSync(normal));
run(["-Undo"]);
assert.deepEqual(list(data), before);
for (const f of files)
  assert.equal(fs.readFileSync(f, "utf-8"), `nội dung ${path.basename(f)}`);

console.log("OK: tự động, chạy lại, hoàn tác, sửa có xác nhận");
