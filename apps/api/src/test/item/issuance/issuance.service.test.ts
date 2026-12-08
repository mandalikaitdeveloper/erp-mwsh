import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import {
    QueryItemIssuanceRekapSchema,
    QueryItemIssuanceSchema,
    RequestSaveItemIssuanceFgSchema,
    RequestSaveItemIssuanceRmSchema,
    ResponseItemIssuanceEntryFgSchema,
    ResponseItemIssuanceEntryRmSchema,
    ResponseItemIssuanceRekapSchema,
    ResponseItemIssuanceSchema,
    ResponseSaveItemIssuanceFgSchema,
    ResponseSaveItemIssuanceRmSchema,
} from "@erp/shared/item/issuance/issuance.schema";
import { latestClosedPeriod, shiftYearMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import {
    getItemIssuanceEntry,
    listEligibleIssuanceItems,
    listItemIssuance,
    lockItemIssuance,
    rekapItemIssuance,
    saveItemIssuance,
} from "../../../modules/application/item/issuance/issuance.service.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../forecast/rm/forecast-setting.snapshot.js";
import { setFgForecastActive } from "./issuance-mode.fixture.js";

// T6: item issuance service (BR1-BR7, BR12, BR20; AC1-AC8, AC10, AC18, AC28; AB4; D09; N2).

const PREFIX = "IIS-";
const ACTOR = "item-issuance@test.local";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
// A size value that no other test file uses. recipe.fixture.ts shares 9961, and its rows can outlive that file in the
// serial run, so this file's cleanup failed on items_size_id_fkey.
const SIZE = 9970;
const CLOSED = { year: 2026, month: 10 };

type Type = "FG" | "RM";

const seedFg = (sku: string, name = `${PREFIX}Parfum`) =>
    createItem({ type: "FG", data: { sku, name, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, ACTOR);
const seedRm = (sku: string, isOthers = false) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, ACTOR);

async function seedChannels(): Promise<void> {
    await prisma.issuanceChannel.createMany({
        data: [
            { code: `${PREFIX}SHOPEE`, name: "Shopee", created_by: ACTOR },
            { code: `${PREFIX}TOKO`, name: "Tokopedia", created_by: ACTOR },
            { code: `${PREFIX}OFFLINE`, name: "Offline", is_active: false, created_by: ACTOR },
        ],
    });
}
const SHOPEE = `${PREFIX}SHOPEE`;
const TOKO = `${PREFIX}TOKO`;
const OFFLINE = `${PREFIX}OFFLINE`;

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

// RM writes need FG Forecast inactive (BR3). The settings row is a singleton: save it, restore it after (L361).
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    await cleanup();
    await setFgForecastActive(false);
});
beforeEach(async () => {
    await cleanup();
    await seedChannels();
});
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

const save = (type: Type, itemId: string, channels: Array<[string, number]>, period = CLOSED) =>
    saveItemIssuance(
        type,
        { item_id: itemId, ...period, channels: channels.map(([channel_code, qty]) => ({ channel_code, qty })) },
        ACTOR,
    );
const rows = (itemId: string) => prisma.itemIssuance.findMany({ where: { item_id: itemId }, orderBy: { channel_id: "asc" } });
const qtyOf = async (itemId: string, code: string, period = CLOSED) => {
    const row = await prisma.itemIssuance.findFirst({ where: { item_id: itemId, ...period, channel: { code } } });
    return row === null ? null : Number(row.qty);
};

const listQuery = (type: Type, overrides: Record<string, unknown> = {}) =>
    listItemIssuance(
        type,
        QueryItemIssuanceSchema.parse({
            start_year: CLOSED.year, start_month: CLOSED.month, end_year: CLOSED.year, end_month: CLOSED.month,
            search: PREFIX, ...overrides,
        }),
    );
const rekapQuery = (type: Type, overrides: Record<string, unknown> = {}) =>
    rekapItemIssuance(type, QueryItemIssuanceRekapSchema.parse({ ...CLOSED, search: PREFIX, ...overrides }));

const rejection = async (run: Promise<unknown>) => {
    try {
        await run;
    } catch (error) {
        return error as { statusCode: number; code: string };
    }
    return null;
};

