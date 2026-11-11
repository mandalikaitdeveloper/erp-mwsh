import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { cancelPurchaseOrder } from "../../../modules/application/purchase/po/po.service.js";
import { previewPurchaseOrderApproval } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { approvePurchaseOrderData, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";
import { APPROVER, discountExceeds, makeDiscountFixture } from "./po-discount.fixture.js";

// T6: submit, approve (publish), the approval preview, and remainder cancel with a discount.
// README AC20, AC21, AC27, AC28, AB6, BR3a, BR9 (docs/modules/purchase/po-discount/README.md).
const fx = makeDiscountFixture("pdl");

beforeEach(fx.setup);
afterAll(fx.cleanup);

const money = (value: { toFixed: (digits: number) => string }) => value.toFixed(2);
const itemOf = (slug: string) => prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { id: true, slug: true, cancelled_qty: true } });
const cancelRemainder = async (slug: string, qty: number) => {
    const [po, item] = await Promise.all([fx.stored(slug), itemOf(slug)]);
    return cancelPurchaseOrder(slug, {
        expected_version: po.version, reason: "Sisa batal",
        cancellations: [{ item_slug: item.slug, cancel_qty: qty, allocation_cancellations: [], manual_cancel_qty: qty }],
    }, fx.system, fx.actor);
};

describe("AC27: submit, preview, and approve recompute with the stored discount snapshot", () => {
    test("a non-IDR draft with a PERCENT discount and VAT keeps the BR4–BR6 totals through approve; the preview equals the approve", async () => {
        await prisma.supplier.update({ where: { code: fx.code }, data: { currency: "USD" } });
        const draft = await fx.create({ currency: "USD", exchange_rate: 16250.5, exchange_rate_date: new Date(), charges: [fx.discountPercent(10), fx.vat] }, 1);
        await completeDraftForGate(draft.slug);

        const pending = await submitPurchaseOrderData(draft.slug, { expected_version: draft.version }, fx.system, "pdl-submitter@test.local");
        const preview = await previewPurchaseOrderApproval(draft.slug, fx.system);
        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, fx.system, APPROVER);

        expect([pending.total_amount, pending.total_amount_idr]).toEqual([999, 16_234_249.5]);
        expect([preview.total_amount, preview.total_amount_idr, preview.supplier_payable_amount, preview.supplier_payable_amount_idr])
            .toEqual([ordered.total_amount, ordered.total_amount_idr, ordered.supplier_payable_amount, ordered.supplier_payable_amount_idr]);
        expect([ordered.status, ordered.total_amount, ordered.total_amount_idr]).toEqual(["ORDERED", 999, 16_234_249.5]);
        const po = await fx.stored(draft.slug);
        expect(po.charges.map((charge) => [charge.treatment, money(charge.amount), money(charge.amount_idr)])).toEqual([
            ["DISCOUNT", "100.00", "1625050.00"], ["INPUT_VAT", "99.00", "1608799.50"],
        ]);
        expect(ordered.charge_discount).toEqual({ amount: 100, amount_idr: 1_625_050 });
    });

    test("AC28: approve of a pending PO whose stored discounts exceed the recomputed subtotal is 422 and the PO stays pending", async () => {
        const draft = await fx.create({ charges: [fx.discount(100_000)] });
        await completeDraftForGate(draft.slug);
        const pending = await submitPurchaseOrderData(draft.slug, { expected_version: draft.version }, fx.system, "pdl-submitter@test.local");
        // Written outside the services: the item price drops, so the goods value falls below the stored discount.
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { unit_price: 50 } });

        await expect(approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, fx.system, APPROVER))
            .rejects.toMatchObject(discountExceeds);

        const po = await fx.stored(draft.slug);
        expect([po.status, po.version, money(po.total_amount)]).toEqual(["PENDING_APPROVAL", pending.version, "900000.00"]);
    });
});

