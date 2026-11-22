import { describe, test, expect, afterEach } from "bun:test";
import type { WarehouseStockRole, WarehouseType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
import type { WarehouseScope } from "../../modules/application/warehouse/warehouse.shared.js";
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

const invalid = { statusCode: 400, code: "WAREHOUSE_SUPPLY_INVALID" };
const hasSupply = { statusCode: 409, code: "WAREHOUSE_HAS_SUPPLY" };

describe("warehouse supply: save of one side", () => {
    test("AC1: sets Dipasok dari of B to A, both details show the relation", async () => {
        const a = await seed("a", RM);
        await seed("b", RM);

        const saved = await update(`${PREFIX}b`, { supplied_from_warehouse_slugs: [a.slug] });

        expect(saved.supplied_from?.map((w) => w.slug)).toEqual([a.slug]);
        expect(saved.supplies_to).toEqual([]);
        const detailA = await warehouseService.detail(a.slug, ALL);
        expect(detailA.supplies_to).toEqual([{ slug: `${PREFIX}b`, name: "WH-SUP-B", type: ["RAW_MATERIAL"] }]);
        expect(detailA.supplied_from).toEqual([]);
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

    test("a request that sends both fields replaces both sides", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const c = await seed("c", RM);
        await link(a, b);
        await link(b, c);

        await update(b.slug, { supplied_from_warehouse_slugs: [c.slug], supplies_to_warehouse_slugs: [a.slug] });

        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}a`, `${PREFIX}c>${PREFIX}b`]);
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
            await expect(update(a.slug, { supplied_from_warehouse_slugs: slugs })).rejects.toMatchObject(invalid);
        }
        expect(await pairs()).toEqual([`${PREFIX}b>${PREFIX}a`]);
    });

    test("AB2: the system Warehouse and a QC_INCOMING Warehouse answer 400", async () => {
        const a = await seed("a", RM);
        const qc = await seed("qc", RM, "QC_INCOMING");

        await expect(update(a.slug, { supplied_from_warehouse_slugs: ["dalam-perjalanan"] })).rejects.toMatchObject(invalid);
        await expect(update(a.slug, { supplied_from_warehouse_slugs: [qc.slug] })).rejects.toMatchObject(invalid);
        await expect(update(a.slug, { supplies_to_warehouse_slugs: [qc.slug] })).rejects.toMatchObject(invalid);
        expect(await pairs()).toEqual([]);
    });

    test("AC4: Warehouses with no shared type answer 400 and name both", async () => {
        const f = await seed("f", FG);
        await seed("b", RM);

        const error = await update(`${PREFIX}b`, { supplied_from_warehouse_slugs: [f.slug] }).catch((e: Error) => e);

        expect(error).toMatchObject(invalid);
        expect((error as Error).message).toContain("WH-SUP-F");
        expect((error as Error).message).toContain("WH-SUP-B");
        expect(await pairs()).toEqual([]);
    });

    test("a trashed edited Warehouse with a relation field answers 400", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        await prisma.warehouse.update({ where: { id: b.id }, data: { deleted_at: new Date() } });

        await expect(update(b.slug, { supplied_from_warehouse_slugs: [a.slug] })).rejects.toMatchObject(invalid);
        expect(await pairs()).toEqual([]);
    });

    test("AC11: a role or type change in the same request is checked against the next state", async () => {
        const a = await seed("a", RM);
        await seed("b", RM);

        await expect(update(`${PREFIX}b`, { stock_role: "QC_INCOMING", supplied_from_warehouse_slugs: [a.slug] })).rejects.toMatchObject(invalid);
        await expect(update(`${PREFIX}b`, { type: FG, supplied_from_warehouse_slugs: [a.slug] })).rejects.toMatchObject(invalid);

        const b = await prisma.warehouse.findFirstOrThrow({ where: { slug: `${PREFIX}b` } });
        expect(b.stock_role).toBe("STANDARD");
        expect(b.type).toEqual(RM);
        expect(await pairs()).toEqual([]);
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

        await expect(warehouseService.clean(ACTOR)).rejects.toMatchObject(hasSupply);
        expect(await prisma.warehouse.count({ where: { id: a.id } })).toBe(1);
    });

    test("AC7: a role change of a Warehouse with a relation answers 409 and keeps STANDARD", async () => {
        const a = await seed("a", RM);
        const c = await seed("c", RM);
        await link(a, c);

        const error = await update(c.slug, { stock_role: "QC_INCOMING" }).catch((e: Error) => e);

        expect(error).toMatchObject(hasSupply);
        // SB1-F1: the message names the partner, never an internal id.
        expect((error as Error).message).toContain("WH-SUP-A");
        expect((error as Error).message).not.toContain(a.id);
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: c.id } })).stock_role).toBe("STANDARD");
    });

    test("AC12: BR6 counts the relations that remain after the request", async () => {
        const a = await seed("a", RM);
        const c = await seed("c", RM);
        await link(a, c);

        await expect(update(c.slug, { stock_role: "QC_INCOMING" })).rejects.toMatchObject(hasSupply);
        const saved = await update(c.slug, { stock_role: "QC_INCOMING", supplied_from_warehouse_slugs: [] });

        expect(saved.stock_role).toBe("QC_INCOMING");
        expect(saved.supplied_from).toEqual([]);
        expect(await pairs()).toEqual([]);
    });

    test("AC14: removing a type that leaves a partner with no shared type answers 409, with or without a relation field", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", BOTH);
        const f = await seed("f", FG);
        await link(a, b);

        const bare = await update(b.slug, { type: FG }).catch((e: Error) => e);
        expect(bare).toMatchObject(hasSupply);
        expect((bare as Error).message).toContain("WH-SUP-A");

        await expect(update(b.slug, { type: FG, supplies_to_warehouse_slugs: [f.slug] })).rejects.toMatchObject(hasSupply);

        const kept = await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } });
        expect(kept.type).toEqual(BOTH);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("AC14: removing a type succeeds when the other side of the request replaces the partner", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", BOTH);
        const f = await seed("f", FG);
        await link(a, b);

        const saved = await update(b.slug, { type: FG, supplied_from_warehouse_slugs: [f.slug] });

        expect(saved.type).toEqual(FG);
        expect(await pairs()).toEqual([`${PREFIX}f>${PREFIX}b`]);
    });
});

describe("warehouse supply: held-lock races", () => {
    test("AB5: two side edits of the same pair serialise without a unique error", async () => {
        const a = await seed("a", RM);
        const b = await seed("b", RM);
        const held = await holdWarehouseLock(a.id);

        const first = update(a.slug, { supplies_to_warehouse_slugs: [b.slug] }).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }));
        const second = update(b.slug, { supplied_from_warehouse_slugs: [a.slug] }).then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }));
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.ok)).toEqual([true, true]);
        expect(await pairs()).toEqual([`${PREFIX}a>${PREFIX}b`]);
    });

    test("AC15, AB6: two parallel narrowing updates never both commit", async () => {
        const a = await seed("a", BOTH);
        const b = await seed("b", BOTH);
        await link(a, b);
        const held = await holdWarehouseLock(a.id);

        const narrowA = update(a.slug, { type: RM }).then(() => "ok", (e: { code?: string; statusCode?: number }) => `${e.statusCode}:${e.code}`);
        const narrowB = update(b.slug, { type: FG }).then(() => "ok", (e: { code?: string; statusCode?: number }) => `${e.statusCode}:${e.code}`);
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all([narrowA, narrowB]);

        expect(results.filter((r) => r === "ok")).toHaveLength(1);
        expect(results.filter((r) => r === "409:WAREHOUSE_HAS_SUPPLY")).toHaveLength(1);
        const [typeA, typeB] = await Promise.all([
            prisma.warehouse.findUniqueOrThrow({ where: { id: a.id }, select: { type: true } }),
            prisma.warehouse.findUniqueOrThrow({ where: { id: b.id }, select: { type: true } }),
        ]);
        expect(typeA.type.some((t) => typeB.type.includes(t))).toBe(true);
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

    test("a retry that finds a stranded partner answers 409", async () => {
        const a = await seed("a", FG);
        const b = await seed("b", BOTH);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${b.id} FOR UPDATE`;
            await tx.warehouseSupply.create({ data: { warehouse_id: b.id, supplier_warehouse_id: a.id } });
        });

        const narrow = update(b.slug, { type: RM }).then(() => "ok", (e: { statusCode?: number; code?: string }) => `${e.statusCode}:${e.code}`);
        await waitForLockWaiters(1);
        await held.release();

        expect(await narrow).toBe("409:WAREHOUSE_HAS_SUPPLY");
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: b.id } })).type).toEqual(BOTH);
    });

    test("BR7: clearing Gudang yang Dipasok of A keeps the Outlet supply of A", async () => {
        const a = await seed("a", FG);
        await seed("b", FG);
        const outlet = await outletService.create({ name: "WH-SUP-OUT Alpha", supply_warehouse_slugs: [a.slug] }, ACTOR);
        await update(a.slug, { supplies_to_warehouse_slugs: [`${PREFIX}b`] });
        const before = (await warehouseService.detail(a.slug, ALL)).outlets;

        const cleared = await update(a.slug, { supplies_to_warehouse_slugs: [] });

        expect(cleared.supplies_to).toEqual([]);
        expect(cleared.outlets).toEqual(before);
        expect(cleared.outlets?.map((o) => o.slug)).toEqual([outlet.slug]);
        expect((await warehouseService.detail(a.slug, ALL)).outlets).toEqual(before);
    });
});

