// `pnpm db:backup <tệp>` và `pnpm db:restore <tệp>`, bằng tài khoản quản trị ở MIGRATION_DATABASE_URL.
import { parseArgs } from "node:util";
import pg from "pg";
import { backup, checkRestoreTarget, pgEnv, pgRestore, pinRestoreAddress, restore } from "../src/server/backup.ts";
import { pgRunner } from "../src/server/migrate.ts";

// `pnpm db:backup -- tệp` chuyển cả `--` vào đây.
const { values, positionals } = parseArgs({ strict: false });
const [command, file] = positionals;
const url = process.env.MIGRATION_DATABASE_URL;
const extra = positionals.length > 2 || Object.keys(values).length > 0;
if (extra || !url || !file || file.startsWith("-") || (command !== "backup" && command !== "restore")) {
  console.error("Cách dùng: pnpm db:backup <tệp> hoặc pnpm db:restore <tệp>, với MIGRATION_DATABASE_URL trong .env.migration.");
  process.exit(2);
}
try {
  const env = pgEnv(url);
  if (command === "backup") {
    backup(env, file);
    console.log(`Đã sao lưu vào ${file}`);
  } else {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000, keepAlive: true });
    checkRestoreTarget(client, env);
    await client.connect();
    try {
      const pinned = pinRestoreAddress(env, client.connection.stream);
      const counts = await restore(pgRunner(client), () => pgRestore(pinned, file));
      console.log(`Đã khôi phục: RLS đang bật, quyền của app_rw và app_auth đúng. Số dòng:\n${counts.join("\n")}`);
    } finally {
      await client.end();
    }
  }
} catch (error) {
  // Chỉ in câu thông báo: đối tượng lỗi có thể mang cả cấu hình kết nối.
  // Máy chủ có nhiều địa chỉ (localhost): `message` của AggregateError rỗng, lý do nằm trong `errors`.
  const causes = error instanceof AggregateError ? error.errors.map((cause: Error) => cause.message).join("; ") : "";
  console.error((error instanceof Error && (error.message || causes)) || "lỗi không rõ");
  process.exitCode = 1;
}
