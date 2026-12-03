import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/src/db/schema";
import type { Db } from "@/src/db/types";
import { syncComments } from "@/src/inbox/comments-sync";
import type { SocialProvider } from "@/src/providers/types";
import { MIGRATIONS } from "../db/helpers";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite("đồng bộ bình luận đồng thời trên PostgreSQL", () => {
  const name = `comments_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: Db;
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    await admin.end();
    const target = new URL(url!);
    target.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: target.toString(), max: 10 });
    const raw = drizzle(pool, { schema });
    await migrate(raw, { migrationsFolder: MIGRATIONS });
    db = raw as unknown as Db;
  });
  afterAll(async () => {
    await pool.end();
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  });
  it("tám lượt đồng thời chỉ nhập một bản ghi", async () => {
    const [ws] = await db
      .insert(schema.workspaces)
      .values({ name: "W" })
      .returning();
    const [connection] = await db
      .insert(schema.providerConnections)
      .values({
        workspaceId: ws!.id,
        provider: "socialapi",
        label: "C",
        credentialsEnc: "test",
      })
      .returning();
    const [account] = await db
      .insert(schema.socialAccounts)
      .values({
        connectionId: connection!.id,
        platform: "facebook",
        externalId: "acc",
        displayName: "A",
      })
      .returning();
    const provider: SocialProvider = {
      id: "stub",
      label: "Stub",
      support: { facebook: ["comments"] },
      listCommentPosts: async () => ({
        items: [{ platformId: "p" }],
        nextCursor: null,
      }),
      listPostComments: async () => ({
        items: [
          {
            id: "c",
            kind: "comment",
            platform: "facebook",
            author: "Lan",
            text: "Chào",
            receivedAt: "2026-12-03T05:00:00.000Z",
          },
        ],
        nextCursor: null,
      }),
    };
    const input = {
      id: account!.id,
      workspaceId: ws!.id,
      externalId: "acc",
      platform: "facebook" as const,
    };
    await Promise.all(
      Array.from({ length: 8 }, () => syncComments(db, provider, input)),
    );
    expect(await db.select().from(schema.inboxItems)).toHaveLength(1);
  });
});
