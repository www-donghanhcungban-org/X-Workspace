/** Kiểm token và quyền đọc một Page trước khi dùng kết nối. Không ghi token hoặc phản hồi lỗi vào log. */
export class FacebookProbeError extends Error {
  constructor(
    readonly code:
      | "invalid_input"
      | "page_mismatch"
      | "denied"
      | "unavailable"
      | "invalid_response",
  ) {
    super(`Không xác minh được Facebook Page (${code})`);
    this.name = "FacebookProbeError";
  }
}

export async function probeFacebookPage(input: {
  pageId: string;
  accessToken: string;
  fetch?: typeof fetch;
}): Promise<void> {
  if (
    !/^[0-9]{1,32}$/.test(input.pageId) ||
    !input.accessToken ||
    /\s/.test(input.accessToken)
  ) {
    throw new FacebookProbeError("invalid_input");
  }
  const request = input.fetch ?? fetch;
  async function get(path: string): Promise<unknown> {
    let response: Response;
    try {
      response = await request(`https://graph.facebook.com/v27.0/${path}`, {
        headers: { Authorization: `Bearer ${input.accessToken}` },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new FacebookProbeError("unavailable");
    }
    if (!response.ok) {
      let graphCode: unknown;
      let isTransient = false;
      try {
        const payload: unknown = await response.json();
        if (payload && typeof payload === "object" && "error" in payload) {
          const error = payload.error;
          if (error && typeof error === "object") {
            if ("code" in error) graphCode = error.code;
            if ("is_transient" in error)
              isTransient = error.is_transient === true;
          }
        }
      } catch (error) {
        if (!(error instanceof SyntaxError))
          throw new FacebookProbeError("unavailable");
        // Có thể không có JSON; không lưu hoặc tiết lộ nội dung lỗi.
      }
      const temporary =
        isTransient ||
        (typeof graphCode === "number" &&
          [1, 2, 4, 17, 32, 341, 368, 613, 80001, 80006].includes(graphCode));
      throw new FacebookProbeError(
        response.status >= 400 &&
          response.status < 500 &&
          response.status !== 408 &&
          response.status !== 429 &&
          !temporary
          ? "denied"
          : "unavailable",
      );
    }
    try {
      return await response.json();
    } catch (error) {
      throw new FacebookProbeError(
        error instanceof SyntaxError ? "invalid_response" : "unavailable",
      );
    }
  }
  const page = await get("me?fields=id");
  if (
    !page ||
    typeof page !== "object" ||
    !("id" in page) ||
    typeof page.id !== "string"
  ) {
    throw new FacebookProbeError("invalid_response");
  }
  if (page.id !== input.pageId) throw new FacebookProbeError("page_mismatch");
  const conversations = await get(`${input.pageId}/conversations?limit=1`);
  if (
    !conversations ||
    typeof conversations !== "object" ||
    !("data" in conversations) ||
    !Array.isArray(conversations.data)
  ) {
    throw new FacebookProbeError("invalid_response");
  }
}
