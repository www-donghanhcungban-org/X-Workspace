// `pnpm db:new <tên>`: sinh migration tạo bảng từ khai báo trong src/resources. Chỉ tạo tệp, không chạm cơ sở dữ liệu.
import { readdir, writeFile } from "node:fs/promises";
import { findResource, resources } from "../src/resources/index.ts";
import { createTable } from "../src/server/ddl.ts";
import { MIGRATIONS } from "../src/server/migrate.ts";

const resource = findResource(process.argv[2] ?? "");
if (!resource) {
  console.error(`Dùng: pnpm db:new <tên>. Đang có: ${resources.map((item) => item.name).join(", ")}`);
  process.exit(2);
}
const files = (await readdir(MIGRATIONS)).sort();
const existing = files.find((name) => name.slice(5) === `${resource.name}.sql`);
if (existing) {
  console.error(`Đã có migrations/${existing}. Đổi bảng đang có thì viết migration ALTER TABLE mới bằng tay.`);
  process.exit(1);
}
const next = String(Number(files.at(-1)?.slice(0, 4) ?? "0") + 1).padStart(4, "0");
const target = `${MIGRATIONS}/${next}_${resource.name}.sql`;
await writeFile(target, createTable(resource), { flag: "wx" });
console.log(`Đã tạo migrations/${next}_${resource.name}.sql`);