describe("warehouse supply: no partner-name query on a happy path (review SB2-F1)", () => {
    // A counter on the real client is not practical: the transaction client is another object than the singleton.
    // The helper takes the client, so the test passes a fake that counts and fails on any warehouse read.
    const countingTx = () => {
        const reads: unknown[] = [];
        const tx = { warehouse: { findMany: async (args: unknown) => { reads.push(args); return []; } } } as unknown as Parameters<typeof warehouseService.assertRemainingSupply>[0];
        return { tx, reads };
    };
    const next = (role: "STANDARD" | "QC_INCOMING", removedTypes: WarehouseType[]) => ({ role, type: RM, removedTypes });

    test("a STANDARD Warehouse that removes no type reads no partner name", async () => {
        const { tx, reads } = countingTx();

        await warehouseService.assertRemainingSupply(tx, { ids: ["partner-1"], newCount: 2 }, next("STANDARD", []), new Map());

        expect(reads).toHaveLength(0);
    });

    test("a role change away from STANDARD still reads the partner name for the 409 message", async () => {
        const { tx, reads } = countingTx();

        await expect(warehouseService.assertRemainingSupply(tx, { ids: ["partner-1"], newCount: 0 }, next("QC_INCOMING", []), new Map())).rejects.toMatchObject(hasSupply);

        expect(reads).toHaveLength(1);
    });
});
