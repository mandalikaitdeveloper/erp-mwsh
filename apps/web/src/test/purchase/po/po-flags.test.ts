import { describe, test, expect } from "vitest";
import { toChangedFlags } from "@/features/purchase/po/po-flags";

describe("toChangedFlags", () => {
    const stored = { noAdditionalCharges: false, vatExempt: false };

    test("sends nothing when no flag changed", () => {
        expect(toChangedFlags(stored, { noAdditionalCharges: false, vatExempt: false })).toEqual({});
    });

    test("sends only the flag that changed", () => {
        expect(toChangedFlags(stored, { noAdditionalCharges: true, vatExempt: false })).toEqual({ no_additional_charges: true });
        expect(toChangedFlags(stored, { noAdditionalCharges: false, vatExempt: true })).toEqual({ vat_exempt: true });
    });

    test("sends both when both changed, including a switch turned off", () => {
        expect(toChangedFlags({ noAdditionalCharges: true, vatExempt: true }, { noAdditionalCharges: false, vatExempt: false }))
            .toEqual({ no_additional_charges: false, vat_exempt: false });
    });
});
