import { Prisma } from "@prisma/client";

// Supplier coverage of one PO item (contract §11, spec §7):
//   effective_ordered = ordered − cancelled
//   supplier_received = net receipts + net count corrections
//   open = max(effective_ordered − supplier_received − legacy_settled_missing, 0)
// Goods Issue, loans, quality decisions, and handovers never change supplier coverage.

export type SupplierCoverageInput = {
    ordered: Prisma.Decimal.Value;
    cancelled: Prisma.Decimal.Value;
    netReceipts: Prisma.Decimal.Value;
    netCorrections: Prisma.Decimal.Value;
    // Net legacy missing_qty: settled coverage of the old contract, never a new QC shortage.
    legacyMissing: Prisma.Decimal.Value;
};

export type SupplierCoverage = {
    effectiveOrdered: Prisma.Decimal;
    supplierReceived: Prisma.Decimal;
    legacySettledMissing: Prisma.Decimal;
    open: Prisma.Decimal;
};

export type PurchaseOrderCoverageStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

const ZERO = new Prisma.Decimal(0);

export function deriveSupplierCoverage(input: SupplierCoverageInput): SupplierCoverage {
    const effectiveOrdered = new Prisma.Decimal(input.ordered).minus(input.cancelled);
    const supplierReceived = new Prisma.Decimal(input.netReceipts).plus(input.netCorrections);
    const legacySettledMissing = new Prisma.Decimal(input.legacyMissing);
    const open = Prisma.Decimal.max(effectiveOrdered.minus(supplierReceived).minus(legacySettledMissing), ZERO);
    return { effectiveOrdered, supplierReceived, legacySettledMissing, open };
}

/**
 * PO status from supplier coverage: no receipt → ORDERED, receipt with open quantity →
 * PARTIALLY_RECEIVED, every line covered → RECEIVED, nothing effective and nothing received → CANCELLED.
 */
export function derivePurchaseOrderStatusFromCoverage(lines: ReadonlyArray<SupplierCoverageInput>): PurchaseOrderCoverageStatus {
    const coverages = lines.map(deriveSupplierCoverage);
    const totalReceived = coverages.reduce((sum, line) => sum.plus(line.supplierReceived), ZERO);
    if (totalReceived.equals(0) && coverages.every((line) => line.effectiveOrdered.equals(0))) return "CANCELLED";
    if (coverages.every((line) => line.open.equals(0))) return "RECEIVED";
    if (totalReceived.greaterThan(0)) return "PARTIALLY_RECEIVED";
    return "ORDERED";
}

// Over-receipt guard of the Purchase receipt (tolerance 10% of the remaining quantity, reason required above it).
export const OVER_RECEIPT_TOLERANCE = new Prisma.Decimal("0.10");

export type OverReceiptCheck = "NO_REMAINING" | "WITHIN" | "REASON_REQUIRED" | "OVER_TOLERANCE" | "OVER_WITH_REASON";

/** Classifies a positive incoming quantity against the remaining quantity of a PO item. */
export function classifyOverReceipt(remaining: Prisma.Decimal.Value, qty: Prisma.Decimal.Value, hasReason: boolean): OverReceiptCheck {
    const rest = new Prisma.Decimal(remaining);
    const value = new Prisma.Decimal(qty);
    if (rest.lte(0)) return "NO_REMAINING";
    if (value.lte(rest)) return "WITHIN";
    if (value.gt(rest.mul(OVER_RECEIPT_TOLERANCE.plus(1)))) return "OVER_TOLERANCE";
    return hasReason ? "OVER_WITH_REASON" : "REASON_REQUIRED";
}
