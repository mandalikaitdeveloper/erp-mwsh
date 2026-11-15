import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import type { ItemStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { cleanupIssuanceFixtures, createFgItem } from "../issuance-item.fixture.js";
import * as issuanceService from "../../../../modules/application/inventory/issuance/fg/issuance.service.js";

const ACTOR = "issuance.service@test.local";
const FG_PREFIX = "ISS-SVC-";
const CHANNEL_PREFIX = "ISS_SVC_";

// Offset 0 is the latest closed period (the month before the current Jakarta month).
const period = (offset: number) => {
    const latest = latestClosedPeriod();
    const index = latest.year * 12 + latest.month - 1 + offset;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

const cleanup = () => cleanupIssuanceFixtures(FG_PREFIX, CHANNEL_PREFIX);

async function createFg(suffix: string, status: ItemStatus = "ACTIVE") {
    return createFgItem(`${FG_PREFIX}${suffix}`, { name: `Issuance Service ${suffix}`, status });
}

async function createChannel(suffix: string, isActive = true) {
    return prisma.issuanceChannel.create({
        data: {
            code: `${CHANNEL_PREFIX}${suffix}`,
            name: `Issuance Service ${suffix}`,
            is_active: isActive,
            created_by: ACTOR,
            updated_by: ACTOR,
        },
    });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("issuanceService.bulkUpsert", () => {
    test("creates and updates requested issuance rows", async () => {
        const fg = await createFg("SAVE");
        const firstChannel = await createChannel("SAVE_A");
        const secondChannel = await createChannel("SAVE_B");
        const current = period(0);

        const created = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [
                { channel_code: firstChannel.code, qty: 10 },
                { channel_code: secondChannel.code, qty: 20 },
            ],
        }, ACTOR);
        await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [{ channel_code: firstChannel.code, qty: 15 }],
        }, ACTOR);

        const rows = await prisma.itemIssuance.findMany({
            where: { item_id: fg.id, ...current },
            orderBy: { channel_id: "asc" },
        });
        expect(created.updated).toBe(2);
        expect(rows).toHaveLength(2);
        expect(Number(rows.find((row) => row.channel_id === firstChannel.id)?.qty)).toBe(15);
        expect(Number(rows.find((row) => row.channel_id === secondChannel.id)?.qty)).toBe(20);
    });

    test("inserts and updates multiple channels in one bulk statement", async () => {
        const fg = await createFg("MIXED_BULK");
        const existingChannel = await createChannel("MIXED_BULK_EXISTING");
        const firstNewChannel = await createChannel("MIXED_BULK_NEW_A");
        const secondNewChannel = await createChannel("MIXED_BULK_NEW_B");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id,
                channel_id: existingChannel.id,
                ...current,
                qty: 1,
                created_by: "original@test.local",
                updated_by: "original@test.local",
            },
        });

        const result = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [
                { channel_code: existingChannel.code, qty: 11 },
                { channel_code: firstNewChannel.code, qty: 22 },
                { channel_code: secondNewChannel.code, qty: 33 },
            ],
        }, ACTOR);

        const rows = await prisma.itemIssuance.findMany({
            where: { item_id: fg.id, ...current },
            orderBy: { qty: "asc" },
        });
        expect(result.updated).toBe(3);
        expect(rows.map((row) => ({ qty: Number(row.qty), updated_by: row.updated_by }))).toEqual([
            { qty: 11, updated_by: ACTOR },
            { qty: 22, updated_by: ACTOR },
            { qty: 33, updated_by: ACTOR },
        ]);
        expect(rows.find((row) => row.channel_id === existingChannel.id)?.created_by)
            .toBe("original@test.local");
    });

    test("rejects duplicate channel codes in one request", async () => {
        const fg = await createFg("DUP");
        const channel = await createChannel("DUP");
        const current = period(0);

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [
                { channel_code: channel.code, qty: 10 },
                { channel_code: channel.code, qty: 20 },
            ],
        }, ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "DUPLICATE_CHANNEL_IN_BULK",
        });
    });

    test("rejects soft-deleted FG as not found", async () => {
        const fg = await createFg("DELETED");
        const channel = await createChannel("DELETED");
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...period(0),
            channels: [{ channel_code: channel.code, qty: 10 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });

    test("takes an issuance for a DISCONTINUE item: the PENDING block is removed (D12)", async () => {
        const fg = await createFg("DISCONTINUE", "DISCONTINUE");
        const channel = await createChannel("DISCONTINUE");

        const result = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...period(0),
            channels: [{ channel_code: channel.code, qty: 10 }],
        }, ACTOR);

        expect(result.updated).toBe(1);
    });

    test("distinguishes inactive channel from missing channel", async () => {
        const fg = await createFg("INACTIVE");
        const channel = await createChannel("INACTIVE", false);

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...period(0),
            channels: [{ channel_code: channel.code, qty: 10 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_INACTIVE" });
    });

    test("rejects a missing channel", async () => {
        const fg = await createFg("MISSING_CHANNEL");

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...period(0),
            channels: [{ channel_code: `${CHANNEL_PREFIX}MISSING`, qty: 10 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_NOT_FOUND" });
    });

    test("rejects the current month and later as not closed", async () => {
        const fg = await createFg("FUTURE");
        const channel = await createChannel("FUTURE");

        for (const offset of [1, 2]) {
            await expect(issuanceService.bulkUpsert({
                fg_slug: fg.slug,
                ...period(offset),
                channels: [{ channel_code: channel.code, qty: 10 }],
            }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
        }
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(0);
    });

    test("accepts the latest closed period", async () => {
        const fg = await createFg("LATEST");
        const channel = await createChannel("LATEST");

        const result = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...period(0),
            channels: [{ channel_code: channel.code, qty: 10 }],
        }, ACTOR);

        expect(result.updated).toBe(1);
    });

    test("rejects only requested locked channel", async () => {
        const fg = await createFg("LOCKED");
        const lockedChannel = await createChannel("LOCKED_A");
        const editableChannel = await createChannel("LOCKED_B");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id,
                channel_id: lockedChannel.id,
                ...current,
                qty: 10,
                locked_at: new Date(),
                locked_by: ACTOR,
                created_by: ACTOR,
                updated_by: ACTOR,
            },
        });

        const result = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [{ channel_code: editableChannel.code, qty: 20 }],
        }, ACTOR);

        expect(result.updated).toBe(1);
    });

    test("rejects a requested locked channel", async () => {
        const fg = await createFg("LOCKED_REQUESTED");
        const channel = await createChannel("LOCKED_REQUESTED");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: {
                item_id: fg.id,
                channel_id: channel.id,
                ...current,
                qty: 10,
                locked_at: new Date(),
                locked_by: ACTOR,
                created_by: ACTOR,
                updated_by: ACTOR,
            },
        });

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [{ channel_code: channel.code, qty: 20 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "ISSUANCE_LOCKED" });
    });

    test("rolls back every row when one requested channel is locked", async () => {
        const fg = await createFg("LOCKED_ATOMIC");
        const lockedChannel = await createChannel("LOCKED_ATOMIC_A");
        const editableChannel = await createChannel("LOCKED_ATOMIC_B");
        const newChannel = await createChannel("LOCKED_ATOMIC_C");
        const current = period(0);
        await prisma.itemIssuance.createMany({
            data: [
                {
                    item_id: fg.id, channel_id: lockedChannel.id, ...current, qty: 10,
                    locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR, updated_by: ACTOR,
                },
                {
                    item_id: fg.id, channel_id: editableChannel.id, ...current, qty: 20,
                    created_by: ACTOR, updated_by: ACTOR,
                },
            ],
        });

        await expect(issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [
                { channel_code: editableChannel.code, qty: 200 },
                { channel_code: newChannel.code, qty: 300 },
                { channel_code: lockedChannel.code, qty: 100 },
            ],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "ISSUANCE_LOCKED" });

        const rows = await prisma.itemIssuance.findMany({
            where: { item_id: fg.id, ...current },
            select: { channel_id: true, qty: true },
            orderBy: { channel_id: "asc" },
        });
        expect(rows.map((row) => ({ channel_id: row.channel_id, qty: Number(row.qty) }))).toEqual([
            { channel_id: lockedChannel.id, qty: 10 },
            { channel_id: editableChannel.id, qty: 20 },
        ].sort((left, right) => left.channel_id - right.channel_id));
        expect(rows.some((row) => row.channel_id === newChannel.id)).toBe(false);
    });

    test("returns list response items after saving", async () => {
        const fg = await createFg("RESPONSE");
        const channel = await createChannel("RESPONSE");
        const current = period(0);

        const result = await issuanceService.bulkUpsert({
            fg_slug: fg.slug,
            ...current,
            channels: [{ channel_code: channel.code, qty: 30 }],
        }, ACTOR);

        expect(result.items[0]).toMatchObject({
            fg_slug: fg.slug,
            total_qty: 30,
            channels: [{ code: channel.code, name: channel.name }],
            period_qtys: [{ ...current, qty: 30 }],
        });
        expect(result.items[0]?.updated_at).toBeInstanceOf(Date);
    });

    test("maps Prisma P2002 race to conflict", async () => {
        expect(() => issuanceService.throwIssuanceWriteError({ code: "P2002" }))
            .toThrow(expect.objectContaining({ statusCode: 409 }));
    });

    test("maps Prisma P2034 write conflict to conflict", async () => {
        expect(() => issuanceService.throwIssuanceWriteError({ code: "P2034" }))
            .toThrow(expect.objectContaining({ statusCode: 409 }));
    });
});

