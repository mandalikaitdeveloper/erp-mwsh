import type { PurchaseChargeBilledByDTO } from "@erp/shared";
// Preview only: mirrors po.service.ts rounding (half-up to 2 dp).
export const round2 = (value: number): number => {
    const sign = value < 0 ? -1 : 1;
    return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
};

export type ScopeCharge = { charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number; billed_by?: PurchaseChargeBilledByDTO };
export type ChargeScopes = { subtotal: number; supplierPayable: number; thirdParty: number; total: number; subtotalIdr: number; supplierPayableIdr: number; thirdPartyIdr: number; totalIdr: number };

// Preview only; mirrors calculatePurchaseOrderTotals (subtotal rounded once, each charge rounded, IDR per part).
export function summarizeChargeScopes(subtotalRaw: number, charges: readonly ScopeCharge[], rate: number): ChargeScopes {
    const subtotal = round2(subtotalRaw);
    const amounts = charges.map((charge) => ({
        amount: round2(charge.charge_type === "PERCENT" ? subtotal * (charge.percent_value ?? 0) / 100 : charge.fixed_amount ?? 0),
        thirdParty: charge.billed_by === "THIRD_PARTY",
    }));
    const sum = (rows: typeof amounts) => round2(rows.reduce((total, row) => total + row.amount, 0));
    const sumIdr = (rows: typeof amounts) => round2(rows.reduce((total, row) => total + round2(row.amount * rate), 0));
    const supplier = amounts.filter((row) => !row.thirdParty);
    const third = amounts.filter((row) => row.thirdParty);
    const subtotalIdr = round2(subtotal * rate);
    return {
        subtotal, supplierPayable: round2(subtotal + sum(supplier)), thirdParty: sum(third), total: round2(subtotal + sum(amounts)),
        subtotalIdr, supplierPayableIdr: round2(subtotalIdr + sumIdr(supplier)), thirdPartyIdr: sumIdr(third), totalIdr: round2(subtotalIdr + sumIdr(amounts)),
    };
}
