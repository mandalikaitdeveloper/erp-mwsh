import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupReceiptFixtures, seedLegacyReceipt, seedOrderedPo, type OrderedPoFixture } from "../receipt/receipt.fixtures.js";
import {
    cleanupQcCoverageWarehouses,
    cleanupQcRows,
    seedCountCorrection,
    seedCountCorrectionReversal,
    type CoverageReceiptTarget,
} from "../../qc/qc.fixture.js";
import { cleanupItemQcPos, seedItemCountCorrection, seedItemOrderedPo, seedItemReceipt } from "./po-item-qc.fixture.js";

const SYSTEM: RequestUser = { id: "po-coverage-test", role: "system", perms: [], email: "po-coverage@test.local", is_system: true };

const cleanup = async (): Promise<void> => {
    await cleanupQcRows();
    await cleanupQcCoverageWarehouses();
    await cleanupReceiptFixtures();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);

const receive = async (po: OrderedPoFixture, qty: number, itemIndex = 0) => {
    const seeded = await seedLegacyReceipt(po, [{ item_index: itemIndex, qty }], { actor: SYSTEM.email });
    const response = { slug: seeded.receipt_slug, po_version: seeded.po_version };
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

// The tests that call `poService.*` run on an ITEM PO (BR3: an old PO is not shown). The receipts, QC rows, and count
// corrections of an item line are inserted directly (`po-item-qc.fixture.ts`): the QC writes of an item line are S4-2.
// The two tests that read `loadSupplierCoverage` only keep the old-row fixtures.
describe("loadSupplierCoverage and Purchase readers (DB)", () => {
    test("count correction -2 reopens 2 on status, detail, list, and open lines", async () => {
        const po = await seedItemOrderedPo([100]);
        const receipt = await seedItemReceipt(po, { qty: 100 });
        expect((await poService.detail(po.po_slug, SYSTEM)).status).toBe("RECEIVED");

        await seedItemCountCorrection(po, receipt, 98);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(row?.po_item_id).toBe(po.po_item_ids[0]);
        expect(row?.net_receipt_qty.toNumber()).toBe(100);
        expect(row?.net_correction_qty.toNumber()).toBe(-2);
        expect(row?.supplier_received_qty.toNumber()).toBe(98);
        expect(row?.open_qty.toNumber()).toBe(2);
        expect(row?.in_qc_qty.toNumber()).toBe(98);
        expect(row?.received_qc_qty.toNumber()).toBe(100);

        expect(await prisma.$transaction((tx) => derivePurchaseOrderStatusFromDb(tx, po.po_id))).toBe("PARTIALLY_RECEIVED");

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

        const list = await poService.list({ search: po.po_number }, SYSTEM);
        expect(list.items.find((item) => item.slug === po.po_slug)?.open_qty).toBe(2);

        const lines = await poService.listLines({ search: po.po_number, status: "RECEIVED" }, SYSTEM);
        expect(lines.items[0]?.line.open_qty).toBe(2);
        expect(lines.items[0]?.line.net_received_qty).toBe(98);
    });

    test("two receipt items with two corrections are aggregated before the join", async () => {
        const po = await seedItemOrderedPo([100]);
        const first = await seedItemReceipt(po, { qty: 60 });
        const second = await seedItemReceipt(po, { qty: 40 });
        await seedItemCountCorrection(po, first, 58);
        await seedItemCountCorrection(po, second, 39);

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
        const { target } = await receive(po, 100);
        const seeded = await seedCountCorrection(target, 98);
        await seedCountCorrectionReversal(seeded);

        const [row] = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(row?.net_correction_qty.toNumber()).toBe(0);
        expect(row?.supplier_received_qty.toNumber()).toBe(100);
        expect(row?.open_qty.toNumber()).toBe(0);
        expect(await prisma.$transaction((tx) => derivePurchaseOrderStatusFromDb(tx, po.po_id))).toBe("RECEIVED");
    });

    test("cancel remainder allows only the reopened shortage", async () => {
        const po = await seedItemOrderedPo([100]);
        const receipt = await seedItemReceipt(po, { qty: 100 });
        await seedItemCountCorrection(po, receipt, 98);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "PARTIALLY_RECEIVED" } });
        const response = { po_version: receipt.po_version };

        await expect(cancelRemainderForTest(po.po_slug, {
            expected_version: response.po_version, reason: "Sisa batal",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 3, allocation_cancellations: [], manual_cancel_qty: 3 }],
        }, SYSTEM, SYSTEM.email)).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");

        const cancelled = await cancelRemainderForTest(po.po_slug, {
            expected_version: response.po_version, reason: "Sisa batal",
            cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: 2, allocation_cancellations: [], manual_cancel_qty: 2 }],
        }, SYSTEM, SYSTEM.email);
        expect(cancelled.status).toBe("RECEIVED");
        expect(cancelled.open_qty).toBe(0);
    });

    test("legacy missing stays settled coverage and is not used for QC shortages", async () => {
        const po = await seedItemOrderedPo([100]);
        await seedItemReceipt(po, { qty: 60, missing_qty: 40 });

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
        await receive(po, 4);
        const viaTransaction = await prisma.$transaction((tx) => loadSupplierCoverage(tx, [po.po_id]));
        const viaClient = await loadSupplierCoverage(prisma, [po.po_id]);
        expect(viaTransaction.map((row) => row.open_qty.toNumber())).toEqual([6]);
        expect(viaClient.map((row) => row.open_qty.toNumber())).toEqual([6]);
        expect(await loadSupplierCoverage(prisma, [])).toEqual([]);
    });
});
