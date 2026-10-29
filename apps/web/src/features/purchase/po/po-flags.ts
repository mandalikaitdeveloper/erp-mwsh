import type { PurchaseChargeTreatmentDTO } from "@erp/shared";

export type PoChargeFlags = { noAdditionalCharges: boolean; vatExempt: boolean };

/** A charge row as the switches see it: only its treatment matters; a new row has no category yet. */
export type FlagCharge = { treatment?: PurchaseChargeTreatmentDTO | null };

const hasVatCharge = (charges: readonly FlagCharge[]): boolean => charges.some((charge) => charge.treatment === "INPUT_VAT");

/**
 * BR11: "Tanpa biaya tambahan" needs no charge row at all; "Non-PPN" needs no INPUT_VAT charge.
 * UX only: the server and the DB trigger refuse the conflict too.
 */
export function chargeFlagAvailability(charges: readonly FlagCharge[]): { noAdditionalChargesDisabled: boolean; vatExemptDisabled: boolean } {
    return { noAdditionalChargesDisabled: charges.length > 0, vatExemptDisabled: hasVatCharge(charges) };
}

/** Adding a charge turns the conflicting switch off, so the form never holds a combination the server refuses. */
export function reconcileChargeFlags(flags: PoChargeFlags, charges: readonly FlagCharge[]): PoChargeFlags {
    const availability = chargeFlagAvailability(charges);
    return {
        noAdditionalCharges: availability.noAdditionalChargesDisabled ? false : flags.noAdditionalCharges,
        vatExempt: availability.vatExemptDisabled ? false : flags.vatExempt,
    };
}

/**
 * Wire flags that differ from the stored ones. An omitted flag keeps its stored value on the server (BR14),
 * so the client sends a flag only when the user changed it.
 */
export function toChangedFlags(
    stored: PoChargeFlags,
    current: PoChargeFlags,
): { no_additional_charges?: boolean; vat_exempt?: boolean } {
    return {
        ...(stored.noAdditionalCharges === current.noAdditionalCharges ? {} : { no_additional_charges: current.noAdditionalCharges }),
        ...(stored.vatExempt === current.vatExempt ? {} : { vat_exempt: current.vatExempt }),
    };
}
