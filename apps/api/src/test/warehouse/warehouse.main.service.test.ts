import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { WarehouseStockRole, WarehouseType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import { demoteQcWarehouse, ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { setMainWarehouse } from "../fixtures/main-warehouse.js";
import { holdWarehouseLock, waitForLockWaiters } from "../fixtures/race.js";

// Main Warehouse mark (docs/modules/warehouse/supply BR9-BR13, AC16-AC23, AB7; po-qc-items BR35, AC47).
// The preload resets the database once per bun process, so each test removes its own rows and clears the marks it set.
const ACTOR = "main.test@test.local";
const ALL: WarehouseScope = { all: true };
const PREFIX = "wh-main-";

const RM: WarehouseType[] = ["RAW_MATERIAL"];
const FG: WarehouseType[] = ["FINISH_GOODS"];
const BOTH: WarehouseType[] = ["RAW_MATERIAL", "FINISH_GOODS"];

type Seeded = { id: string; slug: string };

async function seed(key: string, type: WarehouseType[], role: WarehouseStockRole = "STANDARD"): Promise<Seeded> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `WH-MAIN-${key.toUpperCase()}`, type, stock_role: role },
        select: { id: true, slug: true },
    });
}

const setMain = (slug: string, kind: WarehouseType) => warehouseService.setMain(slug, { main_kind: kind }, ACTOR, ALL);
const update = (slug: string, data: Parameters<typeof warehouseService.update>[1]) => warehouseService.update(slug, data, ACTOR, ALL);
const holders = async (kind: WarehouseType): Promise<string[]> =>
    (await prisma.warehouse.findMany({ where: { main_kind: kind }, select: { slug: true } })).map((w) => w.slug).sort();

