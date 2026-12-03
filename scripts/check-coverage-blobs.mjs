import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const vitestRequire = createRequire(require.resolve("vitest/package.json"));
const { parse } = vitestRequire("flatted");
const [dir, rawCount, summaryFile] = process.argv.slice(2);
const count = Number(rawCount);
if (!dir || !summaryFile || !Number.isInteger(count) || count < 1 || count > 64)
  throw new Error("Cần thư mục blob và số shard hợp lệ");
for (let i = 1; i <= count; i++) {
  const blob = parse(
    readFileSync(join(dir, `blob-${i}-${count}.json`), "utf8"),
  );
  const coverage = blob?.[3];
  if (
    !coverage ||
    typeof coverage !== "object" ||
    Array.isArray(coverage) ||
    Object.keys(coverage).length === 0
  )
    throw new Error(`Shard ${i} không có dữ liệu coverage`);
  if (
    !Object.values(coverage).some(
      (file) =>
        file && typeof file.s === "object" && Object.keys(file.s).length > 0,
    )
  )
    throw new Error(`Shard ${i} không có thông tin statement`);
}
const summary = JSON.parse(readFileSync(summaryFile, "utf8")).total;
for (const metric of ["lines", "statements", "functions", "branches"]) {
  const data = summary?.[metric];
  if (
    !data ||
    !Number.isSafeInteger(data.total) ||
    !Number.isSafeInteger(data.covered) ||
    data.total <= 0 ||
    data.covered <= 0 ||
    data.covered > data.total
  )
    throw new Error(`Coverage ${metric} rỗng`);
}
process.stdout.write(`Đủ dữ liệu coverage của ${count} shard\n`);
