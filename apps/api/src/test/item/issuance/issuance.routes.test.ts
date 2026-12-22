import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ResponseItemIssuanceEntryFgSchema,
    ResponseItemIssuanceLockSchema,
    ResponseItemIssuanceLookupSchema,
    ResponseItemIssuanceRekapSchema,
    ResponseItemIssuanceSchema,
    ResponseSaveItemIssuanceFgSchema,
} from "@erp/shared/item/issuance/issuance.schema";
import { latestClosedPeriod, shiftYearMonth } from "@erp/shared/lib/period-month";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../forecast/rm/forecast-setting.snapshot.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { setFgForecastActive } from "./issuance-mode.fixture.js";

// T7: item issuance routes (BR2, BR6, BR14, BR17; AC9, AC22, AC23, AC26; AB1).

const PREFIX = "IIR-";
const BASE = "/api/app/item/issuance";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9962;
const PERIOD = { year: 2026, month: 10 };
const SHOPEE = `${PREFIX}SHOPEE`;
const WRITER_EMAIL = "item-iss-writer@test.local";
const LOCKER_EMAIL = "item-iss-locker@test.local";
const ZERO_ID = "00000000-0000-4000-8000-000000000000";

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = (token: string) => ({ ...auth(token), "Content-Type": "application/json" });

const tokens = { fgRead: "", fgWrite: "", fgWriteOnly: "", fgLock: "", rmRead: "", rmWrite: "", channelManage: "" };

const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, "seed@test.local");
const seedRm = (sku: string, isOthers = true) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, "seed@test.local");

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [WRITER_EMAIL, LOCKER_EMAIL] } } });
}

// RM writes need FG Forecast inactive (BR3). The settings row is a singleton: save it, restore it after (L361).
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    await setFgForecastActive(false);
    tokens.fgRead = await mint(["item:fg-issuance:read"], "item-iss-reader@test.local");
    tokens.fgWrite = await mint(["item:fg-issuance:read", "item:fg-issuance:write"], WRITER_EMAIL);
    tokens.fgWriteOnly = await mint(["item:fg-issuance:write"], WRITER_EMAIL);
    tokens.fgLock = await mint(["item:fg-issuance:read", "item:fg-issuance:lock"], LOCKER_EMAIL);
    tokens.rmRead = await mint(["item:rm-issuance:read"], "item-iss-rm-reader@test.local");
    tokens.rmWrite = await mint(["item:rm-issuance:read", "item:rm-issuance:write"], WRITER_EMAIL);
    tokens.channelManage = await mint(["inventory:issuance-channel:manage"], "item-iss-channel@test.local");
});

beforeEach(async () => {
    await cleanup();
    await prisma.issuanceChannel.create({ data: { code: SHOPEE, name: "Shopee", created_by: "seed@test.local" } });
});
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

const saveBody = (itemId: string, qty = 5) => ({ item_id: itemId, ...PERIOD, channels: [{ channel_code: SHOPEE, qty }] });
const lockBody = (itemId: string, action: "lock" | "unlock") => ({ item_id: itemId, ...PERIOD, action });
const put = (type: string, token: string, body: unknown) =>
    app.request(`${BASE}/${type}`, { method: "PUT", headers: json(token), body: JSON.stringify(body) });
const post = (path: string, token: string, body: unknown) =>
    app.request(`${BASE}/${path}`, { method: "POST", headers: json(token), body: JSON.stringify(body) });
const logCount = (email: string) => prisma.loggingActivity.count({ where: { email } });

describe("item issuance routes: 401 and 403", () => {
    test("AC22 answers 401 without a token on every route of both types", async () => {
        const calls = ["fg", "rm"].flatMap((type) => [
            app.request(`${BASE}/${type}`),
            app.request(`${BASE}/${type}/rekap?year=2026&month=10`),
            app.request(`${BASE}/${type}/entry?item_id=${ZERO_ID}&year=2026&month=10`),
            app.request(`${BASE}/${type}/items`),
            app.request(`${BASE}/${type}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" }),
            app.request(`${BASE}/${type}/lock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
        ]);

        const statuses = (await Promise.all(calls)).map((response) => response.status);

        expect(statuses).toEqual(Array(12).fill(401));
    });

    test("AC22 answers 403 on the FG list for a token with item:rm-issuance:read only", async () => {
        const response = await app.request(`${BASE}/fg`, { headers: auth(tokens.rmRead) });

        expect(response.status).toBe(403);
    });

    test("BR14 answers 403 on the RM routes for a token with FG keys", async () => {
        const rm = await seedRm(`${PREFIX}RM-1`);

        const statuses = [
            (await app.request(`${BASE}/rm`, { headers: auth(tokens.fgWrite) })).status,
            (await app.request(`${BASE}/rm/items`, { headers: auth(tokens.fgWrite) })).status,
            (await put("rm", tokens.fgWrite, saveBody(rm.id))).status,
            (await post("rm/lock", tokens.fgLock, lockBody(rm.id, "lock"))).status,
        ];

        expect(statuses).toEqual([403, 403, 403, 403]);
    });

    test("AC23 answers 403 on lock for a token with read and write but not lock", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await post("fg/lock", tokens.fgWrite, lockBody(fg.id, "lock"));

        expect(response.status).toBe(403);
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(0);
    });

    test("answers 403 on save for a token with read only", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await put("fg", tokens.fgRead, saveBody(fg.id));

        expect(response.status).toBe(403);
    });
});

