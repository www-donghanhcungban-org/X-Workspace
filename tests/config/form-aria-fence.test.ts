import { existsSync, readdirSync, readFileSync } from "node:fs";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// FE-FORM-002: form mới có ô nhập mà quên gắn lỗi (aria-invalid + aria-describedby) thì test này đỏ.
// Hành vi thật của từng form được kiểm ở test jsdom riêng của form đó (`tests/app/*-form(s).test.tsx`, `tests/tasks/ui.test.tsx`);
// đây là hàng rào tĩnh cho form mới.
//
// Luật kiểm, theo từng component (hàm) chứ không theo cả tệp, để một component khác trong cùng tệp không che lỗi:
//  1. Mỗi ô nhập hiện (không phải input hidden) phải có: thuộc tính aria-invalid, hoặc spread `{...fieldErrorProps(...)}`,
//     hoặc spread `{...<biến>.invalid}` với <biến> là kết quả `useFormError(...)` của chính component đó.
//     (Cách cũ so chuỗi trên text của thẻ nên `data-x={err.invalid}` hay một token `.invalid` bất kỳ cũng lọt.)
//  2. Mỗi biến `const <biến> = useFormError(...)` phải có một thuộc tính JSX `id={<biến>.id}` trong chính component đó
//     (cách cũ khớp nhầm `id={id}` của helper Status nên không kiểm được gì ở 5/9 tệp).

