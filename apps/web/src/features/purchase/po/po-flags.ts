export type PoChargeFlags = { noAdditionalCharges: boolean; vatExempt: boolean };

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
