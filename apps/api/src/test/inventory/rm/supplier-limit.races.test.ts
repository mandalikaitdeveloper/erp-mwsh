import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import { bulkUpsertSupplierMaterials } from "../../../modules/application/inventory/rm/import/bulk/bulk.upsert.js";
import type { RMImportPreviewRow } from "../../../modules/application/inventory/rm/import/import.schema.js";
import { deleteItemLeftovers, deleteItems, itemActor } from "../fg/fg-item.fixture.js";

// rm-supplier-limit README AB5: the update counts the stored links under the RM row lock (D14).
// Held-lock races, as supplier-currency.races.test.ts: the lock queue is the start order.
const ACTOR = "rm-limit-race@test.local";
const RM = { id: "rm-race-lim-001", slug: "rm-race-lim-001", sku: "RM-RACE-LIM-1" };
const SUPPLIER_COUNT = 8;
const supplierCode = (index: number) => `LIMRACE-${index}`;
const supplierSlug = (index: number) => `rm-limit-race-supplier-${index}`;
let supplierIds: number[] = [];

async function cleanup() {
    await deleteItems({ id: RM.id });
    await deleteItemLeftovers(RM.sku);
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: "rm-limit-race-supplier-" } } });
}

beforeEach(async () => {
    await cleanup();
    await prisma.supplier.createMany({
        data: Array.from({ length: SUPPLIER_COUNT }, (_, index) => ({
            code: supplierCode(index), slug: supplierSlug(index), name: `RM Limit Race Supplier ${index}`, source: "LOCAL" as const, currency: "IDR" as const, updated_by: ACTOR,
        })),
    });
    const suppliers = await prisma.supplier.findMany({ where: { slug: { startsWith: "rm-limit-race-supplier-" } }, orderBy: { code: "asc" } });
    supplierIds = suppliers.map((supplier) => supplier.id);
    // Item master (T6): an item with the RM role, a fixed id for the held lock, and its registry row (IM1).
    await prisma.item.create({ data: { ...RM, name: "RM Race Limit", is_others: false, updated_by: ACTOR } });
    await prisma.rawMaterialDetail.create({ data: { item_id: RM.id } });
    await prisma.itemSkuRegistry.create({ data: { sku: RM.sku, item_id: RM.id } });
});
afterEach(cleanup);

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitForWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await lockWaiters() >= count) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

// Holds the RM row lock, starts each writer only after the one before it waits, then releases.
async function raceInOrder(writers: ReadonlyArray<() => Promise<unknown>>): Promise<PromiseSettledResult<unknown>[]> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM items WHERE id = ${RM.id} FOR UPDATE`);
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    const calls: Promise<unknown>[] = [];
    for (const [index, writer] of writers.entries()) {
        calls.push(writer().then((value) => value));
        await waitForWaiters(index + 1);
    }
    release();
    await holder;
    return Promise.allSettled(calls);
}

const storeLinks = (count: number) => prisma.supplierMaterial.createMany({
    data: supplierIds.slice(0, count).map((supplierId) => ({ supplier_id: supplierId, raw_material_id: RM.id, unit_price: 1000, currency: "IDR" as const })),
});
const formWrite = (count: number) => () => rmService.update(RM.slug, {
    suppliers: Array.from({ length: count }, (_, index) => ({ supplier_slug: supplierSlug(index), unit_price: 1000, currency: "IDR" as const })),
}, itemActor(ACTOR));
const importLink = (index: number) => () => prisma.$transaction((tx) => bulkUpsertSupplierMaterials(
    tx,
    [{ id: RM.id, sku: RM.sku, op: "update" }],
    [{ slug: RM.slug, sku: RM.sku, supplier: supplierCode(index), price: 1000, min_buy: null, lead_time: null } as unknown as RMImportPreviewRow], // reason: preview row fixture with only the fields the bulk write reads
    { [supplierCode(index)]: supplierIds[index]! },
));
const linkCount = () => prisma.supplierMaterial.count({ where: { raw_material_id: RM.id } });
const statuses = (results: PromiseSettledResult<unknown>[]) => results.map((result) => result.status);
const LIMIT_ERROR = (limit: number) => ({ statusCode: 422, message: `Maksimal ${limit} supplier untuk bahan baku ini` });

describe("AB5: two updates of one RM count the links under the RM row lock", () => {
    test("shrink first, keep-all second: the second sees 4 links and is refused", async () => {
        await storeLinks(7);

        const results = await raceInOrder([formWrite(4), formWrite(7)]);

        expect(statuses(results)).toEqual(["fulfilled", "rejected"]);
        expect((results[1] as PromiseRejectedResult).reason).toMatchObject(LIMIT_ERROR(5));
        expect(await linkCount()).toBe(4);
    });

    test("keep-all first, shrink second: both are saved", async () => {
        await storeLinks(7);

        const results = await raceInOrder([formWrite(7), formWrite(4)]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await linkCount()).toBe(4);
    });
});

describe("AB5: an update and an RM import of one RM are serialized by the RM row lock", () => {
    test("import first, update second: the update sees the 6th link of the import and saves 6", async () => {
        await storeLinks(5);

        const results = await raceInOrder([importLink(5), formWrite(6)]);

        expect(statuses(results)).toEqual(["fulfilled", "fulfilled"]);
        expect(await linkCount()).toBe(6);
    });

    test("update first, import second: the update sees 5 links and is refused; the import adds its link", async () => {
        await storeLinks(5);

        const results = await raceInOrder([formWrite(6), importLink(5)]);

        expect(statuses(results)).toEqual(["rejected", "fulfilled"]);
        expect((results[0] as PromiseRejectedResult).reason).toMatchObject(LIMIT_ERROR(5));
        expect(await linkCount()).toBe(6);
    });
});
