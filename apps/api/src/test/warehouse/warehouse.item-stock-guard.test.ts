import { describe, test, expect, afterEach, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import { encryptAccess } from "../../lib/paseto.js";
import { newItem, newWarehouse, postStock, cleanupItemStock } from "./stock/stock.fixture.js";
import * as scopedWarehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { demoteQcWarehouse } from "../fixtures/qc-warehouse.js";
import { cleanupLegacyFgStock, createLegacyStockMovement, removeLegacyStockMovements, seedLegacyFgStock } from "../fixtures/legacy-rows.js";

// BR18 and BR48 (warehouse.item-stock-guard): the role lock of a Warehouse with item stock, and the Clean Trash
// that keeps a Warehouse with item stock history (flow.md → Clean Trash of Warehouses). Real Postgres, route and service.

const ACTOR = "wh.item-stock-guard@test.local";
const PREFIX = "grd-";
const ALL: WarehouseScope = { all: true };
// The old FG stock keeps its month model (item-stock-live BR14): this month feeds the old stock row of AC82 only.

const warehouseService = {
    update: (slug: string, data: Parameters<typeof scopedWarehouseService.update>[1], actor: string) =>
        scopedWarehouseService.update(slug, data, actor, ALL),
    softDelete: (slug: string, actor: string) => scopedWarehouseService.softDelete(slug, actor, ALL),
    restore: (slug: string, actor: string) => scopedWarehouseService.restore(slug, actor, ALL),
    clean: (actor: string) => scopedWarehouseService.clean(actor),
};

let superToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// Item stock rows of a Warehouse: the balances and the movement count, which a guard must leave unchanged.
async function stockRows(warehouseId: string) {
    const balances = await prisma.itemStockBalance.findMany({
        where: { warehouse_id: warehouseId },
        orderBy: { id: "asc" },
        select: { item_id: true, stock_condition: true, qty: true },
    });
    const movements = await prisma.itemStockMovement.count({ where: { warehouse_id: warehouseId } });
    return { balances, movements };
}

// A Warehouse with one item posted once (BR18, BR48 setup). An FG Warehouse takes an FG item.
async function protectedWarehouse(slug: string, types: ("RAW_MATERIAL" | "FINISH_GOODS")[] = ["RAW_MATERIAL"]) {
    const warehouseId = await newWarehouse({ slug, name: `GRD ${slug}`, types });
    const fg = types.includes("FINISH_GOODS");
    const itemId = await newItem(fg ? "FG" : "RM", `${slug}-item`, `GRD ${slug} item`);
    await postStock(warehouseId, [{ itemId, itemType: fg ? "FG" : "RM", delta: 5 }]);
    return { warehouseId, itemId };
}

beforeAll(async () => {
    // A system token: the route case below tests the answer; the permission gate has its own route tests.
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
});

afterEach(async () => {
    // A receipt or a disposal holds its Warehouse and its outlet (Restrict FK), so the rows go first (S7e).
    await prisma.itemStockOutletReturn.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.itemStockDisposal.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "GRD " } } });
    await cleanupItemStock(PREFIX);
    await cleanupLegacyFgStock(PREFIX);
});

