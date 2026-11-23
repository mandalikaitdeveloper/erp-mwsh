import { describe, expect, test } from "bun:test";
import {
  PURCHASE_APPROVAL_POLICY_CONFLICT_CODE,
  PurchaseApprovalPolicyRevisionSchema,
  RequestPurchaseApprovalPolicySchema,
  ResponsePurchaseApprovalPolicyConflictSchema,
  ResponsePurchaseApprovalPolicySchema,
  ResponsePurchaseSettingsSchema,
} from "./settings.schema.js";

describe("ResponsePurchaseSettingsSchema (BR9)", () => {
  test("parses po_approval_enabled", () => {
    expect(ResponsePurchaseSettingsSchema.parse({ po_approval_enabled: false })).toEqual({ po_approval_enabled: false });
  });

  test("requires a boolean and rejects unknown fields", () => {
    expect(ResponsePurchaseSettingsSchema.safeParse({}).success).toBe(false);
    expect(ResponsePurchaseSettingsSchema.safeParse({ po_approval_enabled: "false" }).success).toBe(false);
    expect(ResponsePurchaseSettingsSchema.safeParse({ po_approval_enabled: true, extra: 1 }).success).toBe(false);
    expect(ResponsePurchaseSettingsSchema.safeParse({
      po_approval_enabled: true, revision: "inherited:enabled",
    }).success).toBe(false);
  });
});

describe("Purchase approval policy shared contract", () => {
  test.each(["inherited:enabled", "inherited:disabled", "persisted:1", "persisted:2147483647"])(
    "accepts revision %s",
    (revision) => expect(PurchaseApprovalPolicyRevisionSchema.parse(revision)).toBe(revision),
  );

  test.each(["", "inherited", "persisted:0", "persisted:01", "persisted:-1", "persisted:1\n", 1, null])(
    "rejects invalid revision %p",
    (revision) => expect(PurchaseApprovalPolicyRevisionSchema.safeParse(revision).success).toBe(false),
  );

  test("reads inherited and persisted policy through a separate strict response", () => {
    for (const response of [
      { po_approval_enabled: true, revision: "inherited:enabled" },
      { po_approval_enabled: false, revision: "inherited:disabled" },
      { po_approval_enabled: false, revision: "persisted:1" },
    ]) {
      expect(ResponsePurchaseApprovalPolicySchema.parse(response)).toEqual(response);
    }
    expect(ResponsePurchaseApprovalPolicySchema.safeParse({
      po_approval_enabled: true, revision: "inherited:disabled",
    }).success).toBe(false);
    expect(ResponsePurchaseApprovalPolicySchema.safeParse({
      po_approval_enabled: true, revision: "persisted:1", reason: "Private history",
    }).success).toBe(false);
  });

  test("requires mode, expected revision, and a trimmed reason up to 500 characters", () => {
    const request = { po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "  Policy update  " };
    expect(RequestPurchaseApprovalPolicySchema.parse(request)).toEqual({ ...request, reason: "Policy update" });
    expect(RequestPurchaseApprovalPolicySchema.safeParse({ ...request, reason: ` ${"x".repeat(500)} ` }).success).toBe(true);
    for (const invalid of [
      { po_approval_enabled: "false" }, { po_approval_enabled: undefined }, { expected_revision: undefined },
      { expected_revision: 1 }, { reason: undefined }, { reason: "\t \n" }, { reason: "x".repeat(501) },
      { actor_id: "actor" },
    ]) {
      expect(RequestPurchaseApprovalPolicySchema.safeParse({ ...request, ...invalid }).success).toBe(false);
    }
  });

  test("uses one error envelope and code for settings and submission conflicts", () => {
    const response = {
      success: false, error: "ConflictError", message: "Muat ulang kebijakan persetujuan PO",
      code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION", requestId: "request-1",
    } as const;
    expect(PURCHASE_APPROVAL_POLICY_CONFLICT_CODE).toBe(response.code);
    expect(ResponsePurchaseApprovalPolicyConflictSchema.parse(response)).toEqual(response);
    expect(ResponsePurchaseApprovalPolicyConflictSchema.safeParse({
      ...response, code: "STALE_PURCHASE_ORDER_VERSION",
    }).success).toBe(false);
  });
});

const messagesAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string): string[] =>
  result.success ? [] : (result.error?.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message) ?? []);

describe("Catatan wording (BR4)", () => {
  test("an empty reason says Catatan perubahan wajib diisi", () => {
    const request = { po_approval_enabled: false, expected_revision: "inherited:enabled", reason: "  " };
    expect(messagesAt(RequestPurchaseApprovalPolicySchema.safeParse(request), "reason")).toEqual(["Catatan perubahan wajib diisi"]);
  });
});
