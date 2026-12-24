import { randomBytes } from "node:crypto";

import { createAiGateway } from "@/src/ai/gateway";
import { ModelError, type ModelPort } from "@/src/ai/port";
import { createReplyProposalService } from "@/src/ai/reply-proposal";
import { createAuth } from "@/src/auth/auth";
import { readModuleStates } from "@/src/modules/state-reader";
import { setModuleState } from "@/src/modules/state-writer";
import { createAiDraftService } from "@/src/conversations/ai-draft";
import type { Db } from "@/src/auth/members";
import { createDraftService } from "@/src/actions/drafts";
import { createConnectionService } from "@/src/connections/service";
import { createReplyContextBuilder } from "@/src/conversations/reply-context";
import { createReplySourceService } from "@/src/conversations/reply-sources";
import { createThreadService } from "@/src/conversations/threads";
import { createMemoryBlobStore } from "@/src/evidence/blob-store";
import { createEvidenceService } from "@/src/evidence/service";
import { createWebhookIngest } from "@/src/inbox/webhook";
import { createKnowledgeService } from "@/src/knowledge/service";
import { createAccountService } from "@/src/accounts/service";
import { createDemoProvider } from "@/src/providers/demo";
import { createRegistry } from "@/src/providers/registry";
import { createSocialApiProvider } from "@/src/providers/socialapi";
import { createRetailImportService } from "@/src/retail/csv-import";
import { createStoreService } from "@/src/retail/stores";
import { createSecretBox } from "@/src/security/secret-box";
import type { Container } from "@/src/server/container";
import { createWorkspaceService } from "@/src/workspaces/service";

import { createTestDb } from "../../db/helpers";

/**
 * "Thế giới" cho test tấn công: Postgres thật trong tiến trình (PGlite + migration thật), Better Auth thật (phiên, cookie,
 * giới hạn tần suất) và các dịch vụ thật nối giống `src/server/container.ts` — chỉ khác CSDL là PGlite, kho blob trong bộ
 * nhớ và đồng hồ tiêm được. Không gọi mạng: không dịch vụ nào ở đây tự `fetch`.
 */
export const AUTH_SECRET = "s".repeat(48);
export const PASSWORD = "mat-khau-du-dai-123";

export async function createWorld(opts: { now?: () => number } = {}) {
  const t = await createTestDb();
  const db = t.db as unknown as Db;
  const box = createSecretBox(randomBytes(32).toString("base64"));
  const evidence = createEvidenceService({
    db,
    store: createMemoryBlobStore(),
  });
  const registry = createRegistry();
  registry.register(createDemoProvider({ now: () => new Date() }));
  registry.register(createSocialApiProvider({ apiKey: "-" }));

  // Mô hình giả, không ra mạng: đếm lượt gọi để test kiểm "bị chặn thì KHÔNG gọi mô hình". Mặc định lỗi mạng giả; `script`
  // đặt câu trả lời cho các lần gọi sau (null = quay lại lỗi).
  const modelCalls: string[] = [];
  let scripted: string | null = null;
  const model: ModelPort = {
    id: "attack-fake",
    model: "fake",
    local: true,
    host: "localhost",
    generate(req) {
      modelCalls.push(req.user);
      return scripted === null
        ? Promise.reject(new ModelError("model.network", "mô hình giả"))
        : Promise.resolve({ text: scripted });
    },
  };
  const script = (text: string | null) => {
    scripted = text;
  };
  const replyContext = createReplyContextBuilder({ db, evidence });
  const drafts = createDraftService({ db });

  const services = {
    workspaces: createWorkspaceService({ db }),
    accounts: createAccountService({ db, registry }),
    connections: createConnectionService({ db, box, registry }),
    threads: createThreadService({ db }),
    replyContext,
    replySources: createReplySourceService({ db, evidence }),
    modules: {
      read: (i: { workspaceId: string; actorId: string }) =>
        readModuleStates(db, i),
      set: (i: {
        workspaceId: string;
        actorId: string;
        id: string;
        enabled: boolean;
      }) => setModuleState(db, i),
    },
    retailStores: createStoreService(db),
    retailImport: createRetailImportService({ db }),
    drafts,
    aiDrafts: createAiDraftService({
      db,
      replyContext,
      proposals: createReplyProposalService({
        ai: createAiGateway({ db, model }),
      }),
      drafts,
    }),
    evidence,
    knowledge: createKnowledgeService({ db, evidence }),
    webhooks: createWebhookIngest({ db, box, now: opts.now, evidence }),
  };
  // Chỉ phần dịch vụ mà trang/action/route được kiểm dùng tới; thiếu dịch vụ nào thì test ném lỗi rõ ràng.
  const container = { db, registry, services } as unknown as Container;

  const auth = createAuth({
    db,
    secret: AUTH_SECRET,
    baseURL: "http://localhost:3000",
  });

  /** Đăng ký + đăng nhập thật, trả id người dùng và header mang cookie phiên (như trình duyệt gửi lên). */
  async function login(email: string) {
    await auth.api.signUpEmail({
      body: { name: email.split("@")[0]!, email, password: PASSWORD },
    });
    const { headers, response } = await auth.api.signInEmail({
      body: { email, password: PASSWORD },
      returnHeaders: true,
    });
    const cookie = headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    return { id: response.user.id, headers: new Headers({ cookie }) };
  }

  return { t, db, box, auth, container, services, login, modelCalls, script };
}

export type World = Awaited<ReturnType<typeof createWorld>>;

/** `notFound()`/`redirect()` của Next ném lỗi mang `digest`; đây là cách Next tự nhận ra chúng. */
export function nextSignal(e: unknown): "not_found" | "redirect" | null {
  const digest = (e as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string") return null;
  if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")) return "not_found";
  if (digest.startsWith("NEXT_REDIRECT")) return "redirect";
  return null;
}

/** Kết quả của một lời gọi: giá trị trả về, tín hiệu Next, hoặc lỗi khác. */
export async function outcome<T>(p: Promise<T>) {
  try {
    return { ok: true as const, value: await p };
  } catch (e) {
    return { ok: false as const, signal: nextSignal(e), error: e };
  }
}
