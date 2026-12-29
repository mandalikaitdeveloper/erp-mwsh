import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { previewPurchaseOrderApproval } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { approvePurchaseOrderData as approvePurchaseOrder, requestCorrectionData as requestPurchaseOrderCorrection, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { createDraft, detail, list, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { isApprovalRateStale, resolveApprovalRate } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";
import type { PurchaseOrderChargeInputDTO } from "@erp/shared/purchase/po/po.schema";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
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
const itemFixture = poItemFixture(PREFIX);
const createdWarehouseIds: string[] = [];
const createdSnapshotIds: string[] = [];

const cleanupFixtures = async (): Promise<void> => {
    const staleSuppliers = await prisma.supplier.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const supplierIds = [...new Set([...createdSupplierIds, ...staleSuppliers.map((supplier) => supplier.id)])];
    const stalePos = await prisma.purchaseOrder.findMany({ where: { supplier_id: { in: supplierIds } }, select: { id: true } });
    const poIds = [...new Set([...createdPoIds, ...stalePos.map((po) => po.id)])];
    if (poIds.length > 0) {
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    }
    await itemFixture.cleanup();
    if (supplierIds.length > 0) {
        await prisma.supplier.deleteMany({ where: { id: { in: supplierIds } } });
    }
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouseIds } } });
    // Snapshots last: purchase_orders.exchange_rate_history_id is ON DELETE RESTRICT.
    await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: createdSnapshotIds } } });
};

beforeEach(async () => {
    await cleanupFixtures();
    createdPoIds.length = 0;
    createdSupplierIds.length = 0;
    createdWarehouseIds.length = 0;
    createdSnapshotIds.length = 0;
});

afterEach(cleanupFixtures);

type SeedOptions = {
    currency?: "IDR" | "USD" | "JPY";
    exchangeRate?: number;
    qty?: number;
    unitPrice?: number;
    terms?: Array<{ percent_of_total: number; due_date: Date }>;
    charges?: PurchaseOrderChargeInputDTO[];
    lines?: number;
};

const seedDraftPo = async (category: "LOCAL" | "IMPORT", options: SeedOptions = {}): Promise<string> => {
    const { currency = "IDR", exchangeRate = 1, qty = 1, unitPrice = 1000 } = options;
    const suffix = `${PREFIX}${createdPoIds.length}`;
    const supplier = await prisma.supplier.create({
        data: { code: suffix, slug: suffix.toLowerCase(), name: suffix, source: category, currency, updated_by: creatorEmail },
    });
    createdSupplierIds.push(supplier.id);
    const rawMaterials: PoItemRef[] = [];
    for (let line = 0; line < (options.lines ?? 1); line += 1) {
        const rawMaterial = await itemFixture.createItem(line === 0 ? `${suffix}-RM` : `${suffix}-RM${line}`);
        await itemFixture.linkSupplier(rawMaterial.id, supplier.id, unitPrice, supplier.currency);
        rawMaterials.push(rawMaterial);
    }
    const warehouse = await prisma.warehouse.create({
        data: { slug: `${suffix}-WH`.toLowerCase(), name: `${suffix} warehouse`, type: ["RAW_MATERIAL"], updated_by: creatorEmail },
    });
    createdWarehouseIds.push(warehouse.id);
    const draft = await createDraft({
        supplier_slug: supplier.slug,
        destination_warehouse_slug: warehouse.slug,
        po_date: new Date(),
        ...(currency === "IDR" ? {} : { exchange_rate: exchangeRate, exchange_rate_date: new Date() }),
        items: rawMaterials.map((rawMaterial) => itemFixture.itemLine(rawMaterial, { ordered_qty: qty, manual_qty: qty, manual_reason: "Correction fixture", unit_price: unitPrice, allocations: [] })),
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
// supplier, RM, price and terms; only qty and charges change.
const replaceDraftFixture = async (slug: string, change: { qty: number; charges: PurchaseOrderChargeInputDTO[] }): Promise<void> => {
    const po = await detail(slug, systemActor);
    const item = po.items?.[0];
    if (!item) throw new Error("fixture PO incomplete");
    await replaceDraft(slug, {
        expected_version: po.version,
        supplier_slug: po.supplier.slug,
        po_date: po.po_date,
        ...(po.currency === "IDR" ? {} : { exchange_rate: po.exchange_rate, exchange_rate_date: po.exchange_rate_date }),
        items: [{ item_id: item.item?.id ?? "", unit_id: item.unit?.id ?? 0, ordered_qty: change.qty, manual_qty: change.qty, manual_reason: "Correction fixture", unit_price: item.unit_price, allocations: [] }],
        charges: change.charges,
        payment_terms: (po.payment_terms ?? []).map((term) => ({ percent_of_total: term.percent_of_total, due_date: term.due_date })),
    }, systemActor, undefined, creatorEmail);
};
// The PO line slug names the line of a correction (S4-1 BR21: an item line has no RM anchor).
const rmSlugOf = async (slug: string): Promise<string> => {
    const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } }, select: { slug: true } });
    return item.slug;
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

