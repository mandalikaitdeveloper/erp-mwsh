import { Prisma } from "@prisma/client";

// Supplier coverage of one PO item (contract §11, spec §7):
//   effective_ordered = ordered − cancelled
//   supplier_received = net receipts + net count corrections
//   open = max(effective_ordered − supplier_received − legacy_settled_missing, 0)
// Goods Issue, loans, and quality decisions never change supplier coverage.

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

// Over-receipt check of the QC receive (receive-quantity-difference BR2, BR3): a reason above the reference, and a
// confirmation above 110% of it. The tolerance no longer refuses a quantity on its own.
export const OVER_RECEIPT_TOLERANCE = new Prisma.Decimal("0.10");

export type OverReceiptCheck = "NO_REMAINING" | "WITHIN" | "REASON_REQUIRED" | "OVER_TOLERANCE" | "OVER_WITH_REASON";

/**
 * Classifies a positive incoming quantity against its reference. Order (api.md → Receive request): no reference, then a
 * missing reason above the reference, then above 110% (the caller asks the confirmation). A confirmation never replaces
 * the reason (AB2).
 */
export function classifyOverReceipt(remaining: Prisma.Decimal.Value, qty: Prisma.Decimal.Value, hasReason: boolean): OverReceiptCheck {
    const rest = new Prisma.Decimal(remaining);
    const value = new Prisma.Decimal(qty);
    if (rest.lte(0)) return "NO_REMAINING";
    if (value.lte(rest)) return "WITHIN";
    if (!hasReason) return "REASON_REQUIRED";
    if (value.gt(rest.mul(OVER_RECEIPT_TOLERANCE.plus(1)))) return "OVER_TOLERANCE";
    return "OVER_WITH_REASON";
}