describe("issuanceService.list", () => {
    test("lists a DISCONTINUE item: no status hides an item (D12)", async () => {
        const fg = await createFg("LIST_DISCONTINUE", "DISCONTINUE");
        const channel = await createChannel("LIST_DISCONTINUE");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, channel_id: channel.id, ...current, qty: 20, created_by: ACTOR, updated_by: ACTOR },
        });

        const result = await issuanceService.list({
            fg_slug: fg.slug, page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc",
        });

        expect(result.items.map((item) => item.fg_sku)).toEqual([fg.sku]);
    });

    test("excludes soft-deleted FG while preserving its issuance rows", async () => {
        const fg = await createFg("LIST_DELETED");
        const channel = await createChannel("LIST_DELETED");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, channel_id: channel.id, ...current, qty: 20, created_by: ACTOR, updated_by: ACTOR },
        });
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        const result = await issuanceService.list({
            fg_slug: fg.slug, page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc",
        });

        expect(result.items).toEqual([]);
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(1);
    });

    test("default window covers seven months up to the latest closed period", async () => {
        const fg = await createFg("WINDOW");
        const channel = await createChannel("WINDOW");
        const current = period(0);
        const old = period(-7);
        const notClosed = period(1);
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: fg.id, channel_id: channel.id, ...current, qty: 20, created_by: ACTOR, updated_by: ACTOR },
                { item_id: fg.id, channel_id: channel.id, ...old, qty: 99, created_by: ACTOR, updated_by: ACTOR },
                { item_id: fg.id, channel_id: channel.id, ...notClosed, qty: 7, created_by: ACTOR, updated_by: ACTOR },
            ],
        });

        // Other suites can leave enough larger totals to fill the first page.
        for (let index = 0; index < 11; index += 1) {
            const other = await createFg(`WINDOW_OTHER_${index}`);
            await prisma.itemIssuance.create({
                data: { item_id: other.id, channel_id: channel.id, ...current, qty: 200, created_by: ACTOR, updated_by: ACTOR },
            });
        }

        const result = await issuanceService.list({ fg_slug: fg.slug, page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" });
        const item = result.items.find((candidate) => candidate.fg_slug === fg.slug);

        expect(item?.total_qty).toBe(20);
        expect(item?.period_qtys).toHaveLength(1);
    });

    test("supports explicit range crossing year boundary", async () => {
        const fg = await createFg("CROSS_YEAR");
        const channel = await createChannel("CROSS_YEAR");
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: fg.id, channel_id: channel.id, year: 2025, month: 12, qty: 10, created_by: ACTOR, updated_by: ACTOR },
                { item_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 20, created_by: ACTOR, updated_by: ACTOR },
            ],
        });

        const result = await issuanceService.list({
            start_year: 2025,
            start_month: 12,
            end_year: 2026,
            end_month: 1,
            page: 1,
            take: 10,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(result.items.find((candidate) => candidate.fg_slug === fg.slug)?.total_qty).toBe(30);
    });

    test("sorts globally before paginating by total quantity", async () => {
        const channel = await createChannel("SORT");
        const current = period(0);
        for (const [suffix, qty] of [["SORT_A", 10], ["SORT_B", 30], ["SORT_C", 20]] as const) {
            const fg = await createFg(suffix);
            await prisma.itemIssuance.create({
                data: { item_id: fg.id, channel_id: channel.id, ...current, qty, created_by: ACTOR, updated_by: ACTOR },
            });
        }

        const first = await issuanceService.list({ search: "Issuance Service SORT_", page: 1, take: 1, sortBy: "total_qty", sortOrder: "desc" });
        const second = await issuanceService.list({ search: "Issuance Service SORT_", page: 2, take: 1, sortBy: "total_qty", sortOrder: "desc" });

        expect(first.items[0]?.fg_sku).toBe(`${FG_PREFIX}SORT_B`);
        expect(second.items[0]?.fg_sku).toBe(`${FG_PREFIX}SORT_C`);
    });
});

