import { describe, expect, test } from "bun:test";
import {
  ParamQCCountHoldActionSchema,
  ParamQCDecisionHoldActionSchema,
  QC_HOLD_ACTION_TEXT_MAX_LENGTH,
  RequestQCHoldActionSchema,
} from "./incoming-hold-action.schema.js";
import { QC_HOLD_ACTION_FIELDS } from "./incoming.schema.js";

const body = {
  idempotency_key: "4f42e875-6912-4239-a98e-e589e9240564",
  expected_lot_version: 7,
  root_cause: "Segel box rusak",
  corrective_action: "Sortir ulang",
  preventive_action: "Ganti lakban",
  conclusion: "Barang diretur",
};
const issuesOf = (input: unknown): [string, string][] =>
  RequestQCHoldActionSchema.safeParse(input).error?.issues.map((issue) => [issue.path.join("."), issue.message]) ?? [];

describe("RequestQCHoldActionSchema (form-templates api.md → Change request)", () => {
  test("accepts the four texts, and keeps the line breaks inside a text", () => {
    expect(RequestQCHoldActionSchema.parse({ ...body, root_cause: "Segel rusak\nLakban lepas\r\n\r\nBox basah" })).toEqual({
      ...body, root_cause: "Segel rusak\nLakban lepas\r\n\r\nBox basah",
    });
  });

  test("accepts four nulls, because every text is optional (BR2)", () => {
    const cleared = { ...body, root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };
    expect(RequestQCHoldActionSchema.parse(cleared)).toEqual(cleared);
  });

  test.each([...QC_HOLD_ACTION_FIELDS])("%s is a required key, so a missing key never clears a text", (field) => {
    const { [field]: _missing, ...rest } = body;
    expect(issuesOf(rest).map(([path]) => path)).toEqual([field]);
  });

  test.each([...QC_HOLD_ACTION_FIELDS])("%s holds 2.000 characters and refuses 2.001 at its field (AC14)", (field) => {
    expect(QC_HOLD_ACTION_TEXT_MAX_LENGTH).toBe(2000);
    expect(RequestQCHoldActionSchema.parse({ ...body, [field]: "x".repeat(2000) })[field]).toHaveLength(2000);
    expect(issuesOf({ ...body, [field]: "x".repeat(2001) })).toEqual([[field, "Maksimal 2.000 karakter"]]);
  });

  test.each([...QC_HOLD_ACTION_FIELDS])("%s is trimmed before the bound, and a blank text becomes null", (field) => {
    expect(RequestQCHoldActionSchema.parse({ ...body, [field]: ` \n${"x".repeat(2000)}\t ` })[field]).toBe("x".repeat(2000));
    expect(RequestQCHoldActionSchema.parse({ ...body, [field]: "" })[field]).toBeNull();
    expect(RequestQCHoldActionSchema.parse({ ...body, [field]: " \n\t\u00A0\u3000 " })[field]).toBeNull();
  });

  test.each([...QC_HOLD_ACTION_FIELDS])("%s refuses a NUL character at its field", (field) => {
    expect(issuesOf({ ...body, [field]: "Segel\u0000rusak" })).toEqual([[field, "Teks tidak boleh berisi karakter NUL"]]);
  });

  test("is strict: a value of the server or an unknown key is refused (S10)", () => {
    for (const extra of [{ revision: 2 }, { changed_by: "qc@test.local" }, { changed_at: "2026-12-22T02:00:00.000Z" }, { ba_number: "BA-1" }, { notes: "x" }]) {
      expect(RequestQCHoldActionSchema.safeParse({ ...body, ...extra }).error?.issues[0]).toMatchObject({ code: "unrecognized_keys", keys: Object.keys(extra) });
    }
  });

  test("needs a UUID key and a positive lot version", () => {
    expect(issuesOf({ ...body, idempotency_key: "bukan-uuid" }).map(([path]) => path)).toEqual(["idempotency_key"]);
    expect(issuesOf({ ...body, expected_lot_version: 0 }).map(([path]) => path)).toEqual(["expected_lot_version"]);
    expect(issuesOf({ ...body, expected_lot_version: "7" }).map(([path]) => path)).toEqual(["expected_lot_version"]);
  });
});

describe("path params of the two hold-action endpoints", () => {
  test("take the Incoming and the Hold, and refuse a NUL character", () => {
    expect(ParamQCDecisionHoldActionSchema.parse({ slug: "qci-a", decisionSlug: "qcd-a" })).toEqual({ slug: "qci-a", decisionSlug: "qcd-a" });
    expect(ParamQCCountHoldActionSchema.parse({ slug: "qci-a", countSlug: "qcc-a" })).toEqual({ slug: "qci-a", countSlug: "qcc-a" });
    expect(ParamQCDecisionHoldActionSchema.safeParse({ slug: "qci-a", decisionSlug: "qcd-a\u0000" }).success).toBe(false);
    expect(ParamQCCountHoldActionSchema.safeParse({ slug: "qci-a\u0000", countSlug: "qcc-a" }).success).toBe(false);
    expect(ParamQCCountHoldActionSchema.safeParse({ slug: "qci-a" }).success).toBe(false);
  });
});
