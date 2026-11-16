import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    ARCHIVE_AFTER_DAYS,
    PURGE_AFTER_DAYS,
    RETENTION_RESTRICT_REFERENCES,
    archiveTrashedItems,
    purgeItemArchive,
} from "../../../modules/application/inventory/item-retention/item-retention.service.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg/fg-item.fixture.js";

const PREFIX = "IRET-";
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-11-16T00:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const LOCATION = "IRET-LOC";

async function cleanup() {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.itemArchive.deleteMany({ where: { sku: { startsWith: PREFIX } } });
}

beforeAll(cleanup);
beforeEach(cleanup);
afterAll(cleanup);

const trashedItem = (suffix: string, days: number, roles: Array<"FG" | "RM"> = ["FG"]) =>
    seedItem({ sku: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), roles, deleted_at: daysAgo(days) });

describe("item retention archive", () => {
    test("archives a trashed item older than 90 days with its role rows and legacy refs", async () => {
        const item = await trashedItem("ARCH", ARCHIVE_AFTER_DAYS + 1, ["FG", "RM"]);
        await prisma.itemLegacyRef.createMany({
            data: [
                { source_id: `${PREFIX}fg-legacy-id`, source: "FG", source_slug: `${PREFIX}old-fg`, source_code: `${PREFIX}ARCH`, item_id: item.id },
                { source_id: `${PREFIX}rm-legacy-id`, source: "RM", source_slug: `${PREFIX}old-rm`, source_code: `${PREFIX}RMBC`, item_id: item.id },
            ],
        });

        const result = await archiveTrashedItems(NOW);

        expect(result.archived).toBe(1);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(0);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: item.id } })).toBe(0);
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: item.id } })).toBe(0);
        expect(await prisma.itemLegacyRef.count({ where: { item_id: item.id } })).toBe(0);
        const archive = await prisma.itemArchive.findUniqueOrThrow({ where: { id: item.id } });
        expect(archive).toMatchObject({ sku: item.sku, slug: item.slug, name: item.name, status: "ACTIVE", is_others: false });
        expect(archive.deleted_at.toISOString()).toBe(item.deleted_at?.toISOString() ?? "no deleted_at");
        const snapshot = archive.snapshot as { fg_detail: { item_id: string } | null; rm_detail: { item_id: string } | null; legacy_refs: Array<{ source: string; source_slug: string }> };
        expect(snapshot.fg_detail?.item_id).toBe(item.id);
        expect(snapshot.rm_detail?.item_id).toBe(item.id);
        expect(snapshot.legacy_refs.map((ref) => ref.source_slug).sort()).toEqual([`${PREFIX}old-fg`, `${PREFIX}old-rm`]);
    });

    test("keeps the SKU in the registry after the archive (IM1)", async () => {
        const item = await trashedItem("REG", ARCHIVE_AFTER_DAYS + 5, ["RM"]);

        await archiveTrashedItems(NOW);

        expect(await prisma.itemSkuRegistry.findUnique({ where: { sku: item.sku } })).toMatchObject({ item_id: item.id });
    });

    test("writes a catalog tombstone for an item that had the FG role, later of Trash and role removal (IM22)", async () => {
        const item = await trashedItem("TOMB", ARCHIVE_AFTER_DAYS + 30, ["FG", "RM"]);
        const removedAt = daysAgo(ARCHIVE_AFTER_DAYS + 10);
        await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: removedAt } });

        await archiveTrashedItems(NOW);

        const tombstone = await prisma.itemCatalogTombstone.findUniqueOrThrow({ where: { fg_id: item.id } });
        expect(tombstone).toMatchObject({ sku: item.sku, slug: item.slug, name: item.name });
        expect(tombstone.deleted_at.toISOString()).toBe(removedAt.toISOString());
        expect(tombstone.snapshot).toMatchObject({ slug: item.slug, code: item.sku, name: item.name, is_others: false });
    });

    test("writes no tombstone for an RM-only item", async () => {
        const item = await trashedItem("RMONLY", ARCHIVE_AFTER_DAYS + 1, ["RM"]);

        const result = await archiveTrashedItems(NOW);

        expect(result.archived).toBe(1);
        expect(await prisma.itemCatalogTombstone.count({ where: { fg_id: item.id } })).toBe(0);
    });

    test("keeps a trashed item younger than 90 days and an active item", async () => {
        const young = await trashedItem("YOUNG", ARCHIVE_AFTER_DAYS - 1);
        const active = await seedItem({ sku: `${PREFIX}ACTIVE`, slug: `${PREFIX}active`.toLowerCase() });

        const result = await archiveTrashedItems(NOW);

        expect(result.archived).toBe(0);
        expect(await prisma.item.count({ where: { id: { in: [young.id, active.id] } } })).toBe(2);
        expect(await prisma.itemArchive.count({ where: { sku: { startsWith: PREFIX } } })).toBe(0);
    });

    test("keeps an item that a stock balance references", async () => {
        const item = await trashedItem("STOCKREF", ARCHIVE_AFTER_DAYS + 1);
        await prisma.itemStock.create({
            data: { item_id: item.id, location_id: LOCATION, stock_condition: "GOOD", period_month: new Date("2026-10-01"), qty: 5 },
        });

        const result = await archiveTrashedItems(NOW);

        expect(result.archived).toBe(0);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(1);
        expect(await prisma.itemArchive.count({ where: { id: item.id } })).toBe(0);
        expect(await prisma.itemCatalogTombstone.count({ where: { fg_id: item.id } })).toBe(0);
    });

    test("keeps an FG item that a recipe references and archives the next unreferenced item", async () => {
        const referenced = await trashedItem("RECIPE", ARCHIVE_AFTER_DAYS + 2);
        await prisma.fGRecipe.create({ data: { fg_id: referenced.id } });
        const free = await trashedItem("FREE", ARCHIVE_AFTER_DAYS + 1);

        const result = await archiveTrashedItems(NOW);

        expect(result.archived).toBe(1);
        expect(await prisma.item.count({ where: { id: referenced.id } })).toBe(1);
        expect(await prisma.item.count({ where: { id: free.id } })).toBe(0);
        await prisma.fGRecipe.deleteMany({ where: { fg_id: referenced.id } });
    });

    test("a second run finds nothing to move (idempotent)", async () => {
        await trashedItem("TWICE", ARCHIVE_AFTER_DAYS + 1);

        const first = await archiveTrashedItems(NOW);
        const second = await archiveTrashedItems(NOW);

        expect(first.archived).toBe(1);
        expect(second).toEqual({ picked: 0, archived: 0, skipped: 0 });
    });

    test("moves at most one batch per call, oldest Trash first", async () => {
        const oldest = await trashedItem("B1", ARCHIVE_AFTER_DAYS + 30, ["RM"]);
        const middle = await trashedItem("B2", ARCHIVE_AFTER_DAYS + 20, ["RM"]);
        const newest = await trashedItem("B3", ARCHIVE_AFTER_DAYS + 10, ["RM"]);

        const result = await archiveTrashedItems(NOW, 2);

        expect(result).toEqual({ picked: 2, archived: 2, skipped: 0 });
        expect(await prisma.item.count({ where: { id: { in: [oldest.id, middle.id] } } })).toBe(0);
        expect(await prisma.item.count({ where: { id: newest.id } })).toBe(1);
    });

    test("an item restored while the run waits for its lock stays (held-lock race)", async () => {
        const item = await trashedItem("RACE", ARCHIVE_AFTER_DAYS + 1);

        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const restoring = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
            locked();
            await held;
            await tx.item.update({ where: { id: item.id }, data: { deleted_at: null } });
        });
        await lockTaken;
        const run = archiveTrashedItems(NOW);
        await new Promise((resolve) => setTimeout(resolve, 300));
        release();
        await restoring;
        const result = await run;

        expect(result.archived).toBe(0);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ deleted_at: null });
        expect(await prisma.itemArchive.count({ where: { id: item.id } })).toBe(0);
    });

    test("restrict references in the job match every restrict foreign key of items and role tables", async () => {
        const rows = await prisma.$queryRaw<Array<{ child: string; cols: string }>>`
            SELECT c.conrelid::regclass::text AS child,
                   (SELECT string_agg(a.attname, ',') FROM unnest(c.conkey) k
                      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k) AS cols
            FROM pg_constraint c
            WHERE c.contype = 'f'
              AND c.confrelid IN ('items'::regclass, 'finish_good_details'::regclass, 'raw_material_details'::regclass)
              AND c.confdeltype IN ('r', 'a')
              AND c.conrelid NOT IN ('finish_good_details'::regclass, 'raw_material_details'::regclass)
        `;
        const database = rows.map((row) => `${row.child}.${row.cols}`).sort();

        const job = RETENTION_RESTRICT_REFERENCES.map((ref) => `${ref.table}.${ref.column}`).sort();

        expect(job).toEqual(database);
    });
});

