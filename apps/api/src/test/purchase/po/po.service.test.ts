import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { LEGACY_CHARGE_CATEGORY_SLUG } from "../../setup.js";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { cancelPurchaseOrder as cancelPurchaseOrderService, createDraft as createDraftService, detail as detailService, list as listService, replaceDraft as replaceDraftService, updateDraftFinancials as updateDraftFinancialsService } from "../../../modules/application/purchase/po/po.service.js";
import { deleteDraft as deleteDraftService } from "../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import { submitPurchaseOrder as submitPurchaseOrderService, approvePurchaseOrder as approvePurchaseOrderService } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { payPurchaseOrderPaymentTerm as payPurchaseOrderPaymentTermService, unpayPurchaseOrderPaymentTerm as unpayPurchaseOrderPaymentTermService } from "../../../modules/application/purchase/po/payment-term/payment-term.service.js";
import { assertPurchaseOrderPermission, assertCancellationDistribution, derivePurchaseOrderSource, derivePurchaseOrderCategory, derivePurchaseOrderStatus, recalculatePaymentStatus } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { mapPurchaseOrderTimeline, hasSkippedPurchaseOrderTimeline } from "../../../modules/application/purchase/internal/purchase-order.mapper.shared.js";
import { amendPurchaseOrder as amendPurchaseOrderService } from "../../../modules/application/purchase/po/amend/amend.service.js";
import * as receiptServiceModule from "../../../modules/application/purchase/po/receipt/receipt.service.js";
import { seedLegacyReceipt } from "../receipt/receipt.fixtures.js";
import { clearChargeChoices, completeDraftForGate, requestCorrectionData, withDecisionKey } from "./po-gate.fixture.js";
import {
    bulkUpsertRawMaterials,
    bulkUpsertSupplierMaterials,
} from "../../../modules/application/inventory/rm/import/bulk/bulk.upsert.js";
import type { RMImportPreviewRow } from "../../../modules/application/inventory/rm/import/import.schema.js";
import { supplierCategoryWaiters, waitUntil } from "../../suppliers/supplier-category-lock.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

describe("mapPurchaseOrderTimeline", () => {
    test("signals skipped legacy timeline entries to the detail response", () => {
        expect(hasSkippedPurchaseOrderTimeline([{
            type: "ORDERED", reason: null,
            before: { status: "PENDING_APPROVAL", version: 1 },
            after: { status: "ORDERED", version: 2, po_number: "PO-001" },
            created_by: "actor@test.local", created_at: new Date(),
        }])).toBe(true);
    });

    test("skips historical ORDERED rows while retaining later readable entries", () => {
        const timeline = mapPurchaseOrderTimeline([
            {
                type: "ORDERED", reason: null,
                before: { status: "PENDING_APPROVAL", version: 1 },
                after: { status: "ORDERED", version: 2, po_number: "PO-001" },
                created_by: "actor@test.local", created_at: new Date(),
            },
            {
                type: "PAYMENT_TERM_PAID", reason: null,
                before: { version: 2 }, after: { version: 3, term_slug: "pot-1", amount: 100 },
                created_by: "actor@test.local", created_at: new Date(),
            },
        ]);

        expect(timeline).toHaveLength(1);
        expect(timeline?.[0]?.type).toBe("PAYMENT_TERM_PAID");
    });

    test("rejects malformed historical JSON instead of silently mapping it", () => {
        expect(() => mapPurchaseOrderTimeline([{
            type: "APPROVED",
            reason: null,
            before: { version: "not-a-number" },
            after: { status: "ORDERED", version: 2, po_number: "PO-001" },
            created_by: "actor@test.local",
            created_at: new Date(),
        }])).toThrow(ZodError);
    });

    test("maps payment timeline details required by the shared contract", () => {
        const timeline = mapPurchaseOrderTimeline([
            {
                type: "PAYMENT_TERMS_AMENDED", reason: "Updated schedule",
                before: { version: 1, term_count: 1 }, after: { version: 2, term_count: 2 },
                created_by: "actor@test.local", created_at: new Date(),
            },
            {
                type: "PAYMENT_TERM_PAID", reason: null,
                before: { version: 2 }, after: { version: 3, term_slug: "pot-1", amount: 330000 },
                created_by: "actor@test.local", created_at: new Date(),
            },
        ]);

        expect(timeline).toMatchObject([
            { type: "PAYMENT_TERMS_AMENDED", before: { term_count: 1 }, after: { term_count: 2 } },
            { type: "PAYMENT_TERM_PAID", after: { term_slug: "pot-1", amount: 330000 } },
        ]);
    });

    test("maps AMENDED ETA snapshots required by the shared contract", () => {
        const before = new Date("2026-09-20T00:00:00.000Z");
        const after = new Date("2026-10-05T00:00:00.000Z");
        const timeline = mapPurchaseOrderTimeline([{
            type: "AMENDED", reason: "Supplier mengubah jadwal kirim",
            before: { version: 2, expected_delivery_date: before.toISOString() },
            after: { version: 3, expected_delivery_date: after.toISOString() },
            created_by: "actor@test.local", created_at: new Date(),
        }]);

        expect(timeline).toMatchObject([{
            type: "AMENDED",
            before: { version: 2, expected_delivery_date: before },
            after: { version: 3, expected_delivery_date: after },
        }]);
    });

    test("maps legacy AMENDED metadata without exposing it in the response", () => {
        const metadata = {
            batch: "legacy-import", import: true, status: "ORDERED", sourceHash: "legacy-hash",
            audit_repair: true, source_po_number: "POI/2026/09/29001", original_po_number: "POI/2026/09/29001",
            migration_original_after: { version: 3 }, migration_original_before: { version: 2 },
            historical_receipts_without_stock_changes: true,
        };
        const before = { version: 2, expected_delivery_date: null, currency: "USD", total_amount: 10, ...metadata };
        const after = {
            version: 3, expected_delivery_date: "2026-10-05T00:00:00.000Z", currency: "USD", total_amount: 12,
            items: [{ item_slug: "poi-legacy", rm_name: "RM legacy", unit_price: 12 }], ...metadata,
        };
        const timeline = mapPurchaseOrderTimeline([{
            type: "AMENDED", reason: "Audit legacy", before, after,
            created_by: "actor@test.local", created_at: new Date("2026-09-29T00:00:00.000Z"),
        }]);

        expect(timeline?.[0]?.before).toEqual({ version: 2, expected_delivery_date: null, currency: "USD", total_amount: 10 });
        expect(timeline?.[0]?.after).toEqual({
            version: 3, expected_delivery_date: new Date("2026-10-05T00:00:00.000Z"), currency: "USD", total_amount: 12,
            items: [{ item_slug: "poi-legacy", rm_name: "RM legacy", unit_price: 12 }],
        });
        expect(before).toHaveProperty("audit_repair", true);
        expect(after).toHaveProperty("sourceHash", "legacy-hash");
    });

    test("still rejects malformed AMENDED fields alongside legacy metadata", () => {
        expect(() => mapPurchaseOrderTimeline([{
            type: "AMENDED", reason: "Audit legacy",
            before: { version: "invalid", expected_delivery_date: null, batch: "legacy-import" },
            after: { version: 3, expected_delivery_date: null, audit_repair: true },
            created_by: "actor@test.local", created_at: new Date(),
        }])).toThrow(ZodError);
    });

    test("accepts persisted JSON values at the timeline boundary and narrows them", () => {
        const timeline = mapPurchaseOrderTimeline([{
            type: "APPROVED",
            reason: null,
            before: { status: "PENDING_APPROVAL", version: 1 },
            after: { status: "ORDERED", version: 2, po_number: "PO-JSON-001" },
            created_by: "actor@test.local",
            created_at: new Date(),
        }]);

        expect(timeline?.[0]).toMatchObject({
            before: { status: "PENDING_APPROVAL", version: 1 },
            after: { status: "ORDERED", version: 2, po_number: "PO-JSON-001" },
        });
    });

    test("rejects an empty payment-terms amendment reason", () => {
        expect(() => mapPurchaseOrderTimeline([{
            type: "PAYMENT_TERMS_AMENDED", reason: " ",
            before: { version: 1, term_count: 1 }, after: { version: 2, term_count: 2 },
            created_by: "actor@test.local", created_at: new Date(),
        }])).toThrow("Timeline PAYMENT_TERMS_AMENDED wajib memiliki catatan");
    });

    test("maps a payment-term unpay timeline entry with its paid snapshot", () => {
        const paidAt = new Date("2026-09-24T01:02:03.000Z");
        const timeline = mapPurchaseOrderTimeline([{
            type: "PAYMENT_TERM_UNPAID", reason: "Duplicate payment mark",
            before: {
                version: 4, term_slug: "pot-unpay-1", amount: 330000,
                paid_at: paidAt.toISOString(), paid_by: "payer@test.local",
            },
            after: { version: 5 }, created_by: ACTOR, created_at: paidAt,
        }]);

        expect(timeline?.[0]).toMatchObject({
            type: "PAYMENT_TERM_UNPAID", reason: "Duplicate payment mark",
            before: {
                version: 4, term_slug: "pot-unpay-1", amount: 330000,
                paid_at: paidAt, paid_by: "payer@test.local",
            }, after: { version: 5 },
        });
    });

    test("rejects a payment-term unpay timeline entry with a blank reason", () => {
        expect(() => mapPurchaseOrderTimeline([{
            type: "PAYMENT_TERM_UNPAID", reason: " ",
            before: {
                version: 4, term_slug: "pot-unpay-1", amount: 330000,
                paid_at: new Date("2026-09-24T01:02:03.000Z").toISOString(), paid_by: ACTOR,
            }, after: { version: 5 }, created_by: ACTOR, created_at: new Date(),
        }])).toThrow("Timeline PAYMENT_TERM_UNPAID wajib memiliki catatan");
    });
});

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time. monthOffset 0 = the
// business month of FIXED_NOW; 1 = the following month.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH_INDEX = Number(BUSINESS_PERIOD.slice(5, 7)) - 1;
const inMonth = (monthOffset: number, day: number): Date =>
    new Date(Date.UTC(BUSINESS_YEAR, BUSINESS_MONTH_INDEX + monthOffset, day));
const CURRENT_PERIOD_KEY = `${BUSINESS_YEAR}${String(BUSINESS_MONTH_INDEX + 1).padStart(2, "0")}`;
// po-number-format BR3: a POL number carries the PO date (YYYYMMDD); the publication drafts are dated inMonth(0, 11).
const PUBLICATION_DAY_KEY = inMonth(0, 11).toISOString().slice(0, 10).replaceAll("-", "");
const publicationSequence = () => prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix: "POL", period_key: PUBLICATION_DAY_KEY } } });

describe("Purchase domain invariants", () => {
    test("fragrance classification takes precedence over Supplier source", () => {
        expect(derivePurchaseOrderCategory({ is_fragrance: true, source: "IMPORT" })).toBe("FRAGRANCE");
        expect(derivePurchaseOrderCategory({ is_fragrance: false, source: "IMPORT" })).toBe("IMPORT");
        expect(derivePurchaseOrderCategory({ is_fragrance: false, source: "LOCAL" })).toBe("LOCAL");
    });

    test("category actions require their exact permission and preserve system bypass", () => {
        const local = { is_fragrance: false, source: "LOCAL" as const };
        expect(() => assertPurchaseOrderPermission(actorWith("purchase:po:local:receive"), local, "receive")).not.toThrow();
        expect(() => assertPurchaseOrderPermission(actorWith("purchase:po:import:receive"), local, "receive")).toThrow("purchase:po:local:receive");
        expect(() => assertPurchaseOrderPermission({ ...actorWith(), is_system: true }, local, "reverse")).not.toThrow();
    });
    test("derives source and lifecycle status", () => {
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "10" }])).toBe("FORECAST_WORK_ORDER");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "0" }])).toBe("MANUAL");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "6" }])).toBe("MIXED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "10", netReceived: "0", missing: "0" }])).toBe("CANCELLED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "0", missing: "0" }])).toBe("ORDERED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "4", missing: "0" }])).toBe("PARTIALLY_RECEIVED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "10", missing: "0" }])).toBe("RECEIVED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "0", missing: "10" }])).toBe("RECEIVED");
    });

    test("requires exact cancellation distribution", () => {
        expect(() => assertCancellationDistribution({
            itemCancelQty: new Prisma.Decimal(10),
            allocationCancelQty: new Prisma.Decimal(6),
            manualCancelQty: new Prisma.Decimal(3),
        })).toThrow("Distribusi pembatalan harus sama dengan pembatalan item");
    });
});

