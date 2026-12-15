import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { AUDIT_ACTIONS } from "@/src/audit/record";
import { ForbiddenError } from "@/src/auth/errors";
import { handleError } from "@/src/http/errors";
import { createLogger } from "@/src/log/logger";
import {
  logSecurityEvent,
  SECURITY_EVENTS,
  securityEventFields,
} from "@/src/log/security-events";
import { ValidationError } from "@/src/providers/types";

const doc = readFileSync("docs/security/security-events.md", "utf-8");
const schema = JSON.parse(
  readFileSync("docs/security/security-event.schema.json", "utf-8"),
) as {
  required: string[];
  properties: Record<string, { enum?: string[]; pattern?: string }>;
};

const names = (section: string) =>
  [...section.matchAll(/^\| `([a-z_.]+)`\s+\|/gm)].map((m) => m[1]!).sort();
const [, sec1 = "", sec2 = ""] = doc.split(/^## \d\. /m);

function capture() {
  const lines: Record<string, unknown>[] = [];
  const log = createLogger({
    service: "t",
    version: "0",
    env: "test",
    write: (l) => lines.push(JSON.parse(l) as Record<string, unknown>),
  });
  return { lines, log };
}

/** Kiểm một dòng log theo schema (đủ trường bắt buộc, enum, mẫu). */
function validate(line: Record<string, unknown>) {
  for (const k of schema.required) expect(line, k).toHaveProperty(k);
  for (const [k, def] of Object.entries(schema.properties)) {
    const v = line[k];
    if (def.enum && v !== undefined) expect(def.enum, k).toContain(v);
    if (def.pattern && typeof v === "string")
      expect(v, k).toMatch(new RegExp(def.pattern));
    const max = (def as { maxLength?: number }).maxLength;
    if (max !== undefined && typeof v === "string")
      expect(v.length, `${k} dài quá maxLength`).toBeLessThanOrEqual(max);
  }
}

describe("sự kiện bảo mật (SEC-LOG-001/002)", () => {
  it("bảng docs/security/security-events.md khớp danh sách sự kiện và hành động audit trong mã", () => {
    expect(names(sec1)).toEqual([...SECURITY_EVENTS].sort());
    expect(names(sec2)).toEqual([...AUDIT_ACTIONS].sort());
  });

  it("mỗi sự kiện sinh đúng một dòng log có đủ trường chuẩn, timestamp UTC", () => {
    for (const event of SECURITY_EVENTS) {
      const { lines, log } = capture();
      logSecurityEvent(log, {
        event,
        outcome: "denied",
        actor: "u1",
        targetType: "workspace",
        targetId: "w1",
        sourceIp: "203.0.113.9",
        userAgent: "UA/1.0",
        requestId: "r1",
      });
      expect(lines, event).toHaveLength(1);
      validate(lines[0]!);
      expect(lines[0]).toMatchObject({
        event,
        actor: "u1",
        target_type: "workspace",
        target_id: "w1",
        outcome: "denied",
        source_ip: "203.0.113.9",
        user_agent: "UA/1.0",
        request_id: "r1",
        level: "warn",
      });
    }
  });

  it("trường chưa biết ghi null (không bỏ trống), actor mặc định anonymous; thành công mức info", () => {
    const f = securityEventFields({
      event: "auth.login_failed",
      outcome: "denied",
    });
    expect(f).toMatchObject({
      actor: "anonymous",
      target_type: null,
      source_ip: null,
      user_agent: null,
      request_id: null,
    });
    const { lines, log } = capture();
    logSecurityEvent(log, {
      event: "auth.login_succeeded",
      outcome: "success",
    });
    expect(lines[0]).toMatchObject({ level: "info" });
    validate(lines[0]!);
  });

  it("user-agent bị cắt 256 ký tự và ký tự điều khiển bị escape (chống log injection)", () => {
    const { lines, log } = capture();
    logSecurityEvent(log, {
      event: "input.invalid",
      outcome: "denied",
      userAgent: "A".repeat(400) + '\n{"fake":1}',
    });
    expect((lines[0]!.user_agent as string).length).toBeLessThanOrEqual(256);
    validate(lines[0]!);
    const { lines: l2, log: log2 } = capture();
    logSecurityEvent(log2, {
      event: "input.invalid",
      outcome: "denied",
      userAgent: "x\ny",
    });
    expect(l2[0]!.user_agent).toBe("x\\ny");
  });

  it("trần độ dài tính trên chuỗi ĐÃ GHI: UA nhiều tab/xuống dòng không nở quá 256; request_id do client gửi bị cắt ở 128 (AUD-SEC-020)", () => {
    const { lines, log } = capture();
    logSecurityEvent(log, {
      event: "input.invalid",
      outcome: "denied",
      userAgent: "\t".repeat(300),
      requestId: "r".repeat(8000),
    });
    const l = lines[0]!;
    expect((l.user_agent as string).length).toBe(256);
    expect(l.user_agent).toBe("\\t".repeat(128));
    expect((l.request_id as string).length).toBe(128);
    validate(l);
    // Thoát xuống dòng trong request_id (log injection) và không còn ký tự điều khiển thật nào trong dòng.
    const inj = capture();
    logSecurityEvent(inj.log, {
      event: "input.invalid",
      outcome: "denied",
      requestId: 'a\n{"level":"fatal"}',
    });
    expect(inj.lines[0]!.request_id).toBe('a\\n{"level":"fatal"}');
    expect(inj.lines).toHaveLength(1);
    // UUID do server cấp được giữ nguyên, kể cả khi trông giống số điện thoại.
    const u = capture();
    logSecurityEvent(u.log, {
      event: "input.invalid",
      outcome: "denied",
      requestId: "01234567-89ab-4234-8234-123456789012",
    });
    expect(u.lines[0]!.request_id).toBe("01234567-89ab-4234-8234-123456789012");
    validate(u.lines[0]!);
  });

  it("đầu vào đối kháng: dòng log THẬT (qua logger) luôn ≤ trần, không đổi sau lần thoát thứ hai, UA/mã yêu cầu cùng quy tắc (review #185)", () => {
    const cases: string[] = [
      "&sig=\t".repeat(50), // thoát tab xong thì lần che sau nuốt thành [REDACTED] và nở ra
      "a".repeat(250) + "?sig=x", // cắt giữa cụm che
      "a".repeat(120) + "?sig=x",
      "a".repeat(253) + "\u0001", // cắt giữa chuỗi thoát \u0001
      "a" + "😀".repeat(200), // cắt giữa cặp surrogate
      "\t".repeat(200),
      "x@example.com ".repeat(40),
      "0912 345 678 ".repeat(40),
    ];
    for (const raw of cases) {
      const { lines, log } = capture();
      logSecurityEvent(log, {
        event: "input.invalid",
        outcome: "denied",
        userAgent: raw,
        requestId: raw,
      });
      const l = lines[0]!;
      validate(l); // gồm maxLength 256 / 128
      for (const k of ["user_agent", "request_id"] as const) {
        const v = l[k] as string;
        // Đứng yên: log thêm một lần nữa chính giá trị đã ghi thì không đổi gì.
        const again = capture();
        again.log.info("x", { [k]: v });
        expect(again.lines[0]![k], `${k} đổi ở lần thoát thứ hai`).toBe(v);
        // Đường lùi `[TRUNCATED]` chỉ là phao cứu sinh: các ca này phải được xử lý bằng đường thường.
        expect(v).not.toBe("[TRUNCATED]");
        expect(v.length).toBeGreaterThan(0);
        // Không còn ký tự điều khiển thật, không còn email/số điện thoại thô.
        expect(v).not.toMatch(/[\u0000-\u001f\u007f]/);
        expect(v).not.toMatch(/@example\.com|0912 345 678/);
        // Không còn surrogate lẻ.
        expect(v).not.toMatch(
          /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/,
        );
      }
    }
    // Phần sau một bí mật trong query bị che theo, không giữ lại đuôi.
    const t = capture();
    logSecurityEvent(t.log, {
      event: "input.invalid",
      outcome: "denied",
      userAgent: "?token=abc\tMozilla-rest",
    });
    expect(t.lines[0]!.user_agent).toBe("?token=[REDACTED]");
  });

  it("chi phí không phụ thuộc độ dài đầu vào: UA 16000 ký tự không đắt hơn UA 4000 (regex che email của logger là bình phương; webhook không cần đăng nhập, review #185)", () => {
    const cost = (n: number) => {
      const ua = "a".repeat(n);
      const { log } = capture();
      let best = Infinity;
      for (let i = 0; i < 6; i++) {
        const t = performance.now();
        logSecurityEvent(log, {
          event: "webhook.signature_invalid",
          outcome: "denied",
          userAgent: ua,
          requestId: ua,
        });
        best = Math.min(best, performance.now() - t);
      }
      return best;
    };
    cost(4000); // làm nóng
    const small = cost(4000);
    const big = cost(16000);
    // Bản không cắt thô trước: big ≈ 16 × small (≈ 240 ms so với 15 ms). Có cắt thô: hai số ngang nhau.
    expect(big).toBeLessThan(small * 4 + 5);
  });

  it("handleError: 403 ghi authz.denied, 422 ghi input.invalid, lỗi khác không ghi sự kiện bảo mật", () => {
    const a = capture();
    handleError(new ForbiddenError(), {
      log: a.log,
      requestId: "req-1",
      who: { actor: "u9", sourceIp: "198.51.100.1", userAgent: "ua" },
    });
    expect(a.lines.find((l) => l.event === "authz.denied")).toMatchObject({
      actor: "u9",
      source_ip: "198.51.100.1",
      request_id: "req-1",
      outcome: "denied",
    });
    const b = capture();
    handleError(new ValidationError("x"), { log: b.log, requestId: "r2" });
    expect(b.lines.find((l) => l.event === "input.invalid")).toBeDefined();
    const c = capture();
    handleError(new Error("boom"), { log: c.log, requestId: "r3" });
    expect(c.lines.some((l) => l.security_event === true)).toBe(false);
  });

  it("sự kiện đăng nhập được phát từ hook xác thực (đủ ba loại)", () => {
    const src = readFileSync("src/auth/auth.ts", "utf-8");
    for (const e of [
      "auth.login_succeeded",
      "auth.login_failed",
      "auth.login_locked",
    ])
      expect(src, e).toContain(`"${e}"`);
    expect(
      readFileSync(
        "app/api/webhooks/socialapi/[connectionId]/route.ts",
        "utf-8",
      ),
    ).toContain('"webhook.signature_invalid"');
  });

  it("danh sách sự kiện chỉ có tên dạng nhóm.hành_động", () => {
    for (const e of SECURITY_EVENTS) expect(e).toMatch(/^[a-z]+\.[a-z_]+$/);
    for (const e of AUDIT_ACTIONS) expect(e).toMatch(/^[a-z]+\.[a-z_]+$/);
  });
});

describe("che định danh cá nhân trong log (CMP-PRIV-008, OPS-OBS-008)", () => {
  it("email và số điện thoại Việt Nam bị che ở thông điệp và trường; id, số thường được giữ", () => {
    const { lines, log } = capture();
    log.info("khách an@example.com gọi 0912 345 678", {
      note: "liên hệ +84 912345678 hoặc b.c+d@example.org",
      nested: { who: "x@example.net" },
      order_id: "a3b1c2d4-0000-4000-8000-123456789012",
      ts: 1795479563411,
      count: 1234567890,
    });
    const all = JSON.stringify(lines[0]);
    expect(all).not.toMatch(/@example\.(com|org|net)/);
    expect(all).not.toMatch(/0912|345 678|912345678/);
    expect(lines[0]).toMatchObject({
      order_id: "a3b1c2d4-0000-4000-8000-123456789012",
      ts: 1795479563411,
      count: 1234567890,
    });
    expect(all).toContain("[EMAIL]");
    expect(all).toContain("[PHONE]");
  });

  it("không phụ thuộc OpenTelemetry SDK/Collector (OPS-OBS-008 không áp dụng): thêm gói @opentelemetry thì test đỏ", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf-8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(all.filter((d) => d.startsWith("@opentelemetry/"))).toEqual([]);
  });
});
