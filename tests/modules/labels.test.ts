import { describe, expect, it } from "vitest";

import { MODULE_LABEL } from "../../src/modules/labels";
import { MODULES } from "../../src/modules/registry";

describe("nhãn module", () => {
  it("mọi module trong sổ đăng ký có nhãn, và không có nhãn thừa", () => {
    expect(Object.keys(MODULE_LABEL).sort()).toEqual(
      MODULES.map((m) => m.id).sort(),
    );
    for (const l of Object.values(MODULE_LABEL)) {
      expect(l.name.trim()).not.toBe("");
      expect(l.about.trim()).not.toBe("");
    }
  });

  it("chỉ retail.stores tắt được; module lõi luôn bật (D-068, D-139)", () => {
    expect(MODULES.filter((m) => m.disableSafe).map((m) => m.id)).toEqual([
      "retail.stores",
    ]);
  });
});
