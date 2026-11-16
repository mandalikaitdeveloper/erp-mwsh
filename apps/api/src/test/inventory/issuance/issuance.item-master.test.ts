import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../config/prisma.js";
import { ImportCacheService } from "../../../lib/utils/import.cache.js";
import * as fgIssuance from "../../../modules/application/inventory/issuance/fg/issuance.service.js";
import * as rmIssuance from "../../../modules/application/inventory/issuance/rm/issuance.service.js";
import * as fgImport from "../../../modules/application/inventory/issuance/fg/import/import.service.js";
import * as rmImport from "../../../modules/application/inventory/issuance/rm/import/import.service.js";
import { processFGIssuanceImportJob } from "../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.js";
import { processRMIssuanceImportJob } from "../../../modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.js";
import { deleteItemLeftovers, deleteItems, seedItem, type SeedItemInput } from "../fg/fg-item.fixture.js";

/*
 * Plan T8: issuance on the item master (api.md "/inventory/issuance/*", IM1b, IM4, IM9, AB8, D12, N3, N6).
 * Both menus read and write item_issuances. Every writer locks the item first (lib/item-lock.ts), then reads
 * the roles. The PENDING block is gone: every ItemStatus accepts issuance (flow.md "Effects").
 */

const PREFIX = "ISSIM8-";
const SLUG = "issim8-";
const ACTOR = "issim8@test.local";
const CHANNEL = "ISSIM8_A";
const { year, month } = latestClosedPeriod();

let channelId: number;
const ids: Record<string, string> = {};
const skus: Record<string, string> = {};

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
};

const seed = async (key: string, input: Omit<SeedItemInput, "sku" | "slug">) => {
    const item = await seedItem({ sku: `${PREFIX}${key}`, slug: `${SLUG}${key.toLowerCase()}`, ...input });
    ids[key] = item.id;
    skus[key] = item.sku;
    return item;
};

beforeAll(async () => {
    await cleanup();
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISSIM8_" } } });
    channelId = (await prisma.issuanceChannel.create({ data: { code: CHANNEL, name: "Issim8 A", created_by: ACTOR } })).id;
});

beforeEach(async () => {
    await cleanup();
    await seed("FGONLY", { roles: ["FG"] });
    await seed("FGDISC", { roles: ["FG"], status: "DISCONTINUE" });
    await seed("FGNEW", { roles: ["FG"], status: "NEW_LAUNCHING" });
    await seed("RMONLY", { roles: ["RM"], is_others: true });
    await seed("DUAL", { roles: ["FG", "RM"], is_others: true });
    await seed("TRASH", { roles: ["FG"], deleted_at: new Date() });
    await seed("GENERAL", { roles: [] });
    const removed = await seed("FGREMOVED", { roles: ["FG", "RM"] });
    await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });
});

afterAll(async () => {
    await cleanup();
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISSIM8_" } } });
});

const fgBody = (key: string, qty = 7) => ({ fg_slug: `${SLUG}${key.toLowerCase()}`, year, month, channels: [{ channel_code: CHANNEL, qty }] });
const rmBody = (key: string, qty: number) => ({ rm_slug: `${SLUG}${key.toLowerCase()}`, year, month, channels: [{ channel_code: CHANNEL, qty }] });
const stored = (key: string) => prisma.itemIssuance.findMany({ where: { item_id: ids[key]! } });

