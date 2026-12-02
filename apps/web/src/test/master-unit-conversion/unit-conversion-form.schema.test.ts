import { describe, expect, it } from "vitest";
import { conversionErrorIssues, toUpdateUnitConversion, updateUnitConversionFormSchema } from "@/features/master/unit-conversion/unit-conversion-form.schema";

describe("update conversion form", () => {
    const values = { name: "Box", base_unit_id: 1, version: 3, levels: [{ parent_unit_id: 1, parent_quantity: 1, child_unit_id: 2, child_quantity: 12 }] };
    it("requires a version and preserves it in the update payload", () => {
        expect(updateUnitConversionFormSchema.safeParse(values).success).toBe(true);
        const { version: _version, ...withoutVersion } = values;
        expect(updateUnitConversionFormSchema.safeParse(withoutVersion).success).toBe(false);
        expect(toUpdateUnitConversion(values)).toEqual(values);
        expect(() => toUpdateUnitConversion(withoutVersion)).toThrow("Missing conversion version");
    });
});

it("parses validation issues and rejects missing or malformed details", () => {
    const details = [{ path: "name", message: "Invalid name" }, { path: ["levels", 0, "child_unit_id"], message: "Invalid unit" }];
    expect(conversionErrorIssues({ details })).toEqual(details);
    expect(conversionErrorIssues(undefined)).toEqual([]);
    expect(conversionErrorIssues({ details: [{ path: null, message: "Invalid" }] })).toEqual([]);
});
