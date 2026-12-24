import { z } from "zod";

import { isValidMasterKey } from "../security/secret-box";

/**
 * Cấu hình đọc từ biến môi trường, kiểm lúc khởi động. Thêm biến: thêm vào `schema`, vào
 * `.env.example` và (nếu là bí mật) vào `SECRET_KEYS` — test so khớp ba nơi này.
 * Không biến nào ở đây mang tiền tố công khai `NEXT_PUBLIC_`: mọi thứ này chỉ ở server.
 */
const KEY_BYTES = 32;

/** Rỗng hoặc chỉ khoảng trắng coi như thiếu. */
const text = () =>
  z.preprocess(
    (v) =>
      typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v,
    z.string(),
  );

/**
 * URL trỏ vào dải link-local — 169.254.0.0/16, fe80::/10 (kể cả IPv4 ánh xạ IPv6 / NAT64) — nơi dịch vụ metadata đám mây
 * nằm (SSRF). Kiểm trên hostname ĐÃ chuẩn hoá bởi trình phân tích URL, nên dạng thập phân/hex/IPv6 đều quy về một dạng.
 * Không điểm cuối API hợp lệ nào nằm ở đây; loopback/mạng riêng KHÔNG chặn (Ollama cục bộ, proxy nội bộ là cấu hình hợp lệ).
 * Chỉ chặn IP viết thẳng: tên miền phân giải ra link-local không bắt được ở đây.
 */
export function isLinkLocalUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const host = new URL(value).hostname.toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (v4) return v4[1] === "169" && v4[2] === "254";
  if (!host.startsWith("[")) return false;
  const v6 = host.slice(1, -1);
  return (
    /^fe[89ab][0-9a-f]:/.test(v6) ||
    /^(?:::ffff:|64:ff9b::)a9fe:[0-9a-f]{1,4}$/.test(v6)
  );
}
const LINK_LOCAL_MSG = "không được trỏ vào địa chỉ link-local/metadata";

const optional = <T extends z.ZodType>(value: T) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : v),
    value.optional(),
  );