describe("AC1 save and list (BR1)", () => {
    test("the list totals the channels of the period, and a second save of one channel replaces its quantity", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);

        const first = await save("FG", item.id, [[SHOPEE, 12], [TOKO, 5]]);
        const listed = await listQuery("FG");

        expect(ResponseSaveItemIssuanceFgSchema.safeParse(first).success).toBe(true);
        expect(first.updated).toBe(2);
        expect(ResponseItemIssuanceSchema.safeParse(listed).success).toBe(true);
        expect(listed.items.map((row) => [row.sku, row.total_qty])).toEqual([[`${PREFIX}GOR-30`, 17]]);
        expect(listed.items[0]!.period_qtys).toEqual([{ ...CLOSED, qty: 17 }]);
        expect(listed.items[0]!.channels.map((channel) => channel.code).sort()).toEqual([SHOPEE, TOKO]);

        await save("FG", item.id, [[SHOPEE, 20]]);

        expect((await listQuery("FG")).items[0]!.total_qty).toBe(25);
        expect(await rows(item.id)).toHaveLength(2);
        expect(await qtyOf(item.id, TOKO)).toBe(5);
    });

    test("a save of 0 writes a record with quantity 0", async () => {
        const item = await seedFg(`${PREFIX}ZERO`);

        await save("FG", item.id, [[SHOPEE, 0]]);

        expect(await qtyOf(item.id, SHOPEE)).toBe(0);
    });

    test("RM keeps two decimals and the FG list shows no RM item", async () => {
        const rm = await seedRm(`${PREFIX}FO-AAA`, true);

        const saved = await save("RM", rm.id, [[SHOPEE, 1.25]]);

        expect(ResponseSaveItemIssuanceRmSchema.safeParse(saved).success).toBe(true);
        expect((await listQuery("RM")).items[0]!.total_qty).toBe(1.25);
        expect((await listQuery("FG")).items).toHaveLength(0);
    });

    test("the list filters by channel and by the period range", async () => {
        const item = await seedFg(`${PREFIX}RANGE`);
        await save("FG", item.id, [[SHOPEE, 3], [TOKO, 4]]);
        await save("FG", item.id, [[SHOPEE, 10]], { year: 2026, month: 9 });

        const single = await listQuery("FG", { channel_code: SHOPEE });
        const wide = await listQuery("FG", { start_year: 2026, start_month: 9 });

        expect(single.items[0]!.total_qty).toBe(3);
        expect(wide.items[0]!.total_qty).toBe(17);
        expect(wide.items[0]!.period_qtys).toEqual([{ year: 2026, month: 10, qty: 7 }, { year: 2026, month: 9, qty: 10 }]);
    });

    test("a save changes only the sent channels", async () => {
        const item = await seedFg(`${PREFIX}ONLY`);
        await save("FG", item.id, [[SHOPEE, 1], [TOKO, 2]]);

        await save("FG", item.id, [[TOKO, 9]]);

        expect(await qtyOf(item.id, SHOPEE)).toBe(1);
        expect(await qtyOf(item.id, TOKO)).toBe(9);
    });

    test("a duplicate channel in one save answers 400 DUPLICATE_CHANNEL_IN_BULK and writes nothing", async () => {
        const item = await seedFg(`${PREFIX}DUP`);

        const error = await rejection(save("FG", item.id, [[SHOPEE, 1], [SHOPEE, 2]]));

        expect(error).toMatchObject({ statusCode: 400, code: "DUPLICATE_CHANNEL_IN_BULK" });
        expect(await rows(item.id)).toHaveLength(0);
    });
});

describe("AC2 type isolation (BR2)", () => {
    test("an FG save for an RM item answers 404 and writes nothing, and the reverse", async () => {
        const rm = await seedRm(`${PREFIX}FO-AAA`, true);
        const fg = await seedFg(`${PREFIX}GOR-30`);

        expect(await rejection(save("FG", rm.id, [[SHOPEE, 1]]))).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await rejection(save("RM", fg.id, [[SHOPEE, 1]]))).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await prisma.itemIssuance.count({ where: { item_id: { in: [rm.id, fg.id] } } })).toBe(0);
    });

    test("an unknown item id answers 404", async () => {
        const error = await rejection(save("FG", "00000000-0000-4000-8000-000000000000", [[SHOPEE, 1]]));

        expect(error).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });
});

