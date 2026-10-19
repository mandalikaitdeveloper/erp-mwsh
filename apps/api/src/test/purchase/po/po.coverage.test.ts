import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    derivePurchaseOrderStatusFromCoverage,
    deriveSupplierCoverage,
} from "../../../modules/application/purchase/internal/purchase.coverage.utils.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { listPurchaseOrderDiscrepancies } from "../../../modules/application/purchase/discrepancy/discrepancy.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupReceiptFixtures, seedOrderedPo, type OrderedPoFixture } from "../receipt/receipt.fixtures.js";
import {
    cleanupQcCoverageWarehouses,
    cleanupQcRows,
    seedCountCorrection,
    seedCountCorrectionReversal,
    type CoverageReceiptTarget,
} from "../../qc/qc.fixture.js";

const SYSTEM: RequestUser = { id: "po-coverage-test", role: "system", perms: [], email: "po-coverage@test.local", is_system: true };

const cleanup = async (): Promise<void> => {
    await cleanupQcRows();
    await cleanupQcCoverageWarehouses();
    await cleanupReceiptFixtures();
};
beforeEach(cleanup);
afterEach(cleanup);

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

const receive = async (po: OrderedPoFixture, qty: number, version: number, itemIndex = 0) => {
    const response = await receiptService.createReceipt(po.po_slug, {
        expected_version: version,
        idempotency_key: crypto.randomUUID(),
        receipt_date: new Date(),
        items: [{ po_item_slug: po.po_item_slugs[itemIndex]!, qty }],
        notes: null,
    }, SYSTEM.email, SYSTEM);
    const receiptItem = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { receipt: { slug: response.slug } } });
    const target: CoverageReceiptTarget = {
        po_id: po.po_id,
        po_item_id: po.po_item_ids[itemIndex]!,
        rm_id: po.rm_ids[itemIndex]!,
        destination_warehouse_id: po.warehouse_id,
        receipt_id: receiptItem.receipt_id,
        receipt_item_id: receiptItem.id,
        received_qty: qty,
    };
    return { response, target };
};

