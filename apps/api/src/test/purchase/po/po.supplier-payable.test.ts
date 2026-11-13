import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { previewPurchaseOrderApproval } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { approveAndClearChoices as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { cancelPurchaseOrder, createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { payPurchaseOrderPaymentTerm } from "../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import type { RequestUser } from "../../../types/index.js";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";

const ACTOR = "po-payable@test.local";
const RM_ID = "rm-po-payable-001";
const system: RequestUser = { id: "po-payable-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };
let supplierId = 0;
let warehouseId = "";
let thirdPartyId = 0;
let vatId = 0;
const today = new Date();
const poDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 11));

async function cleanup() {
    if (supplierId) {
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    if (warehouseId) { await prisma.warehouse.deleteMany({ where: { id: warehouseId } }); warehouseId = ""; }
    await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: ["payable-bea-masuk", "payable-ppn"] } } });
}

beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: "PO-PAY-SUP", slug: "po-payable-supplier", name: "PO Payable Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
    supplierId = supplier.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: "RM-PO-PAY-1", name: "RM Payable 1", is_others: false, updated_by: ACTOR } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: (await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } })).currency, raw_material_id: RM_ID, unit_price: 1000, is_preferred: true } });
    const warehouse = await prisma.warehouse.create({ data: { slug: `po-payable-wh-${Date.now()}`, name: "PO Payable WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
    thirdPartyId = (await prisma.purchaseChargeCategory.create({ data: { slug: "payable-bea-masuk", name: "Payable Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } })).id;
    // legacy-other is LANDED_COST; PPN needs a real INPUT_VAT/SUPPLIER category for the breakdown assertions.
    vatId = (await prisma.purchaseChargeCategory.create({ data: { slug: "payable-ppn", name: "Payable PPN", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 10 } })).id;
});
afterEach(cleanup);

// qty 10 × 1000 = 10000; PPN 10% supplier = 1000; Bea Masuk 500 pihak ketiga.
async function submitted() {
    const draft = await createDraft({
        supplier_slug: "po-payable-supplier", po_date: poDate,
        items: [{ rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        charges: [
            { label: "PPN", charge_type: "PERCENT", percent_value: 10, category_slug: "payable-ppn" },
            { label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 500, category_slug: "payable-bea-masuk" },
        ],
        payment_terms: [{ percent_of_total: 100, due_date: new Date("2026-12-01T00:00:00.000Z") }],
    }, system, undefined, ACTOR);
    await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouseId } });
    const pending = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, system, ACTOR);
    return { slug: draft.slug, version: pending.version };
}

describe("supplier payable across the PO lifecycle", () => {
    test("draft, preview and approve keep supplier payable = goods + supplier charges; terms follow it", async () => {
        const po = await submitted();
        const preview = await previewPurchaseOrderApproval(po.slug, system);
        expect(preview).toMatchObject({ subtotal_amount: 10000, supplier_payable_amount: 11000, third_party_amount: 500, total_amount: 11500 });
        const approved = await approvePurchaseOrder(po.slug, { expected_version: preview.version, expected_exchange_rate_history_id: preview.exchange_rate_history_id }, system, `${ACTOR}.approver`);
        expect(approved).toMatchObject({ supplier_payable_amount: 11000, total_amount: 11500 });
        expect(approved.payment_terms?.map((term) => term.amount)).toEqual([11000]);
        expect(approved.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, landed_cost: { amount: 10500 }, input_vat: { amount: 1000 } });
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(row.supplier_payable_amount.toFixed(2)).toBe("11000.00");
        expect(thirdPartyId).toBeGreaterThan(0);
        expect(vatId).toBeGreaterThan(0);
    });

    async function orderedPo() {
        const po = await submitted();
        const preview = await previewPurchaseOrderApproval(po.slug, system);
        const approved = await approvePurchaseOrder(po.slug, { expected_version: preview.version, expected_exchange_rate_history_id: preview.exchange_rate_history_id }, system, `${ACTOR}.approver`);
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po: { slug: po.slug } } });
        return { slug: po.slug, version: approved.version, item, term };
    }

    test("cancel remainder recomputes with charges: PPN follows the new subtotal, fixed charge stays", async () => {
        const po = await orderedPo();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Kurangi",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
        }, system, ACTOR);
        // subtotal 5000; PPN 10% = 500; Bea Masuk 500 → supplier payable 5500, total 6000
        expect(cancelled).toMatchObject({ subtotal_amount: 5000, supplier_payable_amount: 5500, total_amount: 6000 });
        // Charge rows are rewritten so detail/breakdown/print agree with the totals; terms are left alone.
        expect(cancelled.charges?.map((charge) => [charge.label, charge.amount])).toEqual([["PPN", 500], ["Bea Masuk", 500]]);
        expect(cancelled.charge_breakdown).toMatchObject({ third_party: { amount: 500 }, input_vat: { amount: 500 }, landed_cost: { amount: 5500 } });
        expect(cancelled.payment_terms?.map((term) => term.amount)).toEqual([11000]);
        expect(cancelled.payment_status).toBe("UNPAID");
    });

    test("cancelling the whole remainder (CANCELLED) keeps terms and leaves the mismatch stored", async () => {
        const po = await orderedPo();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Batal semua",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 10, allocation_cancellations: [], manual_cancel_qty: 10 }],
        }, system, ACTOR);
        // subtotal 0; PPN 0; Bea Masuk 500 stays (fixed, third party)
        expect(cancelled).toMatchObject({ status: "CANCELLED", subtotal_amount: 0, supplier_payable_amount: 0, total_amount: 500 });
        expect(cancelled.charges?.map((charge) => charge.amount)).toEqual([0, 500]);
        expect(cancelled.payment_terms?.map((term) => term.amount)).toEqual([11000]);
    });

    test("cancel after a PAID term keeps the paid term and payment status untouched", async () => {
        const po = await orderedPo();
        // Follow the payPurchaseOrderPaymentTerm call shape used in amend/amend.service.test.ts.
        const paid = await payPurchaseOrderPaymentTerm(po.slug, po.term.slug, { expected_version: po.version }, system, ACTOR);
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: paid.version, reason: "Kurangi setelah bayar",
            cancellations: [{ item_slug: po.item.slug, cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
        }, system, ACTOR);
        expect(cancelled).toMatchObject({ supplier_payable_amount: 5500, payment_status: "PAID" });
        expect(cancelled.payment_terms?.[0]).toMatchObject({ amount: 11000, status: "PAID" });
    });

    test("fractional rate: Σ term IDR equals supplier payable IDR (per-part rounding)", async () => {
        const draft = await createDraft({
            supplier_slug: "po-payable-supplier", po_date: poDate, currency: "USD", exchange_rate: 1.5, exchange_rate_date: poDate,
            items: [{ rm_slug: RM_ID, ordered_qty: 1, manual_qty: 1, unit_price: 1.01, allocations: [], override_reason: "Harga USD" }],
            charges: [{ label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
            payment_terms: [{ percent_of_total: 50, due_date: new Date("2026-12-01T00:00:00.000Z") }, { percent_of_total: 50, due_date: new Date("2027-01-01T00:00:00.000Z") }],
        }, system, undefined, ACTOR);
        expect(draft.supplier_payable_amount_idr).toBe(1.54);
        expect(draft.payment_terms?.reduce((sum, term) => sum + term.amount_idr, 0)).toBe(1.54);
    });
});