describe("RM item with Others off (BR1, BR2; AC2, AC3, AC4)", () => {
    test("AC4 a save succeeds whether Others is off or on, and the rekap shows the quantity", async () => {
        const off = await seedRm(`${PREFIX}PKG-BOX-50`, false);
        const on = await seedRm(`${PREFIX}OTH-TAPE`, true);

        await save("RM", off.id, [[SHOPEE, 300]]);
        await save("RM", on.id, [[SHOPEE, 2]]);
        const rekap = await rekapQuery("RM", { sortBy: "sku", sortOrder: "asc" });

        expect(await qtyOf(off.id, SHOPEE)).toBe(300);
        expect(rekap.items.map((row) => [row.sku, row.total_qty])).toEqual([[`${PREFIX}OTH-TAPE`, 2], [`${PREFIX}PKG-BOX-50`, 300]]);
    });

    test("AC2 the list over 2026-04 to 2026-10 shows an Others-off RM item with its total", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`, false);
        await save("RM", rm.id, [[SHOPEE, 120]]);

        const listed = await listQuery("RM", { start_year: 2026, start_month: 4 });

        expect(ResponseItemIssuanceSchema.safeParse(listed).success).toBe(true);
        expect(listed.items.map((row) => [row.sku, row.total_qty])).toEqual([[`${PREFIX}PKG-BOX-50`, 120]]);
    });

    test("the list ignores the Others flag: an item turned off or on shows in both states", async () => {
        const rm = await seedRm(`${PREFIX}FO-BBB`, true);
        await save("RM", rm.id, [[SHOPEE, 2]]);

        await prisma.item.update({ where: { id: rm.id }, data: { is_others: false } });
        const off = await listQuery("RM");
        await prisma.item.update({ where: { id: rm.id }, data: { is_others: true } });
        const on = await listQuery("RM");

        expect(off.items).toHaveLength(1);
        expect(on.items).toHaveLength(1);
    });

    test("AC3 an RM item in Trash with issuance rows is not listed, in the list or the rekap", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`, false);
        await save("RM", rm.id, [[SHOPEE, 120]]);
        await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });

        const listed = await listQuery("RM", { start_year: 2026, start_month: 4 });
        const rekap = await rekapQuery("RM");

        expect(listed.items).toHaveLength(0);
        expect(rekap.items).toHaveLength(0);
    });
});

describe("AC4 FG status (BR3)", () => {
    test("an FG item in status DISCONTINUE takes a save", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);
        await prisma.item.update({ where: { id: item.id }, data: { status: "DISCONTINUE" } });

        await save("FG", item.id, [[SHOPEE, 4]]);

        expect(await qtyOf(item.id, SHOPEE)).toBe(4);
    });
});

describe("AC5 Trash (BR3)", () => {
    test("a trashed item leaves the lists and takes no save; a restore brings back the same quantities", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);
        await save("FG", item.id, [[SHOPEE, 12], [TOKO, 5]]);

        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
        const hidden = await listQuery("FG");
        const hiddenRekap = await rekapQuery("FG");
        const refused = await rejection(save("FG", item.id, [[SHOPEE, 1]]));
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: null } });
        const shown = await listQuery("FG");

        expect(hidden.items).toHaveLength(0);
        expect(hiddenRekap.items).toHaveLength(0);
        expect(refused).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(shown.items[0]!.total_qty).toBe(17);
        expect(await qtyOf(item.id, SHOPEE)).toBe(12);
    });
});

describe("AC6 closed period (BR4)", () => {
    test("the current month is refused with PERIOD_NOT_CLOSED and the latest closed month succeeds", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);
        const latest = latestClosedPeriod();
        const current = shiftYearMonth(latest, 1);

        const refused = await rejection(save("FG", item.id, [[SHOPEE, 1]], current));
        await save("FG", item.id, [[SHOPEE, 1]], latest);

        expect(refused).toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
        expect(await qtyOf(item.id, SHOPEE, current)).toBeNull();
        expect(await qtyOf(item.id, SHOPEE, latest)).toBe(1);
    });

    test("entry and lock refuse an open period too", async () => {
        const item = await seedFg(`${PREFIX}OPEN`);
        const current = shiftYearMonth(latestClosedPeriod(), 1);

        const entry = await rejection(getItemIssuanceEntry("FG", { item_id: item.id, ...current }));
        const lock = await rejection(lockItemIssuance("FG", { item_id: item.id, ...current, action: "lock" }, ACTOR));

        expect(entry).toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
        expect(lock).toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
    });
});

