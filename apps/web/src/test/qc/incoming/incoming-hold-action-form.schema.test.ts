import { describe, expect, it } from "vitest";
import { RequestQCHoldActionSchema } from "@erp/shared/qc/incoming/incoming-hold-action.schema";
import { QC_HOLD_ACTION_FIELDS } from "@erp/shared/qc/incoming/incoming.schema";
import { HoldActionFormSchema, holdActionValues, isHoldActionUnchanged, toHoldActionTexts } from "@/features/qc/incoming/incoming-hold-action-form.schema";
import { KEY_1 } from "../qc.fixtures";

const blank = { root_cause: "", corrective_action: "", preventive_action: "", conclusion: "" };
const none = { root_cause: null, corrective_action: null, preventive_action: null, conclusion: null };

describe("HoldActionFormSchema (BR11, AC14)", () => {
  it.each([...QC_HOLD_ACTION_FIELDS])("%s takes 2.000 characters and refuses 2.001 at its field", (field) => {
    expect(HoldActionFormSchema.safeParse({ ...blank, [field]: "x".repeat(2000) }).success).toBe(true);
    const refused = HoldActionFormSchema.safeParse({ ...blank, [field]: "x".repeat(2001) });
    expect(refused.error?.issues.map(({ path, message }) => [path, message])).toEqual([[[field], "Maksimal 2.000 karakter"]]);
  });

  it("spaces around a text do not count, and every text is optional (BR2)", () => {
    expect(HoldActionFormSchema.safeParse({ ...blank, root_cause: ` \n${"x".repeat(2000)} ` }).success).toBe(true);
    expect(HoldActionFormSchema.safeParse(blank).success).toBe(true);
  });
});

describe("toHoldActionTexts (FF02)", () => {
  it("trims, keeps the line breaks inside a text, and sends null for an empty text", () => {
    const texts = toHoldActionTexts({ root_cause: "  Segel rusak\nBox basah \n", corrective_action: "", preventive_action: " \n ", conclusion: "Lot dirilis" });
    expect(texts).toEqual({ root_cause: "Segel rusak\nBox basah", corrective_action: null, preventive_action: null, conclusion: "Lot dirilis" });
    // The converter and the server agree, so an unchanged text stays unchanged.
    expect(RequestQCHoldActionSchema.parse({ idempotency_key: KEY_1, expected_lot_version: 1, ...texts })).toMatchObject(texts);
  });

  it("always has the four keys, because a missing key is a 422", () => {
    expect(toHoldActionTexts(blank)).toEqual(none);
  });
});

describe("the stored texts", () => {
  it("a Hold without texts starts with four empty fields", () => {
    expect(holdActionValues({ ...none, conclusion: "Selesai" })).toEqual({ ...blank, conclusion: "Selesai" });
  });

  it("is unchanged when only spaces around a text differ", () => {
    const stored = { ...none, root_cause: "Segel rusak" };
    expect(isHoldActionUnchanged({ ...none, root_cause: "Segel rusak" }, stored)).toBe(true);
    expect(isHoldActionUnchanged(toHoldActionTexts({ ...blank, root_cause: " Segel rusak " }), stored)).toBe(true);
    expect(isHoldActionUnchanged(none, stored)).toBe(false);
    expect(isHoldActionUnchanged({ ...stored, conclusion: "Selesai" }, stored)).toBe(false);
  });
});
