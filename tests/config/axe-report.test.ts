import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { classifyAxe } from "../../e2e/helpers/axe-report";

const rule = (id: string) => ({ id, nodes: [{ target: ["#x"] }] });

describe("báo cáo axe Pass / Fail / Not Tested / Not Applicable (UX-A11Y-001)", () => {
  it("incomplete ghi Not Tested, không tính Pass và không tính Fail", () => {
    const r = classifyAxe("trang A", {
      violations: [],
      passes: [rule("label"), rule("html-has-lang")],
      incomplete: [rule("color-contrast")],
      inapplicable: [rule("video-caption"), rule("audio-caption")],
    });
    expect(r).toMatchObject({
      label: "trang A",
      pass: 2,
      fail: 0,
      notTested: 1,
      notApplicable: 2,
      notTestedRules: ["color-contrast"],
    });
  });

  it("vi phạm tính Fail kèm id luật, sắp xếp và bỏ trùng", () => {
    const r = classifyAxe("trang B", {
      violations: [rule("region"), rule("label"), rule("label")],
      passes: [],
      incomplete: [],
      inapplicable: [],
    });
    expect(r.fail).toBe(3);
    expect(r.failRules).toEqual(["label", "region"]);
  });

  it("kết quả rỗng cho báo cáo toàn số không, không chia hay giả định Pass", () => {
    expect(
      classifyAxe("rỗng", {
        violations: [],
        passes: [],
        incomplete: [],
        inapplicable: [],
      }),
    ).toEqual({
      label: "rỗng",
      pass: 0,
      fail: 0,
      notTested: 0,
      notApplicable: 0,
      failRules: [],
      notTestedRules: [],
    });
  });

  it("helper E2E đính kèm báo cáo và vẫn chỉ đỏ khi có violations", () => {
    const helper = readFileSync("e2e/helpers/a11y.ts", "utf8");
    expect(helper).toContain("classifyAxe");
    expect(helper).toContain('attach("axe-report"');
    // incomplete không được đưa vào khẳng định đỏ
    expect(helper).not.toMatch(/axe\.incomplete/);
  });
});
