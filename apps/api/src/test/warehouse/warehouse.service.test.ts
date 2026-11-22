import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import * as scopedWarehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as handoverService from "../../modules/application/qc/handover/handover.service.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, seedQcContext, staffActor, SYSTEM_ACTOR } from "../qc/incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "../qc/qc-flow.fixture.js";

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
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
    await prisma.warehouse.deleteMany({ where: { name: { startsWith: "WH-TEST-" } } });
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
            { name: "WH-TEST-Outlet Guard", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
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
            { name: "WH-TEST-Outlet CleanRef", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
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
            { name: "WH-TEST-Outlet Bravo", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        const oA = await outletService.create(
            { name: "WH-TEST-Outlet Alpha", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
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
    async function cleanupRole() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    }
    afterEach(cleanupRole);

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

    test("the role is locked after stock history exists", async () => {
        const wh = await warehouseService.create({ name: "WH-TEST-Role Hist", type: ["RAW_MATERIAL"] }, ACTOR);
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { slug: wh.slug } });
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}1`, slug: "wh-role-rm-1", name: "WH Role RM" } });
        await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: row.id, period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 0 } });
        await expect(warehouseService.update(wh.slug, { stock_role: "QC_INCOMING" }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        const unchanged = await warehouseService.update(wh.slug, { name: "WH-TEST-Role Hist 2", stock_role: "STANDARD" }, ACTOR);
        expect(unchanged.stock_role).toBe("STANDARD");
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
    afterEach(cleanupQcIncoming);

    test("a QC warehouse with an Incoming keeps its role and cannot be archived while the Incoming is active", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        await expect(warehouseService.update(ctx.qcWarehouse.slug, { stock_role: "STANDARD" }, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_LOCKED", statusCode: 400 });
        await expect(warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_QC_DOCUMENT_ACTIVE", statusCode: 400 });
        // The RM destination of an active Incoming cannot be archived either.
        await expect(warehouseService.softDelete(ctx.destination.slug, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_QC_DOCUMENT_ACTIVE", statusCode: 400 });

        await incomingService.cancel(incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        expect(await warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
        // History stays: the role remains locked after the Incoming is cancelled.
        await expect(warehouseService.update(ctx.qcWarehouse.slug, { stock_role: "STANDARD" }, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
    });

    test("clean returns 409 with the slugs of trashed warehouses that QC documents reference (SEC-QC-06)", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        await incomingService.cancel(incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        await warehouseService.softDelete(ctx.qcWarehouse.slug, ACTOR);

        const error = await warehouseService.clean(ACTOR).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({ statusCode: 409 });
        expect((error as ConflictError).message).toContain(ctx.qcWarehouse.slug);
        // Nothing is deleted: the referenced warehouse stays in the trash.
        expect(await prisma.warehouse.count({ where: { slug: ctx.qcWarehouse.slug, deleted_at: { not: null } } })).toBe(1);
    });

    // Q12R CR-7: the lot balance, open LOAN, and APPROVED handover branches of the archive guard.
    const archiveRefused = (slug: string) =>
        expect(warehouseService.softDelete(slug, ACTOR)).rejects.toMatchObject({ code: "WAREHOUSE_QC_DOCUMENT_ACTIVE", statusCode: 400 });
    // Removes the other guard conditions, so only the document under test can block the archive. The whole
    // accepted quantity moves to the permanent issue column, so the lot balance check stays valid.
    const isolateDocument = async (lot: CountedLot) => {
        const { accepted_qty } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId }, select: { accepted_qty: true } });
        await prisma.qCLot.update({
            where: { id: lot.lotId },
            data: { good_qty: 0, hold_qty: 0, reject_qty: 0, loan_outstanding_qty: 0, allocated_good_qty: 0, handed_over_qty: 0, issued_permanent_qty: accepted_qty },
        });
        await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { status: "INSPECTION_COMPLETED" } });
    };

    test("a QC lot balance blocks the archive of its QC and destination warehouses after the Incoming is complete", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        expect(lot.incoming.status).toBe("INSPECTION_COMPLETED");
        await archiveRefused(lot.ctx.qcWarehouse.slug);
        await archiveRefused(lot.ctx.destination.slug);
        // A permanent issue of the whole GOOD balance leaves no QC stock.
        await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 10 }],
        }, SYSTEM_ACTOR);
        expect(await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
    });

    test("an open LOAN blocks the archive of its QC warehouse", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const { issue } = await issueService.create({
            type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 2, source_condition: "HOLD", qty: 4 }],
        }, SYSTEM_ACTOR);
        expect(issue.status).toBe("POSTED");
        await isolateDocument(lot);
        await archiveRefused(lot.ctx.qcWarehouse.slug);
        await prisma.qCIssue.update({ where: { id: (await prisma.qCIssue.findUniqueOrThrow({ where: { slug: issue.slug } })).id }, data: { status: "RETURNED" } });
        expect(await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
    });

    test("an APPROVED handover blocks the archive of its source and destination warehouses", async () => {
        const keys = [
            PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit,
            PERMISSIONS.qc.handoverApproveQc, PERMISSIONS.qc.handoverApproveRm, ...LOCAL_PURCHASE_KEYS,
        ];
        const maker = staffActor(keys, "44444444-0000-0000-0000-000000000001", "maker@test.local");
        const qcHead = staffActor(keys, "44444444-0000-0000-0000-000000000002", "qc-head@test.local");
        const rmHead = staffActor(keys, "44444444-0000-0000-0000-000000000003", "rm-head@test.local");
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const draft = (await handoverService.create({
            source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty: 10 }],
        }, maker)).handover;
        const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
        const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
        const approved = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
        expect(approved.status).toBe("APPROVED");
        await isolateDocument(lot);
        await archiveRefused(lot.ctx.qcWarehouse.slug);
        await archiveRefused(lot.ctx.destination.slug);
        await prisma.qCHandover.update({ where: { slug: approved.slug }, data: { status: "CANCELLED", cancel_reason: "Batal", cancelled_by: ACTOR, cancelled_at: new Date() } });
        expect(await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, ACTOR)).toEqual({ deleted: true });
        expect(await warehouseService.softDelete(lot.ctx.destination.slug, ACTOR)).toEqual({ deleted: true });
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
