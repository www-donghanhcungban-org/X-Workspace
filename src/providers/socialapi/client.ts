import type { ZodType } from "zod";

import { secondsToMs } from "@/src/format/units";
import { SocialProxyError } from "@/src/security/social-fetch";

export const SOCIALAPI_BASE_URL = "https://api.social-api.ai/v1";

/** Lỗi từ SocialAPI hoặc từ phía client (mã bắt đầu bằng `client.`). */
export class SocialApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
    /** Giây, từ header Retry-After (429/503). */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "SocialApiError";
  }
}

export interface SocialApiClientOptions {
  apiKey: string;
  /** Tiêm được để test không gọi mạng. */
  fetch?: typeof fetch;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  /** Số lần thử lại tối đa khi 429 có Retry-After. */
  maxRetries?: number;
  /**
   * AC-RM-12, D-165: POST chỉ thử lại nếu 429 xác nhận chưa có tác động và có Retry-After.
   * Một lượt claim có thể tạo tới 1 + maxPostRetries yêu cầu mạng.
   */
  maxPostRetries?: number;
  /** Trần thời gian chờ mỗi lần thử lại. */
  maxWaitMs?: number;
  /** Timeout cho MỖI lần gọi (kết nối + đọc body); mặc định 15 giây. */
  timeoutMs?: number;
}

export type Query = Record<string, string | number | undefined | null>;

export interface SocialApiClient {
  get<T>(path: string, schema: ZodType<T>, query?: Query): Promise<T>;
  post<T>(path: string, body: unknown, schema: ZodType<T>): Promise<T>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

function toQuery(query: Query = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/**
 * Đoạn đường dẫn mà trình phân tích URL (WHATWG) coi là "." hoặc ".." — kể cả dạng `%2e`. `encodeURIComponent` để nguyên
 * dấu chấm, nên mã định danh `..` từ nhà cung cấp sẽ biến `/inbox/conversations/../messages` thành `/inbox/messages`.
 */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

async function toApiError(res: Response): Promise<SocialApiError> {
  let code = `http.${res.status}`;
  let message = `${res.status} ${res.statusText}`.trim();
  let requestId: string | undefined;
  try {
    // Envelope: { error: { code, message, meta }, request_id } (theo repo tham chiếu).
    const env = JSON.parse(await res.text()) as {
      error?: { code?: string; message?: string };
      request_id?: string;
    };
    if (typeof env.error?.code === "string") code = env.error.code;
    message = env.error?.message ?? message;
    requestId = env.request_id;
  } catch {
    // body không phải JSON: giữ mã http.<status>
  }
  // Chỉ nhận số giây nguyên không âm; dạng ngày HTTP hay giá trị lạ coi như không có (không thử lại).
  const raw = res.headers.get("Retry-After")?.trim();
  const retryAfter =
    raw !== undefined && /^\d{1,9}$/.test(raw) ? Number(raw) : undefined;
  return new SocialApiError(message, res.status, code, requestId, retryAfter);
}

/** D-165: cùng một điều kiện cho cả thử lại POST và kết luận chưa gửi ở lần cuối.
 * https://docs.social-api.ai/guides/rate-limits.md (2026-12-17). Không bao gồm platform.*.rate_limit.
 */
export function isUnsentRateLimit(code: string): boolean {
  return (
    code === "ratelimit.exceeded" ||
    code === "publishing.velocity_limit" ||
    /^platform\.[a-z0-9_]+\.throttled$/.test(code) ||
    /^messaging\.[a-z0-9_]+$/.test(code)
  );
}

export function createSocialApiClient(
  opts: SocialApiClientOptions,
): SocialApiClient {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl ?? SOCIALAPI_BASE_URL;
  const sleep = opts.sleep ?? defaultSleep;
  const maxRetries = opts.maxRetries ?? 2;
  const maxPostRetries = Math.min(opts.maxPostRetries ?? 1, maxRetries);
  const maxWaitMs = opts.maxWaitMs ?? 30_000;
  const timeoutMs = opts.timeoutMs ?? 15_000;

  async function request<T>(
    method: "GET" | "POST",
    path: string,
    schema: ZodType<T>,
    body?: unknown,
    query?: Query,
  ): Promise<T> {
    const key = opts.apiKey.trim();
    if (!key)
      throw new SocialApiError("Chưa nhập API key.", 0, "client.no_api_key");
    if (
      path
        .split("?")[0]!
        .split("/")
        .some((s) => DOT_SEGMENT.test(s))
    )
      throw new SocialApiError(
        "Đường dẫn chứa đoạn chấm (. hoặc ..).",
        0,
        "client.invalid_path",
      );

    const retryLimit = method === "POST" ? maxPostRetries : maxRetries;
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        res = await doFetch(`${base}${path}${toQuery(query)}`, {
          method,
          headers: {
            Authorization: `Bearer ${key}`,
            Accept: "application/json",
            ...(body !== undefined && { "Content-Type": "application/json" }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal,
          // Không theo chuyển hướng (SSRF): API trả 3xx là bất thường; theo nó có thể chạm dịch vụ nội bộ.
          redirect: "error",
        });
      } catch (e) {
        // Dừng ở proxy: yêu cầu chưa tới SocialAPI, khác với đứt kết nối giữa chừng.
        if (e instanceof SocialProxyError)
          throw new SocialApiError(e.message, 0, `client.${e.code}`);
        // Không đưa nội dung lỗi gốc vào thông báo: nó có thể chứa URL/header có khoá.
        if (signal.aborted) {
          throw new SocialApiError(
            "SocialAPI không phản hồi kịp.",
            0,
            "client.timeout",
          );
        }
        throw new SocialApiError(
          "Không kết nối được tới SocialAPI.",
          0,
          "client.network",
        );
      }

      if (!res.ok) {
        const err = await toApiError(res);
        // Chỉ thử lại khi API nói rõ chờ bao lâu: không tự đoán rồi dội thêm tải.
        if (
          res.status === 429 &&
          err.retryAfter !== undefined &&
          (method === "GET" || isUnsentRateLimit(err.code)) &&
          attempt < retryLimit
        ) {
          const delayMs = secondsToMs(err.retryAfter);
          // D-195: không phát lại lệnh ghi sớm hơn Retry-After.
          if (method === "POST" && !(delayMs <= maxWaitMs)) throw err;
          await sleep(Math.min(delayMs, maxWaitMs));
          continue;
        }
        throw err;
      }

      let data: unknown;
      try {
        data = JSON.parse(await res.text());
      } catch {
        throw new SocialApiError(
          "Phản hồi không phải JSON.",
          res.status,
          "client.invalid_response",
        );
      }
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        throw new SocialApiError(
          "Phản hồi SocialAPI sai hình dạng.",
          res.status,
          "client.invalid_response",
        );
      }
      return parsed.data;
    }
  }

  return {
    get: (path, schema, query) =>
      request("GET", path, schema, undefined, query),
    post: (path, body, schema) => request("POST", path, schema, body ?? {}),
  };
}
