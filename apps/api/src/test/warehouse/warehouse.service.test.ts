import { describe, test, expect, afterEach, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import * as scopedWarehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../qc/incoming/incoming.fixture.js";
import { demoteQcWarehouse } from "../fixtures/qc-warehouse.js";
import { cleanupQcCoverageWarehouses } from "../qc/qc.fixture.js";
import { cleanupQcItemFixture, clearMainWarehouse, seedAwaitingItemIncoming, seedCountedItemLot, type CountedItemLot } from "../qc/qc-item.fixture.js";
import { cleanupReceiptFixtures } from "../purchase/receipt/receipt.fixtures.js";
import { cleanupTracking } from "../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../purchase/tracking/tracking.shipping.fixture.js";
import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../fixtures/race.js";
import { cleanupLegacyRmStock, seedLegacyRmStock } from "../fixtures/legacy-rows.js";
import { newItem } from "./stock/stock.fixture.js";

const ACTOR = "wh.test@test.local";

// The older tests below act with access to every Warehouse; the scope tests call scopedWarehouseService directly.
const ALL: WarehouseScope = { all: true };
const warehouseService = {
    ...scopedWarehouseService,
    list: (query: Parameters<typeof scopedWarehouseService.list>[0]) => scopedWarehouseService.list(query, ALL),
    detail: (slug: string) => scopedWarehouseService.detail(slug, ALL),
    update: (slug: string, data: Parameters<typeof scopedWarehouseService.update>[1], actor: string) => scopedWarehouseService.update(slug, data, actor, ALL),
    softDelete: (slug: string, actor: string) => scopedWarehouseService.softDelete(slug, actor, ALL),
    restore: (slug: string, actor: string) => scopedWarehouseService.restore(slug, actor, ALL),
};

async function cleanup() {
    await prisma.stockTransfer.deleteMany({ where: { slug: { startsWith: "wh-t8-" } } });
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
    // Rows of the reserved-slug test if the guard failed; never the system slug dalam-perjalanan.
    await prisma.warehouse.deleteMany({ where: { slug: { in: ["transfer", "transfer-2", "dalam-perjalanan-2"] } } });
}
afterEach(cleanup);

describe("warehouseService", () => {
    test("create generates slug from name and persists type array", async () => {
        const w = await warehouseService.create(
            { name: "WH-TEST-Jakarta", type: ["RAW_MATERIAL", "FINISH_GOODS"] },
            ACTOR,
        );
        expect(w.slug).toBe("wh-test-jakarta");
        expect(w.type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);
        expect(w.updated_by).toBe(ACTOR);
    });

    test("sequential create with same name gets -2 slug suffix (loop, no error)", async () => {
        await warehouseService.create({ name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] }, ACTOR);
        const second = await warehouseService.create({ name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] }, ACTOR);
        expect(second.slug).toBe("wh-test-dup-2");
    });

    test("parallel create with same name is deduplicated cleanly (both succeed with unique slugs or 1 throws BadRequestError on TOCTOU)", async () => {
        const results = await Promise.allSettled([
            warehouseService.create({ name: "WH-TEST-Race", type: ["RAW_MATERIAL"] }, ACTOR),
            warehouseService.create({ name: "WH-TEST-Race", type: ["RAW_MATERIAL"] }, ACTOR),
        ]);
        const ok = results.filter((r) => r.status === "fulfilled");
        const err = results.filter((r) => r.status === "rejected");
        expect(ok.length).toBeGreaterThanOrEqual(1);
        if (err.length > 0) {
            expect((err[0]! as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestError);
        } else {
            expect(ok.length).toBe(2);
        }
    });

    test("detail unknown slug throws NotFoundError", async () => {
        await expect(warehouseService.detail("nope-nope")).rejects.toThrow("Gudang tidak ditemukan");
    });

    test("update changes name but slug stays (write-once)", async () => {
        const created = await warehouseService.create({ name: "WH-TEST-Orig", type: ["FINISH_GOODS"] }, ACTOR);
        const updated = await warehouseService.update(created.slug, { name: "WH-TEST-Renamed" }, ACTOR);
        expect(updated.name).toBe("WH-TEST-Renamed");
        expect(updated.slug).toBe(created.slug);
    });

    test("list filters by type (has) and excludes trash by default", async () => {
        await warehouseService.create({ name: "WH-TEST-Fg", type: ["FINISH_GOODS"] }, ACTOR);
        const rmW = await warehouseService.create({ name: "WH-TEST-Rm", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(rmW.slug, ACTOR);

        const fg = await warehouseService.list({ type: "FINISH_GOODS", search: "WH-TEST-" });
        expect(fg.items.every((i) => i.type.includes("FINISH_GOODS"))).toBe(true);
        expect(fg.items.some((i) => i.slug === rmW.slug)).toBe(false);

        const trash = await warehouseService.list({ trash: true, search: "WH-TEST-" });
        expect(trash.items.some((i) => i.slug === rmW.slug)).toBe(true);
    });

    test("softDelete twice → BadRequestError; restore then restore again → BadRequestError", async () => {
        const w = await warehouseService.create({ name: "WH-TEST-Del", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(w.slug, ACTOR);
        await expect(warehouseService.softDelete(w.slug, ACTOR)).rejects.toThrow("sudah berada di trash");
        await warehouseService.restore(w.slug, ACTOR);
        await expect(warehouseService.restore(w.slug, ACTOR)).rejects.toThrow("tidak di trash");
    });

    test("clean purges trash; empty trash → BadRequestError", async () => {
        const w = await warehouseService.create({ name: "WH-TEST-Clean", type: ["RAW_MATERIAL"] }, ACTOR);
        await warehouseService.softDelete(w.slug, ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        await expect(warehouseService.clean(ACTOR)).rejects.toThrow("Tidak ada gudang di trash");
    });
});

describe("warehouse supply guard + detail outlets", () => {
    test("softDelete blocked while supplying an active outlet; allowed after outlet trashed", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Guard", type: ["FINISH_GOODS"] }, ACTOR);
        const outlet = await outletService.create(
            { name: "WH-TEST-Outlet Guard", primary_warehouse_slug: wh.slug },
            ACTOR,
            { all: true },
        );

        await expect(warehouseService.softDelete(wh.slug, ACTOR)).rejects.toThrow(
            "masih menjadi pemasok outlet aktif",
        );

        await outletService.softDelete(outlet.slug, ACTOR);
        const res = await warehouseService.softDelete(wh.slug, ACTOR);
        expect(res.deleted).toBe(true);
    });

    test("clean → 409 ConflictError while trashed warehouse still referenced by junction", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-CleanRef", type: ["FINISH_GOODS"] }, ACTOR);
        const outlet = await outletService.create(
            { name: "WH-TEST-Outlet CleanRef", primary_warehouse_slug: wh.slug },
            ACTOR,
            { all: true },
        );
        await outletService.softDelete(outlet.slug, ACTOR);
        await warehouseService.softDelete(wh.slug, ACTOR);

        await expect(warehouseService.clean(ACTOR)).rejects.toThrow(ConflictError);

        // hard-delete the outlet → junction cascades → clean succeeds
        await outletService.clean(ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
    });

    test("detail exposes only active outlets (sorted by name); trashed outlets excluded; list omits the field", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Detail", type: ["FINISH_GOODS"] }, ACTOR);
        const oB = await outletService.create(
            { name: "WH-TEST-Outlet Bravo", primary_warehouse_slug: wh.slug },
            ACTOR,
            { all: true },
        );
        const oA = await outletService.create(
            { name: "WH-TEST-Outlet Alpha", primary_warehouse_slug: wh.slug },
            ACTOR,
            { all: true },
        );
        await outletService.softDelete(oB.slug, ACTOR);

        const detail = await warehouseService.detail(wh.slug);
        // trashed outlet (oB) must not leak into the response
        expect(detail.outlets!.map((o) => o.slug)).toEqual([oA.slug]);
        expect(detail.outlets![0]!.priority).toBe(1);
        // deleted_at is part of the shared schema; always null since trashed outlets are filtered
        expect(detail.outlets!.every((o) => o.deleted_at === null)).toBe(true);

        const listed = await warehouseService.list({ search: "WH-TEST-Detail" });
        expect("outlets" in listed.items[0]!).toBe(false);
    });
});


describe("warehouse stock_role (S05)", () => {
    const RM_PREFIX = "WH-ROLE-";
    const cleanupRole = () => cleanupLegacyRmStock(RM_PREFIX);
    afterEach(cleanupRole);
    // These tests give the QC_INCOMING role to a new or changed row, so an earlier file's QC Warehouse gives it up (BR35).
    // A second QC_INCOMING row is refused with 409 WAREHOUSE_QC_INCOMING_EXISTS: that service rule is T9 and is tested there.
    beforeEach(demoteQcWarehouse);

    test("create persists QC_INCOMING for a RAW_MATERIAL warehouse and STANDARD by default", async () => {
        const qc = await warehouseService.create({ name: "WH-TEST-Role QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }, ACTOR);
        const std = await warehouseService.create({ name: "WH-TEST-Role Std", type: ["RAW_MATERIAL"] }, ACTOR);
        expect(qc.stock_role).toBe("QC_INCOMING");
        expect(std.stock_role).toBe("STANDARD");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: qc.slug } })).stock_role).toBe("QC_INCOMING");
    });

    test("QC_INCOMING requires the RAW_MATERIAL type on create and update", async () => {
        await expect(warehouseService.create({ name: "WH-TEST-Role FG", type: ["FINISH_GOODS"], stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
        const fg = await warehouseService.create({ name: "WH-TEST-Role FG2", type: ["FINISH_GOODS"] }, ACTOR);
        await expect(warehouseService.update(fg.slug, { stock_role: "QC_INCOMING" }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        const qc = await warehouseService.create({ name: "WH-TEST-Role QC2", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }, ACTOR);
        await expect(warehouseService.update(qc.slug, { type: ["FINISH_GOODS"] }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("the role changes while the warehouse has no stock history or PO reference", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Role Free", type: ["RAW_MATERIAL"] }, ACTOR);
        const updated = await warehouseService.update(wh.slug, { stock_role: "QC_INCOMING" }, ACTOR);
        expect(updated.stock_role).toBe("QC_INCOMING");
    });

    // S12b: the role guard reads item stock only. The item lock has its own test (warehouse.item-stock-guard.test.ts, AC20).
    // The old FG/RM ledger rows are history and no longer lock the role.
    test("a row of the old RM ledger no longer locks the role", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Role Hist", type: ["RAW_MATERIAL"] }, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: wh.slug } });
        // Guards the old-row filter of the role guard (item stock only), so the test needs one frozen rm_stocks row (BR14 helper).
        await seedLegacyRmStock(row.id, `${RM_PREFIX}1`, "wh-role-rm-1");
        const changed = await warehouseService.update(wh.slug, { stock_role: "QC_INCOMING" }, ACTOR);
        expect(changed.stock_role).toBe("QC_INCOMING");
    });

    // S12f BR34: a history row (copy of a pre-cutover movement) counts as stock history; the frozen `stock_movements` table is not read.
    test("AC56: a Warehouse whose only stock history is one history row keeps its role (400 WAREHOUSE_STOCK_ROLE_LOCKED)", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Role History", type: ["RAW_MATERIAL", "FINISH_GOODS"] }, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: wh.slug } });
        const itemId = await newItem("FG", "WHRH-FG-1", "WHRH FG 1");
        try {
            await prisma.itemStockHistoryMovement.create({
                data: {
                    id: 990_101, item_id: itemId, item_type: "FG", source_type: "FG", warehouse_id: row.id, stock_condition: "GOOD", movement_type: "IN",
                    qty: 1, qty_before: 0, qty_after: 1, reason: "history", period_month: new Date("2026-11-01T00:00:00.000Z"), actor: ACTOR,
                },
            });

            await expect(warehouseService.update(wh.slug, { stock_role: "QC_INCOMING" }, ACTOR))
                .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_LOCKED", statusCode: 400 });
        } finally {
            await prisma.itemStockHistoryMovement.deleteMany({ where: { item_id: itemId } });
            await prisma.warehouse.deleteMany({ where: { name: "WH-TEST-Role History" } });
            await prisma.item.deleteMany({ where: { id: itemId } });
        }
    });

    test("the role is locked after a PO references the warehouse", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Role PO", type: ["RAW_MATERIAL"] }, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: wh.slug } });
        const supplier = await prisma.supplier.create({ data: { code: "WH-ROLE-SUP", slug: "wh-role-sup", name: "WH Role Supplier", source: "LOCAL" } });
        try {
            await prisma.purchaseOrder.create({ data: {
                slug: "wh-role-po", supplier_id: supplier.id, destination_warehouse_id: row.id, source: "MANUAL", status: "DRAFT", currency: "IDR",
                exchange_rate: 1, po_date: new Date("2026-10-01T00:00:00.000Z"), total_amount: 0, total_amount_idr: 0,
                supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
            } });
            await expect(warehouseService.update(wh.slug, { stock_role: "QC_INCOMING" }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        } finally {
            await prisma.purchaseOrder.deleteMany({ where: { slug: "wh-role-po" } });
            await prisma.supplier.deleteMany({ where: { code: "WH-ROLE-SUP" } });
        }
    });

    test("list filters by stock_role", async () => {
        await warehouseService.create({ name: "WH-TEST-Role List QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" }, ACTOR);
        await warehouseService.create({ name: "WH-TEST-Role List Std", type: ["RAW_MATERIAL"] }, ACTOR);
        const qc = await warehouseService.list({ search: "WH-TEST-Role List", stock_role: "QC_INCOMING", page: 1, take: 25 });
        expect(qc.items.map((w) => w.name)).toEqual(["WH-TEST-Role List QC"]);
        const std = await warehouseService.list({ search: "WH-TEST-Role List", stock_role: "STANDARD", page: 1, take: 25 });
        expect(std.items.map((w) => w.name)).toEqual(["WH-TEST-Role List Std"]);
    });
});

describe("warehouse guard for active QC documents (Q04)", () => {
    // The one QC Warehouse goes too: these tests trash it, and a trashed QC row would make `clean` answer 409 later.
    // S4-2b T19: the QC seeds are item rows (shipment save, then the lot), the old incoming create service is gone (BR28).
    fakeS3Storage();
    afterEach(async () => {
        await cleanupQcIncoming();
        await cleanupTracking();
        await cleanupShipping();
        await cleanupQcItemFixture();
        await cleanupReceiptFixtures();
        await cleanupQcCoverageWarehouses();
    });

    test("a QC warehouse with an Incoming keeps its role and cannot be archived while the Incoming is active", async () => {
        const { ctx, incoming, version } = await seedAwaitingItemIncoming({ unlinked: true });
        await expect(warehouseService.update(ctx.qcWarehouse.slug, { stock_role: "STANDARD" }, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_LOCKED", statusCode: 400 });
        await expect(warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_QC_DOCUMENT_ACTIVE", statusCode: 400 });
        // Retired clause (L234): "the RM destination of an active Incoming answers WAREHOUSE_QC_DOCUMENT_ACTIVE" proved the old
        // Incoming `destination_warehouse_id`. An item Incoming names the main holder (BR13, BR34), and the S4-2a main guard
        // refuses to archive the holder (409 WAREHOUSE_MAIN_LOCKED), so the destination stays protected by that rule.
        await expect(warehouseService.softDelete(ctx.destination.slug, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_MAIN_LOCKED", statusCode: 409 });

        await incomingService.cancel(incoming.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        expect(await warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
        // History stays: the role remains locked after the Incoming is cancelled.
        await expect(warehouseService.update(ctx.qcWarehouse.slug, { stock_role: "STANDARD" }, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
    });

    test("clean returns 409 with the slugs of trashed warehouses that QC documents reference (SEC-QC-06)", async () => {
        const { ctx, incoming, version } = await seedAwaitingItemIncoming({ unlinked: true });
        await incomingService.cancel(incoming.slug, { expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        await warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR);

        const error = await warehouseService.clean(ACTOR).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({ statusCode: 409 });
        expect((error as ConflictError).message).toContain(ctx.qcWarehouse.slug);
        // Nothing is deleted: the referenced warehouse stays in the trash.
        expect(await prisma.warehouse.count({ where: { slug: ctx.qcWarehouse.slug, deleted_at: { not: null } } })).toBe(1);
    });

    // Q12R CR-7: the lot balance and open LOAN branches of the archive guard (the handover branch left with the handover, remove-qc-handover BR6).
    const archiveRefused = (slug: string) =>
        expect(warehouseService.softDelete(slug, ACTOR)).rejects.toMatchObject({ code: "WAREHOUSE_QC_DOCUMENT_ACTIVE", statusCode: 400 });
    // Removes the other guard conditions, so only the document under test can block the archive. The whole
    // accepted quantity moves to the permanent issue column, so the lot balance check stays valid.
    const isolateDocument = async (lot: CountedItemLot) => {
        const { accepted_qty } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId }, select: { accepted_qty: true } });
        await prisma.qCLot.update({
            where: { id: lot.lotId },
            data: { good_qty: 0, hold_qty: 0, reject_qty: 0, loan_outstanding_qty: 0, allocated_good_qty: 0, handed_over_qty: 0, issued_permanent_qty: accepted_qty },
        });
        await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { status: "INSPECTION_COMPLETED" } });
    };

    test("a QC lot balance blocks the archive of its QC and destination warehouses after the Incoming is complete", async () => {
        const lot = await seedCountedItemLot({ qty: 10, good: 10 });
        expect(lot.incoming.status).toBe("INSPECTION_COMPLETED");
        await archiveRefused(lot.ctx.qcWarehouse.slug);
        // W1 is the main holder (S4-2a): the main guard answers first, so the mark leaves it for this case.
        await clearMainWarehouse("RAW_MATERIAL");
        await archiveRefused(lot.ctx.destination.slug);
        // A permanent issue of the whole GOOD balance leaves no QC stock.
        await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 10 }],
        }, SYSTEM_ACTOR);
        expect(await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
    });

    test("an open LOAN blocks the archive of its QC warehouse", async () => {
        // The shipment save makes a DIRECT lot, which issues GOOD only (A4), so the lot is decided first (version 3) and the loan takes GOOD.
        const lot = await seedCountedItemLot({ qty: 10, good: 10 });
        const { issue } = await issueService.create({
            type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 4 }],
        }, SYSTEM_ACTOR);
        expect(issue.status).toBe("POSTED");
        await isolateDocument(lot);
        await archiveRefused(lot.ctx.qcWarehouse.slug);
        await prisma.qCIssue.update({ where: { id: (await prisma.qCIssue.findUniqueOrThrow({ where: { slug: issue.slug } })).id }, data: { status: "RETURNED" } });
        expect(await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
    });
});

// T8 (warehouse transfer): the system Warehouse "Dalam Perjalanan" (ADR 0009) and the transfer guards (A9).
describe("system Warehouse and transfer guards", () => {
    const SYSTEM_SLUG = "dalam-perjalanan";
    let documentCounter = 0;

    // A header row is enough for the guards: they read only the Warehouse ids and the status.
    async function transferFixture(
        source: { id: string }, destination: { id: string },
        over: { status?: "PACKING_LIST" | "CANCELLED"; entity_type?: "RM" | "FG" } = {},
    ) {
        documentCounter += 1;
        const status = over.status ?? "PACKING_LIST";
        return prisma.stockTransfer.create({
            data: {
                slug: `wh-t8-${Date.now()}-${documentCounter}`,
                document_number: `TRF-209901-${String(documentCounter).padStart(5, "0")}-T8`,
                entity_type: over.entity_type ?? "RM",
                status,
                source_warehouse_id: source.id, destination_warehouse_id: destination.id,
                created_by_id: "u1", created_by: ACTOR,
                ...(status === "CANCELLED" && { cancel_reason: "Batal", cancelled_by_id: "u1", cancelled_by: ACTOR, cancelled_at: new Date() }),
            },
        });
    }

    async function pair(types: Array<"RAW_MATERIAL" | "FINISH_GOODS"> = ["RAW_MATERIAL"]) {
        const a = await prisma.warehouse.create({ data: { slug: `wh-t8-a-${Date.now()}-${++documentCounter}`, name: "WH-TEST-T8-A", type: types } });
        const b = await prisma.warehouse.create({ data: { slug: `wh-t8-b-${Date.now()}-${++documentCounter}`, name: "WH-TEST-T8-B", type: types } });
        return { a, b };
    }

    test("list never returns the system Warehouse, with or without a filter", async () => {
        const all = await warehouseService.list({ take: 500 });
        expect(all.items.some((w) => w.slug === SYSTEM_SLUG || w.stock_role === "IN_TRANSIT")).toBe(false);
        const searched = await warehouseService.list({ search: "Perjalanan" });
        expect(searched.items).toHaveLength(0);
        expect(searched.total).toBe(0);
    });

    test("list total excludes the system Warehouse", async () => {
        const before = await prisma.warehouse.count({ where: { deleted_at: null } });
        const result = await warehouseService.list({ take: 500 });
        expect(result.total).toBe(before - 1);
    });

    test("detail, update, delete, and restore answer 404 for the system Warehouse", async () => {
        await expect(warehouseService.detail(SYSTEM_SLUG)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await expect(warehouseService.update(SYSTEM_SLUG, { name: "Dicuri" }, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await expect(warehouseService.softDelete(SYSTEM_SLUG, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await expect(warehouseService.restore(SYSTEM_SLUG, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        const row = await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" } });
        expect(row).toMatchObject({ name: "Dalam Perjalanan", deleted_at: null });
    });

    test("clean never deletes the system Warehouse, even when its row is in the trash", async () => {
        await prisma.warehouse.updateMany({ where: { stock_role: "IN_TRANSIT" }, data: { deleted_at: new Date() } });
        try {
            await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject({ statusCode: 400 });
            expect(await prisma.warehouse.count({ where: { stock_role: "IN_TRANSIT" } })).toBe(1);
        } finally {
            await prisma.warehouse.updateMany({ where: { stock_role: "IN_TRANSIT" }, data: { deleted_at: null } });
        }
    });

    test("create and update refuse the IN_TRANSIT role at runtime", async () => {
        await expect(warehouseService.create({ name: "WH-TEST-T8-Role", type: ["RAW_MATERIAL"], stock_role: "IN_TRANSIT" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        const w = await warehouseService.create({ name: "WH-TEST-T8-Role2", type: ["RAW_MATERIAL"] }, ACTOR);
        await expect(warehouseService.update(w.slug, { stock_role: "IN_TRANSIT" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: w.slug } })).stock_role).toBe("STANDARD");
        expect(await prisma.warehouse.count({ where: { stock_role: "IN_TRANSIT" } })).toBe(1);
    });

    test("the slug generator never issues the reserved slugs transfer and dalam-perjalanan", async () => {
        const transfer = await warehouseService.create({ name: "Transfer", type: ["RAW_MATERIAL"] }, ACTOR);
        const transit = await warehouseService.create({ name: "Dalam Perjalanan", type: ["RAW_MATERIAL"] }, ACTOR);
        expect(transfer.slug).toBe("transfer-2");
        expect(transit.slug).toBe("dalam-perjalanan-2");
        await prisma.warehouse.deleteMany({ where: { slug: { in: [transfer.slug, transit.slug] } } });
    });

    test("archive is refused while an open transfer names the Warehouse, and allowed after it is cancelled", async () => {
        const { a, b } = await pair();
        const transfer = await transferFixture(a, b);

        await expect(warehouseService.softDelete(a.slug, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        await expect(warehouseService.softDelete(b.slug, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).deleted_at).toBeNull();

        await prisma.stockTransfer.update({
            where: { id: transfer.id },
            data: { status: "CANCELLED", cancel_reason: "Batal", cancelled_by_id: "u1", cancelled_by: ACTOR, cancelled_at: new Date() },
        });
        expect(await warehouseService.softDelete(a.slug, ACTOR)).toEqual({ deleted: true });
    });

    test("a role change is refused while an open transfer names the Warehouse", async () => {
        const { a, b } = await pair();
        await transferFixture(a, b);

        await expect(warehouseService.update(a.slug, { stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).stock_role).toBe("STANDARD");
    });

    test("a type change that drops the type of an open transfer is refused; other changes pass", async () => {
        const { a, b } = await pair(["RAW_MATERIAL", "FINISH_GOODS"]);
        await transferFixture(a, b, { entity_type: "RM" });

        await expect(warehouseService.update(a.slug, { type: ["FINISH_GOODS"] }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);

        const dropFg = await warehouseService.update(a.slug, { type: ["RAW_MATERIAL"] }, ACTOR);
        expect(dropFg.type).toEqual(["RAW_MATERIAL"]);
        const renamed = await warehouseService.update(b.slug, { name: "WH-TEST-T8-B2" }, ACTOR);
        expect(renamed.name).toBe("WH-TEST-T8-B2");
    });

    test("a trash clean is refused while any transfer names a trashed Warehouse, finished ones included", async () => {
        const { a, b } = await pair();
        const transfer = await transferFixture(a, b, { status: "CANCELLED" });
        await warehouseService.softDelete(a.slug, ACTOR);

        await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect(await prisma.warehouse.count({ where: { id: a.id } })).toBe(1);
        expect(transfer.id).toBeTruthy();
    });

    test("an archive that races a transfer insert under the Warehouse FOR SHARE lock sees the transfer (T07)", async () => {
        const { a, b } = await pair();
        const holder = await holdLock(async (tx) => {
            // The transfer create holds FOR SHARE on both Warehouses while it inserts (flow.md → Lock order).
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id IN (${a.id}, ${b.id}) ORDER BY id FOR SHARE`;
            await tx.stockTransfer.create({
                data: {
                    slug: `wh-t8-race-${Date.now()}`, document_number: "TRF-209901-99999-T8", entity_type: "RM", status: "PACKING_LIST",
                    source_warehouse_id: a.id, destination_warehouse_id: b.id, created_by_id: "u1", created_by: ACTOR,
                },
            });
        });
        let archive: Promise<{ status: "fulfilled"; value: unknown } | { status: "rejected"; reason: unknown }> | undefined;
        try {
            archive = warehouseService.softDelete(a.slug, ACTOR).then(
                (value) => ({ status: "fulfilled" as const, value }),
                (reason: unknown) => ({ status: "rejected" as const, reason }),
            );
            await waitForLockWaiters(1);
        } finally {
            await holder.release();
        }

        const outcome = await archive!;
        expect(outcome.status).toBe("rejected");
        expect(outcome.status === "rejected" && outcome.reason).toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_TRANSFER" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).deleted_at).toBeNull();
    });
});

// be review r1 B3-F1: the trash clean locks the trashed Warehouses before it reads their references (flow.md → Lock order).
describe("trash clean under the Warehouse lock (B3-F1, D14, E03)", () => {
    test("a reference that appears while the clean waits for the lock is seen: 409, nothing deleted, no 500", async () => {
        const trashed = await warehouseService.create({ name: "WH-TEST-T8-CLEAN-A", type: ["FINISH_GOODS"] }, ACTOR);
        const keeper = await warehouseService.create({ name: "WH-TEST-T8-CLEAN-K", type: ["FINISH_GOODS"] }, ACTOR);
        const outlet = await outletService.create({ name: "WH-TEST-Outlet CleanLock", primary_warehouse_slug: keeper.slug }, ACTOR, { all: true });
        await warehouseService.softDelete(trashed.slug, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: trashed.slug } });
        const outletRow = await prisma.outlet.findUniqueOrThrow({ where: { slug: outlet.slug } });
        // FOR NO KEY UPDATE conflicts with the clean's FOR UPDATE but not with the foreign key lock of a new reference.
        const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${row.id} FOR NO KEY UPDATE`; });
        let outcome: { ok: true; value: { deleted: number } } | { ok: false; reason: unknown } | undefined;
        try {
            const clean = warehouseService.clean(ACTOR).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
            await waitForLockWaiters(1);
            await prisma.outletWarehouse.create({ data: { outlet_id: outletRow.id, warehouse_id: row.id, priority: 9 } });
            await holder.release();
            outcome = await clean;
        } finally {
            await holder.release().catch(() => undefined);
        }

        expect(outcome?.ok).toBe(false);
        expect(!outcome?.ok && outcome?.reason).toMatchObject({ statusCode: 409 });
        expect(await prisma.warehouse.count({ where: { id: row.id } })).toBe(1);
        await prisma.outletWarehouse.deleteMany({ where: { outlet_id: outletRow.id } });
    });
});

describe("warehouse parallel soft delete (D12, D14, T07)", () => {
    test("two deletes that wait on the row lock: exactly one succeeds, the other answers already in trash", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-ParDel", type: ["RAW_MATERIAL"] }, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: wh.slug } });
        let calls: Promise<PromiseSettledResult<{ deleted: boolean }>[]> | undefined;
        await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${row.id} FOR UPDATE`;
            // Both calls read deleted_at = null before they reach the row lock.
            calls = Promise.allSettled([
                warehouseService.softDelete(wh.slug, ACTOR),
                warehouseService.softDelete(wh.slug, "wh.test2@test.local"),
            ]);
            await Bun.sleep(300);
        });
        const results = await calls!;
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toBeInstanceOf(BadRequestError);
        expect((rejected[0]!.reason as Error).message).toBe("Gudang sudah berada di trash");
    });
});

describe("warehouse scope (S05)", () => {
    const SLUG_A = "wh-test-scope-a";
    const SLUG_B = "wh-test-scope-b";
    const onlyA: WarehouseScope = { all: false, slugs: [SLUG_A] };
    const noSlugs: WarehouseScope = { all: false, slugs: [] };

    async function seedPair() {
        await prisma.warehouse.create({ data: { slug: SLUG_A, name: "WH-TEST-Scope A", type: ["FINISH_GOODS"], updated_by: ACTOR } });
        await prisma.warehouse.create({ data: { slug: SLUG_B, name: "WH-TEST-Scope B", type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    }

    test("resolveWarehouseScope: system and warehouse:read grant all; scoped keys give their slugs; a wildcard gives none", async () => {
        const { resolveWarehouseScope } = await import("../../modules/application/warehouse/warehouse.shared.js");
        const user = { id: "u", role: "r", email: "e@test.local" };
        expect(resolveWarehouseScope({ ...user, is_system: true, perms: [] })).toEqual({ all: true });
        expect(resolveWarehouseScope({ ...user, is_system: false, perms: ["warehouse:read"] })).toEqual({ all: true });
        expect(resolveWarehouseScope({ ...user, is_system: false, perms: ["warehouse:read:a", "warehouse:read:b", "warehouse:read:a"] }))
            .toEqual({ all: false, slugs: ["a", "b"] });
        expect(resolveWarehouseScope({ ...user, is_system: false, perms: ["warehouse:read:*", "warehouse:read:", "warehouse:update"] }))
            .toEqual({ all: false, slugs: [] });
    });

    test("list returns only the Warehouses in scope; an empty scope returns none", async () => {
        await seedPair();
        const scoped = await scopedWarehouseService.list({ search: "WH-TEST-Scope" }, onlyA);
        expect(scoped.items.map((i) => i.slug)).toEqual([SLUG_A]);
        expect(scoped.total).toBe(1);
        const none = await scopedWarehouseService.list({ search: "WH-TEST-Scope" }, noSlugs);
        expect(none).toMatchObject({ items: [], total: 0 });
    });

    test("detail, update, softDelete, and restore answer NotFound outside the scope and change nothing", async () => {
        await seedPair();
        await expect(scopedWarehouseService.detail(SLUG_B, onlyA)).rejects.toMatchObject({ statusCode: 404 });
        await expect(scopedWarehouseService.update(SLUG_B, { name: "WH-TEST-Scope Hacked" }, ACTOR, onlyA)).rejects.toMatchObject({ statusCode: 404 });
        await expect(scopedWarehouseService.softDelete(SLUG_B, ACTOR, onlyA)).rejects.toMatchObject({ statusCode: 404 });
        await prisma.warehouse.update({ where: { slug: SLUG_B }, data: { deleted_at: new Date() } });
        await expect(scopedWarehouseService.restore(SLUG_B, ACTOR, onlyA)).rejects.toMatchObject({ statusCode: 404 });
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG_B } });
        expect(row.name).toBe("WH-TEST-Scope B");
        expect(row.deleted_at).not.toBeNull();
        expect((await scopedWarehouseService.detail(SLUG_A, onlyA)).slug).toBe(SLUG_A);
    });

    test("softDelete is refused with 409 naming every Role that holds the key; other keys do not block", async () => {
        await seedPair();
        const prefix = "whtestscope";
        const { createRoleFixture, cleanupRbacFixtures } = await import("../fixtures/rbac.js");
        try {
            await createRoleFixture(prefix, "one", { permissions: [`warehouse:read:${SLUG_A}`] });
            await createRoleFixture(prefix, "two", { permissions: ["supplier:read", `warehouse:read:${SLUG_A}`] });
            await createRoleFixture(prefix, "other", { permissions: [`warehouse:read:${SLUG_B}x`, "warehouse:read"] });
            const error = await scopedWarehouseService.softDelete(SLUG_A, ACTOR, ALL).catch((err: unknown) => err);
            expect(error).toBeInstanceOf(ConflictError);
            const message = (error as Error).message;
            expect(message).toContain(`${prefix} one Divisi · ${prefix} one Posisi`);
            expect(message).toContain(`${prefix} two Divisi · ${prefix} two Posisi`);
            expect(message).not.toContain("other");
            expect((await prisma.warehouse.findUniqueOrThrow({ where: { slug: SLUG_A } })).deleted_at).toBeNull();
            expect(await scopedWarehouseService.softDelete(SLUG_B, ACTOR, ALL)).toEqual({ deleted: true });
        } finally {
            await cleanupRbacFixtures(prefix);
        }
    });
});
