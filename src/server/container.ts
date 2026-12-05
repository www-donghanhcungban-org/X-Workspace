import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import type { Db } from "../auth/members";
import type { Env } from "../config/env";
import { poolConfig } from "../db/client";
import * as schema from "../db/schema";
import { socialAccounts, providerConnections } from "../db/schema";
import { createConnectionService } from "../connections/service";
import { createDraftService } from "../actions/drafts";
import { createActionService } from "../actions/ledger";
import { createAnswerService } from "../ai/answer";
import { createAiGateway } from "../ai/gateway";
import { createOpenAiCompatModel } from "../ai/openai-compat";
import { defaultLogger } from "../log/process";
import { metrics } from "../observability/metrics";
import { createThreadService } from "../conversations/threads";
import { createCoverageService } from "../conversations/coverage";
import { createFsBlobStore } from "../evidence/blob-store";
import { createEvidenceService } from "../evidence/service";
import { createInboxService } from "../inbox/service";
import { createKnowledgeService } from "../knowledge/service";
import { createWebhookIngest } from "../inbox/webhook";
import { createPostService } from "../posts/service";
import { createSearchService } from "../search/service";
import { createAccountRightsService } from "../retention/account";
import { createErasureService } from "../retention/erasure";
import { createRetentionService } from "../retention/service";
import { createDemoProvider } from "../providers/demo";
import { createRegistry } from "../providers/registry";
import { createSocialApiProvider } from "../providers/socialapi";
import type { SocialProvider } from "../providers/types";
import { createSecretBox } from "../security/secret-box";
import { createWorkspaceService } from "../workspaces/service";
import { createAccountService } from "../accounts/service";
import { eq } from "drizzle-orm";

/**
 * Nơi duy nhất nối các phần lại với nhau (composition root). Thêm nhà cung cấp mới: thêm một nhánh
 * ở `buildProvider` và một dòng đăng ký ở registry — phần còn lại của app không đổi.
 */
export function createContainer(cfg: Env) {
  const pool = new Pool(poolConfig(cfg.DATABASE_URL));
  const db = drizzle(pool, { schema }) as unknown as Db;
  const box = createSecretBox(cfg.APP_SECRET_KEY);
  const blobStore = createFsBlobStore(cfg.BLOB_DIR);
  const evidence = createEvidenceService({ db, store: blobStore });
  const coverage = createCoverageService({ db });
  // AI tắt khi AI_BASE_URL trống (schema env đã bắt buộc có AI_MODEL khi đặt AI_BASE_URL).
  const model = cfg.AI_BASE_URL
    ? createOpenAiCompatModel({
        baseUrl: cfg.AI_BASE_URL,
        model: cfg.AI_MODEL!,
        apiKey: cfg.AI_API_KEY,
      })
    : null;

  /** Provider theo kết nối: khoá nằm trong provider, nên dựng mới cho mỗi lần dùng. */
  function buildProvider(
    id: string,
    credentials: string,
  ): SocialProvider | undefined {
    switch (id) {
      case "demo":
        return createDemoProvider({ now: () => new Date() });
      case "socialapi":
        return createSocialApiProvider({
          apiKey: credentials,
          baseUrl: cfg.SOCIALAPI_BASE_URL,
        });
      default:
        return undefined;
    }
  }

  // Registry chỉ để biết provider nào tồn tại và hỗ trợ gì; khoá giả vì không gọi mạng từ đây.
  const registry = createRegistry();
  registry.register(buildProvider("demo", "")!);
  registry.register(buildProvider("socialapi", "-")!);

  const search = createSearchService({ db, evidence });
  const ai = createAiGateway({ db, model, log: defaultLogger(), metrics });

  const services = {
    workspaces: createWorkspaceService({ db }),
    accounts: createAccountService({ db, registry }),
    connections: createConnectionService({ db, box, registry }),
    posts: createPostService({ db, box, resolveProvider: buildProvider }),
    inbox: createInboxService({
      db,
      box,
      resolveProvider: buildProvider,
      evidence,
      coverage,
    }),
    coverage,
    threads: createThreadService({ db }),
    retention: createRetentionService({ db, evidence }),
    erasure: createErasureService({ db, evidence }),
    accountRights: createAccountRightsService({ db, evidence }),
    evidence,
    drafts: createDraftService({ db }),
    // `live` đọc mỗi lần gọi: cờ OUTBOUND_LIVE là khoá hệ thống, mặc định tắt.
    actions: createActionService({
      db,
      box,
      resolveProvider: buildProvider,
      live: () => cfg.OUTBOUND_LIVE === "true",
      now: () => new Date(),
    }),
    ai,
    answers: createAnswerService({ db, search, ai }),
    search,
    knowledge: createKnowledgeService({ db, evidence }),
    webhooks: createWebhookIngest({ db, box, evidence }),
  };

  /** Mọi tài khoản mạng xã hội của mọi workspace, cho job đồng bộ định kỳ. */
  async function listAccounts() {
    const rows = await db
      .select({
        workspaceId: providerConnections.workspaceId,
        accountId: socialAccounts.id,
      })
      .from(socialAccounts)
      .innerJoin(
        providerConnections,
        eq(socialAccounts.connectionId, providerConnections.id),
      );
    return rows;
  }

  return {
    db,
    registry,
    services,
    resolveProvider: buildProvider,
    listAccounts,
    close: () => pool.end(),
  };
}

export type Container = ReturnType<typeof createContainer>;