describe("BR3a: remainder cancel", () => {
    test("AC20: a FIXED discount above the lower subtotal is 422 and no row changes; after an amend lowers it, the same cancel succeeds", async () => {
        const ordered = await fx.orderedPo({ charges: [fx.discount(800_000)] });

        await expect(cancelRemainder(ordered.slug, 500)).rejects.toMatchObject(discountExceeds);

        const before = await fx.stored(ordered.slug);
        expect([before.version, money(before.subtotal_amount), money(before.total_amount), (await itemOf(ordered.slug)).cancelled_qty.toFixed(0)])
            .toEqual([ordered.version, "1000000.00", "200000.00", "0"]);
        expect(before.charges.map((charge) => money(charge.amount))).toEqual(["800000.00"]);

        await fx.amend(ordered.slug, ordered.version, { charges: [fx.discount(500_000)] });
        const cancelled = await cancelRemainder(ordered.slug, 500);

        expect([cancelled.subtotal_amount, cancelled.total_amount, cancelled.supplier_payable_amount]).toEqual([500_000, 0, 0]);
        expect(cancelled.charges?.map((charge) => [charge.treatment, charge.amount])).toEqual([["DISCOUNT", 500_000]]);
    });

    test("AC21: a PERCENT discount follows the new subtotal and the cancel succeeds", async () => {
        const ordered = await fx.orderedPo({ charges: [fx.discountPercent(10)] });

        const cancelled = await cancelRemainder(ordered.slug, 400);

        expect(cancelled.charges?.map((charge) => [charge.treatment, charge.amount])).toEqual([["DISCOUNT", 60_000]]);
        expect([cancelled.subtotal_amount, cancelled.total_amount]).toEqual([600_000, 540_000]);
    });

    test("BR9: a 'Diskon' row with a LANDED_COST snapshot keeps it on cancel while the master is DISCOUNT, and still adds", async () => {
        await fx.setMaster(fx.slugs.discount, "LANDED_COST", "SUPPLIER");
        const ordered = await fx.orderedPo({ charges: [fx.discount(100_000)] });
        await fx.setMaster(fx.slugs.discount, "DISCOUNT", "SUPPLIER");

        const cancelled = await cancelRemainder(ordered.slug, 500);

        expect(cancelled.charges?.map((charge) => [charge.treatment, charge.amount])).toEqual([["LANDED_COST", 100_000]]);
        expect(cancelled.total_amount).toBe(600_000);
        expect(cancelled.charge_discount).toBeUndefined();
    });
});

describe("AB6: a held PO row lock serializes a subtotal change and a discount write", () => {
    test("financials waits for the lock, then checks BR3 on the committed subtotal", async () => {
        const draft = await fx.create();
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT id FROM purchase_orders WHERE slug = $1 FOR UPDATE", [draft.slug]);
            let settled = false;
            const write = fx.financials(draft.slug, 1, { charges: [fx.discount(800_000)] }).finally(() => { settled = true; });
            const outcome = write.then(() => "saved", (error: unknown) => error);
            await new Promise((resolve) => setTimeout(resolve, 300));
            expect(settled).toBe(false);

            // The parallel writer lowers the goods value to 500,000 while it holds the lock.
            await holder.query("UPDATE purchase_order_items SET ordered_qty = 500, manual_qty = 500 WHERE po_id = (SELECT id FROM purchase_orders WHERE slug = $1)", [draft.slug]);
            await holder.query("UPDATE purchase_orders SET subtotal_amount = 500000, subtotal_amount_idr = 500000, total_amount = 500000, total_amount_idr = 500000, supplier_payable_amount = 500000, supplier_payable_amount_idr = 500000 WHERE slug = $1", [draft.slug]);
            await holder.query("COMMIT");

            expect(await outcome).toMatchObject(discountExceeds);
        } finally {
            await holder.end();
        }
        const po = await fx.stored(draft.slug);
        expect([money(po.subtotal_amount), po.charges.length]).toEqual(["500000.00", 0]);
    });
});