async function cleanup() {
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: PREFIX } }, data: { main_kind: null } });
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouseSupply.deleteMany({ where: { supplier_warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.updateMany({ where: { main_kind: { not: null } }, data: { main_kind: null } });
}
beforeEach(cleanup);
afterEach(cleanup);

const invalid = { statusCode: 422, code: "WAREHOUSE_MAIN_INVALID" };
const locked = { statusCode: 409, code: "WAREHOUSE_MAIN_LOCKED", message: "Pindahkan gudang utama dulu" };

describe("main mark move (BR9, BR10, AC16)", () => {
    test("AC16: set the mark on A, then move it to B: one holder, the old holder is cleared", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);

        const first = await setMain(a.slug, "RAW_MATERIAL");
        expect(first.data.main_kind).toBe("RAW_MATERIAL");
        expect(first.previous).toBeNull();
        expect(await holders("RAW_MATERIAL")).toEqual([a.slug]);

        const moved = await setMain(b.slug, "RAW_MATERIAL");
        expect(moved.data).toMatchObject({ slug: b.slug, main_kind: "RAW_MATERIAL" });
        expect(moved.previous).toEqual({ slug: a.slug, name: "WH-MAIN-A" });
        expect(await holders("RAW_MATERIAL")).toEqual([b.slug]);
        expect((await warehouseService.detail(a.slug, ALL)).main_kind).toBeNull();
        expect((await warehouseService.detail(b.slug, ALL)).main_kind).toBe("RAW_MATERIAL");
    });

    test("the two marks are independent: the RM holder and the FG holder are different rows", async () => {
        const a = await seed("a", RM);
        const f = await seed("f", FG);
        await setMain(a.slug, "RAW_MATERIAL");
        await setMain(f.slug, "FINISH_GOODS");
        expect(await holders("RAW_MATERIAL")).toEqual([a.slug]);
        expect(await holders("FINISH_GOODS")).toEqual([f.slug]);
    });

    test("a repeat move to the holder returns 200 data with no write", async () => {
        const a = await seed("a", RM);
        await setMain(a.slug, "RAW_MATERIAL");
        const before = await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id }, select: { updated_at: true, updated_by: true } });
        await Bun.sleep(15);

        const again = await warehouseService.setMain(a.slug, { main_kind: "RAW_MATERIAL" }, "other.actor@test.local", ALL);

        expect(again.data.main_kind).toBe("RAW_MATERIAL");
        expect(again.previous).toBeNull();
        expect(again.changed).toBe(false);
        const after = await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id }, select: { updated_at: true, updated_by: true } });
        expect(after).toEqual(before);
    });

    test("a move writes updated_by of the new and the old holder", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await setMain(a.slug, "RAW_MATERIAL");
        await warehouseService.setMain(b.slug, { main_kind: "RAW_MATERIAL" }, "mover@test.local", ALL);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).updated_by).toBe("mover@test.local");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).updated_by).toBe("mover@test.local");
    });

    test("an unknown slug, the system row, and a slug out of scope answer 404", async () => {
        const a = await seed("a", RM);
        await expect(setMain("wh-main-nope", "RAW_MATERIAL")).rejects.toMatchObject({ statusCode: 404 });
        await expect(warehouseService.setMain(a.slug, { main_kind: "RAW_MATERIAL" }, ACTOR, { all: false, slugs: ["other"] }))
            .rejects.toMatchObject({ statusCode: 404 });
        const transit = await prisma.warehouse.findFirst({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } });
        if (transit) await expect(setMain(transit.slug, "RAW_MATERIAL")).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("main mark checks of the target (BR9, AC17)", () => {
    test("AC17: an FG mark on an RM-only Warehouse answers 422 WAREHOUSE_MAIN_INVALID", async () => {
        const a = await seed("a", RM);
        await expect(setMain(a.slug, "FINISH_GOODS")).rejects.toMatchObject(invalid);
        expect(await holders("FINISH_GOODS")).toEqual([]);
    });

    test("AC17: an RM mark on the QC Warehouse answers 422", async () => {
        const q = await ensureQcWarehouse();
        await expect(setMain(q.slug, "RAW_MATERIAL")).rejects.toMatchObject(invalid);
        expect(await holders("RAW_MATERIAL")).toEqual([]);
    });

    test("AC17: a mark on a trashed Warehouse answers 422", async () => {
        const a = await seed("a", RM);
        await prisma.warehouse.update({ where: { id: a.id }, data: { deleted_at: new Date() } });
        await expect(setMain(a.slug, "RAW_MATERIAL")).rejects.toMatchObject(invalid);
    });

    test("AC17: a second mark on a holder answers 422, the first mark stays", async () => {
        const h = await seed("h", BOTH);
        await setMain(h.slug, "RAW_MATERIAL");
        await expect(setMain(h.slug, "FINISH_GOODS")).rejects.toMatchObject(invalid);
        expect(await holders("RAW_MATERIAL")).toEqual([h.slug]);
        expect(await holders("FINISH_GOODS")).toEqual([]);
    });

    test("a Warehouse with both types takes one mark; the old holder of that mark keeps nothing", async () => {
        const h = await seed("h", BOTH);
        const a = await seed("a", RM);
        await setMain(a.slug, "RAW_MATERIAL");
        await setMain(h.slug, "RAW_MATERIAL");
        expect(await holders("RAW_MATERIAL")).toEqual([h.slug]);
    });
});

describe("main mark and the supply relation (BR12, AC20, AC21)", () => {
    test("AC21: a target with 'Dipasok dari' answers 409 WAREHOUSE_HAS_SUPPLY naming the supplier, then passes after the relation goes", async () => {
        const c = await seed("c", RM);
        const b = await seed("b", RM);
        await update(c.slug, { supplies_to_warehouse_slugs: [b.slug] });

        await expect(setMain(b.slug, "RAW_MATERIAL")).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_HAS_SUPPLY", message: expect.stringContaining("WH-MAIN-C") });
        expect(await holders("RAW_MATERIAL")).toEqual([]);

        await update(c.slug, { supplies_to_warehouse_slugs: [] });
        expect((await setMain(b.slug, "RAW_MATERIAL")).data.main_kind).toBe("RAW_MATERIAL");
    });

    test("AC20: a relation save that names a holder as the receiver answers 400 WAREHOUSE_SUPPLY_INVALID naming the holder", async () => {
        const holder = await seed("h", RM);
        const other = await seed("o", RM);
        const plain = await seed("p", RM);
        await setMain(holder.slug, "RAW_MATERIAL");

        await expect(update(other.slug, { supplies_to_warehouse_slugs: [plain.slug, holder.slug] }))
            .rejects.toMatchObject({ statusCode: 400, code: "WAREHOUSE_SUPPLY_INVALID", message: expect.stringContaining("WH-MAIN-H") });
        expect(await prisma.warehouseSupply.count({ where: { supplier_warehouse: { slug: { startsWith: PREFIX } } } })).toBe(0);
    });

    test("AC20: the holder may supply other Warehouses", async () => {
        const holder = await seed("h", RM);
        const plain = await seed("p", RM);
        await setMain(holder.slug, "RAW_MATERIAL");

        const saved = await update(holder.slug, { supplies_to_warehouse_slugs: [plain.slug] });
        expect(saved.supplies_to?.map((w) => w.slug)).toEqual([plain.slug]);
    });
});

describe("guards of a holder (BR13, AC23)", () => {
    test("AC23: the trash of a holder answers 409 WAREHOUSE_MAIN_LOCKED, after the move the trash passes", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await setMain(a.slug, "RAW_MATERIAL");

        await expect(warehouseService.softDelete(a.slug, ACTOR, ALL)).rejects.toMatchObject(locked);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).deleted_at).toBeNull();

        await setMain(b.slug, "RAW_MATERIAL");
        await expect(warehouseService.softDelete(a.slug, ACTOR, ALL)).resolves.toEqual({ deleted: true });
    });

    test("AC23: a type list without the type of the mark answers 409, a list that keeps it passes", async () => {
        const h = await seed("h", BOTH);
        await setMain(h.slug, "RAW_MATERIAL");

        await expect(update(h.slug, { type: FG })).rejects.toMatchObject(locked);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: h.id } })).type).toEqual(BOTH);
        // The other type may go: the mark is RM.
        expect((await update(h.slug, { type: RM })).type).toEqual(RM);
    });

    test("AC23: a stock role change of a holder answers 409, the same role again passes", async () => {
        await demoteQcWarehouse();
        const h = await seed("h", RM);
        await setMain(h.slug, "RAW_MATERIAL");

        await expect(update(h.slug, { stock_role: "QC_INCOMING" })).rejects.toMatchObject(locked);
        expect((await update(h.slug, { stock_role: "STANDARD", name: "WH-MAIN-H2" })).name).toBe("WH-MAIN-H2");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: h.id } })).stock_role).toBe("STANDARD");
    });

    test("a rename of a holder passes", async () => {
        const h = await seed("h", RM);
        await setMain(h.slug, "RAW_MATERIAL");
        expect((await update(h.slug, { name: "WH-MAIN-RENAMED" })).main_kind).toBe("RAW_MATERIAL");
    });

    test("a restore gives a row without a mark; the trash of a Warehouse without a mark passes", async () => {
        const a = await seed("a", RM);
        await warehouseService.softDelete(a.slug, ACTOR, ALL);
        await warehouseService.restore(a.slug, ACTOR, ALL);
        expect((await warehouseService.detail(a.slug, ALL)).main_kind).toBeNull();
    });
});