describe("AC7 quantity rules (BR5)", () => {
    const fgBody = (qty: number) => ({ item_id: "00000000-0000-4000-8000-000000000000", ...CLOSED, channels: [{ channel_code: SHOPEE, qty }] });

    test("the contract refuses an FG 1.5, accepts an RM 1.25, and refuses an RM 1.255", () => {
        expect(RequestSaveItemIssuanceFgSchema.safeParse(fgBody(1.5)).success).toBe(false);
        expect(RequestSaveItemIssuanceFgSchema.safeParse(fgBody(2)).success).toBe(true);
        expect(RequestSaveItemIssuanceRmSchema.safeParse(fgBody(1.25)).success).toBe(true);
        expect(RequestSaveItemIssuanceRmSchema.safeParse(fgBody(1.255)).success).toBe(false);
    });

    test("the database refuses an FG fraction and a negative quantity that skip the contract, and no record exists", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);

        expect(await rejection(save("FG", item.id, [[SHOPEE, 1.5]]))).not.toBeNull();
        expect(await rejection(save("FG", item.id, [[SHOPEE, -1]]))).not.toBeNull();
        expect(await rows(item.id)).toHaveLength(0);
    });
});

describe("AC8 channel rules (BR6)", () => {
    test("an inactive channel answers CHANNEL_INACTIVE and an unknown channel CHANNEL_NOT_FOUND; nothing is written", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);

        const inactive = await rejection(save("FG", item.id, [[OFFLINE, 1], [SHOPEE, 2]]));
        const unknown = await rejection(save("FG", item.id, [[`${PREFIX}NOPE`, 1]]));

        expect(inactive).toMatchObject({ statusCode: 400, code: "CHANNEL_INACTIVE" });
        expect(unknown).toMatchObject({ statusCode: 400, code: "CHANNEL_NOT_FOUND" });
        expect(await rows(item.id)).toHaveLength(0);
    });
});

describe("AC10 lock (BR7)", () => {
    test("a save over a locked record answers 409 ISSUANCE_LOCKED and the quantity stays; after unlock it succeeds", async () => {
        const item = await seedFg(`${PREFIX}GOR-30`);
        await save("FG", item.id, [[SHOPEE, 12], [TOKO, 5]]);

        const locked = await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, channel_code: SHOPEE, action: "lock" }, ACTOR);
        const refused = await rejection(save("FG", item.id, [[SHOPEE, 20], [TOKO, 6]]));
        const unlocked = await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, channel_code: SHOPEE, action: "unlock" }, ACTOR);
        await save("FG", item.id, [[SHOPEE, 20]]);

        expect(locked).toEqual({ affected: 1 });
        expect(refused).toMatchObject({ statusCode: 409, code: "ISSUANCE_LOCKED" });
        expect(unlocked).toEqual({ affected: 1 });
        expect(await qtyOf(item.id, TOKO)).toBe(5); // the refused save rolled back as a whole
        expect(await qtyOf(item.id, SHOPEE)).toBe(20);
    });

    test("lock without a channel covers every channel of the period, records who locked, and unlock clears it", async () => {
        const item = await seedFg(`${PREFIX}LOCKALL`);
        await save("FG", item.id, [[SHOPEE, 1], [TOKO, 2]]);

        const locked = await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, action: "lock" }, ACTOR);
        const afterLock = await rows(item.id);
        const unlocked = await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, action: "unlock" }, ACTOR);
        const afterUnlock = await rows(item.id);

        expect(locked.affected).toBe(2);
        expect(afterLock.every((row) => row.locked_at !== null && row.locked_by === ACTOR)).toBe(true);
        expect(unlocked.affected).toBe(2);
        expect(afterUnlock.every((row) => row.locked_at === null && row.locked_by === null)).toBe(true);
    });

    test("lock answers affected 0 where no record exists and writes no new record", async () => {
        const item = await seedFg(`${PREFIX}LOCKNONE`);

        const result = await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, action: "lock" }, ACTOR);

        expect(result).toEqual({ affected: 0 });
        expect(await rows(item.id)).toHaveLength(0);
    });

    test("lock refuses an item of the other type and an unknown channel", async () => {
        const rm = await seedRm(`${PREFIX}FO-LOCK`, true);
        const fg = await seedFg(`${PREFIX}LOCKCH`);

        const wrongType = await rejection(lockItemIssuance("FG", { item_id: rm.id, ...CLOSED, action: "lock" }, ACTOR));
        const unknown = await rejection(lockItemIssuance("FG", { item_id: fg.id, ...CLOSED, channel_code: `${PREFIX}NOPE`, action: "lock" }, ACTOR));

        expect(wrongType).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(unknown).toMatchObject({ statusCode: 400, code: "CHANNEL_NOT_FOUND" });
    });
});