const PO_PREFIX = "PO-SVC-";
const RM_ID = "rm-po-service-001";
const RM_SLUG = "rm-po-service-001";
const RM2_ID = "rm-po-service-002";
const RM2_SLUG = "rm-po-service-002";
const ACTOR = "po-service@test.local";
const actorWith = (...perms: string[]): RequestUser => ({
    id: "po-service-actor", role: "staff", perms, email: ACTOR, is_system: false,
});
const systemActor = { ...actorWith(), is_system: true };
const createDraft = (data: Parameters<typeof createDraftService>[0], email: string, actor: RequestUser = systemActor) => createDraftService(data, actor, undefined, email);
const detail = (slug: string, actor: RequestUser = systemActor) => detailService(slug, actor);
const list = (query: Parameters<typeof listService>[0], actor: RequestUser = systemActor) => listService(query, actor);
// T18: the decision key is required (BR13); these helpers add a fresh one when a test leaves it out.
type DecisionBody<T extends (slug: string, body: never, ...rest: never[]) => unknown> = Parameters<T>[1] extends infer B ? Omit<B, "idempotency_key"> & { idempotency_key?: string } : never;
const publishPurchaseOrder = async (
    slug: string,
    data: DecisionBody<typeof submitPurchaseOrderService>,
    email: string,
    actor: RequestUser = systemActor,
) => {
    const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, destination_warehouse_id: true } });
    if (!persisted.destination_warehouse_id) {
        const warehouse = await prisma.warehouse.create({
            data: { slug: `po-publish-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: "PO Publish Test Warehouse", type: ["RAW_MATERIAL"], updated_by: email },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { id: persisted.id }, data: { destination_warehouse_id: warehouse.id } });
    }
    await completeDraftForGate(slug);
    const { data: submitted } = await submitPurchaseOrderService(slug, withDecisionKey(data), actor, email);
    const { data: ordered } = await approvePurchaseOrderService(
        slug,
        withDecisionKey({ expected_version: submitted.version, expected_exchange_rate_history_id: null }),
        systemActor,
        `${email}.approver`,
    );
    await clearChargeChoices(slug);
    return ordered;
};
const submitPurchaseOrder = async (slug: string, data: DecisionBody<typeof submitPurchaseOrderService>, email: string, actor: RequestUser = systemActor) => {
    await completeDraftForGate(slug);
    return (await submitPurchaseOrderService(slug, withDecisionKey(data), actor, email)).data;
};
const approvePurchaseOrder = async (slug: string, data: DecisionBody<typeof approvePurchaseOrderService>, email: string, actor: RequestUser = systemActor) => (await approvePurchaseOrderService(slug, withDecisionKey(data), actor, email)).data;
const requestPurchaseOrderCorrection = (slug: string, data: Parameters<typeof requestCorrectionData>[1], email: string, actor: RequestUser = systemActor) => requestCorrectionData(slug, data, actor, email);
const amendPurchaseOrder = async (slug: string, data: Parameters<typeof amendPurchaseOrderService>[1], email: string, actor: RequestUser = systemActor) => (await amendPurchaseOrderService(slug, { idempotency_key: crypto.randomUUID(), ...data }, actor, email)).data;
const cancelPurchaseOrder = (slug: string, data: Parameters<typeof cancelPurchaseOrderService>[1], email: string, actor: RequestUser = systemActor) => cancelPurchaseOrderService(slug, data, actor, email);
const replaceDraft = (slug: string, data: Parameters<typeof replaceDraftService>[1], email: string, actor: RequestUser = systemActor) => replaceDraftService(slug, data, actor, undefined, email);
const deleteDraft = (slug: string, data: Parameters<typeof deleteDraftService>[1], email: string, actor: RequestUser = systemActor) => deleteDraftService(slug, data, actor, email);
const updateDraftFinancials = (slug: string, data: Parameters<typeof updateDraftFinancialsService>[1], email: string, actor: RequestUser = systemActor) => updateDraftFinancialsService(slug, data, actor, email);
const payPurchaseOrderPaymentTerm = (slug: string, termSlug: string, data: Parameters<typeof payPurchaseOrderPaymentTermService>[2], email: string, actor: RequestUser = systemActor) => payPurchaseOrderPaymentTermService(slug, termSlug, data, actor, email);
const unpayPurchaseOrderPaymentTerm = (slug: string, termSlug: string, data: Parameters<typeof unpayPurchaseOrderPaymentTermService>[2], email: string, actor: RequestUser = systemActor) => unpayPurchaseOrderPaymentTermService(slug, termSlug, data, actor, email);
const PAID_DRAFT_MESSAGE = "Termin PAID pada Purchase Order DRAFT harus diselesaikan sebelum draft diubah";
const snapshotPurchaseOrder = async (poId: string): Promise<unknown> => {
    const snapshot = await prisma.purchaseOrder.findUniqueOrThrow({
        where: { id: poId },
        include: {
            items: { orderBy: { id: "asc" }, include: { allocations: { orderBy: { id: "asc" } } } },
            charges: { orderBy: { sort_order: "asc" } },
            payment_terms: { orderBy: { sort_order: "asc" } },
            // N5: under the frozen clock every row of one call shares created_at; the id tie-break keeps
            // the snapshot array identical between two reads of the same rows.
            changes: { orderBy: [{ created_at: "asc" }, { id: "asc" }] },
        },
    });
    return JSON.parse(JSON.stringify(snapshot));
};
const reverseReceipt = async (slug: string, data: receiptServiceModule.ReverseReceiptInput, email: string, actor: RequestUser = systemActor) =>
    (await receiptServiceModule.reverseReceiptWithReplayInfo(slug, data, email, actor)).data;
// A direct receipt from before the QC cutover (#179), on a PO created through the service.
const seedReceiptOn = async (poSlug: string, warehouseId: string, line: { qty: number; missing_qty: number }) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: poSlug }, select: { id: true, items: { select: { id: true, rm_id: true } } } });
    return seedLegacyReceipt({ po_id: po.id, po_item_ids: [po.items[0]!.id], rm_ids: [po.items[0]!.rm_id], warehouse_id: warehouseId },
        [{ item_index: 0, ...line }], { actor: ACTOR });
};
const localWriteActor = actorWith("purchase:po:local:write", "purchase:po:local:read");
const fragranceWriteActor = actorWith("purchase:po:fragrance:write", "purchase:po:fragrance:read");
const localReadActor = actorWith("purchase:po:local:read");
const importReadActor = actorWith("purchase:po:import:read");

let supplierId = 0;
let alternateSupplierId = 0;
let workOrderId = 0;
let warehouseId = "";

const deferred = (): {
    promise: Promise<void>;
    resolve: () => void;
} => {
    let resolve!: () => void;
    const promise = new Promise<void>((resolvePromise) => {
        resolve = resolvePromise;
    });
    return { promise, resolve };
};

const withTimeout = <T>(promise: Promise<T>, milliseconds = 5_000): Promise<T> =>
    Promise.race([
        promise,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("test timeout")), milliseconds)),
    ]);

const expectStillPending = async (promise: Promise<unknown>): Promise<void> => {
    const state = await Promise.race([
        promise.then(() => "settled", () => "settled"),
        new Promise<"pending">((resolve) => setTimeout(() => resolve("pending"), 50)),
    ]);
    expect(state).toBe("pending");
};

const waitForAdvisoryLockWaiter = async (client: Client, lockKey: number): Promise<void> => {
    await withTimeout((async () => {
        while (true) {
            const result = await client.query<{ waiting: boolean }>(
                `SELECT EXISTS (
                    SELECT 1 FROM pg_locks
                    WHERE locktype = 'advisory'
                      AND classid = 0
                      AND objid = $1
                      AND granted = false
                ) AS waiting`,
                [lockKey],
            );
            if (result.rows[0]?.waiting) return;
            await Bun.sleep(10);
        }
    })());
};

const waitForNonAdvisoryLockWaiter = async (client: Client): Promise<void> => {
    await withTimeout((async () => {
        while (true) {
            const result = await client.query<{ waiting: boolean }>(
                `SELECT EXISTS (
                    SELECT 1 FROM pg_locks
                    WHERE locktype <> 'advisory' AND granted = false
                ) AS waiting`,
            );
            if (result.rows[0]?.waiting) return;
            await Bun.sleep(10);
        }
    })());
};

const withRowLock = async (
    query: { text: string; values: readonly (string | number)[] },
    action: (client: Client) => Promise<void>,
): Promise<void> => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
        await client.query("BEGIN");
        await client.query(query.text, [...query.values]);
        await action(client);
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        await client.end();
    }
};

async function cleanupPurchaseFixtures() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: [RM_ID, RM2_ID] } } });
    if (supplierId) {
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: { in: [RM_ID, RM2_ID] } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order: { supplier_id: supplierId } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order: { supplier_id: supplierId } } });
        await prisma.stockMovement.deleteMany({ where: { entity_id: RM_ID } });
        await prisma.rMStock.deleteMany({ where: { rm_id: RM_ID } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm_id: { in: [RM_ID, RM2_ID] } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: [RM_ID, RM2_ID] } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    if (alternateSupplierId) {
        await prisma.supplierMaterial.deleteMany({ where: { supplier_id: alternateSupplierId } });
        await prisma.supplier.delete({ where: { id: alternateSupplierId } });
        alternateSupplierId = 0;
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: CURRENT_PERIOD_KEY } } });
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { startsWith: CURRENT_PERIOD_KEY } } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.rawMaterial.deleteMany({ where: { id: { in: [RM_ID, RM2_ID] } } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanupPurchaseFixtures();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-SVC-SUP", slug: "po-svc-supplier", name: "PO Service Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    const rm = await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-PO-SVC", name: "RM PO Service", is_others: false, updated_by: ACTOR },
    });
    const rm2 = await prisma.rawMaterial.create({
        data: { id: RM2_ID, slug: RM2_SLUG, barcode: "RM-PO-SVC-2", name: "RM PO Service 2", is_others: false, updated_by: ACTOR },
    });
    await prisma.supplierMaterial.createMany({
        data: [
            { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
            { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm2.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
        ],
    });
    const wo = await prisma.rMWorkOrder.create({
        // BR2 (T7): a Work Order-backed PO keeps the WO month, so the fixture WO follows the fixture clock.
        data: { rm_id: RM_ID, month: BUSINESS_MONTH_INDEX + 1, year: BUSINESS_YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    workOrderId = wo.id;
    await releaseUnitsOf([wo.id]);
});
afterEach(cleanupPurchaseFixtures);

describe("Purchase Order draft lifecycle", () => {
    const seedLegacyPaidDraft = async (suffix: string) => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            payment_terms: [
                { percent_of_total: 100, due_date: inMonth(1, 1) },
            ],
            notes: suffix,
        }, ACTOR);
        const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
        await prisma.purchaseOrderPaymentTerm.updateMany({
            where: { po_id: persisted.id },
            data: { status: "PAID", paid_at: new Date(), paid_by: ACTOR },
        });
        return { ...created, id: persisted.id };
    };

    test.each(["replace", "financials", "delete"] as const)(
        "%s menolak legacy PAID Draft tanpa perubahan apa pun",
        async (operation) => {
            const fixture = await seedLegacyPaidDraft(operation);
            const before = await snapshotPurchaseOrder(fixture.id);
            const action = operation === "replace"
                ? replaceDraft(fixture.slug, {
                    supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
                    expected_version: fixture.version,
                    items: [{ rm_slug: RM_SLUG, ordered_qty: 41, manual_qty: 41, unit_price: 1000, allocations: [] }],
                }, ACTOR)
                : operation === "financials"
                    ? updateDraftFinancials(fixture.slug, {
                        expected_version: fixture.version,
                        charges: [{ label: "Handling", charge_type: "FIXED", fixed_amount: 1, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }],
                    }, ACTOR)
                    : deleteDraft(fixture.slug, { expected_version: fixture.version }, ACTOR);

            await expect(action).rejects.toThrow(PAID_DRAFT_MESSAGE);
            expect(await snapshotPurchaseOrder(fixture.id)).toEqual(before);
        },
    );

    test("Supplier changes dynamically reclassify an existing PO", async () => {
        const po = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR, localWriteActor);
        expect(po.category).toBe("LOCAL");

        await prisma.supplier.update({
            where: { id: supplierId },
            data: { source: "IMPORT", is_fragrance: false },
        });

        await expect(detail(po.slug, localReadActor)).rejects.toMatchObject({ statusCode: 403 });
        expect((await detail(po.slug, importReadActor)).category).toBe("IMPORT");
    });

    test("list returns only POs whose current Suppliers are readable", async () => {
        const local = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR, localWriteActor);
        await prisma.supplier.update({ where: { id: supplierId }, data: { source: "IMPORT" } });

        const result = await list({ status: "DRAFT", page: 1, take: 25 }, importReadActor);
        expect(result.items.map((po) => po.slug)).toContain(local.slug);
        expect(result.items.every((po) => po.category === "IMPORT")).toBe(true);
        expect((await list({ status: "DRAFT", page: 1, take: 25 }, localReadActor)).items).toHaveLength(0);
    });

    test("category list filter follows current Supplier classification", async () => {
        const localImportReadActor = actorWith(
            "purchase:po:local:read",
            "purchase:po:import:read",
        );
        const po = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR, localWriteActor);

        expect((await list({ status: "DRAFT", category: "LOCAL", page: 1, take: 25 }, localImportReadActor))
            .items.map((item) => item.slug)).toContain(po.slug);
        expect((await list({ status: "DRAFT", category: "IMPORT", page: 1, take: 25 }, localImportReadActor)).items)
            .toHaveLength(0);

        await prisma.supplier.update({ where: { id: supplierId }, data: { source: "IMPORT" } });

        expect((await list({ status: "DRAFT", category: "IMPORT", page: 1, take: 25 }, localImportReadActor))
            .items.map((item) => item.slug)).toContain(po.slug);
        expect((await list({ status: "DRAFT", category: "LOCAL", page: 1, take: 25 }, localImportReadActor)).items)
            .toHaveLength(0);
    });

    test("authorizes draft create from the locked selected Supplier, not preferred RM supplier", async () => {
        await prisma.supplier.update({
            where: { id: supplierId },
            data: { is_fragrance: true },
        });
        const generalSupplier = await prisma.supplier.create({
            data: {
                code: "PO-SVC-GENERAL",
                slug: "po-svc-general",
                name: "PO Service General Supplier",
                source: "LOCAL",
                currency: "IDR",
                is_fragrance: false,
                updated_by: ACTOR,
            },
        });
        alternateSupplierId = generalSupplier.id;
        const generalMaterial = await prisma.supplierMaterial.create({
            data: {
                supplier_id: generalSupplier.id,
                currency: generalSupplier.currency,
                raw_material_id: RM_ID,
                unit_price: 1000,
                min_buy: 1,
                lead_time: 7,
                is_preferred: false,
            },
        });
        const preferredMaterial = await prisma.supplierMaterial.findUniqueOrThrow({
            where: {
                supplier_id_raw_material_id: {
                    supplier_id: supplierId,
                    raw_material_id: RM_ID,
                },
            },
        });
        const preferredLockAcquired = deferred();
        const releasePreferredLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM supplier_materials WHERE id = $1 FOR UPDATE",
            values: [preferredMaterial.id],
        }, async (client) => {
            preferredLockAcquired.resolve();
            await releasePreferredLock.promise;
            await client.query("UPDATE supplier_materials SET is_preferred = false WHERE id = $1", [preferredMaterial.id]);
            await client.query("UPDATE supplier_materials SET is_preferred = true WHERE id = $1", [generalMaterial.id]);
        });
        await preferredLockAcquired.promise;

        const createPromise = createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG,
                ordered_qty: 10,
                manual_qty: 10,
                unit_price: 1000,
                allocations: [],
            }],
        }, ACTOR, fragranceWriteActor);
        await expectStillPending(createPromise);
        releasePreferredLock.resolve();
        await holder;
        await expect(withTimeout(createPromise)).resolves.toMatchObject({ category: "FRAGRANCE" });
        expect(await prisma.supplierMaterial.findUniqueOrThrow({ where: { id: generalMaterial.id } })).toMatchObject({ is_preferred: true });
    });

    test("two restricted master-price writes on the same relation serialize without deadlock", async () => {
        await expect(withTimeout(Promise.all([
            createDraft({
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1500, override_reason: "Harga baru satu", sync_master_price: true, allocations: [] }],
            }, ACTOR, localWriteActor),
            createDraft({
                supplier_slug: "po-svc-supplier",
                // BR3 (T7): a free PO accepts any month up to the current one, never a later month.
                po_date: inMonth(-1, 11),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1600, override_reason: "Harga baru dua", sync_master_price: true, allocations: [] }],
            }, ACTOR, localWriteActor),
        ]))).resolves.toHaveLength(2);
    });

    test("RM bulk upsert and reverse-order multi-RM PO complete without deadlock", async () => {
        const advisoryLockKey = 710_042;
        const blocker = new Client({ connectionString: process.env.DATABASE_URL });
        await blocker.connect();
        await blocker.query("SELECT pg_advisory_lock($1)", [advisoryLockKey]);
        await prisma.$executeRaw(Prisma.sql`
            CREATE OR REPLACE FUNCTION test_pause_rm_bulk_update() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                IF OLD.id = 'rm-po-service-002' THEN
                    PERFORM pg_advisory_xact_lock(710042);
                END IF;
                RETURN NEW;
            END;
            $$;
            CREATE TRIGGER test_pause_rm_bulk_update_trigger
            BEFORE UPDATE ON "raw_materials"
            FOR EACH ROW EXECUTE FUNCTION test_pause_rm_bulk_update();
        `);

        const importRows: RMImportPreviewRow[] = [
            { slug: RM2_SLUG, barcode: "RM-PO-SVC-2", name: "Imported RM 2", category: "Import Category", unit: "KG", min_buy: 1, min_stock: 2, lead_time: 8, supplier: "PO-SVC-SUP", price: 1700, is_others: false, z_value: undefined, errors: [], warnings: [] },
            { slug: RM_SLUG, barcode: "RM-PO-SVC", name: "Imported RM 1", category: "Import Category", unit: "KG", min_buy: 1, min_stock: 2, lead_time: 8, supplier: "PO-SVC-SUP", price: 1800, is_others: false, z_value: undefined, errors: [], warnings: [] },
        ];

        try {
            const importPromise = prisma.$transaction(async (tx) => {
                const result = await bulkUpsertRawMaterials(tx, importRows, "update", {}, {}, ACTOR, { "PO-SVC-SUP": supplierId });
                await bulkUpsertSupplierMaterials(tx, result.upserted, importRows, { "PO-SVC-SUP": supplierId });
                return result;
            }, { maxWait: 5_000, timeout: 10_000 });
            await waitForAdvisoryLockWaiter(blocker, advisoryLockKey);

            const poPromise = createDraft({
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                items: [
                    { rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1500, override_reason: "PO RM satu", sync_master_price: true, allocations: [] },
                    { rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1600, override_reason: "PO RM dua", sync_master_price: true, allocations: [] },
                ],
            }, ACTOR, localWriteActor);
            // The import holds SUPPLIER_CATEGORY exclusive for its chunk (BR18); draft create takes it shared
            // first (AC43 fix), so it waits there, before any row lock, instead of on an RM row.
            await withTimeout(waitUntil(async () => (await supplierCategoryWaiters()).length > 0));
            await blocker.query("SELECT pg_advisory_unlock($1)", [advisoryLockKey]);

            const [importResult, po] = await withTimeout(Promise.all([importPromise, poPromise]), 10_000);
            expect(importResult.upserted).toHaveLength(2);
            expect(po.items).toHaveLength(2);
            const materials = await prisma.supplierMaterial.findMany({
                where: { supplier_id: supplierId, raw_material_id: { in: [RM_ID, RM2_ID] } },
                orderBy: { raw_material_id: "asc" },
            });
            expect(materials.map((material) => Number(material.unit_price))).toEqual([1500, 1600]);
            expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: RM_ID } })).name).toBe("Imported RM 1");
            expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: RM2_ID } })).name).toBe("Imported RM 2");
        } finally {
            await blocker.query("SELECT pg_advisory_unlock_all()");
            await blocker.end();
            await prisma.$executeRaw(Prisma.sql`
                DROP TRIGGER IF EXISTS test_pause_rm_bulk_update_trigger ON "raw_materials";
                DROP FUNCTION IF EXISTS test_pause_rm_bulk_update();
            `);
        }
    });

    test("supplier-material bulk phase waits for the sorted RM lock before mutation", async () => {
        const rmLockAcquired = deferred();
        const releaseRmLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM raw_materials WHERE id = $1 FOR UPDATE",
            values: [RM_ID],
        }, async () => {
            rmLockAcquired.resolve();
            await releaseRmLock.promise;
        });
        await rmLockAcquired.promise;

        const importMutation = prisma.$transaction((tx) => bulkUpsertSupplierMaterials(
            tx,
            [
                { id: RM2_ID, barcode: "RM-PO-SVC-2", op: "update" },
                { id: RM_ID, barcode: "RM-PO-SVC", op: "update" },
            ],
            [
                { slug: RM2_SLUG, barcode: "RM-PO-SVC-2", name: "RM 2", category: "", unit: "", min_buy: 1, min_stock: 1, lead_time: 7, supplier: "PO-SVC-SUP", price: 1600, is_others: false, z_value: undefined, errors: [], warnings: [] },
                { slug: RM_SLUG, barcode: "RM-PO-SVC", name: "RM 1", category: "", unit: "", min_buy: 1, min_stock: 1, lead_time: 7, supplier: "PO-SVC-SUP", price: 1500, is_others: false, z_value: undefined, errors: [], warnings: [] },
            ],
            { "PO-SVC-SUP": supplierId },
        ));
        await expectStillPending(importMutation);
        releaseRmLock.resolve();
        await holder;
        await expect(withTimeout(importMutation)).resolves.toBeUndefined();
    });

    test("replace and preferred-supplier mutation serialize without deadlock", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const rmLockAcquired = deferred();
        const releaseRmLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM raw_materials WHERE id = $1 FOR UPDATE",
            values: [RM_ID],
        }, async () => {
            rmLockAcquired.resolve();
            await releaseRmLock.promise;
        });
        await rmLockAcquired.promise;

        const replace = replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 20, manual_qty: 20, unit_price: 1000, allocations: [] }],
        }, ACTOR, localWriteActor);
        const preferenceMutation = withRowLock({
            text: "SELECT id FROM raw_materials WHERE id = $1 FOR UPDATE",
            values: [RM_ID],
        }, async (client) => {
            await client.query(
                "SELECT id FROM supplier_materials WHERE raw_material_id = $1 ORDER BY raw_material_id, id FOR UPDATE",
                [RM_ID],
            );
            await client.query("UPDATE supplier_materials SET is_preferred = true WHERE raw_material_id = $1", [RM_ID]);
        });
        await Promise.all([expectStillPending(replace), expectStillPending(preferenceMutation)]);
        releaseRmLock.resolve();
        await holder;
        await expect(withTimeout(Promise.all([replace, preferenceMutation]))).resolves.toHaveLength(2);
    });

    test("createDraft locks the Supplier row before the Raw Material row (lock-order regression)", async () => {
        const rmLockAcquired = deferred();
        const releaseRmLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM raw_materials WHERE id = $1 FOR UPDATE",
            values: [RM_ID],
        }, async () => {
            rmLockAcquired.resolve();
            await releaseRmLock.promise;
        });
        await rmLockAcquired.promise;

        const draftPromise = createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR, localWriteActor);
        try {
            await expectStillPending(draftPromise);

            // createDraft is blocked waiting for the RM row above. If its transaction has
            // already locked the Supplier row (Supplier-first order, matching lockPurchaseOrder),
            // a NOWAIT probe on that Supplier row must fail immediately. If the order ever
            // inverts back to RM-before-Supplier, createDraft would not have touched the
            // Supplier row yet and this probe would succeed — catching the regression.
            const probe = new Client({ connectionString: process.env.DATABASE_URL });
            await probe.connect();
            let supplierLockedByOther = false;
            try {
                await probe.query("BEGIN");
                await probe.query("SELECT id FROM suppliers WHERE id = $1 FOR UPDATE NOWAIT", [supplierId]);
                await probe.query("ROLLBACK");
            } catch {
                supplierLockedByOther = true;
                await probe.query("ROLLBACK");
            } finally {
                await probe.end();
            }
            expect(supplierLockedByOther).toBe(true);
        } finally {
            // Always release the held RM row lock, even if the assertion above throws —
            // otherwise the lock leaks past this test and hangs every later test's
            // beforeEach/afterEach that touches the same RM_ID row.
            releaseRmLock.resolve();
            await holder;
        }
        await expect(withTimeout(draftPromise)).resolves.toMatchObject({ category: "LOCAL" });
    });

    test("uses the supplier state read after acquiring the transaction lock", async () => {
        const supplierLockAcquired = deferred();
        const releaseSupplierLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM suppliers WHERE id = $1 FOR UPDATE",
            values: [supplierId],
        }, async (client) => {
            supplierLockAcquired.resolve();
            await releaseSupplierLock.promise;
            await client.query("UPDATE suppliers SET currency = 'USD' WHERE id = $1", [supplierId]);
        });
        await supplierLockAcquired.promise;
        const createPromise = createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            exchange_rate: 16_000,
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1000, allocations: [],
            }],
        }, ACTOR);

        releaseSupplierLock.resolve();
        await holder;

        const created = await createPromise;
        expect(created.currency).toBe("USD");
        expect(await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: created.slug },
        })).toMatchObject({ supplier_id: supplierId, currency: "USD" });
    });

    test("replaceDraft uses the supplier state read after acquiring the transaction lock", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10,
                unit_price: 1000, allocations: [],
            }],
        }, ACTOR);
        const supplierLockAcquired = deferred();
        const releaseSupplierLock = deferred();
        const holder = withRowLock({
            text: "SELECT id FROM suppliers WHERE id = $1 FOR UPDATE",
            values: [supplierId],
        }, async (client) => {
            supplierLockAcquired.resolve();
            await releaseSupplierLock.promise;
            await client.query("UPDATE suppliers SET currency = 'USD' WHERE id = $1", [supplierId]);
        });
        await supplierLockAcquired.promise;
        const replacePromise = replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            exchange_rate: 16_000,
            items: [{
                rm_slug: RM_ID, ordered_qty: 10, manual_qty: 10,
                unit_price: 1000, allocations: [],
            }],
        }, ACTOR);
        releaseSupplierLock.resolve();
        await holder;

        const replaced = await replacePromise;
        expect(replaced.currency).toBe("USD");
        expect(replaced.exchange_rate).toBe(16_000);
    });

    test("rejects an inactive supplier inside the create transaction", async () => {
        await prisma.supplier.update({
            where: { id: supplierId },
            data: { deleted_at: new Date() },
        });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1000, allocations: [],
            }],
        }, ACTOR)).rejects.toThrow("Supplier tidak ditemukan");
    });

    test("replaceDraft rejects changing supplier without syncing the alternate supplier", async () => {
        const alternate = await prisma.supplier.create({
            data: { code: "PO-SVC-ALT", slug: "po-svc-alternate", name: "Alternate Supplier", source: "LOCAL", currency: "USD", updated_by: ACTOR },
        });
        alternateSupplierId = alternate.id;
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-alternate",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            exchange_rate: 16000,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 2500, override_reason: "Tidak boleh pindah supplier", sync_master_price: true, allocations: [] }],
        }, ACTOR)).rejects.toMatchObject({
            details: [{ path: ["supplier_slug"] }],
        });

        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).toMatchObject({ supplier_id: supplierId, version: 1, currency: "IDR" });
        expect(Number((await prisma.supplierMaterial.findUniqueOrThrow({ where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } } })).unit_price)).toBe(1000);
        expect(await prisma.supplierMaterial.findFirst({ where: { supplier_id: alternate.id, raw_material_id: RM_ID } })).toBeNull();
    });

    test("createDraft rejects a raw material deleted before the transaction resolves it", async () => {
        await prisma.rawMaterial.update({ where: { id: RM_ID }, data: { deleted_at: new Date() } });
        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toThrow("Raw Material tidak ditemukan atau tidak aktif");
    });

    test("replaceDraft rejects a raw material deleted before the transaction resolves it and preserves the PO", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.rawMaterial.update({ where: { id: RM_ID }, data: { deleted_at: new Date() } });
        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 20, manual_qty: 20, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toThrow("Raw Material tidak ditemukan atau tidak aktif");
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).toMatchObject({ version: 1 });
    });

    test("createDraft syncs selected supplier material price", async () => {
        const before = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        const beforeUpdatedAt = before.updated_at;
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "Harga supplier terbaru",
                sync_master_price: true, allocations: [],
            }],
        }, ACTOR);

        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1500);
        expect(material.supplier_id).toBe(before.supplier_id);
        expect(material.raw_material_id).toBe(before.raw_material_id);
        expect(Number(material.min_buy)).toBe(Number(before.min_buy));
        expect(material.lead_time).toBe(before.lead_time);
        expect(material.is_preferred).toBe(before.is_preferred);
        expect(material.updated_at.getTime()).toBeGreaterThan(beforeUpdatedAt.getTime());
    });

    test("leaves supplier material price unchanged when master sync is not selected", async () => {
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "PO-only price", allocations: [],
            }],
        }, ACTOR);

        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1000);
    });

    test("replaceDraft syncs selected supplier material price", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "Harga supplier terbaru",
                sync_master_price: true, allocations: [],
            }],
        }, ACTOR);

        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1500);
    });

    test("applies multiple master updates through one transaction atomically", async () => {
        // A test-only database trigger makes the second real tx-client update
        // fail. This avoids sleeps/mocks while proving both update paths are
        // exercised and the first mutation rolls back with the transaction.
        await prisma.$executeRaw(Prisma.sql`
            CREATE OR REPLACE FUNCTION test_fail_second_supplier_material_update()
            RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF NEW.unit_price = 1600 THEN
                    RAISE EXCEPTION 'test: second supplier material update';
                END IF;
                RETURN NEW;
            END;
            $$;
        `);
        await prisma.$executeRaw(Prisma.sql`
            CREATE TRIGGER test_fail_second_supplier_material_update_trigger
            BEFORE UPDATE OF unit_price ON "supplier_materials"
            FOR EACH ROW EXECUTE FUNCTION test_fail_second_supplier_material_update();
        `);

        try {
            await expect(createDraft({
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                items: [
                    {
                        rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                        unit_price: 1500, override_reason: "Harga RM pertama",
                        sync_master_price: true, allocations: [],
                    },
                    {
                        rm_slug: RM2_SLUG, ordered_qty: 20, manual_qty: 20,
                        unit_price: 1600, override_reason: "Harga RM kedua",
                        sync_master_price: true, allocations: [],
                    },
                ],
            }, ACTOR)).rejects.toThrow("test: second supplier material update");

            const materials = await prisma.supplierMaterial.findMany({
                where: { supplier_id: supplierId, raw_material_id: { in: [RM_ID, RM2_ID] } },
                orderBy: { raw_material_id: "asc" },
            });
            expect(materials.map((material) => Number(material.unit_price))).toEqual([1000, 1000]);
            expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
        } finally {
            await prisma.$executeRaw(Prisma.sql`
                DROP TRIGGER IF EXISTS test_fail_second_supplier_material_update_trigger ON "supplier_materials";
            `);
            await prisma.$executeRaw(Prisma.sql`
                DROP FUNCTION IF EXISTS test_fail_second_supplier_material_update();
            `);
        }
    });

    test("replaceDraft missing selected relation leaves the existing PO and master unchanged", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.supplierMaterial.delete({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });

        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 20, manual_qty: 20,
                unit_price: 1500, override_reason: "Harga terbaru",
                sync_master_price: true, allocations: [],
            }],
        }, ACTOR)).rejects.toMatchObject({
            details: [{ path: ["items", 0, "sync_master_price"] }],
        });
        expect(await prisma.purchaseOrder.findUnique({ where: { slug: created.slug } })).toMatchObject({ version: 1 });
        expect(await prisma.purchaseOrderItem.count({ where: { po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).id } })).toBe(1);
    });

    test("stale replace does not synchronize the supplier material price", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: 99,
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "Tidak boleh diterapkan",
                sync_master_price: true, allocations: [],
            }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1000);
    });

    test("order path does not synchronize supplier material prices", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "PO-only override", allocations: [],
            }],
        }, ACTOR);
        await publishPurchaseOrder(created.slug, { expected_version: created.version }, ACTOR);
        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1000);
    });

    test("rolls back selected master price when createDraft fails after synchronization", async () => {
        // PostgreSQL sequences are intentionally non-transactional. A test-only
        // AFTER UPDATE trigger records that the real SupplierMaterial update
        // executed even though a later PO insert fails and the transaction rolls back.
        await prisma.$executeRaw(Prisma.sql`
            DROP TRIGGER IF EXISTS "po_sync_observation_trigger" ON "supplier_materials";
            DROP FUNCTION IF EXISTS "po_sync_observation"();
            DROP SEQUENCE IF EXISTS "po_sync_observation_seq";
            DROP TRIGGER IF EXISTS "po_create_failure_trigger" ON "purchase_orders";
            DROP FUNCTION IF EXISTS "po_create_failure"();
            CREATE SEQUENCE "po_sync_observation_seq" START WITH 1;
            CREATE FUNCTION "po_sync_observation"() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM nextval('po_sync_observation_seq');
                RETURN NEW;
            END;
            $$;
            CREATE TRIGGER "po_sync_observation_trigger"
            AFTER UPDATE ON "supplier_materials"
            FOR EACH ROW EXECUTE FUNCTION "po_sync_observation"();
            CREATE FUNCTION "po_create_failure"() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'forced PO insert failure';
            END;
            $$;
            CREATE TRIGGER "po_create_failure_trigger"
            BEFORE INSERT ON "purchase_orders"
            FOR EACH ROW EXECUTE FUNCTION "po_create_failure"();
        `);

        try {
            await expect(createDraft({
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                items: [{
                    rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                    unit_price: 1500, override_reason: "Harga supplier terbaru",
                    sync_master_price: true, allocations: [],
                }],
            }, ACTOR)).rejects.toThrow("forced PO insert failure");

            const observations = await prisma.$queryRaw<Array<{ is_called: boolean }>>(Prisma.sql`
                SELECT is_called FROM "po_sync_observation_seq"
            `);
            expect(observations[0]?.is_called).toBe(true);
        } finally {
            await prisma.$executeRaw(Prisma.sql`
                DROP TRIGGER IF EXISTS "po_create_failure_trigger" ON "purchase_orders";
                DROP FUNCTION IF EXISTS "po_create_failure"();
                DROP TRIGGER IF EXISTS "po_sync_observation_trigger" ON "supplier_materials";
                DROP FUNCTION IF EXISTS "po_sync_observation"();
                DROP SEQUENCE IF EXISTS "po_sync_observation_seq";
            `);
        }
        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1000);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
    });

    test("rejects selected sync when the supplier material relation is missing", async () => {
        await prisma.supplierMaterial.delete({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, override_reason: "Harga supplier baru",
                sync_master_price: true, allocations: [],
            }],
        }, ACTOR)).rejects.toMatchObject({
            details: [{ path: ["items", 0, "sync_master_price"] }],
        });
    });

    test("does not partially sync selected prices when another selected relation is missing", async () => {
        await prisma.supplierMaterial.delete({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM2_ID } },
        });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [
                {
                    rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                    unit_price: 1500, override_reason: "Harga RM pertama",
                    sync_master_price: true, allocations: [],
                },
                {
                    rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10,
                    unit_price: 1600, override_reason: "Harga RM kedua",
                    sync_master_price: true, allocations: [],
                },
            ],
        }, ACTOR)).rejects.toMatchObject({
            details: [{ path: ["items", 1, "sync_master_price"] }],
        });

        const material = await prisma.supplierMaterial.findUniqueOrThrow({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: RM_ID } },
        });
        expect(Number(material.unit_price)).toBe(1000);
        expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
    });

    test("syncs every selected master price in a multi-item draft", async () => {
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [
                {
                    rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                    unit_price: 1500, override_reason: "Harga RM pertama",
                    sync_master_price: true, allocations: [],
                },
                {
                    rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10,
                    unit_price: 1600, override_reason: "Harga RM kedua",
                    sync_master_price: true, allocations: [],
                },
            ],
        }, ACTOR);

        const materials = await prisma.supplierMaterial.findMany({
            where: { supplier_id: supplierId, raw_material_id: { in: [RM_ID, RM2_ID] } },
            select: { raw_material_id: true, unit_price: true },
        });
        expect(Object.fromEntries(materials.map((material) => [material.raw_material_id, Number(material.unit_price)]))).toEqual({
            [RM_ID]: 1500,
            [RM2_ID]: 1600,
        });
    });

    // Hotfix 2026-11-04 (user decision): override_reason is temporarily optional.
    test("selected sync without override reason saves the draft and the master price", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10,
                unit_price: 1500, sync_master_price: true, allocations: [],
            }],
        }, ACTOR);
        expect(created.items![0]).toMatchObject({ unit_price: 1500, override_reason: null });
    });

    test("creates a MANUAL draft at version one", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(result).toMatchObject({ status: "DRAFT", source: "MANUAL", version: 1, po_number: null });
        expect(result.items![0]).toMatchObject({ ordered_qty: 100, open_qty: 100, manual_qty: 100 });
    });

    // Hotfix 2026-11-04: the closed-month rule runs at submit only, so a draft may hold a past PO date.
    test("saves and replaces a draft PO dated in a closed month", async () => {
        const closedMonth = inMonth(-1, 1);
        const items = [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }];

        const created = await createDraft({ supplier_slug: "po-svc-supplier", po_date: closedMonth, items }, ACTOR);
        expect(created).toMatchObject({ status: "DRAFT", po_date: closedMonth });

        const replaced = await replaceDraft(created.slug, { supplier_slug: "po-svc-supplier", po_date: inMonth(-2, 15), items, expected_version: 1 }, ACTOR);
        expect(replaced).toMatchObject({ status: "DRAFT", po_date: inMonth(-2, 15) });
    });

    // Hotfix 2026-11-04: a draft line priced off the master price saves without override_reason.
    test("saves a draft line priced off the master price without a reason", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 987654, allocations: [] }],
        }, ACTOR);
        expect(created.items![0]).toMatchObject({ unit_price: 987654, override_reason: null });
    });

    test("creates and reads a free-sample line with zero unit_price", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0,
                override_reason: "Sampel gratis dari supplier", allocations: [],
            }],
        }, ACTOR);

        expect(created.items?.[0]).toMatchObject({ unit_price: 0, line_total: 0 });
        await expect(detail(created.slug)).resolves.toMatchObject({
            items: [expect.objectContaining({ unit_price: 0, line_total: 0 })],
        });
    });

    test("computes each item's estimated arrival from PO date and supplier lead time", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_delivery_date: inMonth(1, 1),
            items: [
                { rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] },
                { rm_slug: RM2_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] },
            ],
        }, ACTOR);
        await prisma.supplierMaterial.updateMany({
            where: { supplier_id: supplierId, raw_material_id: RM2_ID },
            data: { lead_time: null },
        });

        const read = await detail(created.slug);
        expect(read.items).toEqual(expect.arrayContaining([
            expect.objectContaining({
                rm: expect.objectContaining({ slug: RM_SLUG }),
                estimated_arrival_date: inMonth(0, 18),
            }),
            expect.objectContaining({
                rm: expect.objectContaining({ slug: RM2_SLUG }),
                estimated_arrival_date: null,
            }),
        ]));
    });

    test("allows an urgent manual draft for an RM already covered by an ordered PO", async () => {
        const existing = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await publishPurchaseOrder(existing.slug, { expected_version: existing.version }, ACTOR);

        const urgent = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 25, manual_qty: 25, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        expect(urgent).toMatchObject({ status: "DRAFT", source: "MANUAL" });
        expect(urgent.slug).not.toBe(existing.slug);
    });

    test("allows editing a manual draft to use an RM already covered by an ordered PO", async () => {
        const existing = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await publishPurchaseOrder(existing.slug, { expected_version: existing.version }, ACTOR);
        const editable = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        const replaced = await replaceDraft(editable.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: editable.version,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 25, manual_qty: 25, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        expect(replaced).toMatchObject({ slug: editable.slug, status: "DRAFT", source: "MANUAL", version: 2 });
        expect(replaced.items).toHaveLength(1);
        expect(replaced.items?.[0]?.rm.slug).toBe(RM_SLUG);
    });

    test("creates a FORECAST_WORK_ORDER draft with allocation", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);
        expect(result.source).toBe("FORECAST_WORK_ORDER");
        expect(result.items![0]?.allocations[0]).toMatchObject({ work_order_id: workOrderId, allocated_qty: 60 });
    });

    test("keeps the active-PO guard for another Work Order-backed draft of the same RM", async () => {
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }],
            }],
        }, ACTOR)).rejects.toThrow("sudah masuk PO aktif");
    });

    test("issue #359: a MANUAL draft of the same RM does not block a Work Order-backed draft (BR-1)", async () => {
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 25, manual_qty: 25, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        const workOrderDraft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }] }],
        }, ACTOR);

        expect(workOrderDraft.source).toBe("FORECAST_WORK_ORDER");
    });

    test("issue #359: a Work Order merges into one of two MANUAL drafts of the same RM (BR-1)", async () => {
        const target = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 25, manual_qty: 25, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        const merged = await replaceDraft(target.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: target.version,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 40, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }] }],
        }, ACTOR);

        expect(merged).toMatchObject({ slug: target.slug, source: "MIXED", version: 2 });
    });

    test("pending approval allocations remain reserved across PO periods", async () => {
        const first = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-pending-cross-period-wh", name: "PO Pending Cross Period WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(first.slug, { expected_version: first.version }, ACTOR);
        // BR2 (T7) pins a Work Order-backed PO to the WO month, so the earlier-period PO is legacy data now.
        // The cap counts it, while the one-active-PO-per-month rule does not see it.
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { po_date: inMonth(-1, 11) } });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 50 }] }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });

    test("audit review F2: a RECEIVED PO allocation still counts against the Work Order cap", async () => {
        const first = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }] }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { status: "RECEIVED" } });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 50 }] }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });

    test("pending approval keeps its RM blocked for another same-month PO", async () => {
        const first = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-pending-same-month-wh", name: "PO Pending Same Month WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: first.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(first.slug, { expected_version: first.version }, ACTOR);

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 10 }] }],
        }, ACTOR)).rejects.toThrow("sudah masuk PO aktif");
    });

    test("pending approval blocks replacing another draft with its RM", async () => {
        const pending = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-pending-replace-wh", name: "PO Pending Replace WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: pending.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(pending.slug, { expected_version: pending.version }, ACTOR);

        const editable = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await expect(replaceDraft(editable.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: editable.version,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 10 }] }],
        }, ACTOR)).rejects.toThrow("sudah masuk PO aktif");
    });

    test("requesting correction keeps Work Order allocations reserved", async () => {
        const pending = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-pending-correction-wh", name: "PO Pending Correction WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: pending.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(pending.slug, { expected_version: pending.version }, ACTOR);
        const corrected = await requestPurchaseOrderCorrection(pending.slug, {
            expected_version: 2,
            reason: "Perlu koreksi sebelum approval",
        }, "approver@test.local");
        expect(corrected).toMatchObject({ status: "DRAFT", version: 3 });
        // BR2 (T7) pins a Work Order-backed PO to the WO month; move it back as legacy data, so the cap is the
        // first rule the new draft meets instead of the one-active-PO-per-month guard.
        await prisma.purchaseOrder.update({ where: { slug: pending.slug }, data: { po_date: inMonth(-1, 11) } });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 50 }] }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });

    test("rejects allocation from a Work Order that is still a draft", async () => {
        await prisma.rMWorkOrder.update({
            where: { id: workOrderId },
            data: { status: "DRAFT", approved_by: null, approved_at: null },
        });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR)).rejects.toThrow("belum disetujui");
    });

    test("rejects duplicate Work Order allocations in one draft item", async () => {
        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 0, unit_price: 1000,
                allocations: [
                    { work_order_id: workOrderId, allocated_qty: 50 },
                    { work_order_id: workOrderId, allocated_qty: 50 },
                ],
            }],
        }, ACTOR)).rejects.toThrow("Work Order tidak boleh duplikat dalam satu item");
    });

    // Hotfix 2026-11-04 (user decision): override_reason is temporarily optional.
    test("accepts a price change without an override reason", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 900, allocations: [] }],
        }, ACTOR);
        expect(created.items![0]).toMatchObject({ unit_price: 900, override_reason: null });
    });

    // Hotfix 2026-11-04 (user decision): override_reason is temporarily optional.
    test("accepts a line without override reason when the supplier has no catalogue price for the RM", async () => {
        await prisma.supplierMaterial.deleteMany({
            where: { supplier_id: supplierId, raw_material_id: RM_ID },
        });

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 0, allocations: [] }],
        }, ACTOR)).resolves.toMatchObject({ status: "DRAFT" });
    });

    test("rejects concurrent over-reservation of a Work Order", async () => {
        const makeDraft = () => createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);
        const results = await Promise.allSettled([makeDraft(), makeDraft()]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
        const reserved = await prisma.pOWorkOrderAllocation.aggregate({
            where: { work_order_id: workOrderId, po_item: { po: { status: "DRAFT" } } },
            _sum: { allocated_qty: true },
        });
        expect(reserved._sum.allocated_qty?.toNumber()).toBe(60);
    });

    test("lists and reads a draft", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const listed = await list({ status: "DRAFT", page: 1, take: 25 });
        expect(listed.items.some((row) => row.slug === created.slug)).toBe(true);
        const read = await detail(created.slug);
        expect(read).toMatchObject({ slug: created.slug, status: "DRAFT" });
    });

    test("lists the number of open approval corrections without embedding approval history", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } });
        await prisma.purchaseApproval.create({
            data: {
                purchase_order_id: persisted.id,
                submission_no: 1,
                po_version: persisted.version,
                submitted_by: ACTOR,
                submitted_at: new Date(),
                decision: "CORRECTION_REQUESTED",
                corrections: {
                    create: [
                        { scope: "PO_ITEM", field: "ordered_qty", reason: "Sesuaikan qty", status: "OPEN" },
                        { scope: "PO_HEADER", field: "notes", reason: "Sudah dilengkapi", status: "ADDRESSED", addressed_at: new Date() },
                    ],
                },
            },
        });

        const listed = await list({ status: "DRAFT", page: 1, take: 25 });
        const row = listed.items.find((item) => item.slug === created.slug);
        expect(row).toMatchObject({ correction_requested: true });
        expect(row?.approvals).toBeUndefined();
    });

    test("lists all non-draft POs by default and filters an exact status", async () => {
        const receivedDraft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const cancelledDraft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: receivedDraft.slug }, data: { status: "RECEIVED" } });
        await prisma.purchaseOrder.update({ where: { slug: cancelledDraft.slug }, data: { status: "CANCELLED" } });
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        const all = await list({ status: undefined, page: 1, take: 25 });
        expect(all.items.map((item) => item.status)).toEqual(expect.arrayContaining(["RECEIVED", "CANCELLED"]));
        expect(all.items.some((item) => item.status === "DRAFT")).toBe(false);

        const received = await list({ status: "RECEIVED", page: 1, take: 25 });
        expect(received.items).toHaveLength(1);
        expect(received.items[0]?.status).toBe("RECEIVED");
    });

    test("draft scope includes pending approvals, exact status takes precedence, and default excludes both", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const pending = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const ordered = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: pending.slug }, data: { status: "PENDING_APPROVAL" } });
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { status: "ORDERED" } });

        const draftScope = await list({ scope: "draft" }, systemActor);
        expect(draftScope.items.map((row) => row.slug)).toEqual(expect.arrayContaining([draft.slug, pending.slug]));
        expect(draftScope.items.map((row) => row.status)).toEqual(expect.arrayContaining(["DRAFT", "PENDING_APPROVAL"]));
        expect(draftScope.items.some((row) => row.slug === ordered.slug)).toBe(false);

        const exact = await list({ scope: "draft", status: "ORDERED" }, systemActor);
        expect(exact.items.map((row) => row.slug)).toEqual([ordered.slug]);
        const lifecycle = await list({}, systemActor);
        expect(lifecycle.items.map((row) => row.slug)).toContain(ordered.slug);
        expect(lifecycle.items.some((row) => row.slug === draft.slug || row.slug === pending.slug)).toBe(false);

        const searchedDraft = await list({ scope: "draft", search: pending.slug }, systemActor);
        expect(searchedDraft.items.map((row) => row.slug)).toEqual([pending.slug]);
        const searchedLifecycle = await list({ scope: "lifecycle", search: pending.slug }, systemActor);
        expect(searchedLifecycle.items).toHaveLength(0);
    });

    test("lists ordered, net received, cancelled, and open quantities after receipt reversal", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: ordered.slug },
            include: { items: true },
        });
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-svc-list-warehouse", name: "PO List Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        const receipt = await prisma.purchaseReceipt.create({
            data: {
                slug: "po-svc-list-receipt",
                receipt_number: "PO-SVC-LIST-RECEIPT",
                po_id: po.id,
                warehouse_id: warehouse.id,
                type: "RECEIPT",
                receipt_date: inMonth(0, 12),
                idempotency_key: crypto.randomUUID(),
                request_hash: "a".repeat(64),
                po_version: ordered.version,
                created_by: ACTOR,
            },
        });
        const receiptItem = await prisma.purchaseReceiptItem.create({
             data: { slug: "po-svc-list-receipt-item", receipt_id: receipt.id, po_id: po.id, po_item_id: po.items[0]!.id, type: "RECEIPT", qty: 30, created_by: ACTOR },
        });
        const reversal = await prisma.purchaseReceipt.create({
            data: {
                slug: "po-svc-list-reversal",
                receipt_number: "PO-SVC-LIST-REVERSAL",
                po_id: po.id,
                warehouse_id: warehouse.id,
                type: "REVERSAL",
                receipt_date: inMonth(0, 13),
                idempotency_key: crypto.randomUUID(),
                request_hash: "b".repeat(64),
                po_version: ordered.version,
                created_by: ACTOR,
            },
        });
        await prisma.purchaseReceiptItem.create({
             data: { slug: "po-svc-list-reversal-item", receipt_id: reversal.id, po_id: po.id, po_item_id: po.items[0]!.id, type: "REVERSAL", qty: 5, reversal_of_item_id: receiptItem.id, created_by: ACTOR },
        });
        await cancelPurchaseOrder(ordered.slug, {
            expected_version: ordered.version,
            reason: "Cancel remaining quantity for aggregate test",
            cancellations: [{ item_slug: po.items[0]!.slug, cancel_qty: 10, allocation_cancellations: [], manual_cancel_qty: 10 }],
        }, ACTOR);

        const result = await list({ page: 1, take: 25 });
        expect(result.items.find((item) => item.slug === ordered.slug)).toMatchObject({
            ordered_qty: 100,
            net_received_qty: 25,
            cancelled_qty: 10,
            open_qty: 65,
        });
    });

    test("reports missing quantity as coverage without increasing net received", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 8000, manual_qty: 8000, unit_price: 1, override_reason: "Regression price", allocations: [] }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-svc-missing-warehouse", name: "PO Missing Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { destination_warehouse_id: warehouse.id } });
        await seedReceiptOn(ordered.slug, warehouse.id, { qty: 770, missing_qty: 30 });

        expect(await detail(ordered.slug)).toMatchObject({
            net_received_qty: 770,
            missing_qty: 30,
            open_qty: 7200,
            items: [expect.objectContaining({ net_received_qty: 770, missing_qty: 30, open_qty: 7200 })],
        });
        expect((await list({ page: 1, take: 25 })).items.find((item) => item.slug === ordered.slug)).toMatchObject({
            net_received_qty: 770,
            missing_qty: 30,
            open_qty: 7200,
        });
    });

    test("reversal returns missing coverage in detail and list aggregates", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 800, manual_qty: 800, unit_price: 1, override_reason: "Regression price", allocations: [] }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-svc-reversal-missing-warehouse", name: "PO Reversal Missing Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { destination_warehouse_id: warehouse.id } });
        const receipt = await seedReceiptOn(ordered.slug, warehouse.id, { qty: 770, missing_qty: 30 });
        await reverseReceipt(receipt.receipt_slug, {
            expected_version: receipt.po_version,
            idempotency_key: crypto.randomUUID(),
            receipt_item_slug: receipt.items[0]!.slug,
            reason: "Koreksi Missing",
        }, ACTOR);

        expect(await detail(ordered.slug)).toMatchObject({
            status: "ORDERED", net_received_qty: 0, missing_qty: 0, open_qty: 800,
            items: [expect.objectContaining({ net_received_qty: 0, missing_qty: 0, open_qty: 800 })],
        });
        expect((await list({ page: 1, take: 25 })).items.find((item) => item.slug === ordered.slug)).toMatchObject({
            status: "ORDERED", net_received_qty: 0, missing_qty: 0, open_qty: 800,
        });
    });

    test("rejects amend after missing coverage completes the PO", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 1, override_reason: "Regression price", allocations: [] }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-svc-missing-amend-warehouse", name: "PO Missing Amend Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: ordered.slug }, data: { destination_warehouse_id: warehouse.id } });
        const receipt = await seedReceiptOn(ordered.slug, warehouse.id, { qty: 0, missing_qty: 10 });
        await expect(amendPurchaseOrder(ordered.slug, {
            expected_version: receipt.po_version,
            reason: "Tidak dapat mengubah PO selesai",
        }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
    });

    test("rejects a stale replace with STALE version", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: 99,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("replaces a FORECAST_WORK_ORDER draft, clearing and rebuilding its Work Order allocations", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);
        expect(created.source).toBe("FORECAST_WORK_ORDER");

        // Replacing must succeed (regression: it used to hit the FK Restrict on
        // po_work_order_allocations → raw Postgres error instead of a clean replace).
        const replaced = await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: created.version,
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 80, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 80 }],
            }],
        }, ACTOR);

        expect(replaced).toMatchObject({ status: "DRAFT", version: 2, source: "FORECAST_WORK_ORDER" });
        expect(replaced.items![0]).toMatchObject({ ordered_qty: 80 });
        expect(replaced.items![0]?.allocations[0]).toMatchObject({ work_order_id: workOrderId, allocated_qty: 80 });

        // Exactly one allocation row remains — the old one was cleared, not duplicated.
        const allocationCount = await prisma.pOWorkOrderAllocation.count({
            where: { po_item: { po: { slug: created.slug } } },
        });
        expect(allocationCount).toBe(1);
    });

    test("forces exchange_rate=1 and exchange_rate_date=null for IDR on create, ignoring client values", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            exchange_rate: 15800,
            exchange_rate_date: inMonth(0, 1),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(result.exchange_rate).toBe(1);
        expect(result.exchange_rate_date).toBeNull();
    });

    test("forces exchange_rate=1 and exchange_rate_date=null for IDR on replace, ignoring client values", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const replaced = await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: 1,
            exchange_rate: 15800,
            exchange_rate_date: inMonth(0, 1),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(replaced.exchange_rate).toBe(1);
        expect(replaced.exchange_rate_date).toBeNull();
    });

    test("replaces a draft preserving header expected_delivery_date when omitted and clearing on explicit null", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_delivery_date: inMonth(1, 1),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(created.expected_delivery_date).toEqual(inMonth(1, 1));

        // Regression: the PO editor never renders/sends the header date, so a
        // replace that omits it must keep the existing value instead of
        // silently writing null — otherwise every draft edit wipes it.
        const replaced = await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: 1,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(replaced).toMatchObject({
            version: 2,
            expected_delivery_date: inMonth(1, 1),
        });

        // An explicit null still clears the date on purpose.
        const cleared = await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            expected_version: 2,
            expected_delivery_date: null,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 60, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(cleared.expected_delivery_date).toBeNull();
    });

    test("accepts a total amount of exactly 90 trillion", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 900_000_000, manual_qty: 900_000_000, unit_price: 100_000, override_reason: "Large approved order", allocations: [] }],
        }, ACTOR);

        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } }))
            .toMatchObject({ total_amount: new Prisma.Decimal("90000000000000.00"), total_amount_idr: new Prisma.Decimal("90000000000000.00") });
    });

    test.each(["create", "replace", "financials"] as const)(
        "rejects a total amount overflow on %s without persisting it",
        async (operation) => {
            const base = {
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                items: [{ rm_slug: RM_SLUG, ordered_qty: 900_000_000, manual_qty: 900_000_000, unit_price: 100_000, override_reason: "Large approved order", allocations: [] }],
            };
            if (operation === "create") {
                await expect(createDraft({ ...base, items: [{ ...base.items[0]!, unit_price: 100_001 }] }, ACTOR))
                    .rejects.toThrow("Total Purchase Order melebihi batas yang diizinkan");
                expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplierId } })).toBe(0);
                return;
            }

            const created = await createDraft(base, ACTOR);
            const before = await snapshotPurchaseOrder((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } })).id);
            const action = operation === "replace"
                ? replaceDraft(created.slug, { ...base, expected_version: created.version, items: [{ ...base.items[0]!, unit_price: 100_001 }] }, ACTOR)
                : updateDraftFinancials(created.slug, { expected_version: created.version, charges: [{ label: "Overflow", charge_type: "FIXED", fixed_amount: 1_000_000_000, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] }, ACTOR);
            await expect(action).rejects.toThrow("Total Purchase Order melebihi batas yang diizinkan");
            const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
            expect(await snapshotPurchaseOrder(persisted.id)).toEqual(before);
        },
    );

    test.each(["create", "replace", "financials"] as const)(
        "rejects an IDR-converted total overflow on %s",
        async (operation) => {
            await prisma.supplier.update({ where: { id: supplierId }, data: { currency: "USD" } });
            const base = {
                supplier_slug: "po-svc-supplier",
                po_date: inMonth(0, 11),
                exchange_rate: 2.1,
                items: [{ rm_slug: RM_SLUG, ordered_qty: 430_000_000, manual_qty: 430_000_000, unit_price: 100_000, override_reason: "Large converted order", allocations: [] }],
            };
            if (operation === "create") {
                await expect(createDraft(base, ACTOR)).rejects.toThrow("Total Purchase Order melebihi batas yang diizinkan");
                return;
            }

            const created = await createDraft({ ...base, exchange_rate: 2.1, items: [{ ...base.items[0]!, ordered_qty: 428_000_000, manual_qty: 428_000_000 }] }, ACTOR);
            const before = await snapshotPurchaseOrder((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } })).id);
            const action = operation === "replace"
                ? replaceDraft(created.slug, { ...base, expected_version: created.version }, ACTOR)
                : updateDraftFinancials(created.slug, { expected_version: created.version, charges: [{ label: "IDR overflow", charge_type: "PERCENT", percent_value: 1, category_slug: LEGACY_CHARGE_CATEGORY_SLUG }] }, ACTOR);
            await expect(action).rejects.toThrow("Total Purchase Order melebihi batas yang diizinkan");
            const persisted = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
            expect(await snapshotPurchaseOrder(persisted.id)).toEqual(before);
        },
    );

    test("rejects deleting a non-draft and rejects deleting a draft at a stale version", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const deleted = await deleteDraft(created.slug, { expected_version: 1 }, ACTOR);
        expect(deleted).toEqual({ deleted_slug: created.slug, matched_version: 1 });
        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: created.slug } });
        expect(audit.snapshot).toMatchObject({ category: "LOCAL", supplier_name: expect.any(String) });
        await expect(detail(created.slug)).rejects.toMatchObject({ statusCode: 404 });
    });

    // The reviewed PO writes are protected by lockPurchaseOrder (and payment
    // terms by lockPurchaseOrderPaymentTerm), so their P2002/P2003/P2025
    // branches are unreachable. These tests cover the externally observable
    // not-found paths that run before those invariant-protected writes.
    test("maps a missing draft to the service not-found error before mutation", async () => {
        await expect(deleteDraft("po-svc-missing-draft", { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(updateDraftFinancials("po-svc-missing-draft", { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("rejects payment on a DRAFT before checking whether the term exists", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        await expect(payPurchaseOrderPaymentTerm(
            created.slug,
            "po-svc-missing-term",
            { expected_version: created.version },
            ACTOR,
            actorWith("purchase:po:local:pay"),
        )).rejects.toMatchObject({ statusCode: 422, message: "Termin Purchase Order tidak dapat dibayar pada status ini" });
    });

    test.each([
        { name: "the current version and a missing term", expected_version: 1, termSlug: "po-svc-missing-term" },
        { name: "a stale version and a missing term", expected_version: 99, termSlug: "po-svc-missing-term" },
    ])("rejects payment on a DRAFT before %s lookup or mutation", async ({ expected_version, termSlug }) => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
        const before = await snapshotPurchaseOrder(po.id);

        await expect(payPurchaseOrderPaymentTerm(
            created.slug,
            termSlug,
            { expected_version },
            ACTOR,
        )).rejects.toMatchObject({ statusCode: 422, message: "Termin Purchase Order tidak dapat dibayar pada status ini" });

        expect(await snapshotPurchaseOrder(po.id)).toEqual(before);
    });

    test.each(["PENDING_APPROVAL", "CANCELLED"] as const)("rejects payment on %s before term lookup", async (status) => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 1) }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: created.slug }, data: { status } });
        await expect(payPurchaseOrderPaymentTermService(
            created.slug,
            "po-svc-missing-term",
            { expected_version: created.version },
            actorWith("purchase:po:local:pay"),
            ACTOR,
        )).rejects.toMatchObject({ statusCode: 422, message: "Termin Purchase Order tidak dapat dibayar pada status ini" });
    });

    test("cancelling with a blank reason throws Catatan pembatalan wajib diisi (AC2)", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        for (const reason of ["", "   "]) {
            await expect(cancelPurchaseOrderService(created.slug, {
                expected_version: created.version,
                reason,
                cancellations: [],
            }, actorWith("purchase:po:local:order"), ACTOR)).rejects.toMatchObject({ message: "Catatan pembatalan wajib diisi" });
        }
        // AC2: the PO stays unchanged.
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { status: true, version: true } }))
            .toEqual({ status: created.status, version: created.version });
    });

    test("rejects cancellation on PENDING_APPROVAL without mutation", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: created.slug }, data: { status: "PENDING_APPROVAL" } });
        await expect(cancelPurchaseOrderService(created.slug, {
            expected_version: created.version,
            reason: "Tidak jadi",
            cancellations: [],
        }, actorWith("purchase:po:local:order"), ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { status: true, version: true } }))
            .toEqual({ status: "PENDING_APPROVAL", version: created.version });
    });

    test("records the payment actor email in the payment-term audit field", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 1) }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(created.slug, { expected_version: created.version }, ACTOR);
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, select: { id: true } })).id } });

        await payPurchaseOrderPaymentTerm(ordered.slug, term.slug, { expected_version: ordered.version }, ACTOR);

        const paid = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: term.id }, select: { paid_by: true } });
        expect(paid.paid_by).toBe(ACTOR);
    });
});

describe("Purchase Order payment-term unpay", () => {
    const seedPaidPurchaseOrder = async (percentages: readonly number[] = [100]) => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            payment_terms: percentages.map((percent_of_total, index) => ({
                percent_of_total,
                due_date: inMonth(1, index + 1),
            })),
        }, ACTOR);
        const ordered = await publishPurchaseOrder(created.slug, { expected_version: created.version }, ACTOR);
        const terms = await prisma.purchaseOrderPaymentTerm.findMany({
            where: { po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, select: { id: true } })).id },
            orderBy: { sort_order: "asc" },
        });
        let version = ordered.version;
        for (const term of terms) {
            await payPurchaseOrderPaymentTerm(ordered.slug, term.slug, { expected_version: version }, ACTOR);
            version += 1;
        }
        return {
            slug: ordered.slug,
            version,
            terms: await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: terms[0]!.po_id }, orderBy: { sort_order: "asc" } }),
            poId: terms[0]!.po_id,
        };
    };

    test("recalculates payment status for zero, partial, and all paid counts", () => {
        expect(recalculatePaymentStatus(0, 0)).toBe("UNPAID");
        expect(recalculatePaymentStatus(0, 3)).toBe("UNPAID");
        expect(recalculatePaymentStatus(1, 3)).toBe("PARTIALLY_PAID");
        expect(recalculatePaymentStatus(3, 3)).toBe("PAID");
    });

    test("unpay clears the paid fields, recalculates the aggregate, and snapshots the audit payload", async () => {
        const fixture = await seedPaidPurchaseOrder([50, 50]);
        const target = fixture.terms[0]!;
        const paidAt = target.paid_at;
        const result = await unpayPurchaseOrderPaymentTerm(fixture.slug, target.slug, {
            expected_version: fixture.version,
            reason: "Duplicate payment mark",
        }, ACTOR);

        expect(result.payment_status).toBe("PARTIALLY_PAID");
        const term = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: target.id } });
        expect(term).toMatchObject({ status: "UNPAID", paid_at: null, paid_by: null });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({
            where: { po_id: fixture.poId, type: "PAYMENT_TERM_UNPAID" },
            // N5: the frozen clock ties created_at across the rows of one test; the id tie-break keeps the pick stable.
            orderBy: [{ created_at: "desc" }, { id: "asc" }],
        });
        expect(change.reason).toBe("Duplicate payment mark");
        expect(change.before).toMatchObject({
            version: fixture.version,
            term_slug: target.slug,
            amount: Number(target.amount),
            paid_at: paidAt?.toISOString(),
            paid_by: ACTOR,
        });
        expect(change.after).toEqual({ version: fixture.version + 1 });
    });

    test("unpay of the only paid term recalculates the PO to UNPAID", async () => {
        const fixture = await seedPaidPurchaseOrder();
        const result = await unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, {
            expected_version: fixture.version,
            reason: "Payment reversal",
        }, ACTOR);
        expect(result.payment_status).toBe("UNPAID");
    });

    test("rejects unpay on a DRAFT before term mutation", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
            payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 1) }],
        }, ACTOR);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true } });
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: po.id } });
        await prisma.purchaseOrderPaymentTerm.update({ where: { id: term.id }, data: { status: "PAID", paid_at: new Date(), paid_by: ACTOR } });
        const beforeTerm = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: term.id }, select: { status: true, paid_at: true, paid_by: true } });
        const beforePo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { payment_status: true, status: true, version: true } });

        await expect(unpayPurchaseOrderPaymentTerm(created.slug, term.slug, {
            expected_version: created.version, reason: "Reverse draft payment",
        }, ACTOR)).rejects.toMatchObject({ statusCode: 422, message: "Termin Purchase Order DRAFT tidak dapat dibatalkan pembayarannya" });
        expect(await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: term.id }, select: { status: true, paid_at: true, paid_by: true } })).toEqual(beforeTerm);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { payment_status: true, status: true, version: true } })).toEqual(beforePo);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "PAYMENT_TERM_UNPAID" } })).toBe(0);
    });

    test("allows unpay on RECEIVED", async () => {
        const status = "RECEIVED" as const;
        const fixture = await seedPaidPurchaseOrder();
        // Fixture-only bypass: isolate the unpay status guard, not lifecycle transition behavior.
        await prisma.purchaseOrder.update({ where: { id: fixture.poId }, data: { status } });
        const result = await unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, {
            expected_version: fixture.version, reason: `Reverse ${status.toLowerCase()} payment`,
        }, ACTOR);
        expect(result.status).toBe(status);
        expect(result.payment_status).toBe("UNPAID");
    });

    test.each(["PENDING_APPROVAL", "CANCELLED"] as const)("rejects unpay on immutable status %s before term mutation", async (status) => {
        const fixture = await seedPaidPurchaseOrder();
        await prisma.purchaseOrder.update({ where: { id: fixture.poId }, data: { status } });
        await expect(unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, {
            expected_version: fixture.version, reason: `Reject ${status.toLowerCase()} reversal`,
        }, ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: fixture.terms[0]!.id }, select: { status: true } })).toMatchObject({ status: "PAID" });
    });

    test("rejects an already unpaid term with PAYMENT_TERM_NOT_PAID", async () => {
        const fixture = await seedPaidPurchaseOrder();
        const target = fixture.terms[0]!;
        await unpayPurchaseOrderPaymentTerm(fixture.slug, target.slug, {
            expected_version: fixture.version, reason: "First reversal",
        }, ACTOR);
        await expect(unpayPurchaseOrderPaymentTerm(fixture.slug, target.slug, {
            expected_version: fixture.version + 1, reason: "Second reversal",
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "PAYMENT_TERM_NOT_PAID" });
    });

    test("rejects a stale version", async () => {
        const fixture = await seedPaidPurchaseOrder();
        const target = fixture.terms[0]!;
        const beforeTerm = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: target.id }, select: { status: true, paid_at: true, paid_by: true } });
        const beforePo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.poId }, select: { payment_status: true, status: true, version: true } });
        await expect(unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, {
            expected_version: fixture.version - 1, reason: "Stale reversal",
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: target.id }, select: { status: true, paid_at: true, paid_by: true } })).toEqual(beforeTerm);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.poId }, select: { payment_status: true, status: true, version: true } })).toEqual(beforePo);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: fixture.poId, type: "PAYMENT_TERM_UNPAID" } })).toBe(0);
    });

    test("enforces the supplier-category pay permission", async () => {
        const fixture = await seedPaidPurchaseOrder();
        const target = fixture.terms[0]!;
        const beforeTerm = await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: target.id }, select: { status: true, paid_at: true, paid_by: true } });
        const beforePo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.poId }, select: { payment_status: true, status: true, version: true } });
        await expect(unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, {
            expected_version: fixture.version, reason: "Wrong category actor",
        }, ACTOR, actorWith("purchase:po:import:pay"))).rejects.toMatchObject({ statusCode: 403 });
        expect(await prisma.purchaseOrderPaymentTerm.findUniqueOrThrow({ where: { id: target.id }, select: { status: true, paid_at: true, paid_by: true } })).toEqual(beforeTerm);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: fixture.poId }, select: { payment_status: true, status: true, version: true } })).toEqual(beforePo);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: fixture.poId, type: "PAYMENT_TERM_UNPAID" } })).toBe(0);
    });

    test("allows only one of two concurrent unpays to apply", async () => {
        const fixture = await seedPaidPurchaseOrder();
        const attempts = await Promise.allSettled([
            unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, { expected_version: fixture.version, reason: "Concurrent reversal A" }, ACTOR),
            unpayPurchaseOrderPaymentTerm(fixture.slug, fixture.terms[0]!.slug, { expected_version: fixture.version, reason: "Concurrent reversal B" }, ACTOR),
        ]);
        expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
        expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
        const rejected = attempts.find((attempt) => attempt.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : undefined).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: fixture.poId, type: "PAYMENT_TERM_UNPAID" } })).toBe(1);
    });
});

describe("Purchase Order publication", () => {
    const draftPayload = () => ({
        supplier_slug: "po-svc-supplier",
        po_date: inMonth(0, 11),
        items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, manual_reason: "Penyesuaian kebutuhan", unit_price: 1000, allocations: [] }],
    });

    const submitAllocatedDraft = async (warehouseSlug: string) => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({
            data: { slug: warehouseSlug, name: warehouseSlug, type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR);
        return draft;
    };

    test("submits a manual-quantity draft without requiring a manual reason", async () => {
        const draft = await createDraft({
            ...draftPayload(),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-manual-reason-optional-wh", name: "PO Manual Reason Optional WH", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({
            where: { slug: draft.slug },
            data: { destination_warehouse_id: warehouse.id },
        });

        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: draft.version }, ACTOR);

        expect(submitted).toMatchObject({ status: "PENDING_APPROVAL", version: 2 });
    });

    test("submits, requests correction, and resubmits with stable PO number", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-v15-approval-wh", name: "PO V1.5 Approval WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouse.id } });

        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        expect(submitted).toMatchObject({ status: "PENDING_APPROVAL", version: 2, po_number: null });
        const approval = await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug: draft.slug } } });
        expect(approval).toMatchObject({ submission_no: 1, decision: "PENDING", submitted_by: ACTOR });

        const item = draft.items?.[0];
        if (!item) throw new Error("fixture draft has no item");
        const corrected = await requestPurchaseOrderCorrection(draft.slug, { expected_version: 2, reason: "Lengkapi dokumen supplier", corrections: [{ scope: "PO_ITEM", rm_slug: item.rm.slug, field: "ordered_qty", suggested_value: item.ordered_qty + 1, reason: "Tambahkan qty" }] }, "kepala@example.com");
        expect(corrected).toMatchObject({ status: "DRAFT", version: 3, po_number: null });
        expect(await prisma.purchaseApproval.findUniqueOrThrow({ where: { id: approval.id } })).toMatchObject({ decision: "CORRECTION_REQUESTED" });

        const resubmitted = await submitPurchaseOrder(draft.slug, { expected_version: 3 }, ACTOR);
        expect(resubmitted).toMatchObject({ status: "PENDING_APPROVAL", version: 4, po_number: null });
        expect(await prisma.purchaseApprovalCorrection.findFirstOrThrow({ where: { purchase_approval_id: approval.id } })).toMatchObject({ status: "ADDRESSED" });
    });

    test("approves pending PO only by a different actor", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: "po-v15-approve-wh", name: "PO V1.5 Approve WH", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        await expect(approvePurchaseOrder(draft.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, ACTOR)).rejects.toMatchObject({ statusCode: 403 });
        const approved = await approvePurchaseOrder(draft.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, "kepala@example.com");
        expect(approved).toMatchObject({ status: "ORDERED", version: 3 });
    });

    test.each(["supplier", "raw material", "work order"] as const)(
        "approval revalidates a drifted %s and leaves the PO pending",
        async (drift) => {
            const draft = await submitAllocatedDraft(`po-revalidate-${drift.replaceAll(" ", "-")}-wh`);
            if (drift === "supplier") {
                await prisma.supplier.update({ where: { id: supplierId }, data: { deleted_at: new Date() } });
            } else if (drift === "raw material") {
                await prisma.rawMaterial.update({ where: { id: RM_ID }, data: { deleted_at: new Date() } });
            } else {
                await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { status: "DRAFT" } });
            }

            await expect(approvePurchaseOrder(draft.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, "approver@test.local"))
                .rejects.toThrow();
            expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } }))
                .toMatchObject({ status: "PENDING_APPROVAL", version: 2, po_number: null });
            expect(await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug: draft.slug } } }))
                .toMatchObject({ decision: "PENDING", decided_by: null });
            expect(await publicationSequence()).toBeNull();
        },
    );

    test("approval rejects cross-period quota drift before numbering and preserves the next number", async () => {
        const target = await submitAllocatedDraft("po-revalidate-quota-wh");
        const competing = await prisma.purchaseOrder.create({
            data: {
                slug: "po-revalidate-cross-period-competitor", supplier_id: supplierId,
                source: "FORECAST_WORK_ORDER", status: "PENDING_APPROVAL", currency: "IDR",
                exchange_rate: 1, po_date: inMonth(1, 11), total_amount: 70000, total_amount_idr: 70000, supplier_payable_amount: 70000, supplier_payable_amount_idr: 70000,
                created_by: ACTOR, updated_by: ACTOR,
            },
        });
        const item = await prisma.purchaseOrderItem.create({
            data: {
                slug: "po-revalidate-cross-period-item", po_id: competing.id, rm_id: RM_ID,
                rm_name_snapshot: "RM PO Service", ordered_qty: 70, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: workOrderId, po_item_id: item.id, allocated_qty: 70, created_by: ACTOR },
        });

        await expect(approvePurchaseOrder(target.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, "approver@test.local"))
            .rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: target.slug } }))
            .toMatchObject({ status: "PENDING_APPROVAL", version: 2, po_number: null });
        expect(await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug: target.slug } } }))
            .toMatchObject({ decision: "PENDING", decided_by: null });
        expect(await publicationSequence()).toBeNull();

        const healthy = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 20, manual_qty: 20, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await prisma.purchaseOrder.update({ where: { slug: healthy.slug }, data: { destination_warehouse_id: warehouseId } });
        await submitPurchaseOrder(healthy.slug, { expected_version: 1 }, ACTOR);
        const approved = await approvePurchaseOrder(healthy.slug, { expected_version: 2, expected_exchange_rate_history_id: null }, "approver@test.local");
        expect(approved.po_number).toBe(`POL${PUBLICATION_DAY_KEY}001`);
    });

    test("publishes a DRAFT to ORDERED with a daily POL number and version bump", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } });

        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        expect(ordered).toMatchObject({
            po_number: `POL${PUBLICATION_DAY_KEY}001`,
            status: "ORDERED",
            version: 3,
            ordered_by: `${ACTOR}.approver`,
        });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({
            where: { po_id: po.id, type: "APPROVED" },
        });
        expect(change).toMatchObject({ reason: null, created_by: `${ACTOR}.approver` });
    });

    test("rejects a stale version", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await expect(publishPurchaseOrder(draft.slug, { expected_version: 99 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("rejects ordering an already ordered Purchase Order", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        // D12: a wrong status on submit is 409 PURCHASE_ORDER_INVALID_STATUS (was 422).
        await expect(publishPurchaseOrder(draft.slug, { expected_version: 2 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
    });

    test("rejects ordering when its supplier was soft deleted after drafting", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await prisma.supplier.update({
            where: { id: supplierId },
            data: { deleted_at: new Date() },
        });

        // api.md: an inactive supplier moves from 422 VALIDATION_ERROR into the gate (PO_INCOMPLETE).
        await expect(publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE", details: { missing: ["supplier"] } });
    });

    test("rejects ordering when an RM was soft deleted after drafting", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await prisma.rawMaterial.update({
            where: { id: RM_ID },
            data: { deleted_at: new Date() },
        });

        await expect(publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE" });
    });

    test("rejects ordering when an allocated Work Order is no longer approved", async () => {
        const draft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 0,
                unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }],
            }],
        }, ACTOR);
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { status: "DRAFT" } });

        await expect(publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR))
            .rejects.toThrow(`Work Order ${workOrderId} belum disetujui`);
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } }))
            .toMatchObject({ status: "DRAFT", version: 1 });
    });

    // po-number-format BR6: no free value from the last automatic value plus 1 to 999 is 409 and writes nothing.
    test("returns 409 PURCHASE_ORDER_NUMBER_EXHAUSTED when the POL sequence of the PO date is at 999", async () => {
        await prisma.purchaseOrderNumberSequence.create({ data: { prefix: "POL", period_key: PUBLICATION_DAY_KEY, last_value: 999 } });
        const draft = await createDraft(draftPayload(), ACTOR);
        await expect(publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." });
        expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { po_number: true } }))
            .toEqual({ po_number: null });
        expect(await publicationSequence()).toMatchObject({ last_value: 999 });
    });

    test("uses 999 as the last value of the day", async () => {
        await prisma.purchaseOrderNumberSequence.create({ data: { prefix: "POL", period_key: PUBLICATION_DAY_KEY, last_value: 998 } });
        const draft = await createDraft(draftPayload(), ACTOR);

        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);

        expect(ordered.po_number).toBe(`POL${PUBLICATION_DAY_KEY}999`);
        expect(await publicationSequence()).toMatchObject({ last_value: 999 });
    });

    test("assigns distinct sequential numbers to concurrent orders", async () => {
        const draftA = await createDraft(draftPayload(), ACTOR);
        const draftB = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const results = await Promise.allSettled([
            publishPurchaseOrder(draftA.slug, { expected_version: 1 }, ACTOR),
            publishPurchaseOrder(draftB.slug, { expected_version: 1 }, ACTOR),
        ]);
        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
        const numbers = results.map((r) => (r.status === "fulfilled" ? r.value.po_number : null));
        expect(new Set(numbers).size).toBe(2);
        expect([...numbers].sort()).toEqual([`POL${PUBLICATION_DAY_KEY}001`, `POL${PUBLICATION_DAY_KEY}002`]);
    });
});

describe("Purchase Order number sorting", () => {
    test("keeps pending approval POs in draft scope and out of lifecycle sorting", async () => {
        const basePayload = {
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, manual_reason: "Number sorting fixture", unit_price: 1000, allocations: [] }],
        };
        const numberedDraft = await createDraft(basePayload, ACTOR);
        const numbered = await publishPurchaseOrder(numberedDraft.slug, { expected_version: 1 }, ACTOR);
        const pendingDraft = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: inMonth(0, 11),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 40, manual_qty: 40, manual_reason: "Pending sorting fixture", unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const warehouse = await prisma.warehouse.create({ data: { slug: `po-sort-wh-${Date.now()}`, name: "PO Sort Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        warehouseId = warehouse.id;
        await prisma.purchaseOrder.update({ where: { slug: pendingDraft.slug }, data: { destination_warehouse_id: warehouse.id } });
        await submitPurchaseOrder(pendingDraft.slug, { expected_version: 1 }, ACTOR, systemActor);

        for (const sortOrder of ["desc", "asc"] as const) {
            const result = await list({ sort_by: "po_number", sort_order: sortOrder }, systemActor);
            expect(result.items[0]?.slug).toBe(numbered.slug);
            expect(result.items).toHaveLength(1);
        }

        const numberedSearch = await list({ search: numbered.slug, sort_by: "po_number", sort_order: "desc" }, systemActor);
        const pendingSearch = await list({ scope: "draft", search: pendingDraft.slug, sort_by: "po_number", sort_order: "desc" }, systemActor);
        expect(numberedSearch.items[0]?.po_number).toBe(numbered.po_number);
        expect(pendingSearch.items[0]?.po_number).toBeNull();
    });

    // AC18, BR9: the trigger-filled sort key decides the order, so a 4-digit value and a 6-digit
    // value of one month compare by sequence number, not by the raw string. Fixtures write
    // po_number only; the database trigger fills po_number_sort (data.md invariant).
    const seedNumberedPos = async () => {
        const numbers = ["PO-202611-0123", "PO-202611-000124", "PO-202611-000050", "PO-202610-0999"];
        for (const [index, poNumber] of numbers.entries()) {
            await prisma.purchaseOrder.create({
                data: {
                    slug: `po-number-sort-${index}`, po_number: poNumber, supplier_id: supplierId, source: "MANUAL",
                    status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-11-03T00:00:00.000Z"),
                    total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
                    created_by: ACTOR, updated_by: ACTOR,
                },
            });
        }
        return ["PO-202610-0999", "PO-202611-000050", "PO-202611-0123", "PO-202611-000124"];
    };

    test("orders a mixed-width PO number by month, then by sequence value (AC18)", async () => {
        const expectedAsc = await seedNumberedPos();

        const asc = await list({ sort_by: "po_number", sort_order: "asc" }, systemActor);
        expect(asc.items.map((row) => row.po_number)).toEqual(expectedAsc);
        const desc = await list({ sort_by: "po_number", sort_order: "desc" }, systemActor);
        expect(desc.items.map((row) => row.po_number)).toEqual([...expectedAsc].reverse());
    });

    test("orders the search path by the same mixed-width key (AC18)", async () => {
        const expectedAsc = await seedNumberedPos();

        const asc = await list({ search: "PO-2026", sort_by: "po_number", sort_order: "asc" }, systemActor);
        expect(asc.items.map((row) => row.po_number)).toEqual(expectedAsc);
        const desc = await list({ search: "PO-2026", sort_by: "po_number", sort_order: "desc" }, systemActor);
        expect(desc.items.map((row) => row.po_number)).toEqual([...expectedAsc].reverse());
    });
});

describe("Purchase Order amend and cancel", () => {
    const draftPayload = () => ({
        supplier_slug: "po-svc-supplier",
        po_date: inMonth(0, 11),
        items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
    });

    async function orderedDraft() {
        const draft = await createDraft(draftPayload(), ACTOR);
        const itemSlug = draft.items![0]!.slug;
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        return { slug: ordered.slug, version: ordered.version, itemSlug };
    }

    test("amends only the ordered PO header and preserves notes, lines, supplier, currency, and totals", async () => {
        const po = await orderedDraft();
        await prisma.purchaseOrder.update({
            where: { slug: po.slug },
            data: { notes: "Catatan PO awal" },
        });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({
            where: { slug: po.slug },
            include: { items: true },
        });
        const amended = await amendPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Supplier mengubah jadwal kirim",
            expected_delivery_date: inMonth(0, 20),
        }, ACTOR);
        expect(amended).toMatchObject({ version: po.version + 1, status: "ORDERED" });
        expect(amended).toMatchObject({
            expected_delivery_date: inMonth(0, 20),
            notes: "Catatan PO awal",
            supplier: before.supplier_id === supplierId ? { slug: "po-svc-supplier" } : undefined,
            currency: before.currency,
            total_amount: before.total_amount.toNumber(),
            total_amount_idr: before.total_amount_idr.toNumber(),
        });
        expect(amended.items![0]).toMatchObject({
            ordered_qty: before.items[0]!.ordered_qty.toNumber(),
            unit_price: before.items[0]!.unit_price.toNumber(),
        });
        const record = await prisma.purchaseOrder.findFirstOrThrow({ where: { slug: po.slug }, include: { changes: true, items: true } });
        expect(record.items[0]).toMatchObject({
            ordered_qty: before.items[0]!.ordered_qty,
            unit_price: before.items[0]!.unit_price,
        });
        const amendChange = record.changes.find((change) => change.type === "AMENDED");
        expect(amendChange).toBeDefined();
        expect(amendChange?.before).toMatchObject({
            version: po.version,
            expected_delivery_date: null,
        });
        expect(amendChange?.after).toMatchObject({
            version: po.version + 1,
            expected_delivery_date: inMonth(0, 20).toISOString(),
        });
    });

    test("rejects an ETA no-op without changing the PO or timeline", async () => {
        const po = await orderedDraft();
        const currentEta = new Date("2026-09-20T00:00:00.000Z");
        await prisma.purchaseOrder.update({ where: { slug: po.slug }, data: { expected_delivery_date: currentEta } });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { payment_terms: true, changes: true } });

        await expect(amendPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Tidak ada perubahan",
            expected_delivery_date: "2026-09-20",
        }, ACTOR)).rejects.toThrow("Tidak ada perubahan pada PO");
        await expect(amendPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Alasan saja",
        }, ACTOR)).rejects.toThrow("Tidak ada perubahan pada PO");

        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug }, include: { payment_terms: true, changes: true } });
        expect(after).toEqual(before);
    });

    test("treats omitted terms as retained and rejects unchanged submitted terms", async () => {
        const draft = await createDraft({
            ...draftPayload(),
            payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 11) }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const original = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } })).id } });
        const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { payment_terms: true, changes: true } });

        await expect(amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version,
            reason: "Termin identik",
            payment_terms: [{ slug: original.slug, amount: 40000, due_date: original.due_date }],
        }, ACTOR)).rejects.toThrow("Tidak ada perubahan pada PO");

        const after = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { payment_terms: true, changes: true } });
        expect(after).toEqual(before);
        expect(after.payment_terms[0]?.slug).toBe(original.slug);
    });

    test("preserves persisted rows for unchanged terms when sibling terms change", async () => {
        const draft = await createDraft({
            ...draftPayload(),
            payment_terms: [
                { percent_of_total: 40, due_date: new Date("2026-10-01T00:00:00.000Z") },
                { percent_of_total: 20, due_date: new Date("2026-10-02T00:00:00.000Z") },
                { percent_of_total: 20, due_date: new Date("2026-10-03T00:00:00.000Z") },
                { percent_of_total: 20, due_date: new Date("2026-10-04T00:00:00.000Z") },
            ],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        const original = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poRow.id }, orderBy: { sort_order: "asc" } });

        await amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version,
            reason: "Ubah termin pertama dan terakhir",
            payment_terms: [
                { slug: original[0]!.slug, amount: 20000, due_date: original[0]!.due_date },
                { slug: original[1]!.slug, amount: 8000, due_date: original[1]!.due_date },
                { slug: original[2]!.slug, amount: 8000, due_date: original[2]!.due_date },
                { slug: original[3]!.slug, amount: 4000, due_date: original[3]!.due_date },
            ],
        }, ACTOR);

        const saved = await prisma.purchaseOrderPaymentTerm.findMany({ where: { po_id: poRow.id }, orderBy: { sort_order: "asc" } });
        expect(saved[1]?.id).toBe(original[1]?.id);
        expect(saved[2]?.id).toBe(original[2]?.id);
        expect(saved[0]?.id).not.toBe(original[0]?.id);
        expect(saved[3]?.id).not.toBe(original[3]?.id);
    });

    test("audits effective terms with the stored slug and shares one version step with ETA", async () => {
        const draft = await createDraft({
            ...draftPayload(),
            payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 11) }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        const original = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: poRow.id } });

        const amended = await amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version,
            reason: "Perubahan ETA dan termin",
            expected_delivery_date: "2026-09-20",
            payment_terms: [
                { slug: original.slug, amount: 20000, due_date: "2026-10-11" },
                { amount: 20000, due_date: "2026-11-11" },
            ],
        }, ACTOR);

        const saved = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { payment_terms: { orderBy: { sort_order: "asc" } }, changes: { orderBy: [{ created_at: "asc" }, { id: "asc" }] } } });
        const etaEvent = saved.changes.find((change) => change.type === "AMENDED");
        const termsEvent = saved.changes.find((change) => change.type === "PAYMENT_TERMS_AMENDED");
        const afterTerms = (termsEvent?.after as { version: number; terms: Array<{ slug: string | null }> }).terms;
        const amendEvents = saved.changes.filter((change) => change.type === "AMENDED" || change.type === "PAYMENT_TERMS_AMENDED");

        expect(amended.version).toBe(ordered.version + 1);
        expect(saved.payment_terms).toHaveLength(2);
        expect(amendEvents).toHaveLength(2);
        expect(afterTerms.map((term) => term.slug)).toEqual(saved.payment_terms.map((term) => term.slug));
        expect(afterTerms.every((term) => term.slug !== null)).toBe(true);
        expect(etaEvent?.after).toMatchObject({ version: amended.version });
        expect(termsEvent?.after).toMatchObject({ version: amended.version });
    });

    test("supports date-to-date and date-to-null ETA changes with canonical snapshots", async () => {
        const po = await orderedDraft();
        const firstDate = "2026-09-20";
        const secondDate = "2026-09-25";
        const first = await amendPurchaseOrder(po.slug, {
            expected_version: po.version, reason: "Jadwal pertama", expected_delivery_date: firstDate,
        }, ACTOR);
        expect(first.expected_delivery_date).toEqual(new Date("2026-09-20T00:00:00.000Z"));

        const second = await amendPurchaseOrder(po.slug, {
            expected_version: first.version, reason: "Jadwal kedua", expected_delivery_date: secondDate,
        }, ACTOR);
        const cleared = await amendPurchaseOrder(po.slug, {
            expected_version: second.version, reason: "ETA dibatalkan", expected_delivery_date: null,
        }, ACTOR);
        expect(cleared.expected_delivery_date).toBeNull();
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        // The frozen clock gives every row of one test the same created_at, so order by the version snapshot.
        const changes = await prisma.purchaseOrderChange.findMany({ where: { po_id: poRow.id, type: "AMENDED" } });
        const versionOf = (change: { before: unknown }) => (change.before as { version: number }).version;
        const ordered = changes.slice().sort((left, right) => versionOf(left) - versionOf(right));
        expect(ordered.map((change) => [change.before, change.after])).toEqual([
            [{ version: po.version, expected_delivery_date: null }, { version: po.version + 1, expected_delivery_date: new Date(firstDate).toISOString() }],
            [{ version: po.version + 1, expected_delivery_date: new Date(firstDate).toISOString() }, { version: po.version + 2, expected_delivery_date: new Date(secondDate).toISOString() }],
            [{ version: po.version + 2, expected_delivery_date: new Date(secondDate).toISOString() }, { version: po.version + 3, expected_delivery_date: null }],
        ]);
    });

    test("amends only terms when ETA is omitted and retains equivalent existing terms during ETA changes", async () => {
        const draft = await createDraft({
            ...draftPayload(), payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 11) }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: poRow.id } });
        const termsOnly = await amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version,
            reason: "Ubah tanggal termin",
            payment_terms: [{ slug: term.slug, amount: 40000, due_date: "2026-11-15" }],
        }, ACTOR);
        expect(termsOnly.expected_delivery_date).toBeNull();
        const afterTerms = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { payment_terms: true, changes: true } });
        expect(afterTerms.payment_terms[0]?.slug).toBe(term.slug);
        expect(afterTerms.changes.some((change) => change.type === "AMENDED")).toBe(false);
        expect(afterTerms.changes.filter((change) => change.type === "PAYMENT_TERMS_AMENDED")).toHaveLength(1);

        const currentTerm = afterTerms.payment_terms[0]!;
        const etaOnly = await amendPurchaseOrder(ordered.slug, {
            expected_version: termsOnly.version,
            reason: "Ubah ETA, termin tetap",
            expected_delivery_date: "2026-09-20",
            payment_terms: [{ slug: currentTerm.slug, amount: 40000, due_date: "2026-11-15T00:00:00.000Z" }],
        }, ACTOR);
        const final = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug }, include: { payment_terms: true, changes: true } });
        expect(etaOnly.version).toBe(termsOnly.version + 1);
        expect(final.payment_terms[0]?.slug).toBe(term.slug);
        expect(final.changes.filter((change) => change.type === "PAYMENT_TERMS_AMENDED")).toHaveLength(1);
    });

    test("preserves paid-term protection and rejects stale or concurrent same-version amendments", async () => {
        const draft = await createDraft({
            ...draftPayload(), payment_terms: [{ percent_of_total: 100, due_date: inMonth(1, 11) }],
        }, ACTOR);
        const ordered = await publishPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        const poRow = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } });
        const term = await prisma.purchaseOrderPaymentTerm.findFirstOrThrow({ where: { po_id: poRow.id } });
        await prisma.purchaseOrderPaymentTerm.update({ where: { id: term.id }, data: { status: "PAID", paid_at: new Date(), paid_by: ACTOR } });

        await expect(amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version, reason: "Ubah termin terbayar", expected_delivery_date: "2026-09-20",
            payment_terms: [],
        }, ACTOR)).rejects.toThrow("Termin pembayaran yang sudah dibayar tidak dapat diubah");

        await expect(amendPurchaseOrder(ordered.slug, {
            expected_version: ordered.version - 1, reason: "Versi lama", expected_delivery_date: "2026-09-20",
        }, ACTOR)).rejects.toThrow("Versi Purchase Order sudah berubah");

        const results = await Promise.allSettled([
            amendPurchaseOrder(ordered.slug, { expected_version: ordered.version, reason: "Amend A", expected_delivery_date: "2026-09-20" }, ACTOR),
            amendPurchaseOrder(ordered.slug, { expected_version: ordered.version, reason: "Amend B", expected_delivery_date: "2026-09-25" }, ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: ordered.slug } })).version).toBe(ordered.version + 1);
    });

    test("rejects corrupt AMENDED timeline data instead of returning an invalid detail DTO", async () => {
        const po = await orderedDraft();
        await prisma.purchaseOrderChange.create({
            data: {
                po_id: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } })).id,
                type: "AMENDED",
                reason: null,
                before: { version: po.version, total_amount: 40000, total_amount_idr: 40000 },
                after: { version: po.version + 1, total_amount: 50000, total_amount_idr: 50000 },
                created_by: ACTOR,
            },
        });

        await expect(detail(po.slug)).rejects.toThrow("Timeline AMENDED wajib memiliki catatan");
    });


    test("cancels the outstanding remainder and derives RECEIVED/type status", async () => {
        const po = await orderedDraft();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Supplier tidak dapat memenuhi pesanan",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 40,
                allocation_cancellations: [],
                manual_cancel_qty: 40,
            }],
        }, ACTOR);
        expect(cancelled).toMatchObject({
            version: po.version + 1,
            status: "CANCELLED",
            total_amount: 0,
            total_amount_idr: 0,
        });
        const record = await prisma.purchaseOrder.findFirstOrThrow({ where: { slug: po.slug } });
        expect(record.cancelled_by).toBe(ACTOR);
    });

    test("rejects a cancellation whose distribution does not match the item quantity", async () => {
        const po = await orderedDraft();
        await expect(cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Distribusi tidak valid",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 20,
                allocation_cancellations: [],
                manual_cancel_qty: 15,
            }],
        }, ACTOR)).rejects.toThrow("Distribusi pembatalan");
    });

    test("rejects cancelling more than the outstanding remainder", async () => {
        const po = await orderedDraft();
        await expect(cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Melebihi outstanding",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 999,
                allocation_cancellations: [],
                manual_cancel_qty: 999,
            }],
        }, ACTOR)).rejects.toThrow("outstanding");
    });
});

describe("Purchase Order detail supplier", () => {
    test("detail exposes the supplier currency", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect((await detail(created.slug)).supplier).toMatchObject({ slug: "po-svc-supplier", currency: "IDR" });
    });
});

describe("Purchase Order draft currency", () => {
    const base = () => ({ supplier_slug: "po-svc-supplier", po_date: inMonth(0, 11) });

    test("defaults to the supplier currency", async () => {
        const po = await createDraft({ ...base(), items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }] }, ACTOR);
        expect(po.currency).toBe("IDR");
    });

    // Hotfix 2026-11-04 (user decision): override_reason is temporarily optional.
    test("honours a different currency without override_reason", async () => {
        await expect(createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 1000, allocations: [] }] }, ACTOR))
            .resolves.toMatchObject({ currency: "USD" });
        const po = await createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "Harga USD", allocations: [] }] }, ACTOR);
        expect(po).toMatchObject({ currency: "USD", exchange_rate: 16000 });
    });

    // BR7 replaced the old refusal: the sync writes the line price and the PO currency to the link.
    test("sync_master_price on a PO currency other than the supplier writes the price and the PO currency to the link", async () => {
        await expect(createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "USD", sync_master_price: true, allocations: [] }] }, ACTOR))
            .resolves.toMatchObject({ currency: "USD" });
        const master = await prisma.supplierMaterial.findFirstOrThrow({ where: { supplier_id: supplierId, raw_material_id: RM_ID } });
        expect([master.currency, master.unit_price.toFixed(2)]).toEqual(["USD", "0.07"]);
    });

    test("replaceDraft keeps an explicitly chosen currency", async () => {
        const po = await createDraft({ ...base(), currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 1, manual_qty: 1, unit_price: 0.07, override_reason: "USD", allocations: [] }] }, ACTOR);
        const replaced = await replaceDraft(po.slug, { ...base(), expected_version: po.version, currency: "USD", exchange_rate: 16000, exchange_rate_date: inMonth(0, 10),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 2, manual_qty: 2, unit_price: 0.07, override_reason: "USD", allocations: [] }] }, ACTOR);
        expect(replaced.currency).toBe("USD");
    });
});
