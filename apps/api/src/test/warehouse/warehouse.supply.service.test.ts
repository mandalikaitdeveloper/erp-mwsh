import { describe, test, expect, afterEach } from "bun:test";
import type { WarehouseStockRole, WarehouseType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
import { demoteQcWarehouse, ensureQcWarehouse } from "../fixtures/qc-warehouse.js";
import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../fixtures/race.js";

// Supply relation of the Warehouse master (docs/modules/warehouse/supply): AC1-AC7, AC11-AC15, AB2, AB5, AB6.
const ACTOR = "supply.test@test.local";
const ALL: WarehouseScope = { all: true };
const PREFIX = "wh-sup-";

const RM: WarehouseType[] = ["RAW_MATERIAL"];
const FG: WarehouseType[] = ["FINISH_GOODS"];
const BOTH: WarehouseType[] = ["RAW_MATERIAL", "FINISH_GOODS"];

type Seeded = { id: string; slug: string };

async function seed(key: string, type: WarehouseType[], role: WarehouseStockRole = "STANDARD"): Promise<Seeded> {
    return prisma.warehouse.create({
        data: { slug: `${PREFIX}${key}`, name: `WH-SUP-${key.toUpperCase()}`, type, stock_role: role },
        select: { id: true, slug: true },
    });
}

async function link(supplier: Seeded, receiver: Seeded): Promise<void> {
    await prisma.warehouseSupply.create({ data: { warehouse_id: receiver.id, supplier_warehouse_id: supplier.id } });
}

const update = (slug: string, data: Parameters<typeof warehouseService.update>[1]) =>
    warehouseService.update(slug, data, ACTOR, ALL);

async function pairs(): Promise<string[]> {
    const rows = await prisma.warehouseSupply.findMany({
        where: { warehouse: { slug: { startsWith: PREFIX } } },
        select: { warehouse: { select: { slug: true } }, supplier_warehouse: { select: { slug: true } } },
    });
    return rows.map((r) => `${r.supplier_warehouse.slug}>${r.warehouse.slug}`).sort();
}

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { name: { startsWith: "WH-SUP-OUT" } } });
    await prisma.warehouseSupply.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouseSupply.deleteMany({ where: { supplier_warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
afterEach(cleanup);

// DS-W01: "Hapus" destroys a stored object; leaving the supply network is "Keluarkan" (supply ui.md, messages).
const REFUSAL_HEAD = "Gudang masih terhubung di jaringan pasokan: ";
const REFUSAL_TAIL = ". Keluarkan hubungan itu dulu.";

const invalid = { statusCode: 400, code: "WAREHOUSE_SUPPLY_INVALID" };
const hasSupply = { statusCode: 409, code: "WAREHOUSE_HAS_SUPPLY" };

describe("warehouse supply: save of one side", () => {
    test("AC1: sets Gudang yang Dipasok of A to B, both details show the relation", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);

        const saved = await update(a.slug, { supplies_to_warehouse_slugs: [b.slug] });

        expect(saved.supplies_to?.map((w) => w.slug)).toEqual([b.slug]);
        expect(saved.supplied_from).toEqual([]);
        const detailB = await warehouseService.detail(b.slug, ALL);
        expect(detailB.supplied_from).toEqual([{ slug: a.slug, name: "WH-SUP-A", type: ["RAW_MATERIAL"] }]);
        expect(detailB.supplies_to).toEqual([]);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("AC2: Gudang yang Dipasok of A replaces its side, an empty array removes it", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await seed("c", RM);
        await link(a, b);

        await update(a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`, `${PREFIX}c`] });
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`, `${PREFIX}a>${PREFIX}c`]);

        const cleared = await update(a.slug, { supplies_to_warehouse_slugs: [] });
        expect(cleared.supplies_to).toEqual([]);
        expect(await pairs()).toEqual([]);
    });

    test("a request without a relation field keeps every relation", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await link(a, b);

        const saved = await update(b.slug, { name: "WH-SUP-B2" });

        expect(saved.supplied_from?.map((w) => w.slug)).toEqual([a.slug]);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("a request that sends supplies_to replaces that side and keeps the other side", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const c = await seed("c", RM);
        await link(a, b);
        await link(b, c);

        await update(b.slug, { supplies_to_warehouse_slugs: [a.slug] });

        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`, `${PREFIX}b>${PREFIX}a`]);
    });
});

describe("warehouse supply: BR2 refusals", () => {
    test("AC3: a slug of the Warehouse itself, a missing slug, or a trashed Warehouse answers 400 and changes nothing", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await link(b, a);
        const trashed = await seed("trash", RM);
        await prisma.warehouse.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        for (const slugs of [[a.slug], ["wh-sup-missing"], [trashed.slug]]) {
            await expect(update(a.slug, { supplies_to_warehouse_slugs: slugs })).rejects.toMatchObject(invalid);
        }
        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}a`]);
    });

    test("AB2: the system Warehouse and a QC_INCOMING Warehouse answer 400", async () => {
        const a = await seed("a", RM);
        const qc = await ensureQcWarehouse();

        await expect(update(a.slug, { supplies_to_warehouse_slugs: ["dalam-perjalanan"] })).rejects.toMatchObject(invalid);
        await expect(update(a.slug, { supplies_to_warehouse_slugs: [qc.slug] })).rejects.toMatchObject(invalid);
        await expect(update(a.slug, { supplies_to_warehouse_slugs: [qc.slug] })).rejects.toMatchObject(invalid);
        expect(await pairs()).toEqual([]);
    });

    test("AC4 (decision l): an RM Warehouse may supply an FG-type Warehouse, and both details show the relation", async () => {
        const f = await seed("f", FG);
        const b = await seed("b", RM);

        const saved = await update(b.slug, { supplies_to_warehouse_slugs: [f.slug] });

        expect(saved.supplies_to?.map((w) => w.slug)).toEqual([f.slug]);
        expect((await warehouseService.detail(f.slug, ALL)).supplied_from?.map((w) => w.slug)).toEqual([b.slug]);
        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}f`]);
    });

    test("AC4 (decision l): an FG-type Warehouse may supply an RM Warehouse", async () => {
        const f = await seed("f", FG);
        const b = await seed("b", RM);

        await update(f.slug, { supplies_to_warehouse_slugs: [b.slug] });

        expect(await pairs()).toEqual([`${PREFIX}f>${PREFIX}b`]);
    });

    test("a trashed edited Warehouse with a relation field answers 400", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await prisma.warehouse.update({ where: { id: b.id }, data: { deleted_at: new Date() } });

        await expect(update(b.slug, { supplies_to_warehouse_slugs: [a.slug] })).rejects.toMatchObject(invalid);
        expect(await pairs()).toEqual([]);
    });

    test("AC11: a role change in the same request is checked against the next state", async () => {
        const a = await seed("a", RM);
        await seed("b", RM);

        await expect(update(`${PREFIX}b`, { stock_role: "QC_INCOMING", supplies_to_warehouse_slugs: [a.slug] })).rejects.toMatchObject(invalid);

        const b = await prisma.warehouse.findFirstOrThrow({ where: { slug: `${PREFIX}b` } });
        expect(b.stock_role).toBe("STANDARD");
        expect(b.type).toEqual(RM);
        expect(await pairs()).toEqual([]);
    });

    test("AC11 (decision l): a type change in the same request keeps the relation, whatever the partner type", async () => {
        const a = await seed("a", RM);
        await seed("b", RM);

        const saved = await update(`${PREFIX}b`, { type: FG, supplies_to_warehouse_slugs: [a.slug] });

        expect(saved.type).toEqual(FG);
        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}a`]);
    });
});