describe("AC18 search (BR12)", () => {
    test("the list and the rekap search match the SKU and the item name", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`, "GORGEOUS TUBEROSE 30ML");
        const mys = await seedFg(`${PREFIX}MYS-50`, "MYSTIC 50ML");
        await save("FG", gor.id, [[SHOPEE, 1]]);
        await save("FG", mys.id, [[SHOPEE, 2]]);

        const bySku = await listQuery("FG", { search: "GOR-3" });
        const byName = await listQuery("FG", { search: "MYSTIC" });
        const rekapBySku = await rekapQuery("FG", { search: "gor-3" });

        expect(bySku.items.map((row) => row.sku)).toEqual([`${PREFIX}GOR-30`]);
        expect(byName.items.map((row) => row.sku)).toEqual([`${PREFIX}MYS-50`]);
        expect(rekapBySku.items.map((row) => row.sku)).toEqual([`${PREFIX}GOR-30`]);
    });

    test("a percent sign in the search is a literal character", async () => {
        const item = await seedFg(`${PREFIX}PCT`);
        await save("FG", item.id, [[SHOPEE, 1]]);

        const result = await listQuery("FG", { search: "%" });

        expect(result.items).toHaveLength(0);
    });
});

describe("rekap (BR10, BR11)", () => {
    test("the rekap lists the channels with a record, their quantities, and the total", async () => {
        const item = await seedFg(`${PREFIX}REKAP`);
        await save("FG", item.id, [[SHOPEE, 12], [TOKO, 5]]);
        await lockItemIssuance("FG", { item_id: item.id, ...CLOSED, channel_code: TOKO, action: "lock" }, ACTOR);

        const result = await rekapQuery("FG");

        expect(ResponseItemIssuanceRekapSchema.safeParse(result).success).toBe(true);
        expect(result).toMatchObject({ total: 1, page: 1, ...CLOSED });
        expect(result.items[0]).toMatchObject({ sku: `${PREFIX}REKAP`, total_qty: 17, locked_by: ACTOR });
        expect(result.items[0]!.channels).toEqual([
            { channel_code: SHOPEE, channel_name: "Shopee", qty: 12 },
            { channel_code: TOKO, channel_name: "Tokopedia", qty: 5 },
        ]);
    });
});

describe("entry and eligible items (N8)", () => {
    test("the entry lists every active channel with null for no record, and an inactive channel only with a record", async () => {
        const item = await seedFg(`${PREFIX}ENTRY`);
        await save("FG", item.id, [[SHOPEE, 7]]);
        await prisma.itemIssuance.create({
            data: {
                item_id: item.id, item_type: "FG", ...CLOSED, qty: 3, created_by: ACTOR,
                channel_id: (await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: OFFLINE } })).id,
            },
        });
        const otherPeriod = { year: 2026, month: 9 };

        const entry = await getItemIssuanceEntry("FG", { item_id: item.id, ...CLOSED });
        const empty = await getItemIssuanceEntry("FG", { item_id: item.id, ...otherPeriod });
        const mine = <Channel extends { channel_code: string }>(channels: Channel[]) =>
            channels.filter((channel) => channel.channel_code.startsWith(PREFIX));

        expect(ResponseItemIssuanceEntryFgSchema.safeParse(entry).success).toBe(true);
        expect(mine(entry.channels).map((channel) => [channel.channel_code, channel.is_active, channel.qty])).toEqual([
            [OFFLINE, false, 3], [SHOPEE, true, 7], [TOKO, true, null],
        ]);
        expect(mine(empty.channels).map((channel) => [channel.channel_code, channel.qty])).toEqual([[SHOPEE, null], [TOKO, null]]);
    });

    test("the entry of an RM item parses whether Others is off or on", async () => {
        const off = await seedRm(`${PREFIX}FO-OFF`, false);
        const on = await seedRm(`${PREFIX}FO-ON`, true);

        const offEntry = await getItemIssuanceEntry("RM", { item_id: off.id, ...CLOSED });
        const onEntry = await getItemIssuanceEntry("RM", { item_id: on.id, ...CLOSED });

        expect(ResponseItemIssuanceEntryRmSchema.safeParse(offEntry).success).toBe(true);
        expect(ResponseItemIssuanceEntryRmSchema.safeParse(onEntry).success).toBe(true);
        expect(offEntry.item_id).toBe(off.id);
    });

    test("the entry of an item of the other type or in Trash answers 404", async () => {
        const rm = await seedRm(`${PREFIX}FO-TYPE`, true);
        const fg = await seedFg(`${PREFIX}TRASHED`);
        await prisma.item.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });

        expect(await rejection(getItemIssuanceEntry("FG", { item_id: rm.id, ...CLOSED }))).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await rejection(getItemIssuanceEntry("FG", { item_id: fg.id, ...CLOSED }))).toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });

    test("the lookup returns live FG items of any status, and every live RM item whatever its Others flag", async () => {
        const live = await seedFg(`${PREFIX}LK-A`);
        const discontinued = await seedFg(`${PREFIX}LK-B`);
        const trashed = await seedFg(`${PREFIX}LK-C`);
        await prisma.item.update({ where: { id: discontinued.id }, data: { status: "DISCONTINUE" } });
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        await seedRm(`${PREFIX}LK-RM-ON`, true);
        await seedRm(`${PREFIX}LK-RM-OFF`, false);

        const fg = await listEligibleIssuanceItems("FG", { search: PREFIX, take: 25 });
        const rm = await listEligibleIssuanceItems("RM", { search: PREFIX, take: 25 });
        const limited = await listEligibleIssuanceItems("FG", { search: PREFIX, take: 1 });

        expect(fg.map((row) => row.sku)).toEqual([live.sku, discontinued.sku]);
        expect(rm.map((row) => row.sku)).toEqual([`${PREFIX}LK-RM-OFF`, `${PREFIX}LK-RM-ON`]);
        expect(fg[0]).toEqual({ item_id: live.id, sku: live.sku, name: `${PREFIX}Parfum`, unit: UNIT });
        expect(limited).toHaveLength(1);
    });
});

describe("AC1 RM picker (BR1)", () => {
    test("a search for PKG shows an RM item with Others off", async () => {
        await seedRm(`${PREFIX}PKG-BOX-50`, false);
        await seedRm(`${PREFIX}OTH-TAPE`, true);

        const found = await listEligibleIssuanceItems("RM", { search: `${PREFIX}PKG`, take: 25 });

        expect(found.map((row) => row.sku)).toEqual([`${PREFIX}PKG-BOX-50`]);
    });
});

async function seedManyWithIssuance(count: number, from = 0): Promise<void> {
    const base = await prisma.item.findFirstOrThrow({ where: { sku: `${PREFIX}BASE` } });
    const channel = await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: SHOPEE } });
    const ids = Array.from({ length: count }, (_, index) => ({ id: crypto.randomUUID(), sku: `${PREFIX}M${String(from + index).padStart(3, "0")}` }));
    await prisma.item.createMany({
        data: ids.map(({ id, sku }) => ({
            id, sku, type: "FG" as const, name: `${PREFIX}Many`, gender: "UNISEX" as const,
            category_id: base.category_id, unit_id: base.unit_id, size_id: base.size_id,
        })),
    });
    await prisma.itemIssuance.createMany({
        data: ids.map(({ id }, index) => ({
            item_id: id, item_type: "FG" as const, channel_id: channel.id, ...CLOSED, qty: index + 1, created_by: ACTOR,
        })),
    });
}

describe("AC28 paging (BR20)", () => {
    test("with 30 items and 25 rows per page, page 2 holds 5 rows and the total is 30", async () => {
        const base = await seedFg(`${PREFIX}BASE`);
        await save("FG", base.id, [[SHOPEE, 1]]);
        await seedManyWithIssuance(29);

        const second = await rekapQuery("FG", { page: 2, take: 25 });
        const first = await rekapQuery("FG", { page: 1, take: 25 });
        const list = await listQuery("FG", { page: 2, take: 25 });

        expect(second.items).toHaveLength(5);
        expect(second.total).toBe(30);
        expect(second.page).toBe(2);
        expect(first.items).toHaveLength(25);
        expect(list.items).toHaveLength(5);
        expect(new Set([...first.items, ...second.items].map((row) => row.item_id)).size).toBe(30);
    });

    test("a page past the end holds no rows and still reports the total", async () => {
        const base = await seedFg(`${PREFIX}BASE`);
        await save("FG", base.id, [[SHOPEE, 1]]);

        const result = await rekapQuery("FG", { page: 3, take: 25 });

        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(1);
    });

    test("the sort keys order the rows; the default is the total, high to low", async () => {
        const base = await seedFg(`${PREFIX}BASE`);
        await save("FG", base.id, [[SHOPEE, 1]]);
        await seedManyWithIssuance(3);

        const byTotal = await rekapQuery("FG");
        const bySku = await rekapQuery("FG", { sortBy: "sku", sortOrder: "asc" });

        expect(byTotal.items.map((row) => row.total_qty)).toEqual([3, 2, 1, 1]);
        expect(bySku.items.map((row) => row.sku)).toEqual([`${PREFIX}BASE`, `${PREFIX}M000`, `${PREFIX}M001`, `${PREFIX}M002`]);
    });
});

describe("AB4 parallel writes (N2, D14)", () => {
    test("parallel saves of one key end with one record; each save succeeds or answers 409", async () => {
        const item = await seedFg(`${PREFIX}RACE`);

        for (let round = 0; round < 5; round += 1) {
            const results = await Promise.allSettled([
                save("FG", item.id, [[SHOPEE, 10 + round]]),
                save("FG", item.id, [[SHOPEE, 20 + round]]),
                save("FG", item.id, [[SHOPEE, 30 + round]]),
            ]);
            const fulfilled = results.filter((result) => result.status === "fulfilled");
            for (const result of results) {
                if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409, code: "CONFLICT" });
            }
            expect(fulfilled.length).toBeGreaterThan(0);
        }

        const stored = await rows(item.id);
        expect(stored).toHaveLength(1);
        expect([14, 24, 34]).toContain(Number(stored[0]!.qty));
    });

    test("a parallel lock and save: the save is written before the lock or answers 409 ISSUANCE_LOCKED", async () => {
        const item = await seedFg(`${PREFIX}LOCKRACE`);
        const lockArgs = { item_id: item.id, ...CLOSED, action: "lock" as const };

        for (let round = 0; round < 5; round += 1) {
            await lockItemIssuance("FG", { ...lockArgs, action: "unlock" }, ACTOR);
            await save("FG", item.id, [[SHOPEE, 1]]);
            const [saved, locked] = await Promise.allSettled([
                save("FG", item.id, [[SHOPEE, 50 + round]]),
                lockItemIssuance("FG", lockArgs, ACTOR),
            ]);

            expect(locked.status).toBe("fulfilled");
            const row = (await rows(item.id))[0]!;
            expect(row.locked_at).not.toBeNull();
            if (saved.status === "fulfilled") {
                expect(Number(row.qty)).toBe(50 + round);
            } else {
                expect(saved.reason).toMatchObject({ statusCode: 409 });
                expect(["ISSUANCE_LOCKED", "CONFLICT"]).toContain(saved.reason.code);
                expect(Number(row.qty)).toBe(1);
            }
        }
    });
});

describe("D09 read query count", () => {
    const countStatements = async <T>(run: () => Promise<T>) => {
        const spy = spyOn(pg.Client.prototype, "query");
        spy.mockClear();
        const result = await run();
        const calls = spy.mock.calls.length;
        spy.mockRestore();
        return { calls, result };
    };

    test("the list and the rekap of 50 items send as many statements as those of 5 items", async () => {
        const base = await seedFg(`${PREFIX}BASE`);
        await save("FG", base.id, [[SHOPEE, 1]]);
        await seedManyWithIssuance(4);
        const small = {
            list: await countStatements(() => listQuery("FG", { take: 100 })),
            rekap: await countStatements(() => rekapQuery("FG", { take: 100 })),
        };
        await seedManyWithIssuance(45, 4);

        const large = {
            list: await countStatements(() => listQuery("FG", { take: 100 })),
            rekap: await countStatements(() => rekapQuery("FG", { take: 100 })),
        };

        expect(small.list.result.items).toHaveLength(5);
        expect(large.list.result.items).toHaveLength(50);
        expect(large.rekap.result.items).toHaveLength(50);
        expect(large.list.calls).toBe(small.list.calls);
        expect(large.rekap.calls).toBe(small.rekap.calls);
        expect(small.list.calls).toBeGreaterThan(0);
        expect(small.list.calls).toBeLessThanOrEqual(6);
        expect(small.rekap.calls).toBeLessThanOrEqual(6);
    });
});
