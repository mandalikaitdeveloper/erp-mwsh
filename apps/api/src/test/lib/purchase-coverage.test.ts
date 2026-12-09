import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { derivePurchaseOrderStatusFromCoverage, deriveSupplierCoverage } from "../../lib/purchase-coverage/coverage.utils.js";

const d = (value: number) => new Prisma.Decimal(value);

const coverage = (input: { ordered: number; cancelled?: number; receipts?: number; corrections?: number; missing?: number }) =>
    deriveSupplierCoverage({
        ordered: input.ordered,
        cancelled: input.cancelled ?? 0,
        netReceipts: input.receipts ?? 0,
        netCorrections: input.corrections ?? 0,
        legacyMissing: input.missing ?? 0,
    });

describe("deriveSupplierCoverage (pure)", () => {
    test("PO 100 with receipt 60 keeps 40 open", () => {
        const result = coverage({ ordered: 100, receipts: 60 });
        expect(result.supplierReceived.toNumber()).toBe(60);
        expect(result.open.toNumber()).toBe(40);
    });

    test("PO 100 with receipt 100 has nothing open", () => {
        expect(coverage({ ordered: 100, receipts: 100 }).open.toNumber()).toBe(0);
    });

    test("count -2 reopens 2 for the supplier", () => {
        const result = coverage({ ordered: 100, receipts: 100, corrections: -2 });
        expect(result.supplierReceived.toNumber()).toBe(98);
        expect(result.open.toNumber()).toBe(2);
    });

    test("a follow-up delivery of 2 closes the shortage again", () => {
        const result = coverage({ ordered: 100, receipts: 102, corrections: -2 });
        expect(result.supplierReceived.toNumber()).toBe(100);
        expect(result.open.toNumber()).toBe(0);
    });

    test("a count of zero leaves the whole order open", () => {
        const result = coverage({ ordered: 100, receipts: 100, corrections: -100 });
        expect(result.supplierReceived.toNumber()).toBe(0);
        expect(result.open.toNumber()).toBe(100);
    });

    test("legacy missing keeps its settled meaning", () => {
        const result = coverage({ ordered: 100, receipts: 60, missing: 40 });
        expect(result.legacySettledMissing.toNumber()).toBe(40);
        expect(result.open.toNumber()).toBe(0);
    });

    test("cancellation reduces the effective order and open never goes negative", () => {
        expect(coverage({ ordered: 100, cancelled: 40, receipts: 60 }).open.toNumber()).toBe(0);
        expect(coverage({ ordered: 100, cancelled: 40, receipts: 70 }).open.toNumber()).toBe(0);
        expect(coverage({ ordered: 100, cancelled: 40 }).effectiveOrdered.toNumber()).toBe(60);
    });
});

describe("derivePurchaseOrderStatusFromCoverage (pure)", () => {
    const line = (input: { ordered: number; cancelled?: number; receipts?: number; corrections?: number; missing?: number }) => ({
        ordered: d(input.ordered),
        cancelled: d(input.cancelled ?? 0),
        netReceipts: d(input.receipts ?? 0),
        netCorrections: d(input.corrections ?? 0),
        legacyMissing: d(input.missing ?? 0),
    });

    test("maps the QC coverage cases to the PO status", () => {
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100 })])).toBe("ORDERED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 60 })])).toBe("PARTIALLY_RECEIVED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 100 })])).toBe("RECEIVED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 100, corrections: -2 })])).toBe("PARTIALLY_RECEIVED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 102, corrections: -2 })])).toBe("RECEIVED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 100, corrections: -100 })])).toBe("ORDERED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, receipts: 60, missing: 40 })])).toBe("RECEIVED");
        expect(derivePurchaseOrderStatusFromCoverage([line({ ordered: 100, cancelled: 100 })])).toBe("CANCELLED");
    });
});
