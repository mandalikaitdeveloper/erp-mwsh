import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { createDraft, detail, replaceDraft, requestPurchaseOrderCorrection, submitPurchaseOrder } from "../../../modules/application/purchase/po/po.service.js";
import type { PurchaseOrderChargeInputDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";

const PREFIX = `PC${Date.now().toString(36).slice(-8)}-`;
const creatorEmail = "creator@example.test";
const submitterEmail = "submitter@example.test";
const approverEmail = "approver@example.test";
const actor = (perms: string[] = [], email = approverEmail): RequestUser => ({
    id: `correction-${Math.random().toString(36).slice(2)}`, role: "staff", perms, email, is_system: false,
});
const submitterActor: RequestUser = { id: "system", role: "staff", perms: [], email: submitterEmail, is_system: true };
const systemActor: RequestUser = { id: "system", role: "staff", perms: [], email: "system@example.test", is_system: true };

const createdPoIds: string[] = [];
const createdSupplierIds: number[] = [];
const createdRawMaterialIds: string[] = [];
const createdWarehouseIds: string[] = [];

const cleanupFixtures = async (): Promise<void> => {
    const staleSuppliers = await prisma.supplier.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const supplierIds = [...new Set([...createdSupplierIds, ...staleSuppliers.map((supplier) => supplier.id)])];
    const stalePos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = [...new Set([...createdPoIds, ...stalePos.map((po) => po.id)])];
    if (poIds.length > 0) {
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    }
    if (supplierIds.length > 0) {
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: { in: supplierIds } } });
        await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    }
    await prisma.rawMaterial.deleteMany({ where: { id: { in: createdRawMaterialIds } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouseIds } } });
};

beforeEach(async () => {
    await cleanupFixtures();
    createdPoIds.length = 0;
    createdSupplierIds.length = 0;
    createdRawMaterialIds.length = 0;
    createdWarehouseIds.length = 0;
});

afterEach(cleanupFixtures);

type SeedOptions = {
    currency?: "IDR" | "USD" | "JPY";
    exchangeRate?: number;
    qty?: number;
    unitPrice?: number;
    terms?: Array<{ percent_of_total: number; due_date: Date }>;
    charges?: PurchaseOrderChargeInputDTO[];
};