describe("one QC Warehouse (po-qc-items BR35, AC47)", () => {
    test("a create with QC_INCOMING while one exists answers 409 WAREHOUSE_QC_INCOMING_EXISTS", async () => {
        await ensureQcWarehouse();
        await expect(warehouseService.create({ name: "WH-MAIN-Q2", type: RM, stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_QC_INCOMING_EXISTS", message: "Gudang QC sudah ada" });
        expect(await prisma.warehouse.count({ where: { name: "WH-MAIN-Q2" } })).toBe(0);
    });

    test("a trashed QC row still counts", async () => {
        const q = await ensureQcWarehouse();
        await prisma.warehouse.update({ where: { id: q.id }, data: { deleted_at: new Date() } });
        await expect(warehouseService.create({ name: "WH-MAIN-Q3", type: RM, stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_QC_INCOMING_EXISTS" });
    });

    test("a role change to QC_INCOMING while one exists answers 409, the QC row itself may save", async () => {
        const q = await ensureQcWarehouse();
        const a = await seed("a", RM);
        await expect(update(a.slug, { stock_role: "QC_INCOMING" })).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_QC_INCOMING_EXISTS" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).stock_role).toBe("STANDARD");
        expect((await update(q.slug, { stock_role: "QC_INCOMING", address: "Jl. QC" })).stock_role).toBe("QC_INCOMING");
    });

    test("with no QC row, the role change and the create pass once", async () => {
        await demoteQcWarehouse();
        const a = await seed("a", RM);
        expect((await update(a.slug, { stock_role: "QC_INCOMING" })).stock_role).toBe("QC_INCOMING");
        await expect(warehouseService.create({ name: "WH-MAIN-Q4", type: RM, stock_role: "QC_INCOMING" }, ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_QC_INCOMING_EXISTS" });
        await prisma.warehouse.update({ where: { id: a.id }, data: { stock_role: "STANDARD" } });
    });

    test("two parallel creates end with one QC row: the P2002 of the unique index maps to the same 409", async () => {
        await demoteQcWarehouse();
        const results = await Promise.allSettled([
            warehouseService.create({ name: "WH-MAIN-QP1", type: RM, stock_role: "QC_INCOMING" }, ACTOR),
            warehouseService.create({ name: "WH-MAIN-QP2", type: RM, stock_role: "QC_INCOMING" }, ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(failed?.reason).toMatchObject({ statusCode: 409, code: "WAREHOUSE_QC_INCOMING_EXISTS" });
        expect(await prisma.warehouse.count({ where: { stock_role: "QC_INCOMING" } })).toBe(1);
        await prisma.warehouse.deleteMany({ where: { name: { startsWith: "WH-MAIN-QP" } } });
    });
});

describe("held-lock races (L381, N7)", () => {
    test("AC18: two moves to B and C while A holds the mark end with one holder", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const c = await seed("c", RM);
        await setMain(a.slug, "RAW_MATERIAL");

        const held = await holdWarehouseLock(a.id);
        const toB = setMain(b.slug, "RAW_MATERIAL").then((r) => r, (e: unknown) => e);
        const toC = setMain(c.slug, "RAW_MATERIAL").then((r) => r, (e: unknown) => e);
        await waitForLockWaiters(2);
        await held.release();
        const [rb, rc] = await Promise.all([toB, toC]);

        expect(rb).not.toBeInstanceOf(Error);
        expect(rc).not.toBeInstanceOf(Error);
        const now = await holders("RAW_MATERIAL");
        expect(now).toHaveLength(1);
        expect([b.slug, c.slug]).toContain(now[0] as string);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).main_kind).toBeNull();
    });

    test("a move and a relation save that names the target serialize on the row lock: never a holder with 'Dipasok dari'", async () => {
        const x = await seed("x", RM);
        const b = await seed("b", RM);

        const held = await holdWarehouseLock(b.id);
        const move = setMain(b.slug, "RAW_MATERIAL").then(() => "ok", (e: { code?: string }) => e.code);
        const relation = update(x.slug, { supplies_to_warehouse_slugs: [b.slug] }).then(() => "ok", (e: { code?: string }) => e.code);
        await waitForLockWaiters(2);
        await held.release();
        const outcome = await Promise.all([move, relation]);

        const links = await prisma.warehouseSupply.count({ where: { warehouse_id: b.id } });
        const isHolder = (await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).main_kind === "RAW_MATERIAL";
        expect(isHolder && links > 0).toBe(false);
        // Exactly one of the two writes wins; the other answers its own refusal.
        expect(outcome.filter((o) => o === "ok")).toHaveLength(1);
        expect(outcome).toContainEqual(isHolder ? "WAREHOUSE_SUPPLY_INVALID" : "WAREHOUSE_HAS_SUPPLY");
    });

    test("the fixture setMainWarehouse leaves one holder", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await setMainWarehouse("RAW_MATERIAL", a.id);
        await setMainWarehouse("RAW_MATERIAL", b.id);
        expect(await holders("RAW_MATERIAL")).toEqual([b.slug]);
    });
});
