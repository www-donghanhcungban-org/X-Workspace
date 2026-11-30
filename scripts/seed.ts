// WF-ENV-010: seed dữ liệu demo cho staging/preview — KHÔNG copy dữ liệu production (dự án chưa có production
// thật). Toàn bộ dữ liệu đến từ provider "demo" (src/providers/demo.ts, chuỗi mẫu cố định, không có PII thật),
// không gọi mạng ra ngoài. Dùng: DATABASE_URL=... BLOB_DIR=... APP_SECRET_KEY=... npx tsx scripts/seed.ts
import { loadEnvOrExit, processEnv } from "../src/config/env";
import { createContainer } from "../src/server/container";
import { user as userTable } from "../src/db/schema";

const SEED_USER_ID = "seed-demo-owner";
const SEED_USER_EMAIL = "seed-demo-owner@example.com";

async function main() {
  const cfg = loadEnvOrExit(processEnv());
  const container = createContainer(cfg);
  const { db, services } = container;

  await db
    .insert(userTable)
    .values({
      id: SEED_USER_ID,
      name: "Chủ demo",
      email: SEED_USER_EMAIL,
      emailVerified: false,
    })
    .onConflictDoNothing({ target: userTable.id });

  const workspace = await services.workspaces.create({
    actorId: SEED_USER_ID,
    name: "Workspace demo",
  });

  const connection = await services.connections.create({
    actorId: SEED_USER_ID,
    workspaceId: workspace.id,
    provider: "demo",
    label: "Kết nối demo",
    credentials: "-",
  });

  const account = await services.accounts.add({
    actorId: SEED_USER_ID,
    workspaceId: workspace.id,
    connectionId: connection.id,
    platform: "facebook",
    externalId: "demo-page-1",
    displayName: "Trang demo",
  });

  await services.inbox.syncAsSystem({
    workspaceId: workspace.id,
    accountId: account.id,
  });

  console.log(`seed xong: workspace=${workspace.id} account=${account.id}`);
}

main().catch((error) => {
  console.error(
    "seed lỗi:",
    error instanceof Error ? error.message : "không rõ",
  );
  process.exitCode = 1;
});