describe("item issuance routes: reads", () => {
    test("answers 200 with a contract body on list, rekap, entry, and items for the exact keys", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await put("fg", tokens.fgWrite, saveBody(fg.id, 7));

        const list = await app.request(`${BASE}/fg?start_year=2026&start_month=10&end_year=2026&end_month=10`, { headers: auth(tokens.fgRead) });
        const rekap = await app.request(`${BASE}/fg/rekap?year=2026&month=10`, { headers: auth(tokens.fgRead) });
        const entry = await app.request(`${BASE}/fg/entry?item_id=${fg.id}&year=2026&month=10`, { headers: auth(tokens.fgWrite) });
        const items = await app.request(`${BASE}/fg/items?search=${PREFIX}`, { headers: auth(tokens.fgWrite) });

        expect([list.status, rekap.status, entry.status, items.status]).toEqual([200, 200, 200, 200]);
        const listBody = ResponseItemIssuanceSchema.parse(((await list.json()) as { data: unknown }).data);
        expect(listBody.items.map((row) => row.sku)).toEqual([`${PREFIX}GOR-30`]);
        expect(ResponseItemIssuanceRekapSchema.safeParse(((await rekap.json()) as { data: unknown }).data).success).toBe(true);
        expect(ResponseItemIssuanceEntryFgSchema.safeParse(((await entry.json()) as { data: unknown }).data).success).toBe(true);
        expect(z.array(ResponseItemIssuanceLookupSchema).parse(((await items.json()) as { data: unknown }).data)).toHaveLength(1);
    });

    test("AC4, BR2: the list and the rekap of FG and RM answer 200 at take 500 and 422 at take 501", async () => {
        const tokenOf = { fg: tokens.fgRead, rm: tokens.rmRead };
        const queries = {
            list: "start_year=2026&start_month=10&end_year=2026&end_month=10",
            rekap: "year=2026&month=10",
        };

        for (const type of ["fg", "rm"] as const) {
            for (const [kind, query] of Object.entries(queries)) {
                const path = kind === "list" ? `${BASE}/${type}` : `${BASE}/${type}/rekap`;
                const ok = await app.request(`${path}?${query}&take=500`, { headers: auth(tokenOf[type]) });
                const over = await app.request(`${path}?${query}&take=501`, { headers: auth(tokenOf[type]) });

                expect([type, kind, ok.status, over.status]).toEqual([type, kind, 200, 422]);
                expect(((await ok.json()) as { data: { take: number } }).data.take).toBe(500);
            }
        }
    });

    test("answers 422 for an invalid query", async () => {
        const response = await app.request(`${BASE}/fg/rekap?year=1999&month=10`, { headers: auth(tokens.fgRead) });

        expect(response.status).toBe(422);
    });

    test("answers 403 on entry and items for a token with read only", async () => {
        const entry = await app.request(`${BASE}/fg/entry?item_id=${ZERO_ID}&year=2026&month=10`, { headers: auth(tokens.fgRead) });
        const items = await app.request(`${BASE}/fg/items`, { headers: auth(tokens.fgRead) });

        expect([entry.status, items.status]).toEqual([403, 403]);
    });
});