describe("issuanceService.rekap", () => {
    test("lists a DISCONTINUE item: no status hides an item (D12)", async () => {
        const fg = await createFg("REKAP_DISCONTINUE", "DISCONTINUE");
        const channel = await createChannel("REKAP_DISCONTINUE");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, channel_id: channel.id, ...current, qty: 20, created_by: ACTOR, updated_by: ACTOR },
        });

        const result = await issuanceService.rekap({
            ...current, fg_slug: fg.slug, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc",
        });

        expect(result.items.map((item) => item.fg_sku)).toEqual([fg.sku]);
    });

    test("excludes soft-deleted FG", async () => {
        const fg = await createFg("REKAP_DELETED");
        const channel = await createChannel("REKAP_DELETED");
        const current = period(0);
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, channel_id: channel.id, ...current, qty: 20, created_by: ACTOR, updated_by: ACTOR },
        });
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        const result = await issuanceService.rekap({
            ...current, fg_slug: fg.slug, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc",
        });

        expect(result.items).toEqual([]);
    });

    test("returns period at the top-level", async () => {
        const current = period(0);
        const result = await issuanceService.rekap({
            ...current,
            page: 1,
            take: 25,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(result).toMatchObject(current);
        expect(result).not.toHaveProperty("query");
    });
});

