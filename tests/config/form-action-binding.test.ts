import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { expect, it } from "vitest";

// Khi khôi phục POST, React có thể dựng lại component nhiều lần để chờ
// tham số đã gắn. Mỗi lần .bind() tạo một Promise mới (AUD-CODE-032).
function unstableActions(file: string, source: string) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      /^(?:React\.)?useActionState$/.test(node.expression.getText(tree))
    ) {
      const first = node.arguments[0];
      if (
        first &&
        ts.isCallExpression(first) &&
        ts.isPropertyAccessExpression(first.expression) &&
        first.expression.name.text === "bind"
      ) {
        found.push(`${file}: ${first.getText(tree)}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return found;
}

it("AUD-CODE-032: nhận ra bind trực tiếp, cho phép action truyền từ máy chủ và hàm client", () => {
  const source = `
    useActionState(save.bind(null, project), initial);
    React.useActionState(actions.remove.bind(null, id), initial);
    useActionState(saveAction, initial);
    useActionState(online(send.bind(null, id), LOST), initial);
  `;
  expect(unstableActions("form.tsx", source)).toEqual([
    "form.tsx: save.bind(null, project)",
    "form.tsx: actions.remove.bind(null, id)",
  ]);
});

it("AUD-CODE-032: không bind trực tiếp trong useActionState khi dựng biểu mẫu", () => {
  const files = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join("app", file));
  expect(files.length).toBeGreaterThan(0);
  const findings = files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    return source.includes("useActionState")
      ? unstableActions(file, source)
      : [];
  });
  expect(findings).toEqual([]);
});
