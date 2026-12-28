import { describe, expect, test } from "bun:test";
import {
  PO_ACTION_TARGET_KIND,
  PoActionBlockedDetailsSchema,
  PoActionBlockerSchema,
  PoActionExpectedVersionSchema,
  PoActionIdempotencyKeySchema,
  PoActionNoteSchema,
  PoActionReasonSchema,
} from "./po-action.schema.js";

const blocker = { cause: "INCOMPATIBLE_SUPPLIER", owners: ["PURCHASE_STAFF"], action: "PICK_SAME_SUPPLIER", item_slugs: [], details: null };

describe("PU2 action contract: shared pieces (api.md → Request rules, Blockers)", () => {
  test("the target kind enum", () => {
    expect([...PO_ACTION_TARGET_KIND]).toEqual(["NEW", "EXISTING"]);
  });

  test("a blocker row is the PU1 shape plus details (an object or null)", () => {
    expect(PoActionBlockerSchema.safeParse(blocker).success).toBe(true);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, details: { currencies: ["IDR", "USD"], count: 2 } }).success).toBe(true);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, details: undefined }).success).toBe(false);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, details: "text" }).success).toBe(false);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, owners: [] }).success).toBe(false);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, owners: ["PURCHASE_STAFF", "PPIC"] }).success).toBe(true);
    expect(PoActionBlockerSchema.safeParse({ ...blocker, cause: "UNKNOWN" }).success).toBe(false);
  });

  test("PO_ACTION_BLOCKED details hold at least one blocker", () => {
    expect(PoActionBlockedDetailsSchema.safeParse({ blockers: [blocker] }).success).toBe(true);
    expect(PoActionBlockedDetailsSchema.safeParse({ blockers: [] }).success).toBe(false);
    expect(PoActionBlockedDetailsSchema.safeParse({}).success).toBe(false);
  });

  test("the note needs 1 to 500 characters after the strip and trim (BR21, AC30)", () => {
    expect(PoActionNoteSchema.parse("  Harga lebih baik \n")).toBe("Harga lebih baik");
    expect(PoActionNoteSchema.safeParse("   ").success).toBe(false);
    expect(PoActionNoteSchema.safeParse("\u0007\u0000").success).toBe(false);
    expect(PoActionNoteSchema.safeParse(null).success).toBe(false);
    expect(PoActionNoteSchema.safeParse(undefined).success).toBe(false);
    expect(PoActionNoteSchema.safeParse("a".repeat(500)).success).toBe(true);
    expect(PoActionNoteSchema.safeParse("a".repeat(501)).success).toBe(false);
  });

  test("the reason is optional: empty, null, and missing become null (BR15)", () => {
    expect(PoActionReasonSchema.parse(undefined)).toBeNull();
    expect(PoActionReasonSchema.parse(null)).toBeNull();
    expect(PoActionReasonSchema.parse("  \u0007 ")).toBeNull();
    expect(PoActionReasonSchema.parse(" Gabung ")).toBe("Gabung");
    expect(PoActionReasonSchema.safeParse("a".repeat(501)).success).toBe(false);
  });

  test("expected_version is an integer of 1 or more; idempotency_key is a UUID", () => {
    expect(PoActionExpectedVersionSchema.safeParse(1).success).toBe(true);
    expect(PoActionExpectedVersionSchema.safeParse(0).success).toBe(false);
    expect(PoActionExpectedVersionSchema.safeParse(1.5).success).toBe(false);
    expect(PoActionIdempotencyKeySchema.safeParse("0b1f6c0e-6a43-4f2a-9a3c-5d8d9c2f1e10").success).toBe(true);
    expect(PoActionIdempotencyKeySchema.safeParse("not-a-uuid").success).toBe(false);
  });
});