describe("FG issuance writes item_issuances (T8)", () => {
    test("every status takes an issuance: DISCONTINUE and NEW_LAUNCHING are not blocked (the PENDING block is gone, D12)", async () => {
        for (const key of ["FGONLY", "FGDISC", "FGNEW"]) {
            const result = await fgIssuance.bulkUpsert(fgBody(key), ACTOR);
            expect(result.items[0]?.fg_sku).toBe(skus[key]!);
            const rows = await stored(key);
            expect(rows).toHaveLength(1);
            expect(Number(rows[0]!.qty)).toBe(7);
        }
    });

    test("a legacy FG slug resolves to the item (IM21)", async () => {
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "FG", source_slug: `${SLUG}old-fg`, source_code: "OLD", item_id: ids.FGONLY! } });

        const result = await fgIssuance.bulkUpsert({ ...fgBody("FGONLY"), fg_slug: `${SLUG}old-fg` }, ACTOR);

        expect(result.items[0]?.fg_slug).toBe(`${SLUG}fgonly`);
        expect(await stored("FGONLY")).toHaveLength(1);
    });

    test.each(["RMONLY", "TRASH", "GENERAL", "FGREMOVED"])("%s is not an FG menu item: 404 ITEM_NOT_FOUND and nothing is written", async (key) => {
        await expect(fgIssuance.bulkUpsert(fgBody(key), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        await expect(fgIssuance.lock({ fg_slug: `${SLUG}${key.toLowerCase()}`, year, month, action: "lock" }, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await stored(key)).toHaveLength(0);
    });

    test("the write waits for a held item lock and runs after it is released (IM4, N3)", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${ids.FGONLY!} FOR UPDATE`;
            locked();
            await held;
        });
        await lockTaken;
        let settled = false;
        const write = fgIssuance.bulkUpsert(fgBody("FGONLY"), ACTOR).finally(() => { settled = true; });

        await Bun.sleep(400);
        expect(settled).toBe(false);
        release();
        await holder;
        await write;

        expect(await stored("FGONLY")).toHaveLength(1);
    });

    test("the write sees a role removed while it waited for the lock", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${ids.FGONLY!} FOR UPDATE`;
            locked();
            await held;
            await tx.finishGoodDetail.update({ where: { item_id: ids.FGONLY! }, data: { removed_at: new Date() } });
        });
        await lockTaken;
        const write = fgIssuance.bulkUpsert(fgBody("FGONLY"), ACTOR);
        const outcome = write.then(() => "written", (error: { code?: string }) => error.code);

        await Bun.sleep(300);
        release();
        await holder;

        expect(await outcome).toBe("ITEM_NOT_FOUND");
        expect(await stored("FGONLY")).toHaveLength(0);
    });

    test("list and rekap name the item by SKU and hide Trash and removed-role items", async () => {
        for (const key of ["FGONLY", "TRASH", "FGREMOVED"]) {
            await prisma.itemIssuance.create({ data: { item_id: ids[key]!, channel_id: channelId, year, month, qty: 3, created_by: ACTOR } });
        }

        const list = await fgIssuance.list({ search: PREFIX, start_year: year, start_month: month, end_year: year, end_month: month });
        const rekap = await fgIssuance.rekap({ year, month, search: PREFIX });

        expect(list.items.map((item) => item.fg_sku)).toEqual([skus.FGONLY!]);
        expect(rekap.items.map((item) => item.fg_sku)).toEqual([skus.FGONLY!]);
        expect(list.total).toBe(1);
    });
});

