import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { QueryItemIssuanceRekapSchema, QueryItemIssuanceSchema } from "@erp/shared/item/issuance/issuance.schema";
import prisma from "../../../config/prisma.js";
import {
    getItemIssuanceEntry,
    listEligibleIssuanceItems,
    listItemIssuance,
    lockItemIssuance,
    rekapItemIssuance,
    saveItemIssuance,
} from "../../../modules/application/item/issuance/issuance.service.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../forecast/rm/forecast-setting.snapshot.js";
import { hold, lockWaiters, setFgForecastActive, waitUntil } from "./issuance-mode.fixture.js";

// T8: BR3 for item issuance save, lock, and unlock; AC7, AC8, AC10; AB1, AB2 (held-lock races, one per write path).

const PREFIX = "IIMS-";
const ACTOR = "item-issuance-mode@test.local";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9964;
const CLOSED = { year: 2026, month: 10 };
const OPEN = { year: 2026, month: 11 };
const ALL = `${PREFIX}ALL`;
const OFFLINE = `${PREFIX}OFFLINE`;
const MISSING_ID = "00000000-0000-4000-8000-000000000000";
const DISABLED = { statusCode: 409, code: "RM_ISSUANCE_DISABLED" };

const seedRm = (sku: string, isOthers = false) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, ACTOR);
const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, ACTOR);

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

// L361: the settings row is a singleton. Save it first and restore it after the file.
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    await cleanup();
});
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});
beforeEach(async () => {
    await cleanup();
    await setFgForecastActive(false);
    await prisma.issuanceChannel.createMany({
        data: [
            { code: ALL, name: "All", created_by: ACTOR },
            { code: OFFLINE, name: "Offline", created_by: ACTOR },
        ],
    });
});

const save = (type: "FG" | "RM", itemId: string, qty: number, period = CLOSED, channel = ALL) =>
    saveItemIssuance(type, { item_id: itemId, ...period, channels: [{ channel_code: channel, qty }] }, ACTOR);
const lock = (type: "FG" | "RM", itemId: string, action: "lock" | "unlock") =>
    lockItemIssuance(type, { item_id: itemId, ...CLOSED, action }, ACTOR);
const rowsOf = (itemId: string) => prisma.itemIssuance.findMany({ where: { item_id: itemId } });
const settled = (run: Promise<unknown>) => run.then(() => null, (error: unknown) => error);

describe("RM item issuance writes while FG Forecast is active (AC7, AB1)", () => {
    beforeEach(async () => {
        await setFgForecastActive(true);
    });

    test("save answers 409 RM_ISSUANCE_DISABLED for an eligible RM and writes no row", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);

        await expect(save("RM", rm.id, 5)).rejects.toMatchObject(DISABLED);

        expect(await rowsOf(rm.id)).toEqual([]);
    });

    test("save answers 409 before the period check, the item lookup, and the channel check", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);

        await expect(save("RM", rm.id, 5, OPEN)).rejects.toMatchObject(DISABLED);
        await expect(save("RM", MISSING_ID, 5)).rejects.toMatchObject(DISABLED);
        await expect(save("RM", rm.id, 5, CLOSED, `${PREFIX}NOPE`)).rejects.toMatchObject(DISABLED);
        await expect(saveItemIssuance("RM", {
            item_id: rm.id, ...CLOSED, channels: [{ channel_code: ALL, qty: 1 }, { channel_code: ALL, qty: 2 }],
        }, ACTOR)).rejects.toMatchObject(DISABLED);

        expect(await rowsOf(rm.id)).toEqual([]);
    });

    test("lock and unlock answer 409 and change no row", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await setFgForecastActive(false);
        await save("RM", rm.id, 5);
        await lock("RM", rm.id, "lock");
        await setFgForecastActive(true);

        await expect(lock("RM", rm.id, "unlock")).rejects.toMatchObject(DISABLED);
        expect((await rowsOf(rm.id))[0]!.locked_at).not.toBeNull();

        await setFgForecastActive(false);
        await lock("RM", rm.id, "unlock");
        await setFgForecastActive(true);

        await expect(lock("RM", rm.id, "lock")).rejects.toMatchObject(DISABLED);
        expect((await rowsOf(rm.id))[0]!.locked_at).toBeNull();
    });

    test("a missing settings row counts as active and blocks the RM save", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });

        await expect(save("RM", rm.id, 5)).rejects.toMatchObject(DISABLED);

        expect(await rowsOf(rm.id)).toEqual([]);
    });

    test("AC8 the RM reads stay open: list, rekap, entry, and the picker", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await setFgForecastActive(false);
        await save("RM", rm.id, 7);
        await setFgForecastActive(true);

        const listed = await listItemIssuance("RM", QueryItemIssuanceSchema.parse({
            start_year: CLOSED.year, start_month: CLOSED.month, end_year: CLOSED.year, end_month: CLOSED.month, search: PREFIX,
        }));
        const rekap = await rekapItemIssuance("RM", QueryItemIssuanceRekapSchema.parse({ ...CLOSED, search: PREFIX }));
        const entry = await getItemIssuanceEntry("RM", { item_id: rm.id, ...CLOSED });
        const picker = await listEligibleIssuanceItems("RM", { search: PREFIX, take: 10 });

        expect(listed.items.map((row) => row.total_qty)).toEqual([7]);
        expect(rekap.items.map((row) => row.total_qty)).toEqual([7]);
        expect(entry.item_id).toBe(rm.id);
        expect(picker.map((row) => row.item_id)).toEqual([rm.id]);
    });

    test("AC10 FG save and FG lock are not affected", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const saved = await save("FG", fg.id, 9);
        const locked = await lock("FG", fg.id, "lock");

        expect(saved.updated).toBe(1);
        expect(locked).toEqual({ affected: 1 });
        expect((await rowsOf(fg.id))[0]!.locked_at).not.toBeNull();
    });
});

