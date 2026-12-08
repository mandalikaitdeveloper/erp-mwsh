import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemIssuanceImportPreviewSchema } from "@erp/shared/item/issuance/import/import.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { itemIssuanceImportQueue } from "../../../modules/application/item/issuance/import/queue/issuance-import.queue.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../forecast/rm/forecast-setting.snapshot.js";
import { setFgForecastActive } from "./issuance-mode.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T8: BR3 on the item issuance routes while FG Forecast is active (AC7, AC8, AC10; AB1).

const PREFIX = "IIMR-";
const BASE = "/api/app/item/issuance";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9965;
const PERIOD = { year: 2026, month: 10 };
const CHANNEL = `${PREFIX}ALL`;
const ACTOR = "item-issuance-mode-routes@test.local";
const MISSING_ID = "00000000-0000-4000-8000-000000000000";

const mint = (perms: string[]) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });
const tokens: Record<string, string> = {};

const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: false } }, ACTOR);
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
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    const keys = await redisClient.keys("item-issuance-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemIssuanceImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

// L361: save the singleton settings row first and restore it after the file.
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    for (const type of ["fg", "rm"]) {
        tokens[`${type}Write`] = await mint([`item:${type}-issuance:read`, `item:${type}-issuance:write`]);
        tokens[`${type}Lock`] = await mint([`item:${type}-issuance:read`, `item:${type}-issuance:lock`]);
        tokens[`${type}Import`] = await mint([`item:${type}-issuance:import`]);
        tokens[`${type}Export`] = await mint([`item:${type}-issuance:read`, `item:${type}-issuance:export`]);
    }
});
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});
beforeEach(async () => {
    await cleanup();
    await setFgForecastActive(false);
    await prisma.issuanceChannel.create({ data: { code: CHANNEL, name: "All", created_by: ACTOR } });
});

const saveBody = (itemId: string, qty = 5) => ({ item_id: itemId, ...PERIOD, channels: [{ channel_code: CHANNEL, qty }] });
const lockBody = (itemId: string, action: "lock" | "unlock") => ({ item_id: itemId, ...PERIOD, action });
const put = (type: string, token: string, body: unknown) =>
    app.request(`${BASE}/${type}`, { method: "PUT", headers: json(token), body: JSON.stringify(body) });
const post = (path: string, token: string, body: unknown) =>
    app.request(`${BASE}/${path}`, { method: "POST", headers: json(token), body: JSON.stringify(body) });
const upload = (type: string, token: string, sku: string) => {
    const form = new FormData();
    form.append("file", new File([`SKU,QTY\n${sku},5\n`], "issuance.csv", { type: "text/csv" }));
    form.append("year", String(PERIOD.year));
    form.append("month", String(PERIOD.month));
    form.append("channel_code", CHANNEL);
    return app.request(`${BASE}/${type}/import/preview`, { method: "POST", headers: auth(token), body: form });
};
const execute = (type: string, token: string, importId: string) => post(`${type}/import/execute`, token, { import_id: importId });
const logCount = () => prisma.loggingActivity.count({ where: { email: ACTOR } });
const codeOf = async (response: Response) => ((await response.json()) as { code?: string }).code;

describe("RM item issuance routes while FG Forecast is active (AC7, AB1)", () => {
    test("AC7 save and lock answer 409 RM_ISSUANCE_DISABLED, change no row, and write no log row", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await put("rm", tokens.rmWrite!, saveBody(rm.id));
        await setFgForecastActive(true);

        const saved = await put("rm", tokens.rmWrite!, saveBody(rm.id, 99));
        const locked = await post("rm/lock", tokens.rmLock!, lockBody(rm.id, "lock"));
        const unlocked = await post("rm/lock", tokens.rmLock!, lockBody(rm.id, "unlock"));

        expect([saved.status, locked.status, unlocked.status]).toEqual([409, 409, 409]);
        expect([await codeOf(saved), await codeOf(locked), await codeOf(unlocked)]).toEqual(Array(3).fill("RM_ISSUANCE_DISABLED"));
        const [row] = await prisma.itemIssuance.findMany({ where: { item_id: rm.id } });
        expect([Number(row!.qty), row!.locked_at]).toEqual([5, null]);
        expect(await logCount()).toBe(1);
    });

    test("AB1 a valid token with the menu hidden still gets 409 before the item lookup and the period check", async () => {
        await setFgForecastActive(true);

        const unknown = await put("rm", tokens.rmWrite!, saveBody(MISSING_ID));
        const open = await put("rm", tokens.rmWrite!, { item_id: MISSING_ID, year: 2026, month: 11, channels: [{ channel_code: CHANNEL, qty: 1 }] });
        const lockUnknown = await post("rm/lock", tokens.rmLock!, lockBody(MISSING_ID, "lock"));

        expect([unknown.status, open.status, lockUnknown.status]).toEqual([409, 409, 409]);
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } } } })).toBe(0);
    });

    test("AC7 import preview answers 409 RM_ISSUANCE_DISABLED and caches nothing", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await setFgForecastActive(true);

        const response = await upload("rm", tokens.rmImport!, rm.sku);

        expect(response.status).toBe(409);
        expect(await codeOf(response)).toBe("RM_ISSUANCE_DISABLED");
        expect(await redisClient.keys("item-issuance-import:*")).toEqual([]);
        expect(await logCount()).toBe(0);
    });

    test("AC7 import execute answers 409 RM_ISSUANCE_DISABLED, queues no job, and writes no row", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        const preview = ResponseItemIssuanceImportPreviewSchema.parse(
            ((await (await upload("rm", tokens.rmImport!, rm.sku)).json()) as { data: unknown }).data,
        );
        await setFgForecastActive(true);

        const response = await execute("rm", tokens.rmImport!, preview.import_id);

        expect(response.status).toBe(409);
        expect(await codeOf(response)).toBe("RM_ISSUANCE_DISABLED");
        expect(await itemIssuanceImportQueue.getJob(preview.import_id)).toBeUndefined();
        expect(await prisma.itemIssuance.count({ where: { item_id: rm.id } })).toBe(0);
    });

    test("AC8 the RM list, rekap, and CSV exports answer 200", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`);
        await put("rm", tokens.rmWrite!, saveBody(rm.id));
        await setFgForecastActive(true);
        const period = { start_year: 2026, start_month: 10, end_year: 2026, end_month: 10, search: PREFIX };

        const responses = await Promise.all([
            app.request(`${BASE}/rm?start_year=2026&start_month=10&end_year=2026&end_month=10&search=${PREFIX}`, { headers: auth(tokens.rmWrite!) }),
            app.request(`${BASE}/rm/rekap?year=2026&month=10&search=${PREFIX}`, { headers: auth(tokens.rmWrite!) }),
            post("rm/report/csv", tokens.rmExport!, { scope: "ALL", query: period }),
            post("rm/rekap/report/csv", tokens.rmExport!, { scope: "ALL", query: { ...PERIOD, search: PREFIX } }),
        ]);

        expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    });

    test("AC10 an FG save, lock, and import preview are not affected", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await setFgForecastActive(true);

        const saved = await put("fg", tokens.fgWrite!, saveBody(fg.id, 9));
        const locked = await post("fg/lock", tokens.fgLock!, lockBody(fg.id, "lock"));
        const previewed = await upload("fg", tokens.fgImport!, fg.sku);

        expect([saved.status, locked.status, previewed.status]).toEqual([200, 200, 200]);
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(1);
    });
});
