import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

import type { Db } from "../auth/members";
import { createLoginThrottle } from "../auth/throttle";
import type { Env } from "../config/env";
import { poolConfig } from "../db/client";
import * as schema from "../db/schema";
import { socialAccounts, providerConnections } from "../db/schema";
import { createConnectionService } from "../connections/service";
import { createDraftService } from "../actions/drafts";
import { createActionService } from "../actions/ledger";
import { createAnswerService } from "../ai/answer";
import { createReplyProposalService } from "../ai/reply-proposal";
import { createAiDraftService } from "../conversations/ai-draft";
import { createAiGateway } from "../ai/gateway";
import { createOpenAiCompatModel } from "../ai/openai-compat";
import { defaultLogger } from "../log/process";
import { metrics } from "../observability/metrics";
import { createThreadService } from "../conversations/threads";
import { createCoverageService } from "../conversations/coverage";
import { createReplyContextBuilder } from "../conversations/reply-context";
import { createFsBlobStore } from "../evidence/blob-store";
import { createEvidenceService } from "../evidence/service";
import { createInboxService } from "../inbox/service";
import { createKnowledgeService } from "../knowledge/service";
import { createWebhookIngest } from "../inbox/webhook";
import { createPostService } from "../posts/service";
import { createSearchService } from "../search/service";
import { createAccountRightsService } from "../retention/account";
import { createErasureService } from "../retention/erasure";
import { readModuleStates } from "../modules/state-reader";
import { setModuleState } from "../modules/state-writer";
import { createRetailImportService } from "../retail/csv-import";
import { createStoreService } from "../retail/stores";
import { createRetentionService } from "../retention/service";
import { createDemoProvider } from "../providers/demo";
import { createRegistry } from "../providers/registry";
import { createSocialApiProvider } from "../providers/socialapi";
import type { SocialProvider } from "../providers/types";
import { createSecretBox } from "../security/secret-box";
import { createSocialEgress } from "../security/social-fetch";
import { createWorkspaceService } from "../workspaces/service";
import { createAccountService } from "../accounts/service";
import { createTaskService } from "../tasks/service";
import { createHermesRuntime } from "../tasks/hermes";
import {
  createTelegramTransport,
  createTelegramWebhook,
} from "../tasks/telegram";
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

  // Đường ra DUY NHẤT tới mạng xã hội (F-011): provider mới phải nhận `egress.fetch`, không dùng `fetch` toàn cục.
  const egress = createSocialEgress(cfg);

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
          fetch: egress.fetch,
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
  const tasksEnabled = () => cfg.AGENT_TASKS_ENABLED === "true";
  const connectorId = `telegram:${cfg.TELEGRAM_BOT_ID ?? "disabled"}`;
  // Tách runtime agent khỏi gateway hỏi đáp; không dùng AI_BASE_URL cho Hermes.
  const agentRuntime = tasksEnabled()
    ? createHermesRuntime({
        baseUrl: cfg.HERMES_BASE_URL!,
        apiKey: cfg.HERMES_API_KEY!,
        runtimeId: cfg.HERMES_RUNTIME_ID!,
      })
    : null;
  const taskDelivery = tasksEnabled()
    ? createTelegramTransport({
        token: cfg.TELEGRAM_BOT_TOKEN!,
        fetch: egress.fetch,
      })
    : null;
  const tasks = createTaskService({
    db,
    runtime: agentRuntime,
    delivery: taskDelivery,
    workspaceId: cfg.HERMES_WORKSPACE_ID ?? "",
    connectorId,
    enabled: tasksEnabled,
    appUrl: cfg.BETTER_AUTH_URL.replace(/\/+$/, ""),
  });

  const replyContext = createReplyContextBuilder({ db });
  const drafts = createDraftService({ db });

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
    replyContext,
    retention: createRetentionService({ db, evidence }),
    // F-009: nhập CSV doanh số/tồn; chỉ chạy khi owner/admin đã bật module `retail.stores` cho workspace (D-139).
    retailStores: createStoreService(db),
    retailImport: createRetailImportService({ db }),
    // Trạng thái và bật/tắt module theo workspace (F-006); quyền `modules.manage` kiểm trong `setModuleState`.
    modules: {
      read: (input: { workspaceId: string; actorId: string }) =>
        readModuleStates(db, input),
      set: (input: {
        workspaceId: string;
        actorId: string;
        id: string;
        enabled: boolean;
      }) => setModuleState(db, input),
    },
    erasure: createErasureService({ db, evidence }),
    // Xoá tài khoản tự kiểm mật khẩu nên có bộ đếm riêng, cùng bảng và luật khoá với đăng nhập nhưng KHÁC MIỀN khoá
    // (`purpose`): hook đăng nhập đếm mọi chuỗi trong thân request, không được chạm tới bộ đếm xoá (AUD-SEC-016).
    accountRights: createAccountRightsService({
      db,
      evidence,
      throttle: createLoginThrottle({
        db,
        secret: cfg.BETTER_AUTH_SECRET,
        purpose: "delete-account",
      }),
    }),
    evidence,
    drafts,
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
    // RM-06: gợi ý nháp trả lời; kết quả chỉ thành nháp `source: "ai"`, việc gửi vẫn qua `actions.requestSend`.
    aiDrafts: createAiDraftService({
      db,
      replyContext,
      proposals: createReplyProposalService({ ai }),
      drafts,
    }),
    search,
    knowledge: createKnowledgeService({ db, evidence }),
    webhooks: createWebhookIngest({ db, box, evidence }),
    tasks,
    telegramWebhook: createTelegramWebhook({
      secret: cfg.TELEGRAM_WEBHOOK_SECRET ?? "",
      connectorId,
      enabled: tasksEnabled,
      ingest: (envelope) => tasks.ingest(envelope),
    }),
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
    socialEgress: egress.mode,
    close: async () => {
      await Promise.all([pool.end(), egress.close()]);
    },
  };
}

export type Container = ReturnType<typeof createContainer>;
