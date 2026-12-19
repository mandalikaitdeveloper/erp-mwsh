import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { QueryItemIssuanceSchema, ResponseItemIssuanceSchema } from "@erp/shared/item/issuance/issuance.schema";
import prisma from "../../../config/prisma.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { listItemIssuance, rekapItemIssuance, saveItemIssuance } from "../../../modules/application/item/issuance/issuance.service.js";
import { reportIssuancePeriodCsv, reportIssuancePeriodRows, reportIssuanceRekapCsv, reportIssuanceRekapRows } from "../../../modules/application/item/issuance/issuance-report.shared.js";
import { QueryItemIssuanceRekapSchema } from "@erp/shared/item/issuance/issuance.schema";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../forecast/rm/forecast-setting.snapshot.js";
import { setFgForecastActive } from "./issuance-mode.fixture.js";

// S12e (release BR26, AC43): the RM list "Per Periode" shows every live RM item in the range, also without issuance rows
// (zero cells), as `main` (LEFT JOIN, `inventory/issuance/rm/issuance.service.ts:164-199` on `main`). With a channel filter,
// `main` keeps only the RM with rows in that channel, and so do items. The FG list does not change.

const PREFIX = "IRA-";
const ACTOR = "item-issuance-all@test.local";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9971;
const CLOSED = { year: 2026, month: 10 };
const SHOPEE = `${PREFIX}SHOPEE`;
const TOKO = `${PREFIX}TOKO`;

const seedRm = (sku: string, name = `${PREFIX}Botol`) =>
    createItem({ type: "RM", data: { sku, name, category: CATEGORY, unit: UNIT, is_others: false } }, ACTOR);
const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, ACTOR);
const save = (type: "FG" | "RM", itemId: string, channel: string, qty: number) =>
    saveItemIssuance(type, { item_id: itemId, ...CLOSED, channels: [{ channel_code: channel, qty }] }, ACTOR);
const list = (type: "FG" | "RM", overrides: Record<string, unknown> = {}) =>
    listItemIssuance(type, QueryItemIssuanceSchema.parse({
        start_year: CLOSED.year, start_month: CLOSED.month, end_year: CLOSED.year, end_month: CLOSED.month, search: PREFIX, ...overrides,
    }));

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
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
    await prisma.issuanceChannel.createMany({ data: [{ code: SHOPEE, name: "Shopee", created_by: ACTOR }, { code: TOKO, name: "Tokopedia", created_by: ACTOR }] });
});
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

describe("S12e BR26: RM list shows every live RM item", () => {
    test("AC43: FO-A with issuance and FO-B without show; FO-T in Trash does not", async () => {
        const a = await seedRm(`${PREFIX}FO-A`);
        const b = await seedRm(`${PREFIX}FO-B`);
        const t = await seedRm(`${PREFIX}FO-T`);
        await save("RM", a.id, SHOPEE, 12);
        await prisma.item.update({ where: { id: t.id }, data: { deleted_at: new Date() } });

        const result = await list("RM");

        expect(ResponseItemIssuanceSchema.safeParse(result).success).toBe(true);
        expect(result.items.map((row) => row.sku).sort()).toEqual([`${PREFIX}FO-A`, `${PREFIX}FO-B`]);
        expect(result.total).toBe(2);
        const empty = result.items.find((row) => row.sku === `${PREFIX}FO-B`);
        expect(empty).toMatchObject({ period_qtys: [], channels: [], total_qty: 0, locked_at: null, locked_by: null });
        expect(empty?.item_id).toBe(b.id);
    });

    test("the total_qty sort puts the item with issuance first in descending order and pages the rest", async () => {
        await seedRm(`${PREFIX}FO-B`);
        const a = await seedRm(`${PREFIX}FO-A`);
        await save("RM", a.id, SHOPEE, 12);

        const first = await list("RM", { sortBy: "total_qty", sortOrder: "desc", take: 1, page: 1 });
        const second = await list("RM", { sortBy: "total_qty", sortOrder: "desc", take: 1, page: 2 });

        expect(first.items.map((row) => row.sku)).toEqual([`${PREFIX}FO-A`]);
        expect(second.items.map((row) => row.sku)).toEqual([`${PREFIX}FO-B`]);
        expect(first.total).toBe(2);
    });

    test("the search matches the SKU and the name of an item without rows", async () => {
        await seedRm(`${PREFIX}FO-B`, `${PREFIX}Kertas Khusus`);
        await seedRm(`${PREFIX}FO-C`);

        expect((await list("RM", { search: `${PREFIX}FO-B` })).items.map((row) => row.sku)).toEqual([`${PREFIX}FO-B`]);
        expect((await list("RM", { search: "Kertas Khusus" })).items.map((row) => row.sku)).toEqual([`${PREFIX}FO-B`]);
    });

    test("a channel filter keeps only the RM items with rows in that channel, as main", async () => {
        const a = await seedRm(`${PREFIX}FO-A`);
        const b = await seedRm(`${PREFIX}FO-B`);
        await seedRm(`${PREFIX}FO-C`);
        await save("RM", a.id, SHOPEE, 5);
        await save("RM", b.id, TOKO, 7);

        const result = await list("RM", { channel_code: SHOPEE });

        expect(result.items.map((row) => row.sku)).toEqual([`${PREFIX}FO-A`]);
    });

    test("the FG list still shows only items with issuance", async () => {
        await setFgForecastActive(false);
        const withRows = await seedFg(`${PREFIX}FG-A`);
        await seedFg(`${PREFIX}FG-B`);
        await save("FG", withRows.id, SHOPEE, 3);

        expect((await list("FG")).items.map((row) => row.sku)).toEqual([`${PREFIX}FG-A`]);
    });
});

