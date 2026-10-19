import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import { cleanupQcIncoming, createInput, seedQcContext, SYSTEM_ACTOR } from "../qc/incoming/incoming.fixture.js";

const ACTOR = "wh.test@test.local";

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
});
