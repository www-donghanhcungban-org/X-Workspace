import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/src/auth/password";

// F-008/ADR-0011: các vị trí này không lưu/kiểm mật khẩu người dùng. Hermes băm
// scope endpoint + bearer key ngẫu nhiên + runtime ID; service băm nonce 32 byte
// ngẫu nhiên/nội dung task; Telegram băm payload và hai vế so secret cùng độ dài.
// Ghim từng file và số lời gọi để thêm điểm tạo hash mới vẫn buộc được rà riêng.
// D-224: request-id.ts băm khoá yêu cầu và ID phạm vi (không phải mật khẩu hay bí mật) thành ID bản ghi.
const TASK_DIGEST_CALLS = {
  "src/db/request-id.ts": 1,
  "src/tasks/hermes.ts": 1,
  "src/tasks/service.ts": 1,
  "src/tasks/telegram.ts": 3,
} as const;

describe("không băm mật khẩu bằng hàm băm nhanh (BE-AUTH-001)", () => {
  it("src/ chỉ dùng hàm băm nhanh tại các vị trí nội dung/giao thức đã rà", () => {
    const files = execFileSync("git", ["ls-files", "src"], {
      encoding: "utf-8",
    })
      .split("\n")
      .filter((f) => f.endsWith(".ts"));
    const FAST_HASH = /createHash\(\s*["'](md5|sha-?1|sha-?256)["']/i;
    // Miễn hẹp có lý do: kho bằng chứng định địa chỉ NỘI DUNG bằng sha256 (ADR-0004) và băm nội dung tin để đối soát
    // (ADR-0006); grants.ts băm định danh người nhận để ghi audit (D-096).
    const CONTENT_ADDRESSING =
      /^src\/(evidence\/|actions\/text-hash\.ts$|retail\/grants\.ts$)/;
    const hits = files.filter(
      (f) =>
        !CONTENT_ADDRESSING.test(f) &&
        !Object.hasOwn(TASK_DIGEST_CALLS, f) &&
        FAST_HASH.test(readFileSync(f, "utf-8")),
    );
    expect(hits).toEqual([]);
  });

  it("miễn của kho bằng chứng chỉ cho sha256 và không chạm mật khẩu/bí mật", () => {
    const files = execFileSync(
      "git",
      [
        "ls-files",
        "src/evidence",
        "src/actions/text-hash.ts",
        "src/retail/grants.ts",
      ],
      { encoding: "utf-8" },
    )
      .split("\n")
      .filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const code = readFileSync(f, "utf-8");
      expect(code, f).not.toMatch(/createHash\(\s*["'](md5|sha-?1)["']/i);
      expect(code, f).not.toMatch(/password|passwd|secret|credential|token/i);
    }
    expect(
      readFileSync("src/retail/grants.ts", "utf-8").match(/\bcreateHash\(/g),
    ).toHaveLength(1);
  });

  it("ngoại lệ giao việc chỉ có năm điểm tạo SHA-256 đã rà", () => {
    for (const [file, count] of Object.entries(TASK_DIGEST_CALLS)) {
      const code = readFileSync(file, "utf-8");
      const algorithms = [
        ...code.matchAll(/\bcreateHash\(\s*["']([^"']+)["']/g),
      ].map((match) => match[1]);
      expect(algorithms, file).toEqual(Array(count).fill("sha256"));
      expect(code.match(/\bcreateHash\(/g), file).toHaveLength(count);
      expect(code, file).not.toMatch(
        /\b(hashPassword|verifyPassword|passwd)\b/,
      );
    }
  });
});

describe("băm mật khẩu Argon2id (BE-AUTH-001)", () => {
  it("hash là chuỗi PHC argon2id với tham số ≥ OWASP (m=19456, t=2, p=1) [F-001/AC-01]", async () => {
    const h = await hashPassword("mat-khau-du-dai-123");
    expect(h).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(h).not.toContain("mat-khau-du-dai-123");
  });

  it("cùng mật khẩu cho hash khác nhau (salt ngẫu nhiên)", async () => {
    const [a, b] = await Promise.all([
      hashPassword("mat-khau-du-dai-123"),
      hashPassword("mat-khau-du-dai-123"),
    ]);
    expect(a).not.toBe(b);
  });

  it("verify đúng/sai và không ném lỗi với hash rác", async () => {
    const h = await hashPassword("mat-khau-du-dai-123");
    expect(
      await verifyPassword({ hash: h, password: "mat-khau-du-dai-123" }),
    ).toBe(true);
    expect(
      await verifyPassword({ hash: h, password: "sai-mat-khau-xxx" }),
    ).toBe(false);
    for (const bad of ["", "rác", "$argon2id$", "a:b"]) {
      expect(
        await verifyPassword({ hash: bad, password: "mat-khau-du-dai-123" }),
      ).toBe(false);
    }
  });

  it("mật khẩu Unicode (NFC/NFD) và dài > 72 byte đều phân biệt được [F-001/AC-01]", async () => {
    const nfc = "Mật khẩu tiếng Việt rất dài 🇻🇳".normalize("NFC");
    const h = await hashPassword(nfc);
    expect(await verifyPassword({ hash: h, password: nfc })).toBe(true);
    // Cùng chuỗi dạng NFD vẫn khớp: chuẩn hoá trước khi băm để gõ trên máy khác không bị khoá.
    expect(
      await verifyPassword({ hash: h, password: nfc.normalize("NFD") }),
    ).toBe(true);
    const long = "x".repeat(100);
    const hl = await hashPassword(long);
    expect(await verifyPassword({ hash: hl, password: long + "y" })).toBe(
      false,
    );
  });
});