const seedDraftPo = async (category: "LOCAL" | "IMPORT", options: SeedOptions = {}): Promise<string> => {
    const { currency = "IDR", exchangeRate = 1, qty = 1, unitPrice = 1000 } = options;
    const suffix = `${PREFIX}${createdPoIds.length}`;
    const supplier = await prisma.supplier.create({
        data: { code: suffix, slug: suffix.toLowerCase(), name: suffix, source: category, currency, updated_by: creatorEmail },
    });
    createdSupplierIds.push(supplier.id);
    const rawMaterialId = `${suffix}-RM`;
    const rawMaterial = await prisma.rawMaterial.create({
        data: { id: rawMaterialId, slug: rawMaterialId.toLowerCase(), barcode: rawMaterialId, name: rawMaterialId, is_others: false, updated_by: creatorEmail },
    });
    createdRawMaterialIds.push(rawMaterial.id);
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, raw_material_id: rawMaterial.id, unit_price: unitPrice, min_buy: 1, lead_time: 7, is_preferred: true },
    });
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${suffix}-WH`.toLowerCase(), name: `${suffix} warehouse`, type: ["RAW_MATERIAL"], updated_by: creatorEmail },
    });
    createdWarehouseIds.push(warehouse.id);
    const draft = await createDraft({
        supplier_slug: supplier.slug,
        destination_warehouse_slug: warehouse.slug,
        po_date: new Date(),
        ...(currency === "IDR" ? {} : { exchange_rate: exchangeRate, exchange_rate_date: new Date() }),
        items: [{ rm_slug: rawMaterial.slug, ordered_qty: qty, manual_qty: qty, manual_reason: "Correction fixture", unit_price: unitPrice, allocations: [] }],
        ...(options.charges ? { charges: options.charges } : {}),
        ...(options.terms ? { payment_terms: options.terms } : {}),
    }, systemActor, undefined, creatorEmail);
    const persisted = await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { created_by: creatorEmail }, select: { id: true } });
    createdPoIds.push(persisted.id);
    return draft.slug;
};

const seedPendingPo = async (category: "LOCAL" | "IMPORT", options: SeedOptions = {}): Promise<string> => {
    const slug = await seedDraftPo(category, options);
    await submitPurchaseOrder(slug, { expected_version: 1 }, submitterActor, submitterEmail);
    return slug;
};
// Re-saves a DRAFT through the real replace path (children are deleted and recreated), keeping
// supplier, warehouse, RM, price and terms; only qty and charges change.
const replaceDraftFixture = async (slug: string, change: { qty: number; charges: PurchaseOrderChargeInputDTO[] }): Promise<void> => {
    const po = await detail(slug, systemActor);
    const item = po.items?.[0];
    if (!item || !po.destination_warehouse) throw new Error("fixture PO incomplete");
    await replaceDraft(slug, {
        expected_version: po.version,
        supplier_slug: po.supplier.slug,
        destination_warehouse_slug: po.destination_warehouse.slug,
        po_date: po.po_date,
        ...(po.currency === "IDR" ? {} : { exchange_rate: po.exchange_rate, exchange_rate_date: po.exchange_rate_date }),
        items: [{ rm_slug: item.rm.slug, ordered_qty: change.qty, manual_qty: change.qty, manual_reason: "Correction fixture", unit_price: item.unit_price, allocations: [] }],
        charges: change.charges,
        payment_terms: (po.payment_terms ?? []).map((term) => ({ percent_of_total: term.percent_of_total, due_date: term.due_date })),
    }, systemActor, undefined, creatorEmail);
};
const rmSlugOf = async (slug: string): Promise<string> => {
    const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { rm: { select: { slug: true } } } });
    return item.rm.slug;
};

describe("PO item snapshots and correction mapping", () => {
    test("draft save persists line snapshots with the draft rate", async () => {
        const slug = await seedDraftPo("IMPORT", { currency: "USD", exchangeRate: 16000, unitPrice: 2.5, qty: 100 });
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } } });
        expect(item.line_total?.toFixed(2)).toBe("250.00");
        expect(item.unit_price_idr?.toFixed(2)).toBe("40000.00");
        expect(item.line_total_idr?.toFixed(2)).toBe("4000000.00");
        const po = await detail(slug, systemActor);
        expect(po.items?.[0]?.unit_price_idr).toBe(40000);
        expect(po.rate_locked).toBe(false);
        expect(po.exchange_rate_history_id).toBeNull();
    });

    test("null snapshots (rows written by the previous API) fall back to the line formula", async () => {
        const slug = await seedDraftPo("IMPORT", { currency: "USD", exchangeRate: 16000, unitPrice: 2.5, qty: 100 });
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { unit_price_idr: null, line_total: null, line_total_idr: null } });
        const po = await detail(slug, systemActor);
        expect(po.items?.[0]).toMatchObject({ unit_price_idr: 40000, line_total: 250, line_total_idr: 4_000_000 });
    });

    test("legacy correction row maps read-only without throwing", async () => {
        const slug = await seedDraftPo("LOCAL");
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, version: true } });
        const approval = await prisma.purchaseApproval.create({ data: {
            purchase_order_id: po.id, submission_no: 1, po_version: po.version, submitted_by: "submitter@example.test",
            submitted_at: new Date(), decision: "CORRECTION_REQUESTED", decided_by: "approver@example.test", decided_at: new Date(), reason: "Cek ulang",
        } });
        await prisma.purchaseApprovalCorrection.create({ data: {
            purchase_approval_id: approval.id, scope: "PO_HEADER", target_id: "orphan-uuid", field: "something_else",
            reason: "Ubah jumlah menjadi 10",
        } });
        const mapped = await detail(slug, systemActor);
        const correction = mapped.approvals?.[0]?.corrections[0];
        expect(correction).toMatchObject({ is_legacy: true, field: null, anchor_label: null, outcome: null, reason: "Ubah jumlah menjadi 10" });
    });
});

describe("requestPurchaseOrderCorrection — anchored", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);
    const twoTerms = [{ percent_of_total: 30, due_date: new Date("2026-11-10") }, { percent_of_total: 70, due_date: new Date("2026-12-10") }];

    test("snapshots previous values from the DB and returns PO to DRAFT", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 1000, terms: twoTerms, charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }] });
        const rmSlug = await rmSlugOf(slug);
        const po = await requestPurchaseOrderCorrection(slug, {
            expected_version: 2, reason: "Nego ulang",
            corrections: [
                { scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
                { scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "2026-12-01", reason: "mundur" },
                { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
            ],
        }, approver, approverEmail);
        expect(po.status).toBe("DRAFT");
        const rows = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { purchase_order: { slug } } }, orderBy: { field: "asc" } });
        expect(rows.map((row) => [row.field, row.previous_value, row.suggested_value])).toEqual([
            ["due_date", "2026-11-10", "2026-12-01"], ["fixed_amount", 120, 90], ["ordered_qty", 100, 80],
        ]);
        expect(rows[2]?.anchor_rm_id).not.toBeNull();
        expect(rows[0]?.anchor_sort_order).toBe(0);
        expect(rows[0]?.reason).toBe("mundur");
        expect(rows[2]?.reason).toBeNull();
        const mapped = (await detail(slug, systemActor)).approvals?.at(-1)?.corrections.find((row) => row.field === "ordered_qty");
        const rm = await prisma.rawMaterial.findFirstOrThrow({ where: { slug: rmSlug }, select: { barcode: true, name: true } });
        expect(mapped).toMatchObject({ is_legacy: false, anchor_rm_slug: rmSlug, anchor_label: `${rm.barcode} · ${rm.name}` });
    });

    test("rejects unknown anchors with 400 PURCHASE_CORRECTION_ANCHOR_NOT_FOUND and keeps PENDING_APPROVAL", async () => {
        const slug = await seedPendingPo("LOCAL");
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PAYMENT_TERM", sort_order: 3, field: "percent_of_total", suggested_value: 50 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("rejects a suggestion equal to the current value", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100 });
        const rmSlug = await rmSlugOf(slug);
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 100 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_NO_CHANGE" });
    });

    test("rejects a field that does not fit the charge type", async () => {
        const slug = await seedPendingPo("LOCAL", { charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }] });
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "CHARGE", sort_order: 0, field: "percent_value", suggested_value: 2 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_FIELD_MISMATCH" });
    });

    test("expand-phase legacy row shape is rejected with 400 before any write", async () => {
        const slug = await seedPendingPo("LOCAL");
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", target_id: "item-1", reason: "ubah" }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_ANCHOR_NOT_FOUND" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("PENDING_APPROVAL");
    });

    test("reason-only request still works", async () => {
        const slug = await seedPendingPo("LOCAL");
        const po = await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Cek ulang" }, approver, approverEmail);
        expect(po.status).toBe("DRAFT");
    });
});

describe("resubmit freezes outcomes", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);

    test("APPLIED / UNCHANGED / REMOVED / CHANGED (charge type flipped)", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 1000,
            terms: [{ percent_of_total: 30, due_date: new Date("2026-11-10") }, { percent_of_total: 70, due_date: new Date("2026-12-10") }],
            charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120 }, { label: "Asuransi", charge_type: "FIXED", fixed_amount: 50 }] });
        const rmSlug = await rmSlugOf(slug);
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [
            { scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
            { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 50 },
            { scope: "CHARGE", sort_order: 1, field: "fixed_amount", suggested_value: 40 },
            { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
        ] }, approver, approverEmail);
        // creator: qty applied, terms untouched, charge #2 removed, charge #1 becomes PERCENT
        await replaceDraftFixture(slug, { qty: 80, charges: [{ label: "Ongkir", charge_type: "PERCENT", percent_value: 2 }] });
        const version = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).version;
        await submitPurchaseOrder(slug, { expected_version: version }, submitterActor, submitterEmail);
        const rows = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { purchase_order: { slug } } }, orderBy: [{ field: "asc" }, { anchor_sort_order: "asc" }] });
        expect(rows.map((row) => [row.field, row.status, row.outcome, row.outcome_value])).toEqual([
            ["fixed_amount", "ADDRESSED", "CHANGED", null],   // charge #1 flipped to PERCENT
            ["fixed_amount", "ADDRESSED", "REMOVED", null],   // charge #2 deleted
            ["ordered_qty", "ADDRESSED", "APPLIED", 80],
            ["percent_of_total", "ADDRESSED", "UNCHANGED", 30],
        ]);
    });

    test("legacy rows become ADDRESSED with null outcome", async () => {
        const slug = await seedPendingPo("LOCAL");
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x" }, approver, approverEmail);
        const approval = await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug }, decision: "CORRECTION_REQUESTED" } });
        await prisma.purchaseApprovalCorrection.create({ data: { purchase_approval_id: approval.id, scope: "PO_HEADER", reason: "lama" } });
        await submitPurchaseOrder(slug, { expected_version: 3 }, submitterActor, submitterEmail);
        const legacy = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { purchase_approval_id: approval.id } });
        expect([legacy.status, legacy.outcome]).toEqual(["ADDRESSED", null]);
    });

    test("stale resubmit writes no outcome", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100 });
        const rmSlug = await rmSlugOf(slug);
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", rm_slug: rmSlug, field: "ordered_qty", suggested_value: 80 }] }, approver, approverEmail);
        await expect(submitPurchaseOrder(slug, { expected_version: 99 }, submitterActor, submitterEmail)).rejects.toMatchObject({ statusCode: 409 });
        const row = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { approval: { purchase_order: { slug } } } });
        expect([row.status, row.outcome]).toEqual(["OPEN", null]);
    });
});
