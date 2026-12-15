import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { classifyAxe } from "./axe-report";

/** Tag axe đủ tới WCAG 2.2 AA (STD-A11Y-002). */
export const AXE_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
];

/**
 * Quét axe trang hiện tại: 0 vi phạm (mọi mức, chặt hơn yêu cầu critical/serious của QA-E2E-003). Gọi trong mọi test
 * `@smoke` có mở trang; `tests/config/design-system.test.ts` đỏ nếu thiếu.
 *
 * Kết quả được phân Pass / Fail / Not Tested / Not Applicable và đính kèm test dưới tên `axe-report` (UX-A11Y-001):
 * mục `incomplete` ghi Not Tested, không tính Pass và không làm test đỏ.
 */
export async function expectNoA11yViolations(page: Page, label = page.url()) {
  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  await test.info().attach("axe-report", {
    body: JSON.stringify(classifyAxe(label, axe), null, 2),
    contentType: "application/json",
  });
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`),
    `axe ${label}`,
  ).toEqual([]);
}