describe("unit price capacity", () => {
    test("price 100.000.000 at rate 1.000.000 stores a unit price IDR of 10^14", async () => {
        const slug = await seedDraftPo("IMPORT", { currency: "USD", exchangeRate: 1_000_000, qty: 0.01, unitPrice: 100_000_000 });
        const item = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { po: { slug } } });
        expect([item.unit_price_idr?.toFixed(4), item.line_total_idr?.toFixed(2)]).toEqual(["100000000000000.0000", "1000000000000.00"]);
    });
});

describe("requestPurchaseOrderCorrection — anchored", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);

    test("a 4-decimal unit price is kept as the previous value", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 0.1234 });
        const rmSlug = await rmSlugOf(slug);
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Nego", corrections: [{ scope: "PO_ITEM", po_item_slug: rmSlug, field: "unit_price", suggested_value: 0.1201 }] }, approver, approverEmail);
        const row = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { approval: { purchase_order: { slug } } } });
        expect([row.previous_value, row.suggested_value]).toEqual([0.1234, 0.1201]);
    });
    const twoTerms = [{ percent_of_total: 30, due_date: new Date("2026-11-10") }, { percent_of_total: 70, due_date: new Date("2026-12-10") }];

    test("snapshots previous values from the DB and returns PO to DRAFT", async () => {
        const slug = await seedPendingPo("LOCAL", { qty: 100, unitPrice: 1000, terms: twoTerms, charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        const rmSlug = await rmSlugOf(slug);
        const po = await requestPurchaseOrderCorrection(slug, {
            expected_version: 2, reason: "Nego ulang",
            corrections: [
                { scope: "PO_ITEM", po_item_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
                { scope: "PAYMENT_TERM", sort_order: 0, field: "due_date", suggested_value: "2026-12-01", reason: "mundur" },
                { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
            ],
        }, approver, approverEmail);
        expect(po.status).toBe("DRAFT");
        const rows = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { purchase_order: { slug } } }, orderBy: { field: "asc" } });
        expect(rows.map((row) => [row.field, row.previous_value, row.suggested_value])).toEqual([
            ["due_date", "2026-11-10", "2026-12-01"], ["fixed_amount", 120, 90], ["ordered_qty", 100, 80],
        ]);
        // BR21 (AC22): a correction on an item line has no RM anchor.
        expect(rows[2]?.anchor_rm_id).toBeNull();
        expect(rows[0]?.anchor_sort_order).toBe(0);
        expect(rows[0]?.reason).toBe("mundur");
        expect(rows[2]?.reason).toBeNull();
        const mapped = (await detail(slug, systemActor)).approvals?.at(-1)?.corrections.find((row) => row.field === "ordered_qty");
        const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { slug: rmSlug }, select: { rm_code_snapshot: true, rm_name_snapshot: true } });
        // T10 (BR18, N8) owns the label of an item anchor; this assumes the SKU and name of the line snapshot.
        expect(mapped).toMatchObject({ is_legacy: false, anchor_po_item_slug: rmSlug, anchor_label: `${line.rm_code_snapshot} · ${line.rm_name_snapshot}` });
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
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", po_item_slug: rmSlug, field: "ordered_qty", suggested_value: 100 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_NO_CHANGE" });
    });

    test("rejects a field that does not fit the charge type", async () => {
        const slug = await seedPendingPo("LOCAL", { charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        await expect(requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "CHARGE", sort_order: 0, field: "percent_value", suggested_value: 2 }] }, approver, approverEmail))
            .rejects.toMatchObject({ statusCode: 400, code: "PURCHASE_CORRECTION_FIELD_MISMATCH" });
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
            charges: [{ label: "Ongkir", charge_type: "FIXED", fixed_amount: 120, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }, { label: "Asuransi", charge_type: "FIXED", fixed_amount: 50, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
        const rmSlug = await rmSlugOf(slug);
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [
            { scope: "PO_ITEM", po_item_slug: rmSlug, field: "ordered_qty", suggested_value: 80 },
            { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total", suggested_value: 50 },
            { scope: "CHARGE", sort_order: 1, field: "fixed_amount", suggested_value: 40 },
            { scope: "CHARGE", sort_order: 0, field: "fixed_amount", suggested_value: 90 },
        ] }, approver, approverEmail);
        // creator: qty applied, terms untouched, charge #2 removed, charge #1 becomes PERCENT
        await replaceDraftFixture(slug, { qty: 80, charges: [{ label: "Ongkir", charge_type: "PERCENT", percent_value: 2, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] });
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
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: [{ scope: "PO_ITEM", po_item_slug: rmSlug, field: "ordered_qty", suggested_value: 80 }] }, approver, approverEmail);
        await expect(submitPurchaseOrder(slug, { expected_version: 99 }, submitterActor, submitterEmail)).rejects.toMatchObject({ statusCode: 409 });
        const row = await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { approval: { purchase_order: { slug } } } });
        expect([row.status, row.outcome]).toEqual(["OPEN", null]);
    });
});