describe("RM issuance writes item_issuances (T8)", () => {
    test("an item with the FG role takes whole quantities only: 2.5 is 422 STOCK_QTY_NOT_WHOLE and nothing is written (IM9)", async () => {
        await expect(rmIssuance.bulkUpsert(rmBody("DUAL", 2.5), ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_QTY_NOT_WHOLE" });
        expect(await stored("DUAL")).toHaveLength(0);

        await rmIssuance.bulkUpsert(rmBody("DUAL", 3), ACTOR);
        expect(await stored("DUAL")).toHaveLength(1);
    });

    test("an RM-only item keeps two decimals", async () => {
        const result = await rmIssuance.bulkUpsert(rmBody("RMONLY", 1.25), ACTOR);

        expect(result.items[0]?.rm_sku).toBe(skus.RMONLY!);
        expect(Number((await stored("RMONLY"))[0]!.qty)).toBe(1.25);
    });

    test.each(["FGONLY", "TRASH", "GENERAL"])("%s is not an RM menu item: 404 ITEM_NOT_FOUND", async (key) => {
        await expect(rmIssuance.bulkUpsert(rmBody(key, 1), ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await stored(key)).toHaveLength(0);
    });

    test("a fractional row for an item that gained the FG role is refused after the lock, even when the preview passed", async () => {
        await prisma.itemIssuance.deleteMany({ where: { item_id: ids.DUAL! } });
        await prisma.finishGoodDetail.update({ where: { item_id: ids.DUAL! }, data: { removed_at: new Date() } });
        const importId = crypto.randomUUID();
        await ImportCacheService.save("rm:issuance:import", importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, created_at: Date.now(),
            rows: [{ rm_slug: `${SLUG}dual`, sku: skus.DUAL!, qty: 2.5, errors: [] }],
        }, ACTOR);
        await prisma.finishGoodDetail.update({ where: { item_id: ids.DUAL! }, data: { removed_at: null } });

        const result = await processRMIssuanceImportJob({
            data: { import_id: importId, actorEmail: ACTOR, year, month, channel_code: CHANNEL },
            updateProgress: async () => undefined,
        });

        expect(result.applied).toBe(0);
        expect(result.skipped).toBe(1);
        expect(result.warnings.join(" ")).toContain(skus.DUAL!);
        expect(await stored("DUAL")).toHaveLength(0);
        await ImportCacheService.remove("rm:issuance:import", importId);
    });
});

describe("issuance export headers (IM1b)", () => {
    test("the FG and RM CSV carry the header SKU", async () => {
        await prisma.itemIssuance.createMany({ data: [
            { item_id: ids.FGONLY!, channel_id: channelId, year, month, qty: 4, created_by: ACTOR },
            { item_id: ids.RMONLY!, channel_id: channelId, year, month, qty: 4.5, created_by: ACTOR },
        ] });

        const fg = (await fgIssuance.reportCsv({ scope: "ALL", query: { search: PREFIX, start_year: year, start_month: month, end_year: year, end_month: month } })).toString("utf8");
        const rm = (await rmIssuance.exportRekapCsv({ year, month, search: PREFIX })).toString("utf8");

        expect(fg.split("\r\n")[0]).toBe(`﻿SKU,${CHANNEL}`);
        expect(fg).toContain(skus.FGONLY!);
        expect(rm.split("\r\n")[0]).toBe("﻿SKU,QTY");
        expect(rm).toContain(`${skus.RMONLY!},4.5`);
    });
});

describe("issuance import preview on items (IM1b, AB8)", () => {
    const csv = (text: string) => Buffer.from(text, "utf8");

    test("FG single file: SKU,QTY and the old CODE,QTY header both match items; PENDING no longer exists", async () => {
        const bySku = await fgImport.preview(csv(`SKU,QTY\n${skus.FGDISC},5\n${PREFIX}NOPE,1\n`), ACTOR);
        const byCode = await fgImport.preview(csv(`CODE,QTY\n${skus.FGONLY},5\n`), ACTOR);

        expect(bySku.rows[0]).toMatchObject({ sku: skus.FGDISC!, qty: 5, errors: [] });
        expect(bySku.rows[1]?.errors.join(" ")).toContain("tidak ditemukan");
        expect(byCode.rows[0]).toMatchObject({ sku: skus.FGONLY!, errors: [] });
    });

    test("FG multi file: SKU plus channel columns", async () => {
        const preview = await fgImport.preview(csv(`SKU,${CHANNEL}\n${skus.FGONLY},9\n`), ACTOR);

        expect(preview.mode).toBe("multi");
        expect(preview.rows[0]).toMatchObject({ sku: skus.FGONLY!, channel_code: CHANNEL, qty: 9, errors: [] });
    });

    test("an FG preview row for an RM-only, Trash, or general item is a row error", async () => {
        const preview = await fgImport.preview(csv(`SKU,QTY\n${skus.RMONLY},1\n${skus.TRASH},1\n${skus.GENERAL},1\n`), ACTOR);

        expect(preview.rows.every((row) => row.errors.length > 0)).toBe(true);
    });

    test("RM file: SKU,QTY and the old BARCODE,QTY header; a fractional quantity on an item with the FG role is a row error (AB8)", async () => {
        const bySku = await rmImport.preview(csv(`SKU,QTY\n${skus.RMONLY},1.5\n${skus.DUAL},2.5\n${skus.DUAL}X,1\n`), ACTOR);
        const byBarcode = await rmImport.preview(csv(`BARCODE,QTY\n${skus.RMONLY},1.5\n`), ACTOR);

        expect(bySku.rows[0]).toMatchObject({ sku: skus.RMONLY!, qty: 1.5, errors: [] });
        expect(bySku.rows[1]?.errors.join(" ")).toContain("bilangan bulat");
        expect(bySku.rows[2]?.errors.join(" ")).toContain("tidak ditemukan");
        expect(byBarcode.rows[0]).toMatchObject({ sku: skus.RMONLY!, errors: [] });
    });
});

describe("FG issuance import worker on items (IM4)", () => {
    test("a row whose FG role was removed after the preview is skipped under the lock; other rows save", async () => {
        const importId = crypto.randomUUID();
        await ImportCacheService.save("fg:issuance:import", importId, {
            import_id: importId, total: 2, valid: 2, invalid: 0, created_at: Date.now(),
            rows: [{ sku: skus.FGONLY!, qty: 5, errors: [] }, { sku: skus.FGDISC!, qty: 6, errors: [] }],
        }, ACTOR);
        await prisma.finishGoodDetail.update({ where: { item_id: ids.FGDISC! }, data: { removed_at: new Date() } });

        const result = await processFGIssuanceImportJob({
            data: { import_id: importId, actorEmail: ACTOR, year, month, channel_code: CHANNEL },
            updateProgress: async () => undefined,
        });

        expect(result.applied).toBe(1);
        expect(result.skipped).toBe(1);
        expect(await stored("FGONLY")).toHaveLength(1);
        expect(await stored("FGDISC")).toHaveLength(0);
        await ImportCacheService.remove("fg:issuance:import", importId);
    });
});