const baseSchema = z.object({
  DATABASE_URL: text().refine(
    (v) => URL.canParse(v) && /^postgres(ql)?:\/\//.test(v),
    "phải là URL postgres://",
  ),
  BETTER_AUTH_SECRET: text().pipe(z.string().min(32, "tối thiểu 32 ký tự")),
  // F-005/AC-04: URL công khai phải là https; http chỉ cho máy cục bộ (dev). Cookie phiên `__Host-` cần Secure.
  BETTER_AUTH_URL: text()
    .pipe(z.url({ protocol: /^https?$/ }))
    .refine((v) => {
      if (!URL.canParse(v)) return true; // định dạng sai đã bị z.url() báo
      const u = new URL(v);
      return (
        u.protocol === "https:" ||
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      );
    }, "phải là https (http chỉ cho localhost)"),
  /** Khoá chủ của kho khoá nhà cung cấp: base64 của đúng 32 byte. */
  APP_SECRET_KEY: text().refine(
    isValidMasterKey,
    `phải là base64 chuẩn của ${KEY_BYTES} byte`,
  ),
  NODE_ENV: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.enum(["development", "test", "production"]).default("development"),
  ),
  /** Header do reverse proxy đặt chứa IP client (vd `x-real-ip`); bỏ trống = mặc định của thư viện. */
  CLIENT_IP_HEADER: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z
      .string()
      .regex(/^[A-Za-z0-9-]{1,64}$/, "tên header không hợp lệ")
      .optional(),
  ),
  /** Hạn mức đăng nhập/đăng ký mỗi IP mỗi phút. */
  AUTH_RATE_LIMIT_PER_MIN: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : undefined),
    z.number().int().min(1).max(10_000).default(10),
  ),
  /** `false` để tắt worker nền trong tiến trình này (chạy riêng hoặc khi debug). */
  RUN_WORKERS: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.enum(["true", "false"]).default("true"),
  ),
  /** Thư mục volume chứa nội dung kho bằng chứng (ADR-0004); phải bền và được sao lưu cùng Postgres. */
  BLOB_DIR: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.string().min(1).max(500).default("./.data/blobs"),
  ),
  /**
   * Khoá hệ thống cho GỬI TIN THẬT (H3, `outbound_messages live=false`): mặc định `false`. Gửi thật còn cần owner bật
   * `outbound_enabled` của workspace — hai khoá độc lập. Tắt là mọi hành động đã xếp hàng giữ nguyên, không gửi gì.
   */
  OUTBOUND_LIVE: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.enum(["true", "false"]).default("false"),
  ),
  /**
   * AI (H6, H7): TẮT khi `AI_BASE_URL` trống. Điểm cuối tương thích OpenAI (`/chat/completions`): Ollama/vLLM cục bộ hoặc
   * dịch vụ đám mây. Điểm cuối không phải máy cục bộ chỉ được dùng khi owner bật `ai_cloud_enabled` của workspace.
   */
  AI_BASE_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z
      .url({ protocol: /^https?$/ })
      .refine((v) => !isLinkLocalUrl(v), LINK_LOCAL_MSG)
      .optional(),
  ),
  AI_MODEL: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.string().min(1).max(200).optional(),
  ),
  /** Khoá API của điểm cuối AI (bí mật); bỏ trống với điểm cuối cục bộ không cần khoá. */
  AI_API_KEY: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    z.string().min(1).max(500).optional(),
  ),
  /** Nền giao việc tắt mặc định; không liên quan cờ gửi trả lời khách OUTBOUND_LIVE. */
  AGENT_TASKS_ENABLED: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : v),
    z.enum(["true", "false"]).default("false"),
  ),
  /** Một runtime/profile dành riêng cho đúng workspace này trong nền đầu tiên. */
  HERMES_WORKSPACE_ID: optional(z.uuid()),
  HERMES_BASE_URL: optional(
    z
      .url({ protocol: /^https?$/ })
      .refine((v) => !isLinkLocalUrl(v), LINK_LOCAL_MSG)
      .refine((v) => {
        const u = new URL(v);
        return (
          !u.username &&
          !u.password &&
          !u.search &&
          !u.hash &&
          (u.protocol === "https:" ||
            ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
        );
      }, "chỉ HTTPS hoặc HTTP loopback; không userinfo/query/fragment"),
  ),
  HERMES_API_KEY: optional(z.string().min(32).max(512)),
  /** Nhãn deployment/profile đã cấu hình; đổi nhãn hoặc khoá làm scope khác, không tự chạy lại task cũ. */
  HERMES_RUNTIME_ID: optional(
    z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
  ),
  TELEGRAM_BOT_ID: optional(z.string().regex(/^[1-9]\d{0,19}$/)),
  TELEGRAM_BOT_TOKEN: optional(
    z
      .string()
      .max(512)
      .regex(/^[1-9]\d{0,19}:[A-Za-z0-9_-]{20,}$/),
  ),
  TELEGRAM_WEBHOOK_SECRET: optional(
    z
      .string()
      .min(32)
      .max(256)
      .regex(/^[A-Za-z0-9_-]+$/),
  ),
  /**
   * Mọi yêu cầu tới mạng xã hội phải đi qua `SOCIAL_PROXY_URL` (F-011). Mặc định BẬT: thiếu hoặc hỏng proxy thì chặn, không
   * nối thẳng. `false` = nối thẳng.
   */
  SOCIAL_PROXY_ENABLED: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : v),
    z.enum(["true", "false"]).default("true"),
  ),
  /** Proxy hoặc cổng proxy của VPN: `http://`, `https://` hoặc `socks5://`, có thể kèm `tên:mật khẩu@` (bí mật). */
  SOCIAL_PROXY_URL: optional(
    z
      .url({ protocol: /^(https?|socks5)$/ })
      .refine((v) => !isLinkLocalUrl(v), LINK_LOCAL_MSG)
      .refine((v) => {
        const u = new URL(v);
        try {
          // Ký tự `%` chưa mã hoá làm hỏng lúc dựng đường ra; phải dừng ở đây để nêu được tên biến.
          decodeURIComponent(u.username + u.password);
        } catch {
          return false;
        }
        return (
          u.hostname !== "" &&
          (u.pathname === "" || u.pathname === "/") &&
          !u.search &&
          !u.hash
        );
      }, "chỉ gồm giao thức, tài khoản, máy và cổng"),
  ),
  SOCIALAPI_BASE_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined),
    // Chỉ https: khoá API không bao giờ được gửi qua kênh không mã hoá (BASE-SEC-004).
    z
      .url({ protocol: /^https$/ })
      .refine((v) => !isLinkLocalUrl(v), LINK_LOCAL_MSG)
      .default("https://api.social-api.ai/v1"),
  ),
});