// Future fetched_at keeps these the latest rows regardless of other snapshots in the test DB.
const snapshot = async (offsetMs: number, usd: number, jpy: number | null = 110) => {
    const row = await prisma.exchangeRateHistory.create({
        data: { usd_sell: usd, cny_sell: 2200, eur_sell: 17500, jpy_sell: jpy, fetched_at: new Date(Date.now() + offsetMs) },
    });
    createdSnapshotIds.push(row.id);
    return row;
};

describe("approval rate lock", () => {
    const approver = actor(["purchase:po:import:approve"], approverEmail);

    test("preview and approve lock the negotiated draft rate and keep the master snapshot for comparison", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000, qty: 100, unitPrice: 2.5,
            charges: [{ label: "Freight", charge_type: "PERCENT", percent_value: 10, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
            terms: [{ percent_of_total: 50, due_date: new Date("2026-11-01") }, { percent_of_total: 50, due_date: new Date("2026-12-01") }] });
        const snap = await snapshot(60_000, 16000);
        const preview = await previewPurchaseOrderApproval(slug, approver);
        expect(preview).toMatchObject({ version: 2, exchange_rate: 15000, exchange_rate_history_id: snap.id, subtotal_amount: 250, subtotal_amount_idr: 3_750_000, total_amount: 275, total_amount_idr: 4_125_000, draft_total_amount_idr: 4_125_000, stale: false });
        const po = await approvePurchaseOrder(slug, { expected_version: 2 }, approver, approverEmail);
        expect(po).toMatchObject({ status: "ORDERED", exchange_rate: 15000, exchange_rate_history_id: snap.id, rate_locked: true, total_amount_idr: preview.total_amount_idr, subtotal_amount_idr: preview.subtotal_amount_idr });
        expect(po.items?.[0]).toMatchObject({ unit_price: 2.5, ordered_qty: 100, unit_price_idr: 37500, line_total: 250, line_total_idr: 3_750_000 });
        expect(po.charges?.[0]).toMatchObject({ amount: 25, amount_idr: 375_000 });
        expect(po.payment_terms?.map((term) => term.amount_idr)).toEqual([2_062_500, 2_062_500]);
    });

    test("an approve body from the previous build with a moved snapshot id is accepted and ignored", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000 });
        const first = await snapshot(60_000, 16000);
        const newest = await snapshot(120_000, 16100);
        const po = await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: first.id }, approver, approverEmail);
        expect(po).toMatchObject({ status: "ORDERED", exchange_rate: 15000, exchange_rate_history_id: newest.id });
    });

    test("JPY falls back to the latest snapshot with JPY", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "JPY", exchangeRate: 100 });
        const withJpy = await snapshot(60_000, 16000, 108);
        await snapshot(120_000, 16100, null);
        expect((await previewPurchaseOrderApproval(slug, approver)).exchange_rate_history_id).toBe(withJpy.id);
    });

    test("validity is per currency: USD uses the newest snapshot even when its JPY is null", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000 });
        await snapshot(60_000, 16000, 108);
        const newest = await snapshot(120_000, 16100, null);
        expect(await previewPurchaseOrderApproval(slug, approver)).toMatchObject({ exchange_rate_history_id: newest.id, exchange_rate: 15000 });
    });

    test("no master snapshot for the currency still approves at the draft rate with a null snapshot", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "JPY", exchangeRate: 105, qty: 10, unitPrice: 300 });
        // Serial suite: hide every JPY master rate, then restore it.
        const saved = await prisma.exchangeRateHistory.findMany({ where: { jpy_sell: { not: null } }, select: { id: true, jpy_sell: true } });
        await prisma.exchangeRateHistory.updateMany({ where: { id: { in: saved.map((row) => row.id) } }, data: { jpy_sell: null } });
        try {
            const preview = await previewPurchaseOrderApproval(slug, approver);
            expect(preview).toMatchObject({ exchange_rate: 105, exchange_rate_history_id: null, fetched_at: null, stale: false, total_amount_idr: 315_000 });
            const po = await approvePurchaseOrder(slug, { expected_version: 2 }, approver, approverEmail);
            expect(po).toMatchObject({ status: "ORDERED", exchange_rate: 105, exchange_rate_history_id: null, total_amount_idr: 315_000 });
        } finally {
            for (const row of saved) await prisma.exchangeRateHistory.update({ where: { id: row.id }, data: { jpy_sell: row.jpy_sell } });
        }
    });

    test("IDR locks rate 1 with null snapshot", async () => {
        const slug = await seedPendingPo("LOCAL");
        const preview = await previewPurchaseOrderApproval(slug, actor(["purchase:po:local:approve"], approverEmail));
        expect(preview).toMatchObject({ exchange_rate: 1, exchange_rate_history_id: null, stale: false });
        const po = await approvePurchaseOrder(slug, { expected_version: 2, expected_exchange_rate_history_id: null }, actor(["purchase:po:local:approve"], approverEmail), approverEmail);
        expect(po).toMatchObject({ status: "ORDERED", exchange_rate: 1, exchange_rate_history_id: null, rate_locked: true });
    });

    test("exchange_rate_date keeps the date of the negotiated draft rate", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000 });
        const draft = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { exchange_rate_date: true } });
        await snapshot(60_000, 16000);
        await approvePurchaseOrder(slug, { expected_version: 2 }, approver, approverEmail);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } });
        expect(po.exchange_rate_date?.toISOString()).toBe(draft.exchange_rate_date?.toISOString());
    });

    test("stale flag uses the 26h threshold", () => {
        const now = new Date("2026-10-12T12:00:00.000Z");
        expect(isApprovalRateStale(new Date("2026-10-11T09:00:00.000Z"), now)).toBe(true);
        expect(isApprovalRateStale(new Date("2026-10-11T11:00:00.000Z"), now)).toBe(false);
    });

    test("after ORDERED, a newer snapshot and master price change leave the PO untouched", async () => {
        const slug = await seedPendingPo("IMPORT", { currency: "USD", exchangeRate: 15000, qty: 10, unitPrice: 3 });
        const snap = await snapshot(60_000, 16000);
        const approved = await approvePurchaseOrder(slug, { expected_version: 2 }, approver, approverEmail);
        await snapshot(120_000, 17000);
        await prisma.itemSupplier.updateMany({ where: { supplier: { slug: approved.supplier.slug } }, data: { unit_price: 9 } });
        const po = await detail(slug, systemActor);
        expect(po).toMatchObject({ exchange_rate: 15000, exchange_rate_history_id: snap.id });
        expect(po.items?.[0]).toMatchObject({ unit_price: 3, unit_price_idr: 45000 });
    });

    test("preview route requires the approve key", async () => {
        const slug = await seedPendingPo("LOCAL");
        const readOnly = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: "reader@example.test" });
        const denied = await app.request(`/api/app/purchase/po/${slug}/approval-preview`, { headers: { Authorization: `Bearer ${readOnly}` } });
        expect(denied.status).toBe(403);
        const approverToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:approve"], is_system: false, email: approverEmail });
        const allowed = await app.request(`/api/app/purchase/po/${slug}/approval-preview`, { headers: { Authorization: `Bearer ${approverToken}` } });
        expect(allowed.status).toBe(200);
    });
});

