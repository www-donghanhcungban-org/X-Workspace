import { existsSync, readdirSync, readFileSync } from "node:fs";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// FE-FORM-002: form mới có ô nhập mà quên gắn lỗi (aria-invalid + aria-describedby) thì test này đỏ.
// Hành vi thật của từng form được kiểm ở tests/app/form-error-aria.test.tsx.

const walk = (d: string): string[] =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`],
      )
    : [];

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
type Control = { name: string; text: string; hidden: boolean };

function controls(file: string): Control[] {
  const source = readFileSync(file, "utf-8");
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const out: Control[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n as Tag;
      const name = tag.tagName.getText(sf);
      if (name === "input" || name === "textarea" || name === "select") {
        const type = tag.attributes.properties.find(
          (p): p is ts.JsxAttribute =>
            ts.isJsxAttribute(p) && p.name.getText(sf) === "type",
        );
        const hidden =
          name === "input" &&
          type?.initializer !== undefined &&
          ts.isStringLiteral(type.initializer) &&
          type.initializer.text === "hidden";
        out.push({ name, text: tag.getText(sf), hidden });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe("hàng rào FE-FORM-002: mọi ô nhập của form dùng useActionState đều gắn lỗi", () => {
  const files = walk("app").filter(
    (f) =>
      f.endsWith(".tsx") && /useActionState\(/.test(readFileSync(f, "utf-8")),
  );

  it("có form để kiểm (hàng rào không rỗng)", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  it("mỗi ô nhập hiện (không phải hidden) có aria-invalid hoặc spread lỗi (useFormError / fieldErrorProps)", () => {
    const missing: string[] = [];
    for (const f of files) {
      for (const c of controls(f)) {
        if (c.hidden) continue;
        if (!/aria-invalid|\.invalid\b|fieldErrorProps/.test(c.text)) {
          missing.push(
            `${f}: <${c.name}> ${c.text.slice(0, 60).replace(/\s+/g, " ")}`,
          );
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("tệp dùng useFormError phải render id lỗi (err.id) để aria-describedby có đích", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf-8");
      if (!/useFormError\(/.test(src)) continue;
      if (!/\bid=\{err\.id\}|\bid=\{id\}/.test(src)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
});
