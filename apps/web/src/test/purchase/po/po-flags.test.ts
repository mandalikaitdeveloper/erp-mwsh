import { describe, test, expect } from "vitest";
import { chargeFlagAvailability, reconcileChargeFlags, toChangedFlags } from "@/features/purchase/po/po-flags";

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

describe("chargeFlagAvailability (BR11)", () => {
    test("both switches are available without charges", () => {
        expect(chargeFlagAvailability([])).toEqual({ noAdditionalChargesDisabled: false, vatExemptDisabled: false });
    });

    test("any charge row disables 'Tanpa biaya tambahan'; only an INPUT_VAT charge disables 'Non-PPN'", () => {
        expect(chargeFlagAvailability([{ treatment: "LANDED_COST" }])).toEqual({ noAdditionalChargesDisabled: true, vatExemptDisabled: false });
        expect(chargeFlagAvailability([{ treatment: "INPUT_VAT" }])).toEqual({ noAdditionalChargesDisabled: true, vatExemptDisabled: true });
    });

    test("a new row without a category yet counts as a charge but not as VAT", () => {
        expect(chargeFlagAvailability([{}])).toEqual({ noAdditionalChargesDisabled: true, vatExemptDisabled: false });
    });
});

describe("reconcileChargeFlags", () => {
    test("turns off the switch that conflicts with the charges and keeps the other", () => {
        expect(reconcileChargeFlags({ noAdditionalCharges: true, vatExempt: true }, [{ treatment: "LANDED_COST" }]))
            .toEqual({ noAdditionalCharges: false, vatExempt: true });
        expect(reconcileChargeFlags({ noAdditionalCharges: true, vatExempt: true }, [{ treatment: "INPUT_VAT" }]))
            .toEqual({ noAdditionalCharges: false, vatExempt: false });
    });

    test("returns the same values when nothing conflicts", () => {
        expect(reconcileChargeFlags({ noAdditionalCharges: true, vatExempt: true }, [])).toEqual({ noAdditionalCharges: true, vatExempt: true });
    });
});
