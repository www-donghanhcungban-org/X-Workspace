import { createHash, randomBytes } from "node:crypto";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/src/db/schema";
import { agentTasks, members, workspaces } from "@/src/db/schema";
import type { Db } from "@/src/db/types";
import type {
  AgentRuntimePort,
  CommandEnvelope,
  TaskCommand,
} from "@/src/tasks/port";
import { createTaskService } from "@/src/tasks/service";
import { recordGrant } from "@/src/workspaces/consent";

import { MIGRATIONS } from "../db/helpers";

// PGlite serializes transactions. This test exercises independent PostgreSQL connections;
// CI supplies TEST_DATABASE_URL (tests/config/ci-postgres.test.ts), local absence is explicit.
const URL = process.env.TEST_DATABASE_URL;
const suite = URL ? describe : describe.skip;

suite("task admission đồng thời trên PostgreSQL thật", () => {
  const name = `xw_tasks_${randomBytes(4).toString("hex")}`;
  let pool: pg.Pool;
  let db: Db;
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query(`create database ${name}`);
    await admin.end();
    const url = new globalThis.URL(URL!);
    url.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
    const real = drizzle(pool, { schema });
    await migrate(real, { migrationsFolder: MIGRATIONS });
    db = real as unknown as Db;
  });
  afterAll(async () => {
    await pool?.end();
    const admin = new pg.Client({ connectionString: URL });
    await admin.connect();
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  });

  it("hai ingress + hai worker chỉ tạo một task và một POST admission [F-008/AC-09]", async () => {
    const [w] = await db
      .insert(workspaces)
      .values({ name: "Concurrent tasks", aiCloudEnabled: true })
      .returning();
    const workspaceId = w!.id;
    await db
      .insert(members)
      .values({ workspaceId, userId: "owner", role: "owner" });
    await recordGrant(db, {
      workspaceId,
      subjectId: "owner",
      purpose: "ai_cloud",
      now: new Date(),
    });
    let seq = 0;
    let calls = 0;
    let probes = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runtime: AgentRuntimePort = {
      scope: "pg-fixture",
      async capabilities() {
        if (++probes === 2) release();
        await gate;
      },
      async submit() {
        calls++;
        return { runId: "one-run" };
      },
      async get() {
        return { runId: "one-run", state: "running" };
      },
      async stop() {},
    };
    const deps = {
      db,
      runtime,
      delivery: null,
      workspaceId,
      connectorId: "telegram:42",
      enabled: () => true,
      appUrl: "https://workspace.example",
    };
    const first = createTaskService(deps);
    const second = createTaskService(deps);
    const actor = { workspaceId, actorId: "owner" };
    function envelope(command: TaskCommand): CommandEnvelope {
      const id = String(++seq);
      const e = {
        connectorId: "telegram:42",
        updateId: id,
        messageId: id,
        senderId: "123",
        chatId: "123",
        command,
      };
      return {
        ...e,
        payloadHash: createHash("sha256")
          .update(JSON.stringify(e))
          .digest("hex"),
      };
    }
    const binding = await first.startPairing(actor);
    await first.ingest(envelope({ kind: "pair", token: binding.token }));
    await first.confirmBinding({ ...actor, bindingId: binding.id });
    const e = envelope({ kind: "task", text: "Chỉ một admission" });
    await Promise.all([first.ingest(e), second.ingest(e)]);
    expect(await db.select().from(agentTasks)).toHaveLength(1);
    await Promise.all([first.tick({ limit: 10 }), second.tick({ limit: 10 })]);
    expect(probes).toBe(2);
    expect(calls).toBe(1);
    expect(await db.select().from(agentTasks)).toMatchObject([
      { state: "running", attempts: 1, runtimeRunId: "one-run" },
    ]);
  });
});
