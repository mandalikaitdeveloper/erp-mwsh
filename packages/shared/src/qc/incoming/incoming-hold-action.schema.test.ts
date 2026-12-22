import { describe, expect, test } from "bun:test";
import { ParamQCCountHoldActionSchema, ParamQCDecisionHoldActionSchema, RequestQCIncomingHoldActionSchema } from "./incoming-hold-action.schema.js";

const NUL = String.fromCharCode(0);
const TEXT_FIELDS = ["root_cause", "corrective_action", "preventive_action"] as const;
const request = {
  idempotency_key: "5d0a4b7e-3c2f-4a1b-8e9d-0f1e2d3c4b5a", expected_lot_version: 3,
  root_cause: "Segel box rusak", corrective_action: "Sortir ulang", preventive_action: "Ganti lakban",
};
const parse = (change: Record<string, unknown>) => RequestQCIncomingHoldActionSchema.safeParse({ ...request, ...change });
const pathsOf = (change: Record<string, unknown>): string[] => parse(change).error?.issues.map((issue) => issue.path.join(".")) ?? [];

describe("RequestQCIncomingHoldActionSchema (form-templates api.md → Change request)", () => {
  test("takes three texts, trims them, and keeps the line breaks inside", () => {
    expect(parse({ root_cause: "  Segel box rusak\nDus penyok " }).data).toEqual({ ...request, root_cause: "Segel box rusak\nDus penyok" });
  });

  test("a blank text and null become null, also all three together", () => {
    expect(parse({ root_cause: " \n\t ", corrective_action: "", preventive_action: null }).data)
      .toEqual({ ...request, root_cause: null, corrective_action: null, preventive_action: null });
  });

  test.each([...TEXT_FIELDS])("%s takes 2.000 characters after the trim and refuses 2.001 at its field (BR20, AC20)", (field) => {
    expect(parse({ [field]: ` ${"a".repeat(2_000)} ` }).success).toBe(true);
    const refused = parse({ [field]: "a".repeat(2_001) });
    expect(refused.error?.issues).toEqual([expect.objectContaining({ path: [field], message: "Maksimal 2.000 karakter" })]);
  });

  test.each([...TEXT_FIELDS])("%s refuses a NUL character and a value that is no text", (field) => {
    expect(pathsOf({ [field]: `a${NUL}b` })).toEqual([field]);
    expect(pathsOf({ [field]: 12 })).toEqual([field]);
  });

  test.each([...TEXT_FIELDS, "idempotency_key", "expected_lot_version"])("a missing %s is refused, so it never clears a text", (field) => {
    expect(pathsOf({ [field]: undefined })).toEqual([field]);
  });

  test.each(["revision", "changed_by", "changed_at", "ba_number"])("the server value %s is refused (S10)", (field) => {
    expect(parse({ [field]: "x" }).error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: [field] });
  });
});

describe("params of a change", () => {
  test("name the Incoming and the Hold, and refuse a NUL character", () => {
    expect(ParamQCDecisionHoldActionSchema.safeParse({ slug: "incoming-a", decisionSlug: "decision-a" }).success).toBe(true);
    expect(ParamQCCountHoldActionSchema.safeParse({ slug: "incoming-a", countSlug: "count-a" }).success).toBe(true);
    expect(ParamQCDecisionHoldActionSchema.safeParse({ slug: "incoming-a", decisionSlug: `a${NUL}` }).success).toBe(false);
    expect(ParamQCCountHoldActionSchema.safeParse({ slug: `a${NUL}`, countSlug: "count-a" }).success).toBe(false);
  });
});