/** Có điểm cuối AI thì phải có mô hình (không đoán mô hình mặc định). */
const schema = baseSchema
  .refine((e) => e.AI_BASE_URL === undefined || e.AI_MODEL !== undefined, {
    message: "AI_MODEL bắt buộc khi đặt AI_BASE_URL",
    path: ["AI_MODEL"],
  })
  .superRefine((e, ctx) => {
    if (e.AGENT_TASKS_ENABLED !== "true") return;
    for (const key of [
      "HERMES_WORKSPACE_ID",
      "HERMES_BASE_URL",
      "HERMES_API_KEY",
      "HERMES_RUNTIME_ID",
      "TELEGRAM_BOT_ID",
      "TELEGRAM_BOT_TOKEN",
      "TELEGRAM_WEBHOOK_SECRET",
    ] as const) {
      if (!e[key])
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "bắt buộc khi bật giao việc",
        });
    }
    if (
      e.TELEGRAM_BOT_ID &&
      e.TELEGRAM_BOT_TOKEN &&
      e.TELEGRAM_BOT_TOKEN.split(":")[0] !== e.TELEGRAM_BOT_ID
    )
      ctx.addIssue({
        code: "custom",
        path: ["TELEGRAM_BOT_ID"],
        message: "ID bot không khớp token",
      });
  });

export type Env = z.infer<typeof baseSchema>;
export const ENV_KEYS = Object.keys(baseSchema.shape) as (keyof Env)[];

/** Biến bí mật: bị che khi in/dump. DATABASE_URL tính là bí mật vì chứa mật khẩu. */
export const SECRET_KEYS = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "APP_SECRET_KEY",
  "AI_API_KEY",
  "HERMES_API_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "SOCIAL_PROXY_URL",
] as const satisfies readonly (keyof Env)[];

/** Chỉ mang TÊN biến sai, không mang giá trị: thông báo của nó an toàn để in/log. */
export class ConfigError extends Error {
  constructor(readonly keys: string[]) {
    super(
      `Cấu hình không hợp lệ hoặc thiếu: ${keys.join(", ")} (xem .env.example)`,
    );
    this.name = "ConfigError";
  }
}

export function loadEnv(env: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(env);
  if (parsed.success) return parsed.data;
  // Cố ý bỏ message/received của Zod: chúng có thể kèm giá trị bí mật.
  const keys = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))];
  throw new ConfigError(keys);
}

/** Dùng lúc khởi động tiến trình: sai thì in tên biến ra stderr và thoát mã 1. */
export function loadEnvOrExit(
  env: Record<string, string | undefined>,
  io: { exit: (code: number) => never; stderr: (text: string) => void } = {
    exit: (code) => process.exit(code),
    stderr: (text) => process.stderr.write(text),
  },
): Env {
  try {
    return loadEnv(env);
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    io.stderr(`${e.message}\n`);
    return io.exit(1);
  }
}

/** Nơi DUY NHẤT của mã ứng dụng đọc `process.env` (tests/config/hygiene.test.ts giữ luật này). */
export const processEnv = (): Record<string, string | undefined> => process.env;

/** Có kiểm cấu hình ngay khi tiến trình khởi động không: server Node thật, không phải lúc `next build`. */
export function shouldValidateAtStartup(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.NEXT_RUNTIME === "nodejs" && env.NEXT_PHASE !== "phase-production-build"
  );
}

/** Bản in/dump an toàn của cấu hình. */
export function redactEnv(env: Env): Record<string, string> {
  const secrets = new Set<string>(SECRET_KEYS);
  return Object.fromEntries(
    Object.entries(env).map(([k, v]) => [
      k,
      secrets.has(k) ? "***" : String(v),
    ]),
  );
}