describe("warehouse supply: BR5, BR6, BR8 guards", () => {
    test("AC6: a soft delete of either side answers 409, and succeeds after the relation is removed", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await link(a, b);

        const toA = await warehouseService.softDelete(a.slug, ACTOR, ALL).catch((e: Error) => e);
        expect(toA).toMatchObject(hasSupply);
        expect((toA as Error).message).toContain("WH-SUP-B");
        expect((toA as Error).message).toBe(`${REFUSAL_HEAD}WH-SUP-B${REFUSAL_TAIL}`);
        await expect(warehouseService.softDelete(b.slug, ACTOR, ALL)).rejects.toMatchObject(hasSupply);

        await update(a.slug, { supplies_to_warehouse_slugs: [] });
        await expect(warehouseService.softDelete(a.slug, ACTOR, ALL)).resolves.toEqual({ deleted: true });
        await warehouseService.restore(a.slug, ACTOR, ALL);
        expect((await warehouseService.detail(a.slug, ALL)).supplies_to).toEqual([]);
    });

    test("the trash clean answers 409 while a relation names a trashed Warehouse", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await link(a, b);
        await prisma.warehouse.update({ where: { id: a.id }, data: { deleted_at: new Date() } });

        const error = await warehouseService.clean(ACTOR).catch((e: Error) => e);

        expect(error).toMatchObject(hasSupply);
        expect((error as Error).message).toBe(`${REFUSAL_HEAD}${a.slug}${REFUSAL_TAIL}`);
        expect(await prisma.warehouse.count({ where: { id: a.id } })).toBe(1);
    });

    test("AC7: a role change of a Warehouse with a relation answers 409 and keeps STANDARD", async () => {
        const a = await seed("a", RM);
        const c = await seed("c", RM);
        await link(a, c);
        // BR35 answers first while another QC Warehouse exists (409 WAREHOUSE_QC_INCOMING_EXISTS); this case tests BR6.
        await demoteQcWarehouse();

        const error = await update(c.slug, { stock_role: "QC_INCOMING" }).catch((e: Error) => e);

        expect(error).toMatchObject(hasSupply);
        // SB1-F1: the message names the partner, never an internal id.
        expect((error as Error).message).toContain("WH-SUP-A");
        expect((error as Error).message).not.toContain(a.id);
        expect((error as Error).message).toBe(`${REFUSAL_HEAD}WH-SUP-A${REFUSAL_TAIL}`);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: c.id } })).stock_role).toBe("STANDARD");
    });

    test("AC12: BR6 counts the relations that remain after the request", async () => {
        const a = await seed("a", RM);
        const c = await seed("c", RM);
        await link(c, a);
        // C takes the role, so the one QC Warehouse of an earlier test gives it up (BR35).
        await demoteQcWarehouse();

        await expect(update(c.slug, { stock_role: "QC_INCOMING" })).rejects.toMatchObject(hasSupply);
        const saved = await update(c.slug, { stock_role: "QC_INCOMING", supplies_to_warehouse_slugs: [] });

        expect(saved.stock_role).toBe("QC_INCOMING");
        expect(saved.supplies_to).toEqual([]);
        expect(await pairs()).toEqual([]);
    });

    test("AC14 (decision l): removing a type succeeds with a partner, with or without a relation field, and keeps the relation", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", BOTH);
        const f = await seed("f", FG);
        await link(a, b);

        const bare = await update(b.slug, { type: FG });
        expect(bare.type).toEqual(FG);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);

        const withField = await update(b.slug, { type: RM, supplies_to_warehouse_slugs: [f.slug] });
        expect(withField.type).toEqual(RM);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`, `${PREFIX}b>${PREFIX}f`]);
    });

    test("AC14: removing a type succeeds when the other side of the request replaces the partner", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", BOTH);
        const f = await seed("f", FG);
        await link(b, a);

        const saved = await update(b.slug, { type: FG, supplies_to_warehouse_slugs: [f.slug] });

        expect(saved.type).toEqual(FG);
        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}f`]);
    });
});

