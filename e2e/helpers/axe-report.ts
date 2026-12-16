/**
 * Phân loại kết quả axe thành Pass / Fail / Not Tested / Not Applicable (UX-A11Y-001, UX-A11Y-017).
 * Hàm thuần, không import Playwright: test đơn vị ở `tests/config/axe-report.test.ts`.
 *
 * Quy ước: `incomplete` (máy không kết luận được) là **Not Tested**, KHÔNG tính Pass và không làm test đỏ;
 * người duyệt xem riêng ở biên bản a11y của release (UX-A11Y-017).
 */
export type AxeRuleResult = {
  id: string;
  nodes?: ReadonlyArray<{ target?: ReadonlyArray<unknown> }>;
};

export type AxeResultsLike = {
  violations: ReadonlyArray<AxeRuleResult>;
  passes: ReadonlyArray<AxeRuleResult>;
  incomplete: ReadonlyArray<AxeRuleResult>;
  inapplicable: ReadonlyArray<AxeRuleResult>;
};

export type AxeReport = {
  label: string;
  pass: number;
  fail: number;
  notTested: number;
  notApplicable: number;
  failRules: string[];
  notTestedRules: string[];
};

const ids = (rules: ReadonlyArray<AxeRuleResult>) =>
  [...new Set(rules.map((r) => r.id))].sort();

export function classifyAxe(label: string, r: AxeResultsLike): AxeReport {
  return {
    label,
    pass: r.passes.length,
    fail: r.violations.length,
    notTested: r.incomplete.length,
    notApplicable: r.inapplicable.length,
    failRules: ids(r.violations),
    notTestedRules: ids(r.incomplete),
  };
}