describe("loadSupplierCoverage and Purchase readers (DB)", () => {
    test("count correction -2 reopens 2 on status, detail, list, open lines, and discrepancy", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        const { response, target } = await receive(po, 100, 1);
        expect((await poService.detail(po.po_slug, SYSTEM)).status).toBe("RECEIVED");

        await seedCountCorrection(target, 98);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(row?.po_item_id).toBe(po.po_item_ids[0]);
        expect(row?.net_receipt_qty.toNumber()).toBe(100);
        expect(row?.net_correction_qty.toNumber()).toBe(-2);
        expect(row?.supplier_received_qty.toNumber()).toBe(98);
        expect(row?.open_qty.toNumber()).toBe(2);
        expect(row?.in_qc_qty.toNumber()).toBe(98);
        expect(row?.received_qc_qty.toNumber()).toBe(100);

        expect(await prisma.$transaction((tx) => poService.derivePurchaseOrderStatusFromDb(tx, po.po_id))).toBe("PARTIALLY_RECEIVED");

        const detail = await poService.detail(po.po_slug, SYSTEM);
        expect(detail.items?.[0]?.net_received_qty).toBe(98);
        expect(detail.items?.[0]?.open_qty).toBe(2);
        expect(detail.items?.[0]?.qc).toEqual({
            active_incoming_qty: 0,
            received_qc_qty: 100,
            count_adjustment_qty: -2,
            in_qc_qty: 98,
            supplier_received_qty: 98,
            legacy_settled_missing_qty: 0,
            supplier_open_qty: 2,
        });
        expect(detail.open_qty).toBe(2);
        expect(detail.qc?.supplier_open_qty).toBe(2);
        // The receipt keeps its original quantity; the correction is a separate immutable row.
        expect(detail.receipts?.[0]?.items[0]?.qty).toBe(100);
        expect(detail.receipts?.[0]?.items[0]?.count_adjustment_qty).toBe(-2);
        expect(response.items[0]?.qty).toBe(100);

        const list = await poService.list({ search: po.po_number }, SYSTEM);
        expect(list.items.find((item) => item.slug === po.po_slug)?.open_qty).toBe(2);

        const lines = await poService.listLines({ search: po.po_number, status: "RECEIVED" }, SYSTEM);
        expect(lines.items[0]?.line.open_qty).toBe(2);
        expect(lines.items[0]?.line.net_received_qty).toBe(98);

        const discrepancies = await listPurchaseOrderDiscrepancies({ page: 1, take: 25, sort_by: "missing_value_idr", sort_order: "desc" }, SYSTEM);
        const discrepancy = discrepancies.items.find((item) => item.po_slug === po.po_slug);
        expect(discrepancy?.missing_qty).toBe(2);
        expect(discrepancy?.net_received_qty).toBe(98);
    });

    test("two receipt items with two corrections are aggregated before the join", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        const first = await receive(po, 60, 1);
        const second = await receive(po, 40, first.response.po_version);
        await seedCountCorrection(first.target, 58);
        await seedCountCorrection(second.target, 39);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        // A joined row product would count 100 twice and -3 twice.
        expect(row?.net_receipt_qty.toNumber()).toBe(100);
        expect(row?.net_correction_qty.toNumber()).toBe(-3);
        expect(row?.supplier_received_qty.toNumber()).toBe(97);
        expect(row?.open_qty.toNumber()).toBe(3);
        const detail = await poService.detail(po.po_slug, SYSTEM);
        expect(detail.items?.[0]?.open_qty).toBe(3);
    });

    test("a reversed count correction restores the coverage once", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        const { target } = await receive(po, 100, 1);
        const seeded = await seedCountCorrection(target, 98);
        await seedCountCorrectionReversal(seeded);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(row?.net_correction_qty.toNumber()).toBe(0);
        expect(row?.supplier_received_qty.toNumber()).toBe(100);
        expect(row?.open_qty.toNumber()).toBe(0);
        expect(await prisma.$transaction((tx) => poService.derivePurchaseOrderStatusFromDb(tx, po.po_id))).toBe("RECEIVED");
    });

    test("cancel remainder allows only the reopened shortage", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        const { target, response } = await receive(po, 100, 1);
        await seedCountCorrection(target, 98);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "PARTIALLY_RECEIVED" } });

        await expect(poService.cancelPurchaseOrder(po.po_slug, {
            expected_version: response.po_version, reason: "Sisa batal",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 3, allocation_cancellations: [], manual_cancel_qty: 3 }],
        }, SYSTEM, SYSTEM.email)).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");

        const cancelled = await poService.cancelPurchaseOrder(po.po_slug, {
            expected_version: response.po_version, reason: "Sisa batal",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 2, allocation_cancellations: [], manual_cancel_qty: 2 }],
        }, SYSTEM, SYSTEM.email);
        expect(cancelled.status).toBe("RECEIVED");
        expect(cancelled.open_qty).toBe(0);
    });

    test("legacy missing stays settled coverage and is not used for QC shortages", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [100] });
        await receiptService.createReceipt(po.po_slug, {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            receipt_date: new Date(),
            items: [{ po_item_slug: po.po_item_slugs[0]!, qty: 60, missing_qty: 40 }],
            notes: null,
        }, SYSTEM.email, SYSTEM);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(row?.legacy_missing_qty.toNumber()).toBe(40);
        expect(row?.supplier_received_qty.toNumber()).toBe(60);
        expect(row?.open_qty.toNumber()).toBe(0);
        const detail = await poService.detail(po.po_slug, SYSTEM);
        expect(detail.status).toBe("RECEIVED");
        expect(detail.items?.[0]?.qc?.legacy_settled_missing_qty).toBe(40);
        expect(detail.items?.[0]?.missing_qty).toBe(40);
    });

    test("accepts a transaction client and a plain client without a cast", async () => {
        const po = await seedOrderedPo({ version: 1, ordered_quantities: [10] });
        await receive(po, 4, 1);
        const viaTransaction = await prisma.$transaction((tx) => loadSupplierCoverage(tx, [po.po_id]));
        const viaClient = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(viaTransaction.map((row) => row.open_qty.toNumber())).toEqual([6]);
        expect(viaClient.map((row) => row.open_qty.toNumber())).toEqual([6]);
        expect(await loadSupplierCoverage(prisma, [])).toEqual([]);
    });
});