describe("warehouse supply: held-lock races", () => {
    test("AB5: two saves of the same pair serialise without a unique error", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const held = await holdWarehouseLock(a.id);

        const first = update(a.slug, { supplies_to_warehouse_slugs: [b.slug] }).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }));
        const second = update(a.slug, { supplies_to_warehouse_slugs: [b.slug] }).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }));
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.ok)).toEqual([true, true]);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("AC15, AB6 (decision l): two parallel narrowing updates both commit and keep one consistent result", async () => {
        const a = await seed("a", BOTH);
        const b = await seed("b", BOTH);
        await link(a, b);
        const held = await holdWarehouseLock(a.id);

        const narrowA = update(a.slug, { type: RM }).then(() => "ok", (e: { code?: string; statusCode?: number }) => `${e.statusCode}:${e.code}`);
        const narrowB = update(b.slug, { type: FG }).then(() => "ok", (e: { code?: string; statusCode?: number }) => `${e.statusCode}:${e.code}`);
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([narrowA, narrowB]);

        expect(results).toEqual(["ok", "ok"]);
        const [typeA, typeB] = await Promise.all([
            prisma.warehouse.findUniqueOrThrow({ where: { id: a.id }, select: { type: true } }),
            prisma.warehouse.findUniqueOrThrow({ where: { id: b.id }, select: { type: true } }),
        ]);
        expect(typeA.type).toEqual(RM);
        expect(typeB.type).toEqual(FG);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });
});

