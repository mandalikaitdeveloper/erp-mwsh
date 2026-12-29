import type { PurchaseChargeBilledBy, PurchaseChargeTreatment } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { createDraft, replaceDraft, updateDraftFinancials } from "../../../modules/application/purchase/po/po.service.js";
import { amendNowForTest } from "../../fixtures/revision.js";
import type { RequestUser } from "../../../types/index.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { approvePurchaseOrderData, clearChargeChoices, completeDraftForGate, submitPurchaseOrderData } from "./po-gate.fixture.js";

/**
 * Fixture for the PO discount suites (docs/modules/purchase/po-discount/README.md). One LOCAL IDR
 * supplier, one raw material at 1,000 per unit, and four charge categories. Each suite passes its own
 * prefix, so the scoped cleanup of one suite never touches the rows of another.
 */
export function makeDiscountFixture(prefix: string) {
    const run = `${prefix}-${Date.now().toString(36).slice(-6)}`;
    const code = run.replaceAll("-", "").toUpperCase();
    const actor = `${prefix}@test.local`;
    const slugs = { discount: `${run}-diskon`, vat: `${run}-vat`, freight: `${run}-freight`, thirdParty: `${run}-bea` };
    const items = poItemFixture(`${run}-`);
    let rm: PoItemRef = { id: "", sku: "", unitId: 0 };
    const system: RequestUser = { id: "system", role: "staff", perms: [], email: actor, is_system: true };

    async function cleanup(): Promise<void> {
        const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code } }, select: { id: true } })).map((po) => po.id);
        await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.notification.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPayment.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        // The cancel request leaves a pending revision, and a revision restricts its PO (T14).
        await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderRevision.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
        await items.cleanup();
        await prisma.supplier.deleteMany({ where: { code } });
        await prisma.warehouse.deleteMany({ where: { slug: run } });
        await prisma.purchaseChargeCategory.deleteMany({ where: { slug: { in: Object.values(slugs) } } });
        await prisma.loggingActivity.deleteMany({ where: { email: actor } });
    }

    async function setup(): Promise<void> {
        await cleanup();
        const supplier = await prisma.supplier.create({ data: { code, slug: run, name: `Diskon ${run}`, source: "LOCAL", currency: "IDR" } });
        rm = await items.createItem(`${run}-RM`);
        await items.linkSupplier(rm.id, supplier.id, 1000);
        await prisma.warehouse.create({ data: { slug: run, name: `Diskon ${run}`, type: ["RAW_MATERIAL"], updated_by: actor } });
        await prisma.purchaseChargeCategory.createMany({
            data: [
                { slug: slugs.discount, name: `Diskon ${run}`, treatment: "DISCOUNT", billed_by: "SUPPLIER" },
                { slug: slugs.vat, name: `PPN ${run}`, treatment: "INPUT_VAT", billed_by: "SUPPLIER" },
                { slug: slugs.freight, name: `Ongkir ${run}`, treatment: "LANDED_COST", billed_by: "SUPPLIER" },
                { slug: slugs.thirdParty, name: `Bea ${run}`, treatment: "LANDED_COST", billed_by: "THIRD_PARTY" },
            ],
        });
    }

    const setMaster = (slug: string, treatment: PurchaseChargeTreatment, billed_by: PurchaseChargeBilledBy) =>
        prisma.purchaseChargeCategory.update({ where: { slug }, data: { treatment, billed_by } });
    const discount = (amount: number) => ({ label: "Diskon", charge_type: "FIXED" as const, fixed_amount: amount, category_slug: slugs.discount });
    const discountPercent = (value: number) => ({ label: "Diskon", charge_type: "PERCENT" as const, percent_value: value, category_slug: slugs.discount });
    const vat = { label: "PPN", charge_type: "PERCENT" as const, percent_value: 11, category_slug: slugs.vat };
    const thirdParty = (amount: number) => ({ label: "Bea", charge_type: "FIXED" as const, fixed_amount: amount, category_slug: slugs.thirdParty });
    const terms = (...percents: number[]) => percents.map((percent, index) => ({ percent_of_total: percent, due_date: new Date(Date.now() + (index + 1) * 30 * 86_400_000) }));

    /** Goods = qty × 1,000 (default qty 1,000 → subtotal 1,000,000). */
    const draftBody = (extra: Record<string, unknown> = {}, qty = 1000) => ({
        supplier_slug: run, po_date: new Date(), destination_warehouse_slug: run,
        items: [items.itemLine(rm, { ordered_qty: qty, manual_qty: qty, manual_reason: "Stok", unit_price: 1000, allocations: [] })],
        ...extra,
    });
    const create = (extra: Record<string, unknown> = {}, qty?: number) => createDraft(draftBody(extra, qty) as never, system, undefined, actor);
    const replace = (slug: string, version: number, extra: Record<string, unknown> = {}, qty?: number) =>
        replaceDraft(slug, { ...draftBody(extra, qty), expected_version: version } as never, system, undefined, actor);
    const financials = (slug: string, version: number, extra: Record<string, unknown>) =>
        updateDraftFinancials(slug, { expected_version: version, ...extra } as never, system, actor);
    // PU3 T31 (N10): a value change waits for approval; this applies it the way the approve does (the fixture of the revision).
    const amend = (slug: string, version: number, extra: Record<string, unknown>) =>
        amendNowForTest(slug, { expected_version: version, reason: "Ubah diskon", idempotency_key: crypto.randomUUID(), ...extra } as never, system, actor);

    /** An ORDERED PO: draft → gate → submit → approve, then the gate choices cleared. */
    async function orderedPo(extra: Record<string, unknown> = {}, qty?: number) {
        const draft = await create(extra, qty);
        await completeDraftForGate(draft.slug);
        const pending = await submitPurchaseOrderData(draft.slug, { expected_version: draft.version }, system, `${prefix}-submitter@test.local`);
        const ordered = await approvePurchaseOrderData(draft.slug, { expected_version: pending.version }, system, APPROVER);
        await clearChargeChoices(draft.slug);
        return ordered;
    }

    const stored = (slug: string) => prisma.purchaseOrder.findUniqueOrThrow({
        where: { slug },
        select: {
            id: true, version: true, status: true, subtotal_amount: true, total_amount: true, total_amount_idr: true,
            supplier_payable_amount: true, supplier_payable_amount_idr: true,
            charges: { orderBy: { sort_order: "asc" }, select: { label: true, amount: true, amount_idr: true, treatment: true, billed_by: true } },
            payment_terms: { orderBy: { sort_order: "asc" }, select: { amount: true, status: true } },
        },
    });

    return {
        run, code, actor, item: () => rm, slugs, system, cleanup, setup, setMaster, discount, discountPercent, vat, thirdParty, terms,
        draftBody, create, replace, financials, amend, orderedPo, stored,
    };
}

/** A seeded system account (src/test/setup.ts): it passes the approval hierarchy. */
export const APPROVER = "approver@test.local";
export const discountExceeds ={ statusCode: 422, code: "PO_DISCOUNT_EXCEEDS_SUBTOTAL" };
