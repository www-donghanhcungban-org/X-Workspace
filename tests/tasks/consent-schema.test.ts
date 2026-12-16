import { describe, expect, it } from "vitest";

import { parseForm } from "@/app/_components/form-schema";
import {
  CONSENT_MESSAGE,
  CONSENT_VALUE,
  bindingConsentSchema,
} from "@/app/app/[workspaceId]/tasks/consent-schema";

// FE-FORM-001/F-008: đồng ý liên kết là hành động chủ động, đúng "yes" mới qua.
const consent = (input: unknown) => parseForm(bindingConsentSchema, input);

describe("bindingConsentSchema", () => {
  it("đúng 'yes' qua", () => {
    expect(CONSENT_VALUE).toBe("yes");
    const r = consent({ consent: "yes" });
    expect(r.ok && r.data).toEqual({ consent: "yes" });
  });

  it("mọi giá trị khác bị từ chối ở ô consent (kể cả 'on', 'true', 'yes ', 'YES', rỗng)", () => {
    for (const v of ["", "on", "true", "yes ", "YES", " yes", "no"]) {
      const r = consent({ consent: v });
      expect(!r.ok && r.fieldErrors.consent, JSON.stringify(v)).toBe(
        CONSENT_MESSAGE,
      );
    }
  });

  it("không phải chuỗi → lỗi ô, không ném", () => {
    for (const v of [undefined, 1, true, new Blob(["x"])]) {
      const r = consent({ consent: v });
      expect(!r.ok && r.fieldErrors).toEqual({ consent: CONSENT_MESSAGE });
    }
  });
});
