import { Prisma } from "@prisma/client";
import { ValidationError } from "../../../../../lib/errors.js";
import {
    PURCHASE_ORDER_SOURCE,
    PURCHASE_ORDER_STATUS,
} from "@erp/shared/purchase/po/po.schema";

export type PurchaseOrderSource = (typeof PURCHASE_ORDER_SOURCE)[number];
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUS)[number];

export const MAX_DOCUMENT_TOTAL = new Prisma.Decimal("90000000000000.00");

export function derivePurchaseOrderSource(
    lines: ReadonlyArray<{ ordered: Prisma.Decimal.Value; allocated: Prisma.Decimal.Value }>,
): PurchaseOrderSource {
    if (lines.length === 0) return "MANUAL";
    const totalAllocated = lines.reduce(
        (sum, line) => sum.plus(line.allocated),
        new Prisma.Decimal(0),
    );
    const totalOrdered = lines.reduce(
        (sum, line) => sum.plus(line.ordered),
        new Prisma.Decimal(0),
    );
    if (totalAllocated.equals(0)) return "MANUAL";
    if (totalAllocated.equals(totalOrdered)) return "FORECAST_WORK_ORDER";
    return "MIXED";
}

export function derivePurchaseOrderStatus(
    lines: ReadonlyArray<{
        ordered: Prisma.Decimal.Value;
        cancelled: Prisma.Decimal.Value;
        netReceived: Prisma.Decimal.Value;
    }>,
): Exclude<PurchaseOrderStatus, "DRAFT"> {
    const totalNetReceived = lines.reduce(
        (sum, line) => sum.plus(line.netReceived),
        new Prisma.Decimal(0),
    );
    const allEffectiveZero = lines.every((line) => {
        const effective = new Prisma.Decimal(line.ordered).minus(line.cancelled);
        return effective.equals(0);
    });
    const allCovered = lines.every((line) => {
        const effective = new Prisma.Decimal(line.ordered).minus(line.cancelled);
        const open = Prisma.Decimal.max(effective.minus(line.netReceived), new Prisma.Decimal(0));
        return open.equals(0);
    });

    if (totalNetReceived.equals(0) && allEffectiveZero) return "CANCELLED";
    if (allCovered) return "RECEIVED";
    if (totalNetReceived.greaterThan(0)) return "PARTIALLY_RECEIVED";
    return "ORDERED";
}

export function assertCancellationDistribution(input: {
    itemCancelQty: Prisma.Decimal;
    allocationCancelQty: Prisma.Decimal;
    manualCancelQty: Prisma.Decimal;
}): void {
    if (!input.itemCancelQty.equals(input.allocationCancelQty.plus(input.manualCancelQty))) {
        throw new ValidationError("Distribusi pembatalan harus sama dengan pembatalan item");
    }
}

export function calculatePurchaseOrderTotals(
    lines: ReadonlyArray<{ orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal }>,
    exchangeRate: Prisma.Decimal,
): { totalAmount: Prisma.Decimal; totalAmountIdr: Prisma.Decimal } {
    const totalAmount = lines.reduce(
        (sum, line) => sum.plus(line.orderedQty.mul(line.unitPrice)),
        new Prisma.Decimal(0),
    );
    return {
        totalAmount: totalAmount.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        totalAmountIdr: totalAmount
            .mul(exchangeRate)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    };
}

export function assertPurchaseDecimalBounds(input: {
    lines: ReadonlyArray<{ orderedQty: Prisma.Decimal; unitPrice: Prisma.Decimal }>;
    exchangeRate: Prisma.Decimal;
    currency: "IDR" | "USD" | "CNY" | "EUR";
}): void {
    if (input.exchangeRate.lessThanOrEqualTo(0) || input.exchangeRate.greaterThan(1_000_000)) {
        throw new ValidationError("Exchange rate tidak valid");
    }
    const totalAmount = input.lines.reduce(
        (sum, line) => sum.plus(line.orderedQty.mul(line.unitPrice)),
        new Prisma.Decimal(0),
    );
    const totalAmountIdr = totalAmount.mul(input.exchangeRate);
    if (totalAmount.greaterThan(MAX_DOCUMENT_TOTAL) || totalAmountIdr.greaterThan(MAX_DOCUMENT_TOTAL)) {
        throw new ValidationError("Total Purchase Order melebihi batas yang diizinkan");
    }
}