describe("item issuance routes: save and lock", () => {
    test("saves one record and writes one CREATE row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await put("fg", tokens.fgWrite, saveBody(fg.id, 9));

        expect(response.status).toBe(200);
        const data = ResponseSaveItemIssuanceFgSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(data.updated).toBe(1);
        expect(await prisma.itemIssuance.count({ where: { item_id: fg.id } })).toBe(1);
        expect(await logCount(WRITER_EMAIL)).toBe(1);
    });

    test("AC4 saves 300 for an RM item with Others off and the rekap of the period shows 300", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`, false);

        const response = await put("rm", tokens.rmWrite, saveBody(rm.id, 300));
        const rekap = await app.request(`${BASE}/rm/rekap?year=2026&month=10&search=${PREFIX}PKG`, { headers: auth(tokens.rmWrite) });

        expect(response.status).toBe(200);
        expect(((await response.json()) as { data: { updated: number } }).data.updated).toBe(1);
        const rows = ResponseItemIssuanceRekapSchema.parse(((await rekap.json()) as { data: unknown }).data).items;
        expect(rows.map((row) => [row.sku, row.total_qty])).toEqual([[`${PREFIX}PKG-BOX-50`, 300]]);
    });

    test("AC6 answers 400 PERIOD_NOT_CLOSED for an RM item with Others off in an open month, and stores nothing", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`, false);
        const open = shiftYearMonth(latestClosedPeriod(), 1);

        const response = await put("rm", tokens.rmWrite, { item_id: rm.id, ...open, channels: [{ channel_code: SHOPEE, qty: 5 }] });

        expect(response.status).toBe(400);
        expect(((await response.json()) as { code: string }).code).toBe("PERIOD_NOT_CLOSED");
        expect(await prisma.itemIssuance.count({ where: { item_id: rm.id } })).toBe(0);
    });

    test("AB1 answers 404 for an RM item id on the FG save and stores nothing", async () => {
        const rm = await seedRm(`${PREFIX}RM-1`);

        const response = await put("fg", tokens.fgWriteOnly, saveBody(rm.id));

        expect(response.status).toBe(404);
        expect(((await response.json()) as { code: string }).code).toBe("ITEM_NOT_FOUND");
        expect(await prisma.itemIssuance.count({ where: { item_id: rm.id } })).toBe(0);
        expect(await logCount(WRITER_EMAIL)).toBe(0);
    });

    test("answers 422 for an FG qty with decimals and writes no log row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);

        const response = await put("fg", tokens.fgWrite, saveBody(fg.id, 1.5));

        expect(response.status).toBe(422);
        expect(await logCount(WRITER_EMAIL)).toBe(0);
    });

    test("AC26 writes exactly one log row for each of lock and unlock", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await put("fg", tokens.fgWrite, saveBody(fg.id));

        const locked = await post("fg/lock", tokens.fgLock, lockBody(fg.id, "lock"));
        const afterLock = await logCount(LOCKER_EMAIL);
        const unlocked = await post("fg/lock", tokens.fgLock, lockBody(fg.id, "unlock"));
        const afterUnlock = await logCount(LOCKER_EMAIL);

        expect(locked.status).toBe(200);
        expect(ResponseItemIssuanceLockSchema.parse(((await locked.json()) as { data: unknown }).data)).toEqual({ affected: 1 });
        expect(unlocked.status).toBe(200);
        expect([afterLock, afterUnlock]).toEqual([1, 2]);
    });

    test("answers 409 ISSUANCE_LOCKED on a save over a locked record", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await put("fg", tokens.fgWrite, saveBody(fg.id));
        await post("fg/lock", tokens.fgLock, lockBody(fg.id, "lock"));

        const response = await put("fg", tokens.fgWrite, saveBody(fg.id, 20));

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("ISSUANCE_LOCKED");
    });

    test("answers 404 on lock for an RM item id on the FG route", async () => {
        const rm = await seedRm(`${PREFIX}RM-1`);

        const response = await post("fg/lock", tokens.fgLock, lockBody(rm.id, "lock"));

        expect(response.status).toBe(404);
        expect(await logCount(LOCKER_EMAIL)).toBe(0);
    });
});

describe("item issuance routes: channel master", () => {
    test("AC9 answers 409 CHANNEL_HAS_ISSUANCES when a channel has an item issuance record", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await put("fg", tokens.fgWrite, saveBody(fg.id));
        const channel = await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: SHOPEE } });

        const response = await app.request(`/api/app/item/issuance/channels/${channel.id}`, {
            method: "DELETE",
            headers: auth(tokens.channelManage),
        });

        expect(response.status).toBe(409);
        expect(((await response.json()) as { code: string }).code).toBe("CHANNEL_HAS_ISSUANCES");
        expect(await prisma.issuanceChannel.count({ where: { code: SHOPEE } })).toBe(1);
    });

    test("BR6 answers 200 on the channel list and detail for item:fg-issuance:read and item:rm-issuance:read", async () => {
        const channel = await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: SHOPEE } });
        const url = "/api/app/item/issuance/channels";

        const statuses = [
            (await app.request(url, { headers: auth(tokens.fgRead) })).status,
            (await app.request(`${url}/${channel.id}`, { headers: auth(tokens.fgRead) })).status,
            (await app.request(url, { headers: auth(tokens.rmRead) })).status,
            (await app.request(`${url}/${channel.id}`, { headers: auth(tokens.rmRead) })).status,
        ];

        expect(statuses).toEqual([200, 200, 200, 200]);
    });

    test("S01 answers 200 on the channel list and detail for a token with only a write or import key", async () => {
        const channel = await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: SHOPEE } });
        const url = "/api/app/item/issuance/channels";
        const fgWriteOnly = tokens.fgWriteOnly;
        const rmImportOnly = await mint(["item:rm-issuance:import"], "item-iss-rm-importer@test.local");

        const statuses = [
            (await app.request(url, { headers: auth(fgWriteOnly) })).status,
            (await app.request(`${url}/${channel.id}`, { headers: auth(fgWriteOnly) })).status,
            (await app.request(url, { headers: auth(rmImportOnly) })).status,
            (await app.request(`${url}/${channel.id}`, { headers: auth(rmImportOnly) })).status,
        ];

        expect(statuses).toEqual([200, 200, 200, 200]);
    });

    test("S01 answers 403 on the channel list for a token with only a lock key", async () => {
        const fgLockOnly = await mint(["item:fg-issuance:lock"], "item-iss-lock-only@test.local");

        const response = await app.request("/api/app/item/issuance/channels", { headers: auth(fgLockOnly) });

        expect(response.status).toBe(403);
    });
});