describe("warehouse supply: bounded relation read (security F3, D10; review SB1-F3)", () => {
    async function nameOf1001(): Promise<Seeded> {
        const a = await seed("a", RM);
        await seed("b", RM);
        const many = await prisma.warehouse.createManyAndReturn({
            data: Array.from({ length: 1001 }, (_, i) => ({ slug: `${PREFIX}x${i}`, name: `WH-SUP-X${i}`, type: RM })),
            select: { id: true },
        });
        await prisma.warehouseSupply.createMany({ data: many.map((m) => ({ warehouse_id: m.id, supplier_warehouse_id: a.id })) });
        return a;
    }

    test("a type update of a Warehouse that more than 1000 relations name answers 409 and changes nothing", async () => {
        const a = await nameOf1001();

        await expect(update(a.slug, { type: BOTH })).rejects.toMatchObject({ statusCode: 409 });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: a.id } })).type).toEqual(RM);
    });

    test("a plain name update reads no relation and succeeds above 1000 relations", async () => {
        const a = await nameOf1001();

        const saved = await update(a.slug, { name: "WH-SUP-A2" });

        expect(saved.name).toBe("WH-SUP-A2");
    });
});

describe("warehouse supply: stale lock set and independence (review SB1-F4)", () => {
    test("a relation that appears while the save waits for the lock makes it roll back and retry with the partners locked", async () => {
        // B (RM and FG) has no relation when the save starts; A (RM) is added before the save gets its lock.
        // Narrowing B to RM keeps the shared type RM, so the retry succeeds. Without the retry, A is never locked or read.
        const a = await seed("a", RM);
        const b = await seed("b", BOTH);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${b.id} FOR UPDATE`;
            await tx.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });
        });

        const narrow = update(b.slug, { type: RM }).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
        await waitForLockWaiters(1);
        await held.release();
        const outcome = await narrow;

        expect(outcome.ok).toBe(true);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).type).toEqual(RM);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("a retry that finds a partner of another type still succeeds (decision l)", async () => {
        const a = await seed("a", FG);
        const b = await seed("b", BOTH);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${b.id} FOR UPDATE`;
            await tx.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });
        });

        const narrow = update(b.slug, { type: RM }).then(() => "ok", (e: { statusCode?: number; code?: string }) => `${e.statusCode}:${e.code}`);
        await waitForLockWaiters(1);
        await held.release();

        expect(await narrow).toBe("ok");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).type).toEqual(RM);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("BR7: clearing Gudang yang Dipasok of A keeps the Outlet supply of A", async () => {
        const a = await seed("a", FG);
        await seed("b", FG);
        const outlet = await outletService.create({ name: "WH-SUP-OUT Alpha", primary_warehouse_slug: a.slug }, ACTOR, { all: true });
        await update(a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`] });
        const before = (await warehouseService.detail(a.slug, ALL)).outlets;

        const cleared = await update(a.slug, { supplies_to_warehouse_slugs: [] });

        expect(cleared.supplies_to).toEqual([]);
        expect(cleared.outlets).toEqual(before);
        expect(cleared.outlets?.map((o) => o.slug)).toEqual([outlet.slug]);
        expect((await warehouseService.detail(a.slug, ALL)).outlets).toEqual(before);
    });
});

describe("warehouse supply: single-side save keeps the other side (review SB3-F1)", () => {
    test("a STANDARD Warehouse that saves one side while the other side holds a partner succeeds and leaves that side intact", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const c = await seed("c", RM);
        await link(a, b); // b is supplied from a
        await link(b, c); // b supplies c

        const saved = await update(b.slug, { supplies_to_warehouse_slugs: [] });

        expect(saved.supplies_to).toEqual([]);
        expect(saved.supplied_from?.map((w) => w.slug)).toEqual([a.slug]);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });
});
