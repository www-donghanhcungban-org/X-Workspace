import { readFileSync } from "node:fs";

const [expectedFile, gateFile, coverageFile] = process.argv.slice(2);
if (!expectedFile || !gateFile || !coverageFile)
  throw new Error("Cần danh sách gốc và kết quả gate, coverage");
const normalize = (file) => {
  if (typeof file !== "string" || !file.includes("/tests/"))
    throw new Error("Đường dẫn test không hợp lệ");
  return file.slice(file.lastIndexOf("/tests/") + 1);
};
const expected = JSON.parse(readFileSync(expectedFile, "utf8")).map((x) =>
  normalize(x.file),
);
if (expected.length === 0 || new Set(expected).size !== expected.length)
  throw new Error("Danh sách test gốc rỗng hoặc trùng");
for (const [group, file] of [
  ["gate", gateFile],
  ["coverage", coverageFile],
]) {
  const report = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(report.testResults))
    throw new Error(`${group}: thiếu kết quả test`);
  const actual = report.testResults.map((entry) => {
    if (
      !Array.isArray(entry.assertionResults) ||
      !entry.assertionResults.some((test) => test.status === "passed")
    )
      throw new Error(`${group}: tệp test không có bài kiểm thử đạt`);
    return normalize(entry.name);
  });
  const set = new Set(actual);
  if (
    set.size !== actual.length ||
    set.size !== expected.length ||
    expected.some((f) => !set.has(f))
  )
    throw new Error(`${group}: tệp test thiếu, thừa hoặc trùng`);
  process.stdout.write(`${group}: đã chạy đủ ${set.size} tệp\n`);
}