describe("S12e BR26: the RM rekap and the exports follow the screen", () => {
    test("the RM rekap of the month shows the item without rows as zero; the FG rekap does not", async () => {
        const a = await seedRm(`${PREFIX}FO-A`);
        await seedRm(`${PREFIX}FO-B`);
        await save("RM", a.id, SHOPEE, 4);
        const query = QueryItemIssuanceRekapSchema.parse({ year: CLOSED.year, month: CLOSED.month, search: PREFIX });

        const rekap = await rekapItemIssuance("RM", query);

        expect(rekap.items.map((row) => row.sku).sort()).toEqual([`${PREFIX}FO-A`, `${PREFIX}FO-B`]);
        expect(rekap.items.find((row) => row.sku === `${PREFIX}FO-B`)).toMatchObject({ channels: [], total_qty: 0 });
        await seedFg(`${PREFIX}FG-B`);
        expect((await rekapItemIssuance("FG", query)).items).toHaveLength(0);
    });

    test("the RM period print and rekap print hold the same rows as the screens", async () => {
        const a = await seedRm(`${PREFIX}FO-A`);
        await seedRm(`${PREFIX}FO-B`);
        await save("RM", a.id, SHOPEE, 4);

        const period = await reportIssuancePeriodRows("RM", { scope: "ALL", query: { start_year: CLOSED.year, start_month: CLOSED.month, end_year: CLOSED.year, end_month: CLOSED.month, search: PREFIX } }, "print");
        const rekap = await reportIssuanceRekapRows("RM", { scope: "ALL", query: { year: CLOSED.year, month: CLOSED.month, search: PREFIX } }, "print");

        expect(period.rows.map((row) => row.sku).sort()).toEqual([`${PREFIX}FO-A`, `${PREFIX}FO-B`]);
        expect(period.rows.find((row) => row.sku === `${PREFIX}FO-B`)).toMatchObject({ total_qty: 0 });
        expect(rekap.rows.map((row) => row.sku).sort()).toEqual([`${PREFIX}FO-A`, `${PREFIX}FO-B`]);
    });

    test("the RM period CSV and rekap CSV hold the item without rows with a zero total", async () => {
        const a = await seedRm(`${PREFIX}FO-A`);
        await seedRm(`${PREFIX}FO-B`);
        await save("RM", a.id, SHOPEE, 4);

        const period = (await reportIssuancePeriodCsv("RM", { scope: "ALL", query: { start_year: CLOSED.year, start_month: CLOSED.month, end_year: CLOSED.year, end_month: CLOSED.month, search: PREFIX } })).toString("utf8");
        const rekap = (await reportIssuanceRekapCsv("RM", { scope: "ALL", query: { year: CLOSED.year, month: CLOSED.month, search: PREFIX } })).toString("utf8");

        for (const csv of [period, rekap]) {
            expect(csv).toContain(`${PREFIX}FO-A`);
            const line = csv.split(/\r?\n/).find((row) => row.startsWith(`${PREFIX}FO-B`));
            expect(line).toBeDefined();
            expect(line!.split(",").slice(1).every((cell) => cell === "0" || cell === "")).toBe(true);
        }
    });
});
