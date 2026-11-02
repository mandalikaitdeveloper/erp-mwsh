import { describe, expect, test } from "bun:test";
import { ResponsePurchaseSettingsSchema } from "./settings.schema.js";

describe("ResponsePurchaseSettingsSchema (BR9)", () => {
  test("parses po_approval_enabled", () => {
    expect(ResponsePurchaseSettingsSchema.parse({ po_approval_enabled: false })).toEqual({ po_approval_enabled: false });
  });

  test("requires a boolean and rejects unknown fields", () => {
    expect(ResponsePurchaseSettingsSchema.safeParse({}).success).toBe(false);
    expect(ResponsePurchaseSettingsSchema.safeParse({ po_approval_enabled: "false" }).success).toBe(false);
    expect(ResponsePurchaseSettingsSchema.safeParse({ po_approval_enabled: true, extra: 1 }).success).toBe(false);
  });
});