describe("PO list correction flag", () => {
    test("flags reason-only corrections, including POs without items", async () => {
        const slug = await seedPendingPo("LOCAL");
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "Cek ulang" }, actor(["purchase:po:local:approve"], approverEmail), approverEmail);
        const plain = await seedDraftPo("LOCAL");
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug } } }); // zero-item edge
        const result = await list({ status: "DRAFT", page: 1, take: 100 }, systemActor);
        expect(result.items.find((item) => item.slug === slug)?.correction_requested).toBe(true);
        expect(result.items.find((item) => item.slug === plain)?.correction_requested).toBe(false);
    });
});

// #177: approval and resubmit write PO items and correction outcomes in one statement each, not one per row.
describe("approval writes stay bounded by the line count", () => {
    const approver = actor(["purchase:po:local:approve"], approverEmail);
    // spyOn forwards to the real pg client; no database response is mocked.
    const countQueries = async (run: () => Promise<unknown>): Promise<number> => {
        const querySpy = spyOn(Client.prototype, "query");
        try {
            await run();
            return querySpy.mock.calls.length;
        } finally {
            querySpy.mockRestore();
        }
    };
    const approveCount = async (lines: number): Promise<{ slug: string; queries: number }> => {
        const slug = await seedPendingPo("LOCAL", { lines, qty: 3, unitPrice: 1250.5 });
        // Clear the draft snapshots so the approval write is visible per line.
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { unit_price_idr: null, line_total: null, line_total_idr: null } });
        return { slug, queries: await countQueries(() => approvePurchaseOrder(slug, { expected_version: 2 }, approver, approverEmail)) };
    };

    test("approve runs the same number of queries for 1 and 30 lines and writes every line snapshot", async () => {
        const single = await approveCount(1);
        const thirty = await approveCount(30);
        expect(single.queries).toBeGreaterThan(0);
        expect(thirty.queries).toBe(single.queries);
        const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: thirty.slug } } });
        expect(items).toHaveLength(30);
        expect(new Set(items.map((item) => [item.unit_price_idr?.toFixed(4), item.line_total?.toFixed(2), item.line_total_idr?.toFixed(2)].join("|"))))
            .toEqual(new Set(["1250.5000|3751.50|3751.50"]));
    });

    const resubmitCount = async (lines: number): Promise<{ slug: string; queries: number }> => {
        const slug = await seedPendingPo("LOCAL", { lines, qty: 100 });
        const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug } }, orderBy: { item_id: "asc" }, select: { id: true, slug: true } });
        await requestPurchaseOrderCorrection(slug, { expected_version: 2, reason: "x", corrections: items.map((item) => (
            { scope: "PO_ITEM" as const, po_item_slug: item.slug, field: "ordered_qty" as const, suggested_value: 80 }
        )) }, approver, approverEmail);
        // Even lines take the suggestion, odd lines keep 100.
        await prisma.purchaseOrderItem.updateMany({ where: { id: { in: items.filter((_, index) => index % 2 === 0).map((item) => item.id) } }, data: { ordered_qty: 80, manual_qty: 80 } });
        return { slug, queries: await countQueries(() => submitPurchaseOrder(slug, { expected_version: 3 }, submitterActor, submitterEmail)) };
    };

    test("resubmit freezes 1 and 30 open corrections with the same number of queries and keeps each outcome", async () => {
        const single = await resubmitCount(1);
        const thirty = await resubmitCount(30);
        expect(single.queries).toBeGreaterThan(0);
        expect(thirty.queries).toBe(single.queries);
        // BR21: `target_id` is the PO line slug; the rows follow the item order of the lines (resubmitCount).
        const lines = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: thirty.slug } }, orderBy: { item_id: "asc" }, select: { slug: true } });
        const stored = await prisma.purchaseApprovalCorrection.findMany({ where: { approval: { purchase_order: { slug: thirty.slug } } } });
        const rows = lines.flatMap((line) => stored.filter((row) => row.target_id === line.slug));
        expect(rows).toHaveLength(30);
        expect(rows.every((row) => row.status === "ADDRESSED" && row.addressed_at !== null)).toBe(true);
        expect(new Set(rows.map((row) => row.addressed_at?.getTime())).size).toBe(1);
        expect(rows.map((row) => [row.outcome, row.outcome_value])).toEqual(
            Array.from({ length: 30 }, (_, index) => (index % 2 === 0 ? ["APPLIED", 80] : ["UNCHANGED", 100])),
        );
    });
});
