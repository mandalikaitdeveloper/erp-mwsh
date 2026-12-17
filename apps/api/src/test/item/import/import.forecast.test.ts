import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_CSV_COLUMNS } from "@erp/shared/item/import/import.schema";
import prisma from "../../../config/prisma.js";
import { ForbiddenError } from "../../../lib/errors.js";
import { normalizeForecastGroupName } from "../../../lib/planning/settings.bootstrap.engine.js";
import { redisClient } from "../../../config/redis.js";
import * as importService from "../../../modules/application/item/import/import.service.js";
import { itemImportQueue } from "../../../modules/application/item/import/queue/item-import.queue.js";
import { processItemImportJob } from "../../../modules/application/item/import/queue/item-import.worker.js";
import type { SupplierReadAccess } from "../../../modules/application/item/item-supplier.service.js";

// S8 T13: the forecast columns of the FG item import (BR12; AC18). Real Postgres and Redis; the worker runs through `processItemImportJob`.
const PREFIX = "IFI-";
const UNIT = `${PREFIX}UNIT`;
// Own size: the production/recipe suites seed PRD- FGs of size 9961 and leave them to the global reset (#890).
const SIZE = 9973;
const ACTOR = "item-import-forecast@test.local";
const ACCESS: SupplierReadAccess = { general: true, fragrance: true };
const DENIED = "Tidak punya izin mengubah forecast.";
const UNKNOWN = "Grup forecast tidak ditemukan.";
const OTHER_GROUP = "Item sudah berada di grup lain.";

type Cells = Record<string, string>;
const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
const fileOf = (rows: Cells[]): string =>
    [ITEM_CSV_COLUMNS.FG.join(","), ...rows.map((values) => ITEM_CSV_COLUMNS.FG.map((column) => cell(values[column] ?? "")).join(","))].join("\n");
const row = (sku: string, extra: Cells = {}): Cells => ({
    SKU: sku, NAME: `${PREFIX}Item`, CATEGORY: `${PREFIX}Cat`, UNIT, STATUS: "ACTIVE", OTHERS: "FALSE", SIZE: String(SIZE), GENDER: "WOMEN", ...extra,
});