describe("issuanceService.list pagination bounds", () => {
    test("list returns only the requested page with the full matching total", async () => {
        const channel = await createChannel("LIST_PG");
        const current = period(0);
        const fgs = await Promise.all(["PG1", "PG2", "PG3"].map((suffix) => createFg(`LIST_${suffix}`)));
        for (const [index, fg] of fgs.entries()) {
            await prisma.itemIssuance.create({
                data: {
                    item_id: fg.id,
                    channel_id: channel.id,
                    ...current,
                    qty: (index + 1) * 10,
                    created_by: ACTOR,
                },
            });
        }

        const page = await issuanceService.list({
            page: 1,
            take: 2,
            sortBy: "fg_sku",
            sortOrder: "asc",
            start_year: current.year,
            start_month: current.month,
            end_year: current.year,
            end_month: current.month,
            channel_code: channel.code,
            search: "Issuance Service LIST_PG",
        });

        expect(page.items).toHaveLength(2);
        expect(page.total).toBe(3);
        expect(page.items[0]!.fg_sku < page.items[1]!.fg_sku).toBe(true);
    });

    test("list total_qty sort uses the summed quantity in the filtered window", async () => {
        const channel = await createChannel("LIST_SORT");
        const current = period(0);
        const fgLow = await createFg("LIST_SORT_LOW");
        const fgHigh = await createFg("LIST_SORT_HIGH");
        await prisma.itemIssuance.create({
            data: { item_id: fgLow.id, channel_id: channel.id, ...current, qty: 1, created_by: ACTOR },
        });
        await prisma.itemIssuance.create({
            data: { item_id: fgHigh.id, channel_id: channel.id, ...current, qty: 999, created_by: ACTOR },
        });

        const result = await issuanceService.list({
            page: 1,
            take: 10,
            sortBy: "total_qty",
            sortOrder: "desc",
            start_year: current.year,
            start_month: current.month,
            end_year: current.year,
            end_month: current.month,
            channel_code: channel.code,
            search: "Issuance Service LIST_SORT_",
        });

        expect(result.items.map((item) => item.fg_sku)).toEqual([fgHigh.sku, fgLow.sku]);
    });

    test("list preserves the full total when the requested page is empty", async () => {
        const channel = await createChannel("LIST_EMPTY_PAGE");
        const current = period(0);
        const fg = await createFg("LIST_EMPTY_PAGE");
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, channel_id: channel.id, ...current, qty: 1, created_by: ACTOR },
        });

        const result = await issuanceService.list({
            page: 2,
            take: 10,
            start_year: current.year,
            start_month: current.month,
            end_year: current.year,
            end_month: current.month,
            channel_code: channel.code,
            search: "Issuance Service LIST_EMPTY_PAGE",
        });

        expect(result.items).toEqual([]);
        expect(result.total).toBe(1);
    });

    test("rejects when the full match count exceeds EXPORT_MAX_ROWS", () => {
        expect(() => issuanceService.assertRowLimit(issuanceService.EXPORT_MAX_ROWS + 1, "Finish Good"))
            .toThrow(expect.objectContaining({ statusCode: 400 }));
    });
});
