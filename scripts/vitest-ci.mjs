import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const shard = process.env.XT_CI_SHARD_INDEX;
if (shard !== undefined && !/^[1-8]$/.test(shard)) {
  process.stderr.write("XT_CI_SHARD_INDEX phải là số từ 1 đến 8\n");
  process.exit(2);
}
if (process.env.XT_CI_COVERAGE_SHARD === "1" && shard === undefined) {
  process.stderr.write("Thiếu chỉ số shard coverage\n");
  process.exit(2);
}
const args = [resolve("node_modules/vitest/vitest.mjs"), "run"];
if (shard !== undefined) args.push(`--shard=${shard}/8`);
args.push(...process.argv.slice(2));
const result = spawnSync(process.execPath, args, { stdio: "inherit" });
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
