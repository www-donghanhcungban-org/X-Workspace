import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { expect, it, vi } from "vitest";
import { createAiGateway, DEFAULT_AI_BUDGET } from "@/src/ai/gateway";
import { AiBudgetError } from "@/src/ai/port";
import * as schema from "@/src/db/schema";
import { MIGRATIONS, seedTestUsers } from "../db/helpers";
import { dropTestDatabase } from "../helpers/drop-test-db";

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  "AUD-CODE-075 và AUD-CODE-078 tranh lượt 500 và hết hạn khi chờ khóa",
  async () => {
    const name = "xw_budget_" + randomBytes(6).toString("hex");
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    try {
      await admin.query("create database " + name);
    } finally {
      await admin.end();
    }
    const local = new URL(url!);
    local.pathname = "/" + name;
    const pool = new pg.Pool({ connectionString: local.href });
    try {
      const db = drizzle(pool, { schema });
      await migrate(db, { migrationsFolder: MIGRATIONS });
      await seedTestUsers(db, ["member"]);
      const [w] = await db
        .insert(schema.workspaces)
        .values({ name: "A" })
        .returning();
      const workspaceId = w!.id;
      await db
        .insert(schema.members)
        .values({ workspaceId, userId: "member", role: "member" });
      await pool.query(
        `insert into ai_disclosures(workspace_id,actor_id,purpose,endpoint_host,model,local,item_count,bytes_sent,status)
      select $1, 'member', 'seed', 'localhost', 'fake', true, 1, 1, 'ok' from generate_series(1,499)`,
        [workspaceId],
      );
      let checkLock = false;
      const generate = vi.fn(async () => {
        if (checkLock)
          await pool.query(
            "select id from workspaces where id = $1 for update nowait",
            [workspaceId],
          );
        return { text: "ok" };
      });
      const call = (purpose = "answer", budget = DEFAULT_AI_BUDGET) =>
        createAiGateway({
          db,
          budget,
          model: {
            id: "fake",
            host: "localhost",
            model: "m",
            local: true,
            generate,
          },
        }).complete({
          actorId: "member",
          workspaceId,
          purpose,
          system: "s",
          user: "u",
          itemCount: 1,
        });
      const blocker = await pool.connect();
      let outcomes;
      try {
        await blocker.query("begin");
        await blocker.query("lock table ai_disclosures in share mode");
        outcomes = Promise.allSettled([call(), call()]);
        await vi.waitFor(
          async () => {
            const r = await pool.query(
              "select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
            );
            expect(Number(r.rows[0].count)).toBeGreaterThanOrEqual(2);
          },
          { timeout: 5000 },
        );
      } finally {
        await blocker.query("rollback");
        blocker.release();
      }
      const results = await outcomes;
      expect(generate).toHaveBeenCalledTimes(1);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(
        results.find((r) => r.status === "rejected")?.reason,
      ).toBeInstanceOf(AiBudgetError);
      // Đẩy thời điểm hết hạn vào giữa lúc worker bắt đầu và lúc lấy được khóa.
      const locker = await pool.connect();
      let waiting;
      try {
        await locker.query("begin");
        await locker.query("select id from workspaces where id=$1 for update", [
          workspaceId,
        ]);
        waiting = Promise.allSettled([call()]);
        await vi.waitFor(
          async () => {
            const r = await pool.query(
              "select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'",
            );
            expect(Number(r.rows[0].count)).toBe(1);
          },
          { timeout: 5000 },
        );
        await locker.query(
          "update ai_disclosures set created_at=clock_timestamp()-interval '24 hours'",
        );
        await locker.query("commit");
      } catch (e) {
        await locker.query("rollback");
        throw e;
      } finally {
        locker.release();
      }
      expect((await waiting)[0].status).toBe("fulfilled");
      const fresh = await pool.query(
        "select count(*) from ai_disclosures where status='ok' and created_at > (select max(created_at) + interval '24 hours' from ai_disclosures where purpose='seed')",
      );
      expect(Number(fresh.rows[0].count)).toBe(1);

      await pool.query(
        "update ai_disclosures set created_at=now()-interval '25 hours'",
      );
      checkLock = true;
      await expect(call()).resolves.toMatchObject({ text: "ok" });

      // T-774: đã dùng 2 byte. Hai tính năng cùng xin 2 trong 3 byte còn lại.
      // Không nhầm trần lượt với trần byte. Hàng bị chặn không giữ thêm byte.
      checkLock = false;
      generate.mockClear();
      const budget = { ...DEFAULT_AI_BUDGET, maxBytesPerDay: 5 };
      const race = await Promise.allSettled([
        call("answer", budget),
        call("labels", budget),
      ]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(race.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
        AiBudgetError,
      );
      expect(generate).toHaveBeenCalledTimes(1);
      const usage = await pool.query(
        `select sum(bytes_sent)::int as bytes,
                count(*) filter (where status = 'blocked')::int as blocked
         from ai_disclosures where created_at >= now() - interval '24 hours'`,
      );
      expect(usage.rows).toEqual([{ bytes: 4, blocked: 1 }]);
    } finally {
      await pool.end();
      await dropTestDatabase(url, name);
    }
  },
);