// A holder keeps its locks until release() runs. Order of the race: the write takes the gate (a shared
// lock on the settings row), then waits on an issuance row that the holder keeps (AB2, D12, T07).
describe("held-lock races (AB2, L356)", () => {
    const holdIssuanceRow = (rowId: number) =>
        hold((tx) => tx.$queryRaw`SELECT id FROM item_issuances WHERE id = ${rowId} FOR UPDATE`);
    // A plain UPDATE of the settings row, the statement the settings save runs. It needs a lock that conflicts with FOR SHARE.
    // A Prisma promise runs only when awaited or chained, so `.then` starts it now (L050).
    const switchMode = () => prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }).then(() => undefined);
    const holdSettingSwitch = () =>
        hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));

    const seedRow = async (sku: string, qty = 1) => {
        const rm = await seedRm(sku);
        await save("RM", rm.id, qty);
        const [row] = await rowsOf(rm.id);
        return { rm, row: row! };
    };

    test("save: a settings UPDATE waits while the save holds the gate, then the save commits", async () => {
        const { rm, row } = await seedRow(`${PREFIX}SAVE-1`);
        const holder = await holdIssuanceRow(row.id);
        const saving = settled(save("RM", rm.id, 5));
        let switched: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            switched = switchMode();
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }

        expect(await saving).toBeNull();
        await switched;
        expect(Number((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: row.id } })).qty)).toBe(5);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("save: a write that starts after the switch commits answers 409 and changes no row", async () => {
        const rm = await seedRm(`${PREFIX}SAVE-2`);
        const holder = await holdSettingSwitch();
        const saving = settled(save("RM", rm.id, 5));
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }

        expect(await saving).toMatchObject(DISABLED);
        expect(await rowsOf(rm.id)).toEqual([]);
    });

    test("lock: a settings UPDATE waits while the lock holds the gate, then the lock commits", async () => {
        const { rm, row } = await seedRow(`${PREFIX}LOCK-1`);
        const holder = await holdIssuanceRow(row.id);
        const locking = settled(lock("RM", rm.id, "lock"));
        let switched: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            switched = switchMode();
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }

        expect(await locking).toBeNull();
        await switched;
        expect((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: row.id } })).locked_at).not.toBeNull();
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("lock: a write that starts after the switch commits answers 409 and changes no row", async () => {
        const { rm, row } = await seedRow(`${PREFIX}LOCK-2`);
        const holder = await holdSettingSwitch();
        const locking = settled(lock("RM", rm.id, "lock"));
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }

        expect(await locking).toMatchObject(DISABLED);
        expect((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: row.id } })).locked_at).toBeNull();
    });

    test("unlock: a settings UPDATE waits while the unlock holds the gate, then the unlock commits", async () => {
        const { rm, row } = await seedRow(`${PREFIX}UNLOCK-1`);
        await lock("RM", rm.id, "lock");
        const holder = await holdIssuanceRow(row.id);
        const unlocking = settled(lock("RM", rm.id, "unlock"));
        let switched: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            switched = switchMode();
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }

        expect(await unlocking).toBeNull();
        await switched;
        expect((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: row.id } })).locked_at).toBeNull();
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("unlock: a write that starts after the switch commits answers 409 and changes no row", async () => {
        const { rm, row } = await seedRow(`${PREFIX}UNLOCK-2`);
        await lock("RM", rm.id, "lock");
        const holder = await holdSettingSwitch();
        const unlocking = settled(lock("RM", rm.id, "unlock"));
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }

        expect(await unlocking).toMatchObject(DISABLED);
        expect((await prisma.itemIssuance.findUniqueOrThrow({ where: { id: row.id } })).locked_at).not.toBeNull();
    });

    test("an FG save does not wait on the settings row (AC10)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const holder = await holdSettingSwitch();
        let saved: Awaited<ReturnType<typeof save>>;
        try {
            saved = await save("FG", fg.id, 4);
        } finally {
            await holder.release();
        }

        expect(saved.updated).toBe(1);
        expect(await lockWaiters()).toBe(0);
    });
});
