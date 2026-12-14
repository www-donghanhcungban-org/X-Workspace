import { readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Hàng rào cho danh sách `workflow_run.workflows` của `pr-steward.yml` (D-126, FB-007). Danh sách này đã lệch hai lần:
 * lần đầu giữ tên ma `pack-web-api` của khung, lần sau thiếu bảy workflow có check trên PR, nên PR sửa thân bài phải
 * chờ cron trễ hàng giờ. Tên không khớp `name:` của workflow nào thì không bao giờ kích; workflow chạy trên PR mà không
 * có trong danh sách thì steward không được đánh thức khi nó xong.
 */
const dir = ".github/workflows";
const read = (f: string) => readFileSync(`${dir}/${f}`, "utf-8");

// Không đưa vào danh sách có chủ đích: chính steward (tránh vòng) và stub `merge-gate` không mang thông tin (D-122).
const EXCLUDED = new Set(["pr-steward.yml", "merge-gate.yml"]);

const nameOf = (text: string) =>
  /^name:\s*["']?(.+?)["']?\s*$/m.exec(text)?.[1]?.trim();

/** Có chạy trên sự kiện `pull_request` (dạng khối `on:` có khoá, danh sách hoặc một giá trị). */
const runsOnPullRequest = (text: string) =>
  /^on:\s*(\[[^\]]*\bpull_request\b[^\]]*\]|pull_request\s*)$/m.test(text) ||
  /^ {2}pull_request:/m.test(text);

const files = readdirSync(dir).filter((f) => f.endsWith(".yml"));

const stewardList = (() => {
  const m = /workflow_run:[\s\S]*?workflows:\s*\[([\s\S]*?)\]/.exec(
    read("pr-steward.yml"),
  );
  expect(m, "pr-steward.yml phải có workflow_run.workflows").not.toBeNull();
  return m![1]!
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
})();

describe("danh sách workflow_run của pr-steward", () => {
  it("mỗi tên trong danh sách khớp đúng `name:` của một workflow có thật", () => {
    const names = new Set(files.map((f) => nameOf(read(f))));
    for (const n of stewardList) expect(names.has(n), n).toBe(true);
  });

  it("mọi workflow chạy trên pull_request (trừ steward và merge-gate) đều có trong danh sách", () => {
    const missing = files
      .filter((f) => !EXCLUDED.has(f) && runsOnPullRequest(read(f)))
      .map((f) => ({ f, name: nameOf(read(f)) }))
      .filter(({ name }) => !name || !stewardList.includes(name))
      .map(({ f }) => f);
    expect(missing).toEqual([]);
  });

  it("danh sách không chứa chính steward hay merge-gate, không trùng tên", () => {
    expect(stewardList).not.toContain("pr-steward");
    expect(stewardList).not.toContain("merge-gate");
    expect(new Set(stewardList).size).toBe(stewardList.length);
  });

  it("bộ dò nhận đúng ca đã biết (chống bộ dò hỏng im lặng)", () => {
    expect(
      runsOnPullRequest("name: x\non:\n  pull_request:\n    types: []"),
    ).toBe(true);
    expect(runsOnPullRequest("name: x\non: [push, pull_request]\n")).toBe(true);
    expect(runsOnPullRequest("name: x\non:\n  push:\n")).toBe(false);
    expect(runsOnPullRequest("name: x\non:\n  pull_request_target:\n")).toBe(
      false,
    );
    expect(stewardList.length).toBeGreaterThan(0);
  });
});
