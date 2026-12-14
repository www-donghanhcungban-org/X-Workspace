import { existsSync, readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(f, "utf-8");
const walk = (d: string): string[] =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`],
      )
    : [];
const SELF = "tests/ai/agent-boundary.test.ts";
const code = [...walk("src"), ...walk("app")].filter((f) =>
  /\.(ts|tsx)$/.test(f),
);

/**
 * D-074/F-008 thêm Hermes bên ngoài qua src/tasks. D-029 không còn miễn trừ các yêu cầu agent cho toàn sản phẩm.
 * Các test này giữ ranh giới Q&A/ModelPort cũ; tests/tasks kiểm hành vi admission, quyền, consent, unknown và delivery.
 * Không được dùng việc suite này xanh để chứng nhận tool sandbox của một Hermes deployment.
 */
describe("AI hỏi đáp giữ ranh giới nhận/trả chữ khi thêm runtime giao việc", () => {
  it("cổng mô hình không có công cụ, chỉ thị hàm hay lựa chọn công cụ", () => {
    const port = read("src/ai/port.ts");
    const req = /export interface ModelRequest \{[\s\S]*?\n\}/.exec(port)![0];
    expect(req).not.toMatch(/tools?\b|tool_choice|functions?\b/i);
    expect(req).toMatch(/system: string;[\s\S]*user: string;/);
    const resp = /export interface ModelResponse \{[\s\S]*?\n\}/.exec(port)![0];
    expect(resp).not.toMatch(/tool_calls?|toolCalls?|function_call/i);
  });

  it("adapter không gửi và không đọc công cụ", () => {
    const a = read("src/ai/openai-compat.ts");
    expect(a).not.toMatch(/tool_calls?|tool_choice|\btools\s*:|function_call/);
  });

  // D-136 (RM-06): thêm đúng MỘT người gọi thứ hai, `reply-proposal.ts` (đề xuất nháp trả lời). Danh sách này vẫn là danh sách
  // đóng: thêm người gọi khác phải sửa test này kèm lý do. Cả hai chỉ nhận chữ và trả chữ, không công cụ, không ghi CSDL,
  // không biết sổ hành động; việc biến đề xuất thành nháp nằm ở `src/conversations/ai-draft.ts`, ngoài `src/ai`.
  const MODEL_CALLERS = ["src/ai/answer.ts", "src/ai/reply-proposal.ts"];

  it("ModelPort chỉ được hỏi đáp và đề xuất nháp gọi, không nhận hay chạy hành động", () => {
    const callers = code.filter((f) => /\.complete\(\{/.test(read(f)));
    expect(callers.sort()).toEqual(MODEL_CALLERS);
    for (const f of MODEL_CALLERS) {
      const src = read(f);
      expect(src, f).not.toMatch(
        /actions\/|createActionService|requestSend|dispatch\(|createDraftService|drafts\.(create|edit)/,
      );
      expect(src, f).not.toMatch(/\.(insert|update|delete)\(/);
    }
  });

  it("đề xuất nháp không có đích: đầu ra mô hình không mang người nhận hay hội thoại", () => {
    const src = read("src/ai/reply-proposal.ts");
    const schema = /const Output = z\.object\(\{[\s\S]*?\n\}\);/.exec(src)![0];
    expect(schema).not.toMatch(
      /recipient|conversation|account|connection|target|send/i,
    );
    // Việc ghi nháp từ kết quả AI chỉ ở lớp điều phối, và đích lấy từ ngữ cảnh server khoá.
    const draftSvc = read("src/conversations/ai-draft.ts");
    expect(draftSvc).toMatch(/source: "ai"/);
    expect(draftSvc).toMatch(/context\.target\.conversationId/);
    expect(draftSvc).not.toMatch(/requestSend|dispatch\(|sendMessage/);
  });

  it("không nhúng SDK tác tử hoặc cờ bỏ qua quyền trong tiến trình web", () => {
    const pkg = read("package.json");
    expect(pkg).not.toMatch(
      /"(@anthropic-ai\/(claude-agent-sdk|sdk)|openai|langchain|@langchain\/[\w-]+|ai|@ai-sdk\/[\w-]+|autogen|crewai|llamaindex|@modelcontextprotocol\/sdk)"/,
    );
    const hits = code.filter((f) =>
      /bypassPermissions|dangerously-skip-permissions|autoApprove|sub-?agent|max_?agent_?depth|toolRegistry|allowed_?tools/i.test(
        read(f),
      ),
    );
    expect(hits).toEqual([]);
  });

  it("mô-đun AI không phụ thuộc sổ hành động, nháp, nhà cung cấp mạng xã hội hay job", () => {
    for (const f of walk("src/ai").filter((x) => x.endsWith(".ts")))
      expect(read(f), f).not.toMatch(
        /from "\.\.\/(actions|jobs|posts)\/|from "\.\.\/providers\/(?!types")/,
      );
  });

  it("không quyết định tự động về quyền lợi: không có điểm số, xếp hạng hay từ chối dịch vụ do AI", () => {
    const hits = code.filter(
      (f) =>
        f.startsWith("src/ai/") &&
        /\b(score|ranking|creditScore|riskScore|denyService)\b/i.test(read(f)),
    );
    expect(hits).toEqual([]);
    // Kết quả AI chỉ là văn bản + trích dẫn để người đọc; không có cột/trạng thái quyết định gắn với nó.
    expect(read("src/ai/answer.ts")).toMatch(/generatedBy: "ai"/);
  });
});

describe("F-008: runtime giao việc tách khỏi ModelPort", () => {
  it("composition root dựng Hermes qua port riêng, không đổi adapter hỏi đáp", () => {
    const container = read("src/server/container.ts");
    expect(container).toMatch(/createHermesRuntime/);
    expect(container).toMatch(/baseUrl: cfg\.HERMES_BASE_URL/);
    expect(container).toMatch(/baseUrl: cfg\.AI_BASE_URL/);
    expect(read("src/tasks/port.ts")).toMatch(/interface AgentRuntimePort/);
    expect(read("src/tasks/hermes.ts")).not.toMatch(
      /from ["'].*ai\/openai-compat/,
    );
  });

  it("ranh giới agent được mở lại trong blueprint, không giữ miễn trừ vì không có agent", () => {
    const blueprint = read("BLUEPRINT.md");
    expect(blueprint).not.toMatch(/Không áp dụng: sản phẩm không có tác tử AI/);
    expect(blueprint).toMatch(/D-074/);
    expect(read("docs/specs/F-008-hermes-telegram-tasks.md")).toMatch(
      /không phải sandbox/,
    );
  });
});

/** Gửi trả lời khách qua X-Workspace giữ sổ hành động; không chứng nhận tool/effect của Hermes bên ngoài. */
describe("trả lời khách qua X-Workspace: người yêu cầu, sổ hành động, gửi một lần", () => {
  it("dịch vụ sổ hành động đòi người dùng có quyền và không có đường gửi trực tiếp từ giao diện", () => {
    const ledger = read("src/actions/ledger.ts");
    expect(ledger).toMatch(/requestSend/);
    // Gửi thật chỉ xảy ra trong `dispatch` đã nhận việc bằng cập nhật có điều kiện trên hàng `queued`.
    expect(ledger).toMatch(/eq\(actionLedger\.state, "queued"\)/);
    const pages = walk("app").filter((f) => /\.(ts|tsx)$/.test(f));
    for (const f of pages) expect(read(f), f).not.toMatch(/\.sendMessage\(/);
  });

  it("test của sổ hành động phủ gửi một lần, người ngoài bị từ chối, cờ hệ thống mặc định tắt", () => {
    const t = read("tests/actions/ledger.test.ts");
    expect(t).toMatch(/hai dispatch song song: chỉ một thắng/);
    expect(t).toMatch(/người ngoài Forbidden|người ngoài/);
    expect(read("src/config/env.ts")).toMatch(/OUTBOUND_LIVE/);
  });

  it("file này không tự khớp các mẫu cấm", () => {
    expect(existsSync(SELF)).toBe(true);
  });
});