async function cleanup(): Promise<void> {
    const groups = await prisma.forecastGroup.findMany({ where: { name: { startsWith: PREFIX } }, select: { id: true } });
    await prisma.forecastConfigHistory.deleteMany({ where: { group_id: { in: groups.map((group) => group.id) } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.forecastGroup.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
}
const seedGroup = (name: string) => prisma.forecastGroup.create({ data: { name: `${PREFIX}${name}`, name_key: normalizeForecastGroupName(`${PREFIX}${name}`) } });
const preview = (rows: Cells[], forecastAccess: boolean) => importService.preview("FG", Buffer.from(fileOf(rows)), ACTOR, ACCESS, forecastAccess);
const run = async (rows: Cells[], forecastAccess = true) => {
    const result = await preview(rows, forecastAccess);
    await importService.execute("FG", result.import_id, ACTOR, "update", ACCESS, forecastAccess);
    await processItemImportJob((await itemImportQueue.getJob(result.import_id))!);
    return { result, status: await importService.getStatus("FG", result.import_id, ACTOR) };
};
const paramOf = (sku: string) => prisma.finishGoodForecastParam.findFirst({ where: { item: { sku } }, include: { forecast_group: true } });

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("FG item import: forecast columns", () => {
    test("AC18 an unknown group name is a preview row error", async () => {
        const result = await preview([row(`${PREFIX}A1`, { "FORECAST GROUP": `${PREFIX}NOPE` }), row(`${PREFIX}A2`)], true);
        expect(result.rows.map((entry) => [entry.sku, entry.result, entry.errors])).toEqual([
            [`${PREFIX}A1`, "error", [UNKNOWN]],
            [`${PREFIX}A2`, "create", []],
        ]);
    });

    test("a filled forecast cell without the forecast keys is a row error; a row without one passes", async () => {
        await seedGroup("G1");
        const result = await preview([
            row(`${PREFIX}B1`, { "FORECAST GROUP": `${PREFIX}G1` }),
            row(`${PREFIX}B2`, { "Z VALUE": "2" }),
            row(`${PREFIX}B3`),
        ], false);
        expect(result.rows.map((entry) => [entry.result, entry.errors])).toEqual([["error", [DENIED]], ["error", [DENIED]], ["create", []]]);
    });

    test("the group name matches without case and the worker writes the group, z value, lead time, and safety", async () => {
        const group = await seedGroup("G2");
        const { status } = await run([row(`${PREFIX}C1`, { "FORECAST GROUP": `${PREFIX}g2`, "Z VALUE": "1.96", "FORECAST LEAD TIME": "45", SAFETY: "12.5" })]);
        expect(status).toMatchObject({ state: "completed", created: 1, failed: 0 });
        const param = await paramOf(`${PREFIX}C1`);
        expect(param).toMatchObject({ forecast_group_id: group.id, item_type: "FG", lead_time: 45 });
        expect([Number(param?.z_value), Number(param?.safety_percentage)]).toEqual([1.96, 12.5]);
        expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } })).version).toBe(group.version + 1);
        expect(await prisma.forecastConfigHistory.count({ where: { group_id: group.id } })).toBe(1);
    });

    test("a row without forecast cells still gets the default parameter row; an update keeps the stored values", async () => {
        await run([row(`${PREFIX}D1`)]);
        const created = await paramOf(`${PREFIX}D1`);
        expect([Number(created?.z_value), created?.lead_time, Number(created?.safety_percentage), created?.forecast_group_id]).toEqual([1.65, 30, 0, null]);
        await run([row(`${PREFIX}D1`, { "Z VALUE": "2.2" })]);
        await run([row(`${PREFIX}D1`)]);
        const kept = await paramOf(`${PREFIX}D1`);
        expect([Number(kept?.z_value), kept?.lead_time]).toEqual([2.2, 30]);
    });

    test("an item in another group is a row error, in preview and in the worker", async () => {
        const first = await seedGroup("G3");
        await seedGroup("G4");
        await run([row(`${PREFIX}E1`, { "FORECAST GROUP": `${PREFIX}G3` })]);
        const again = await preview([row(`${PREFIX}E1`, { "FORECAST GROUP": `${PREFIX}G4` })], true);
        expect(again.rows[0]).toMatchObject({ result: "error", errors: [OTHER_GROUP] });
        expect((await paramOf(`${PREFIX}E1`))?.forecast_group_id).toBe(first.id);
    });

    test("a group deleted after the preview is a row error of the run, not a failed batch", async () => {
        const group = await seedGroup("G5");
        const result = await preview([row(`${PREFIX}F1`, { "FORECAST GROUP": `${PREFIX}G5` }), row(`${PREFIX}F2`)], true);
        await prisma.forecastGroup.delete({ where: { id: group.id } });
        await importService.execute("FG", result.import_id, ACTOR, "update", ACCESS, true);
        await processItemImportJob((await itemImportQueue.getJob(result.import_id))!);
        const status = await importService.getStatus("FG", result.import_id, ACTOR);
        expect(status).toMatchObject({ state: "completed", created: 1, failed: 1 });
        expect(status.errors[0]?.message).toBe(UNKNOWN);
    });

    test("execute without the forecast keys is 403 when the preview holds a forecast cell", async () => {
        await seedGroup("G6");
        const result = await preview([row(`${PREFIX}G1`, { "FORECAST GROUP": `${PREFIX}G6` })], true);
        await expect(importService.execute("FG", result.import_id, ACTOR, "update", ACCESS, false)).rejects.toBeInstanceOf(ForbiddenError);
    });
});