const walk = (d: string): string[] =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`],
      )
    : [];

type Fn = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;
const isFn = (n: ts.Node): n is Fn =>
  ts.isFunctionDeclaration(n) ||
  ts.isArrowFunction(n) ||
  ts.isFunctionExpression(n);

const enclosingFn = (n: ts.Node): Fn | null => {
  for (let p = n.parent; p; p = p.parent) if (isFn(p)) return p;
  return null;
};

export type Finding = { file: string; where: string; problem: string };

/** Phân tích một tệp TSX và trả các vi phạm luật 1 và 2. Xuất để test chính hàng rào bằng mã mẫu. */
export function checkSource(file: string, source: string): Finding[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const findings: Finding[] = [];

  // biến của useFormError theo component
  const formErrorVars = new Map<Fn, string[]>();
  const collect = (n: ts.Node) => {
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer !== undefined &&
      ts.isCallExpression(n.initializer) &&
      ts.isIdentifier(n.initializer.expression) &&
      n.initializer.expression.text === "useFormError"
    ) {
      const fn = enclosingFn(n);
      if (fn)
        formErrorVars.set(fn, [...(formErrorVars.get(fn) ?? []), n.name.text]);
    }
    ts.forEachChild(n, collect);
  };
  collect(sf);

  const jsxAttrName = (p: ts.JsxAttributeLike) =>
    ts.isJsxAttribute(p) ? p.name.getText(sf) : null;

  const visit = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const name = n.tagName.getText(sf);
      if (name === "input" || name === "textarea" || name === "select") {
        const props = n.attributes.properties;
        const typeAttr = props.find(
          (p): p is ts.JsxAttribute =>
            ts.isJsxAttribute(p) && p.name.getText(sf) === "type",
        );
        const hidden =
          name === "input" &&
          typeAttr?.initializer !== undefined &&
          ts.isStringLiteral(typeAttr.initializer) &&
          typeAttr.initializer.text === "hidden";
        if (!hidden) {
          const fn = enclosingFn(n);
          const vars = (fn && formErrorVars.get(fn)) ?? [];
          const ok = props.some((p) => {
            if (jsxAttrName(p) === "aria-invalid") return true;
            if (!ts.isJsxSpreadAttribute(p)) return false;
            const e = p.expression;
            // {...fieldErrorProps(...)}
            if (
              ts.isCallExpression(e) &&
              ts.isIdentifier(e.expression) &&
              e.expression.text === "fieldErrorProps"
            )
              return true;
            // {...<biến useFormError của component>.invalid}
            if (
              ts.isPropertyAccessExpression(e) &&
              e.name.text === "invalid" &&
              ts.isIdentifier(e.expression) &&
              vars.includes(e.expression.text)
            )
              return true;
            // {...(cond ? { "aria-invalid": true, ... } : {})}: spread nhúng literal có khoá aria-invalid
            return /["']aria-invalid["']/.test(e.getText(sf));
          });
          if (!ok) {
            const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
            findings.push({
              file,
              where: `dòng ${line + 1} <${name}>`,
              problem:
                "ô nhập không gắn lỗi (cần aria-invalid, fieldErrorProps hoặc {...<useFormError>.invalid})",
            });
          }
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);

  // Luật 2: mỗi biến useFormError có id={biến.id} trong đúng component của nó
  for (const [fn, vars] of formErrorVars) {
    for (const v of vars) {
      let found = false;
      const scan = (n: ts.Node) => {
        if (
          ts.isJsxAttribute(n) &&
          n.name.getText(sf) === "id" &&
          n.initializer !== undefined &&
          ts.isJsxExpression(n.initializer) &&
          n.initializer.expression !== undefined &&
          ts.isPropertyAccessExpression(n.initializer.expression) &&
          n.initializer.expression.name.text === "id" &&
          ts.isIdentifier(n.initializer.expression.expression) &&
          n.initializer.expression.expression.text === v
        )
          found = true;
        ts.forEachChild(n, scan);
      };
      scan(fn);
      if (!found) {
        const { line } = sf.getLineAndCharacterOfPosition(fn.getStart(sf));
        findings.push({
          file,
          where: `component từ dòng ${line + 1}`,
          problem: `${v} = useFormError(...) nhưng không có id={${v}.id}: aria-describedby trỏ vào id không tồn tại`,
        });
      }
    }
  }
  return findings;
}

describe("hàng rào FE-FORM-002: mọi ô nhập của form dùng useActionState đều gắn lỗi", () => {
  const files = walk("app").filter(
    (f) =>
      f.endsWith(".tsx") && /useActionState\(/.test(readFileSync(f, "utf-8")),
  );

  it("có form để kiểm (hàng rào không rỗng)", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  it("mã thật của app/ không vi phạm luật 1 và 2", () => {
    const all = files.flatMap((f) => checkSource(f, readFileSync(f, "utf-8")));
    expect(all).toEqual([]);
  });
});

describe("chính hàng rào phải bắt được các kẽ hở (đột biến trên mã mẫu)", () => {
  const good = `
    function Form() {
      const err = useFormError(Boolean(state.error));
      return (
        <form>
          <input name="a" {...err.invalid} />
          <p id={err.id} role="alert" />
        </form>
      );
    }`;

  it("mã mẫu đúng: không vi phạm", () => {
    expect(checkSource("good.tsx", good)).toEqual([]);
  });

  it("ô nhập không gắn lỗi: bị bắt", () => {
    const bad = good.replace(" {...err.invalid}", "");
    expect(checkSource("bad.tsx", bad).map((f) => f.problem)).toEqual([
      expect.stringContaining("ô nhập không gắn lỗi"),
    ]);
  });

  it("thiếu id={err.id} dù có `id={id}` ở helper khác trong tệp: bị bắt (kẽ hở cũ)", () => {
    const bad = `
      function Status({ id }) { return <p id={id} role="alert" />; }
      function Other() {
        const err = useFormError(false);
        return <form><input name="a" {...err.invalid} /><Status id={err.id} /></form>;
      }
      function Revoke() {
        const err = useFormError(false);
        return <form><input name="reason" {...err.invalid} /><Status /></form>;
      }`;
    const f = checkSource("bad.tsx", bad);
    expect(f).toHaveLength(1);
    expect(f[0]!.problem).toContain("không có id={err.id}");
  });

  it("nhét `err.invalid` vào thuộc tính khác (data-x) không được tính là gắn lỗi", () => {
    const bad = good.replace(
      "{...err.invalid}",
      "data-x={JSON.stringify(err.invalid)}",
    );
    expect(checkSource("bad.tsx", bad).map((f) => f.problem)).toEqual([
      expect.stringContaining("ô nhập không gắn lỗi"),
    ]);
  });

  it("spread từ biến không phải của useFormError trong component đó: bị bắt", () => {
    const bad = good.replace("{...err.invalid}", "{...other.invalid}");
    expect(checkSource("bad.tsx", bad)).toHaveLength(1);
  });

  it("input hidden được miễn; aria-invalid viết tay và fieldErrorProps được chấp nhận", () => {
    const ok = `
      function F() {
        return (
          <form>
            <input type="hidden" name="k" />
            <input name="a" aria-invalid={true} />
            <input name="b" {...fieldErrorProps("b", undefined)} />
            <textarea name="c" {...(state.error ? { "aria-invalid": true } : {})} />
          </form>
        );
      }`;
    expect(checkSource("ok.tsx", ok)).toEqual([]);
  });
});