describe("item retention purge", () => {
    const archiveRow = (suffix: string, archivedDaysAgo: number) =>
        prisma.itemArchive.create({
            data: {
                id: `${PREFIX}arch-${suffix}`,
                sku: `${PREFIX}${suffix}`,
                slug: `${PREFIX}${suffix}`.toLowerCase(),
                name: suffix,
                status: "ACTIVE",
                is_others: false,
                created_at: daysAgo(900),
                updated_at: daysAgo(500),
                deleted_at: daysAgo(archivedDaysAgo + 90),
                snapshot: { fg_detail: null, rm_detail: null, legacy_refs: [] },
                archived_at: daysAgo(archivedDaysAgo),
            },
        });

    test("deletes archive rows older than 365 days and keeps younger rows", async () => {
        await archiveRow("OLD", PURGE_AFTER_DAYS + 1);
        await archiveRow("EDGE", PURGE_AFTER_DAYS - 1);

        const purged = await purgeItemArchive(NOW);

        expect(purged).toBe(1);
        expect(await prisma.itemArchive.findMany({ where: { sku: { startsWith: PREFIX } }, select: { sku: true } })).toEqual([{ sku: `${PREFIX}EDGE` }]);
    });

    test("keeps the SKU registry and the tombstone of a purged archive row", async () => {
        const item = await trashedItem("LIFE", ARCHIVE_AFTER_DAYS + 1);
        await archiveTrashedItems(NOW);
        const later = new Date(NOW.getTime() + (PURGE_AFTER_DAYS + 1) * DAY_MS);

        const purged = await purgeItemArchive(later);

        expect(purged).toBe(1);
        expect(await prisma.itemArchive.count({ where: { id: item.id } })).toBe(0);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: item.sku } })).toBe(1);
        expect(await prisma.itemCatalogTombstone.count({ where: { fg_id: item.id } })).toBe(1);
    });

    test("moves at most one batch per call and a second call finds the rest", async () => {
        await archiveRow("P1", PURGE_AFTER_DAYS + 3);
        await archiveRow("P2", PURGE_AFTER_DAYS + 2);
        await archiveRow("P3", PURGE_AFTER_DAYS + 1);

        const first = await purgeItemArchive(NOW, 2);
        const second = await purgeItemArchive(NOW, 2);

        expect([first, second]).toEqual([2, 1]);
    });
});