describe("AC20 (BR18): the role of a Warehouse with item stock is locked", () => {
    test("a role change of a Warehouse with an item stock row answers 400 WAREHOUSE_STOCK_ROLE_LOCKED", async () => {
        await protectedWarehouse(`${PREFIX}role`);

        await expect(warehouseService.update(`${PREFIX}role`, { stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
    });

    test("a role change of a Warehouse with only a legacy stock movement answers 400 WAREHOUSE_STOCK_ROLE_LOCKED", async () => {
        // OLD-ROW: the frozen `stock_movements` history still locks the role until S12d decides.
        const warehouseId = await newWarehouse({ slug: `${PREFIX}role-legacy`, name: "GRD role legacy", types: ["RAW_MATERIAL"] });
        const entityId = randomUUID();
        await createLegacyStockMovement({ entityId, locationId: warehouseId, createdBy: ACTOR, idempotencyScope: `${PREFIX}scope`, idempotencyKey: randomUUID() });
        try {
            await expect(warehouseService.update(`${PREFIX}role-legacy`, { stock_role: "QC_INCOMING" }, ACTOR))
                .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
        } finally {
            await removeLegacyStockMovements(entityId);
        }
    });

    test("a role change of a Warehouse without item stock still succeeds (the refusal comes from item stock)", async () => {
        await newWarehouse({ slug: `${PREFIX}role-free`, name: "GRD role free", types: ["RAW_MATERIAL"] });
        // This Warehouse takes the role, so a QC Warehouse of an earlier file of the run gives it up (BR35).
        await demoteQcWarehouse();

        const updated = await warehouseService.update(`${PREFIX}role-free`, { stock_role: "QC_INCOMING" }, ACTOR);
        expect(updated.stock_role).toBe("QC_INCOMING");
    });
});

describe("AC78 (BR48): Clean Trash keeps a Warehouse with item stock history", () => {
    test("one protected and one free trashed Warehouse: deleted 1, skipped 1, the protected rows unchanged", async () => {
        await newWarehouse({ slug: `${PREFIX}lama-a`, name: "GRD lama a", types: ["RAW_MATERIAL"] });
        const b = await protectedWarehouse(`${PREFIX}lama-b`);
        // IN 5 (protectedWarehouse), then OUT 5: the balance is 0, but the history keeps two movements.
        await postStock(b.warehouseId, [{ itemId: b.itemId, itemType: "RM", delta: -5 }]);
        const before = await stockRows(b.warehouseId);
        expect(before.movements).toBe(2);
        expect(before.balances.map((row) => Number(row.qty))).toEqual([0]);
        await warehouseService.softDelete(`${PREFIX}lama-a`, ACTOR);
        await warehouseService.softDelete(`${PREFIX}lama-b`, ACTOR);

        const result = await warehouseService.clean(ACTOR);

        expect(result).toEqual({ deleted: 1, skipped: 1 });
        expect(await prisma.warehouse.count({ where: { slug: `${PREFIX}lama-a` } })).toBe(0);
        const kept = await prisma.warehouse.findUniqueOrThrow({ where: { id: b.warehouseId } });
        expect(kept.deleted_at).not.toBeNull();
        expect(await stockRows(b.warehouseId)).toEqual(before);
    });
});

describe("AC79 (BR48): a batch with only protected Warehouses answers 200", () => {
    test("only a protected trashed Warehouse: 200 with deleted 0 and skipped 1, and it can be restored", async () => {
        const b = await protectedWarehouse(`${PREFIX}only-b`);
        await warehouseService.softDelete(`${PREFIX}only-b`, ACTOR);

        const result = await warehouseService.clean(ACTOR);
        expect(result).toEqual({ deleted: 0, skipped: 1 });

        expect(await warehouseService.restore(`${PREFIX}only-b`, ACTOR)).toEqual({ restored: true });
        const row = await prisma.warehouse.findUniqueOrThrow({ where: { id: b.warehouseId } });
        expect(row.deleted_at).toBeNull();
    });

    test("nothing in Trash: the same 400 as before", async () => {
        await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject({ statusCode: 400, message: "Tidak ada gudang di trash" });
        await expect(warehouseService.clean(ACTOR)).rejects.toBeInstanceOf(BadRequestError);
    });
});

describe("AC80 (BR48): trash and restore of a Warehouse with item stock", () => {
    test("trash and restore succeed; while in Trash the stock tab and a posting refuse it", async () => {
        const w = await protectedWarehouse(`${PREFIX}cycle`);
        const before = await stockRows(w.warehouseId);

        expect(await warehouseService.softDelete(`${PREFIX}cycle`, ACTOR)).toEqual({ deleted: true });
        expect(await stockRows(w.warehouseId)).toEqual(before);

        const tab = await app.request(`/api/app/warehouse/${PREFIX}cycle/stock`, { headers: auth(superToken) });
        expect(tab.status).toBe(404);
        await expect(postStock(w.warehouseId, [{ itemId: w.itemId, itemType: "RM", delta: 1 }]))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await warehouseService.restore(`${PREFIX}cycle`, ACTOR)).toEqual({ restored: true });
        expect(await stockRows(w.warehouseId)).toEqual(before);
        const back = await app.request(`/api/app/warehouse/${PREFIX}cycle/stock`, { headers: auth(superToken) });
        expect(back.status).toBe(200);
    });
});

describe("AC81 (BR48): a delete that reaches the foreign key answers WAREHOUSE_HAS_ITEM_STOCK", () => {
    test("the item stock foreign key refuses a direct delete and the mapper answers 409 with the item stock message", async () => {
        const w = await protectedWarehouse(`${PREFIX}fk`);
        await warehouseService.softDelete(`${PREFIX}fk`, ACTOR);

        // The guard query of Clean Trash is skipped here: the same delete statement reaches the database.
        const failure = await prisma.$transaction(async (tx) => {
            await tx.warehouse.deleteMany({ where: { id: w.warehouseId } });
        }).then(() => undefined, (err: unknown) => err);

        expect(failure).toBeDefined();
        const mapped = scopedWarehouseService.mapCleanTrashError(failure);
        expect(mapped).toBeInstanceOf(ConflictError);
        expect(mapped).toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_ITEM_STOCK", message: "Gudang punya riwayat stok item" });
        expect(await prisma.warehouse.count({ where: { id: w.warehouseId } })).toBe(1);
        expect((await stockRows(w.warehouseId)).balances.length).toBeGreaterThan(0);
    });

    test("a foreign key of another table refuses the delete and the mapper answers 409 WAREHOUSE_REFERENCED", async () => {
        const warehouseId = await newWarehouse({ slug: `${PREFIX}ref`, name: "GRD ref", types: ["RAW_MATERIAL"] });
        await warehouseService.softDelete(`${PREFIX}ref`, ACTOR);
        // The outlet link is added after the trash: the service refuses to trash an active supplier of an outlet.
        const outlet = await prisma.outlet.create({ data: { slug: `${PREFIX}outlet-ref`, code: "GRD-OUT-REF", name: "GRD Outlet Ref" } });
        await prisma.outletWarehouse.create({ data: { outlet_id: outlet.id, warehouse_id: warehouseId, priority: 1 } });

        // The guard query is bypassed here: the outlet link is the foreign key that refuses the delete, not item stock.
        const failure = await prisma.$transaction(async (tx) => {
            await tx.warehouse.deleteMany({ where: { id: warehouseId } });
        }).then(() => undefined, (err: unknown) => err);

        expect(failure).toBeDefined();
        expect(scopedWarehouseService.mapCleanTrashError(failure)).toMatchObject({
            statusCode: 409,
            code: "WAREHOUSE_REFERENCED",
            message: "Gudang masih direferensikan dokumen lain",
        });
        expect(await prisma.warehouse.count({ where: { id: warehouseId } })).toBe(1);
    });

    test("an error that is not a foreign key error is not mapped: the mapper answers null", () => {
        expect(scopedWarehouseService.mapCleanTrashError(new Error("koneksi putus"))).toBeNull();
    });
});

describe("AC82 (BR48, BR30): the old stock has no guard and the outlet, QC, and transfer answers stay", () => {
    test("old FG stock rows only: the Warehouse is deleted as before", async () => {
        const warehouseId = await newWarehouse({ slug: `${PREFIX}old`, name: "GRD old", types: ["FINISH_GOODS"] });
        // Guards the old-row filter of the clean guard (item stock only): a frozen fg_stocks row must not stop the clean (BR14 helper).
        await seedLegacyFgStock(warehouseId, "GRD-FG-OLD", `${PREFIX}fg-old`);
        await warehouseService.softDelete(`${PREFIX}old`, ACTOR);

        expect(await warehouseService.clean(ACTOR)).toEqual({ deleted: 1, skipped: 0 });
        expect(await prisma.warehouse.count({ where: { id: warehouseId } })).toBe(0);
    });

    test("a trashed outlet-named Warehouse still answers 409 when a protected Warehouse shares the batch", async () => {
        const named = await newWarehouse({ slug: `${PREFIX}named`, name: "GRD named", types: ["FINISH_GOODS"] });
        const outlet = await outletService.create({ name: "GRD Outlet Named", primary_warehouse_slug: `${PREFIX}named` }, ACTOR, ALL);
        await outletService.softDelete(outlet.slug, ACTOR);
        await warehouseService.softDelete(`${PREFIX}named`, ACTOR);
        const protectedW = await protectedWarehouse(`${PREFIX}prot`);
        await warehouseService.softDelete(`${PREFIX}prot`, ACTOR);
        const before = await stockRows(protectedW.warehouseId);

        const error = await warehouseService.clean(ACTOR).catch((err: unknown) => err);

        expect(error).toBeInstanceOf(ConflictError);
        expect(error).toMatchObject({ statusCode: 409 });
        expect((error as Error).message).toContain(`${PREFIX}named`);
        expect(await prisma.warehouse.count({ where: { id: named } })).toBe(1);
        expect(await prisma.warehouse.count({ where: { id: protectedW.warehouseId } })).toBe(1);
        expect(await stockRows(protectedW.warehouseId)).toEqual(before);
    });

    test("a protected Warehouse that an outlet also names is skipped and the batch goes on", async () => {
        const named = await protectedWarehouse(`${PREFIX}pnamed`, ["FINISH_GOODS"]);
        const outlet = await outletService.create({ name: "GRD Outlet Protected", primary_warehouse_slug: `${PREFIX}pnamed` }, ACTOR, ALL);
        await outletService.softDelete(outlet.slug, ACTOR);
        await warehouseService.softDelete(`${PREFIX}pnamed`, ACTOR);
        await newWarehouse({ slug: `${PREFIX}free`, name: "GRD free", types: ["RAW_MATERIAL"] });
        await warehouseService.softDelete(`${PREFIX}free`, ACTOR);

        expect(await warehouseService.clean(ACTOR)).toEqual({ deleted: 1, skipped: 1 });
        expect(await prisma.warehouse.count({ where: { id: named.warehouseId } })).toBe(1);
        expect(await prisma.warehouse.count({ where: { slug: `${PREFIX}free` } })).toBe(0);
    });
});

describe("BR48 route: DELETE /api/app/warehouse/clean answers the deleted and skipped counts", () => {
    test("one protected and one free trashed Warehouse: 200 with data { deleted: 1, skipped: 1 }", async () => {
        await newWarehouse({ slug: `${PREFIX}route-free`, name: "GRD route free", types: ["RAW_MATERIAL"] });
        await warehouseService.softDelete(`${PREFIX}route-free`, ACTOR);
        await protectedWarehouse(`${PREFIX}route-prot`);
        await warehouseService.softDelete(`${PREFIX}route-prot`, ACTOR);

        const res = await app.request("/api/app/warehouse/clean", { method: "DELETE", headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { deleted: number; skipped: number } };
        expect(body.data).toEqual({ deleted: 1, skipped: 1 });
    });
});

// S7e (BR48, ADR 0027, plan N4): an outlet return receipt and a disposal are item stock history of their Warehouse.
describe("S7e (BR48, ADR 0027): Clean Trash keeps a Warehouse with an outlet return receipt or a disposal", () => {
    async function outletOf(slug: string) {
        return prisma.outlet.create({ data: { slug: `${slug}-out`, code: `${slug}-out`, name: "GRD Outlet S7e" } });
    }

    test("a trashed Warehouse with only an outlet return receipt is skipped and kept", async () => {
        const warehouseId = await newWarehouse({ slug: `${PREFIX}rcp`, name: "GRD rcp", types: ["FINISH_GOODS"] });
        const outlet = await outletOf(`${PREFIX}rcp`);
        await prisma.itemStockOutletReturn.create({
            data: {
                slug: `${PREFIX}rcp-1`,
                document_number: "GRD-RCP-1",
                warehouse_id: warehouseId,
                outlet_id: outlet.id,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji clean trash",
                posting_group_id: randomUUID(),
                idempotency_scope: "warehouse-clean-test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR,
            },
        });
        await warehouseService.softDelete(`${PREFIX}rcp`, ACTOR);

        expect(await warehouseService.clean(ACTOR)).toEqual({ deleted: 0, skipped: 1 });
        expect(await prisma.warehouse.count({ where: { slug: `${PREFIX}rcp` } })).toBe(1);
    });

    test("a trashed Warehouse with only a disposal is skipped and kept", async () => {
        const warehouseId = await newWarehouse({ slug: `${PREFIX}dsp`, name: "GRD dsp", types: ["FINISH_GOODS"] });
        await prisma.itemStockDisposal.create({
            data: {
                slug: `${PREFIX}dsp-1`,
                document_number: "GRD-DSP-1",
                warehouse_id: warehouseId,
                occurred_on: new Date("2026-12-01T00:00:00.000Z"),
                reason: "Uji clean trash",
                idempotency_scope: "warehouse-clean-test",
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR,
            },
        });
        await warehouseService.softDelete(`${PREFIX}dsp`, ACTOR);

        expect(await warehouseService.clean(ACTOR)).toEqual({ deleted: 0, skipped: 1 });
        expect(await prisma.warehouse.count({ where: { slug: `${PREFIX}dsp` } })).toBe(1);
    });
});
