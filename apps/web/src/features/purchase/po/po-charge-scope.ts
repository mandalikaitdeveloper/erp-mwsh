import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";
// Preview only: mirrors po.service.ts rounding (half-up to 2 dp).
export const round2 = (value: number): number => {
    const sign = value < 0 ? -1 : 1;
    return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
};

// The sign comes from the treatment of the row (or of the picked category), never from the label (po-discount N6).
export type ScopeCharge = { charge_type: "PERCENT" | "FIXED"; percent_value?: number; fixed_amount?: number; billed_by?: PurchaseChargeBilledByDTO; treatment?: PurchaseChargeTreatmentDTO };
export type ChargeScopes = {
    subtotal: number; supplierPayable: number; thirdParty: number; total: number; subtotalIdr: number; supplierPayableIdr: number; thirdPartyIdr: number; totalIdr: number;
    // Discount rows are positive amounts; net goods = subtotal − discounts (BR2, BR5).
    discount: number; discountIdr: number; netGoods: number; netGoodsIdr: number; discountExceedsSubtotal: boolean;
};
export type ChargeRowAmount = { amount: number; amountIdr: number };

export const isDiscountCharge = (charge: Pick<ScopeCharge, "treatment">): boolean => charge.treatment === "DISCOUNT";

// Preview only; mirrors calculatePurchaseOrderCharges (BR4, BR6): a PERCENT discount uses the subtotal, any other PERCENT
// charge uses net goods, and each IDR discount is capped, in row order, to the subtotal IDR that is left.
export function previewChargeAmounts(subtotalRaw: number, charges: readonly ScopeCharge[], rate: number): ChargeRowAmount[] {
    const subtotal = round2(subtotalRaw);
    const rawAmount = (charge: ScopeCharge, base: number) => round2(charge.charge_type === "PERCENT" ? base * (charge.percent_value ?? 0) / 100 : charge.fixed_amount ?? 0);
    const discountSum = round2(charges.reduce((sum, charge) => sum + (isDiscountCharge(charge) ? rawAmount(charge, subtotal) : 0), 0));
    const netGoods = round2(subtotal - discountSum);
    let idrLeft = round2(subtotal * rate);
    return charges.map((charge) => {
        if (!isDiscountCharge(charge)) {
            const amount = rawAmount(charge, netGoods);
            return { amount, amountIdr: round2(amount * rate) };
        }
        const amount = rawAmount(charge, subtotal);
        const amountIdr = Math.min(round2(amount * rate), idrLeft);
        idrLeft = round2(idrLeft - amountIdr);
        return { amount, amountIdr };
    });
}

// Preview only; mirrors calculatePurchaseOrderTotals (subtotal rounded once, each charge rounded, IDR per part).
export function summarizeChargeScopes(subtotalRaw: number, charges: readonly ScopeCharge[], rate: number): ChargeScopes {
    const subtotal = round2(subtotalRaw);
    const rows = previewChargeAmounts(subtotal, charges, rate).map((row, index) => ({
        ...row, discount: isDiscountCharge(charges[index]!), thirdParty: charges[index]!.billed_by === "THIRD_PARTY",
    }));
    const sum = (selected: typeof rows) => round2(selected.reduce((total, row) => total + row.amount, 0));
    const sumIdr = (selected: typeof rows) => round2(selected.reduce((total, row) => total + row.amountIdr, 0));
    const discounts = rows.filter((row) => row.discount);
    const others = rows.filter((row) => !row.discount);
    const supplier = others.filter((row) => !row.thirdParty);
    const third = others.filter((row) => row.thirdParty);
    const subtotalIdr = round2(subtotal * rate);
    const discount = sum(discounts);
    const discountIdr = sumIdr(discounts);
    const netGoods = round2(subtotal - discount);
    const netGoodsIdr = round2(subtotalIdr - discountIdr);
    return {
        subtotal, supplierPayable: round2(netGoods + sum(supplier)), thirdParty: sum(third), total: round2(netGoods + sum(others)),
        subtotalIdr, supplierPayableIdr: round2(netGoodsIdr + sumIdr(supplier)), thirdPartyIdr: sumIdr(third), totalIdr: round2(netGoodsIdr + sumIdr(others)),
        discount, discountIdr, netGoods, netGoodsIdr, discountExceedsSubtotal: discount > subtotal,
    };
}
