import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    ResponseEnqueueItemIssuanceImportSchema,
    ResponseItemIssuanceImportPreviewSchema,
    ResponseItemIssuanceImportStatusSchema,
} from "@erp/shared/item/issuance/import/import.schema";
import { QueryItemIssuanceRekapSchema } from "@erp/shared/item/issuance/issuance.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { itemIssuanceImportQueue } from "../../../../modules/application/item/issuance/import/queue/issuance-import.queue.js";
import { processItemIssuanceImportJob } from "../../../../modules/application/item/issuance/import/queue/issuance-import.worker.js";
import { rekapItemIssuance, saveItemIssuance } from "../../../../modules/application/item/issuance/issuance.service.js";
import { createItem } from "../../../../modules/application/item/shared/item.shared.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../../forecast/rm/forecast-setting.snapshot.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { setFgForecastActive } from "../issuance-mode.fixture.js";

// T9: item issuance import routes and worker (BR3, BR4, BR6, BR8, BR9, BR11, BR17, BR19; AC11-AC17, AC26; AB3, AB5; D09; S06).

const PREFIX = "IIM-";
const BASE = "/api/app/item/issuance";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9971;
const ACTOR = "item-iss-import@test.local";
const OTHER_ACTOR = "item-iss-import-other@test.local";
const MISSING_ID = "00000000-0000-4000-8000-000000000000";
const PERIOD = { year: 2026, month: 10 };
// The channel codes of the current rekap file (the AC16 fixture), plus one inactive channel.
const CHANNEL_CODES = ["ALL", "ONLINE", "SHOPEE", "TOKOPEDIA"];
const LAMA = "LAMA";

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const tokens: Record<string, string> = {};
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const url = (type: Type, path: string) => `${BASE}/${LOWER[type]}/import${path}`;

const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, "seed@test.local");
const seedRm = (sku: string, isOthers = true) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, "seed@test.local");
const seed = (type: Type, sku: string) => (type === "FG" ? seedFg(sku) : seedRm(sku));

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { OR: [{ code: { in: [...CHANNEL_CODES, LAMA] } }, { code: { startsWith: PREFIX } }] } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, OTHER_ACTOR] } } });
    const keys = await redisClient.keys("item-issuance-import:*");
    if (keys.length > 0) await redisClient.del(...keys);
    for (const job of await itemIssuanceImportQueue.getJobs(["waiting", "active", "completed", "failed", "delayed"])) await job.remove();
}

// RM writes need FG Forecast inactive (BR3). The settings row is a singleton: save it, restore it after (L361).
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    await setFgForecastActive(false);
    for (const type of ["FG", "RM"] as const) {
        const key = LOWER[type];
        tokens[`${key}Import`] = await mint([`item:${key}-issuance:import`], ACTOR);
        tokens[`${key}Other`] = await mint([`item:${key}-issuance:import`], OTHER_ACTOR);
        tokens[`${key}ReadOnly`] = await mint([`item:${key}-issuance:read`, `item:${key}-issuance:write`], ACTOR);
        tokens[`${key}Export`] = await mint([`item:${key}-issuance:export`, `item:${key}-issuance:read`], ACTOR);
    }
});

beforeEach(async () => {
    await cleanup();
    await prisma.issuanceChannel.createMany({
        data: [
            ...CHANNEL_CODES.map((code) => ({ code, name: code, created_by: "seed@test.local" })),
            { code: LAMA, name: LAMA, is_active: false, created_by: "seed@test.local" },
        ],
    });
});
// The queue connection stays open: the other test files of this folder share the queue module.
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

const upload = (type: Type, content: string | Uint8Array<ArrayBuffer>, token: string | null, fields: Record<string, string> = { year: "2026", month: "10" }) => {
    const form = new FormData();
    form.append("file", new File([content], "issuance.csv", { type: "text/csv" }));
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    return app.request(url(type, "/preview"), { method: "POST", headers: token ? auth(token) : {}, body: form });
};
const execute = (type: Type, importId: string, token: string | null) =>
    app.request(url(type, "/execute"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? auth(token) : {}) },
        body: JSON.stringify({ import_id: importId }),
    });
const get = (type: Type, path: string, token: string | null) =>
    app.request(url(type, path), { headers: token ? auth(token) : {} });

const dataOf = async (response: Response) => ((await response.json()) as { data: unknown }).data;
const errorOf = async (response: Response) => (await response.json()) as { message: string; code?: string };

const periodFields = () => ({ year: String(PERIOD.year), month: String(PERIOD.month) });
const singleFields = (channel: string) => ({ ...periodFields(), channel_code: channel });

const previewOf = async (type: Type, content: string, fields: Record<string, string>) => {
    const response = await upload(type, content, tokens[`${LOWER[type]}Import`]!, fields);
    expect(response.status).toBe(200);
    return ResponseItemIssuanceImportPreviewSchema.parse(await dataOf(response));
};

// Preview, execute, and run the queued job in this process, as the worker would.
const runImport = async (type: Type, content: string, fields: Record<string, string>) => {
    const preview = await previewOf(type, content, fields);
    const response = await execute(type, preview.import_id, tokens[`${LOWER[type]}Import`]!);
    expect(response.status).toBe(202);
    await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
    const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get(type, `/status/${preview.import_id}`, tokens[`${LOWER[type]}Import`]!)));
    return { preview, status };
};

const qtyOf = async (sku: string, code: string, period = PERIOD) => {
    const row = await prisma.itemIssuance.findFirst({ where: { item: { sku }, ...period, channel: { code } } });
    return row === null ? null : Number(row.qty);
};
const logCount = (email: string) => prisma.loggingActivity.count({ where: { email } });
const parseCsv = (text: string): string[][] => text.replace(/^﻿/, "").trim().split(/\r?\n/).map((line) => line.split(","));

describe.each(["FG", "RM"] as const)("%s item issuance import: access", (type) => {
    const key = LOWER[type];

    test("401 without a token on all four routes", async () => {
        const statuses = [
            (await upload(type, "SKU,QTY\nA,1", null, singleFields("ALL"))).status,
            (await get(type, `/preview/${MISSING_ID}`, null)).status,
            (await execute(type, MISSING_ID, null)).status,
            (await get(type, `/status/${MISSING_ID}`, null)).status,
        ];

        expect(statuses).toEqual([401, 401, 401, 401]);
    });

    test("403 for a token with the other type key or without the import key, and no log row", async () => {
        const otherType = tokens[`${LOWER[OTHER[type]]}Import`]!;
        const noImport = tokens[`${key}ReadOnly`]!;
        const statuses = [
            (await upload(type, "SKU,QTY\nA,1", otherType, singleFields("ALL"))).status,
            (await get(type, `/preview/${MISSING_ID}`, otherType)).status,
            (await execute(type, MISSING_ID, otherType)).status,
            (await get(type, `/status/${MISSING_ID}`, otherType)).status,
            (await upload(type, "SKU,QTY\nA,1", noImport, singleFields("ALL"))).status,
            (await execute(type, MISSING_ID, noImport)).status,
        ];

        expect(statuses).toEqual([403, 403, 403, 403, 403, 403]);
        expect(await logCount(ACTOR)).toBe(0);
    });

    test("a preview, preview read, execute, and status of another owner answer 404", async () => {
        await seed(type, `${PREFIX}OWN`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}OWN,3`, singleFields("SHOPEE"));
        await execute(type, preview.import_id, tokens[`${key}Import`]!);
        const foreign = tokens[`${key}Other`]!;

        const statuses = [
            (await get(type, `/preview/${preview.import_id}`, foreign)).status,
            (await execute(type, preview.import_id, foreign)).status,
            (await get(type, `/status/${preview.import_id}`, foreign)).status,
        ];

        expect(statuses).toEqual([404, 404, 404]);
    });
});

describe("item issuance import: preview", () => {
    test("AC13: the header CODE,QTY refuses the whole file", async () => {
        const response = await upload("FG", "CODE,QTY\nGOR-30,1", tokens.fgImport!, singleFields("SHOPEE"));

        expect(response.status).toBe(400);
        expect(await errorOf(response)).toMatchObject({ code: "INVALID_CSV_FORMAT", message: expect.stringContaining("CODE") });
    });

    test("single mode without a channel answers 400, and multi mode with a channel answers 400", async () => {
        const withoutChannel = await upload("FG", "SKU,QTY\nA,1", tokens.fgImport!, periodFields());
        const multiWithChannel = await upload("FG", "SKU,SHOPEE\nA,1", tokens.fgImport!, singleFields("SHOPEE"));

        expect(withoutChannel.status).toBe(400);
        expect(multiWithChannel.status).toBe(400);
    });

    test("an unknown or inactive single channel answers 400 with its code", async () => {
        const unknown = await upload("FG", "SKU,QTY\nA,1", tokens.fgImport!, singleFields("NOPE"));
        const inactive = await upload("FG", "SKU,QTY\nA,1", tokens.fgImport!, singleFields(LAMA));

        expect(unknown.status).toBe(400);
        expect((await errorOf(unknown)).code).toBe("CHANNEL_NOT_FOUND");
        expect(inactive.status).toBe(400);
        expect((await errorOf(inactive)).code).toBe("CHANNEL_INACTIVE");
    });

    test("a period after the latest closed period answers 400 PERIOD_NOT_CLOSED and an invalid month answers 422", async () => {
        const open = await upload("FG", "SKU,QTY\nA,1", tokens.fgImport!, { year: "2099", month: "1", channel_code: "SHOPEE" });
        const invalid = await upload("FG", "SKU,QTY\nA,1", tokens.fgImport!, { year: "2026", month: "13", channel_code: "SHOPEE" });

        expect(open.status).toBe(400);
        expect((await errorOf(open)).code).toBe("PERIOD_NOT_CLOSED");
        expect(invalid.status).toBe(422);
    });

    test("AC14: duplicate, other-type, and unknown SKUs are row errors; the first valid row stays valid", async () => {
        await seedFg(`${PREFIX}GOR-30`);
        await seedFg(`${PREFIX}A10M-GOR-FG`);
        await seedRm(`${PREFIX}A10M-GOR`);
        await seedFg(`${PREFIX}OK-1`);

        const preview = await previewOf("FG", [
            "SKU,QTY", `${PREFIX}GOR-30,1`, `${PREFIX}A10M-GOR,2`, `${PREFIX}NEW-01,3`, `${PREFIX}GOR-30,4`, `${PREFIX}OK-1,5`,
        ].join("\n"), singleFields("SHOPEE"));

        expect(preview.rows.map((row) => [row.source_row, row.result])).toEqual([[2, "error"], [3, "error"], [4, "error"], [5, "error"], [6, "write"]]);
        expect(preview.rows[0]!.errors.join(" ")).toContain("duplikat");
        expect(preview.rows[1]!.errors.join(" ")).toContain("RM");
        expect(preview.rows[2]!.errors.join(" ")).toContain("tidak ditemukan");
        expect(preview).toMatchObject({ mode: "single", channel_code: "SHOPEE", total: 5, write: 1, invalid: 4 });
    });

    test("BR3: a Trash item and an FG in any live status are classified; an RM item with Others off is valid", async () => {
        const trashed = await seedFg(`${PREFIX}TRASH`);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        const discontinued = await seedFg(`${PREFIX}DISC`);
        await prisma.item.update({ where: { id: discontinued.id }, data: { status: "DISCONTINUE" } });
        const rmTrashed = await seedRm(`${PREFIX}RMTRASH`, false);
        await prisma.item.update({ where: { id: rmTrashed.id }, data: { deleted_at: new Date() } });
        await seedRm(`${PREFIX}NOOTH`, false);
        await seedRm(`${PREFIX}OTH`, true);

        const fg = await previewOf("FG", `SKU,QTY\n${PREFIX}TRASH,1\n${PREFIX}DISC,1`, singleFields("SHOPEE"));
        const rm = await previewOf("RM", `SKU,QTY\n${PREFIX}RMTRASH,1\n${PREFIX}NOOTH,1\n${PREFIX}OTH,1`, singleFields("SHOPEE"));

        expect(fg.rows.map((row) => row.result)).toEqual(["error", "write"]);
        expect(rm.rows.map((row) => row.result)).toEqual(["error", "write", "write"]);
        expect(rm.rows[0]!.errors.join(" ")).toContain("Trash");
    });

    test("AC5 a CSV row of an RM item with Others off is valid in the preview and the worker writes 50 on ALL for 2026-09", async () => {
        const rm = await seedRm(`${PREFIX}PKG-BOX-50`, false);

        const { preview, status } = await runImport("RM", `SKU,QTY\n${PREFIX}PKG-BOX-50,50`, { year: "2026", month: "9", channel_code: "ALL" });

        expect(preview).toMatchObject({ total: 1, write: 1, invalid: 0 });
        expect(preview.rows[0]).toMatchObject({ result: "write", errors: [] });
        expect(status).toMatchObject({ state: "completed" });
        const stored = await prisma.itemIssuance.findFirstOrThrow({ where: { item_id: rm.id, year: 2026, month: 9, channel: { code: "ALL" } } });
        expect(Number(stored.qty)).toBe(50);
    });

    test("an invalid quantity is a row error: FG 1.5 and RM 1.255; an empty cell is no entry", async () => {
        await seedFg(`${PREFIX}F1`);
        await seedRm(`${PREFIX}R1`);

        const fg = await previewOf("FG", `SKU,SHOPEE,ONLINE\n${PREFIX}F1,1.5,`, periodFields());
        const rm = await previewOf("RM", `SKU,QTY\n${PREFIX}R1,1.255`, singleFields("SHOPEE"));

        expect(fg).toMatchObject({ total: 1, invalid: 1, empty_cells: 1, source_rows: 1 });
        expect(rm.rows[0]).toMatchObject({ result: "error", qty: null });
    });

    test("a SKU with a leading apostrophe loses that one character", async () => {
        await seedFg(`${PREFIX}APO`);

        const preview = await previewOf("FG", `SKU,QTY\n'${PREFIX}APO,2`, singleFields("SHOPEE"));

        expect(preview.rows[0]).toMatchObject({ sku: `${PREFIX}APO`, result: "write" });
    });

    test("a locked record shows as locked and an equal value or a 0 over no record shows as unchanged", async () => {
        const locked = await seedFg(`${PREFIX}LCK`);
        const equal = await seedFg(`${PREFIX}EQL`);
        await seedFg(`${PREFIX}ZERO`);
        const shopee = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "SHOPEE" } });
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: locked.id, item_type: "FG", channel_id: shopee.id, ...PERIOD, qty: 12, created_by: "seed@test.local", locked_at: new Date(), locked_by: "seed@test.local" },
                { item_id: equal.id, item_type: "FG", channel_id: shopee.id, ...PERIOD, qty: 5, created_by: "seed@test.local" },
            ],
        });

        const preview = await previewOf("FG", `SKU,QTY\n${PREFIX}LCK,30\n${PREFIX}EQL,5\n${PREFIX}ZERO,0`, singleFields("SHOPEE"));

        expect(preview.rows.map((row) => row.result)).toEqual(["locked", "unchanged", "unchanged"]);
    });

    test("AC16b: an inactive channel column refuses the whole file and names it; without the column the preview passes", async () => {
        await seedFg(`${PREFIX}GOR-30`);

        const refused = await upload("FG", `SKU,SHOPEE,${LAMA}\n${PREFIX}GOR-30,1,0`, tokens.fgImport!, periodFields());
        const accepted = await previewOf("FG", `SKU,SHOPEE\n${PREFIX}GOR-30,1`, periodFields());

        expect(refused.status).toBe(400);
        expect(await errorOf(refused)).toMatchObject({ code: "CHANNEL_INACTIVE", message: expect.stringContaining(LAMA) });
        expect(accepted.invalid).toBe(0);
    });

    test("an unknown channel column refuses the whole file", async () => {
        const response = await upload("FG", "SKU,NOPE\nA,1", tokens.fgImport!, periodFields());

        expect(response.status).toBe(400);
        expect(await errorOf(response)).toMatchObject({ code: "CHANNEL_NOT_FOUND", message: expect.stringContaining("NOPE") });
    });

    test("an expired or unknown import id answers 404 on preview read, execute, and status", async () => {
        await seedFg(`${PREFIX}EXP`);
        const preview = await previewOf("FG", `SKU,QTY\n${PREFIX}EXP,1`, singleFields("SHOPEE"));
        await redisClient.del(`item-issuance-import:preview:${preview.import_id}`);

        const statuses = [
            (await get("FG", `/preview/${preview.import_id}`, tokens.fgImport!)).status,
            (await execute("FG", preview.import_id, tokens.fgImport!)).status,
            (await execute("FG", MISSING_ID, tokens.fgImport!)).status,
            (await get("FG", `/status/${MISSING_ID}`, tokens.fgImport!)).status,
        ];

        expect(statuses).toEqual([404, 404, 404, 404]);
    });

    test("the preview read returns the stored preview of the caller", async () => {
        await seedFg(`${PREFIX}RD`);
        const preview = await previewOf("FG", `SKU,QTY\n${PREFIX}RD,1`, singleFields("SHOPEE"));

        const response = await get("FG", `/preview/${preview.import_id}`, tokens.fgImport!);

        expect(response.status).toBe(200);
        expect(ResponseItemIssuanceImportPreviewSchema.parse(await dataOf(response))).toEqual(preview);
    });

    test("a preview of the FG route cannot execute on the RM route", async () => {
        await seedFg(`${PREFIX}CROSS`);
        const preview = await previewOf("FG", `SKU,QTY\n${PREFIX}CROSS,1`, singleFields("SHOPEE"));

        expect((await execute("RM", preview.import_id, tokens.rmImport!)).status).toBe(404);
        expect((await get("RM", `/preview/${preview.import_id}`, tokens.rmImport!)).status).toBe(404);
    });
});

describe("item issuance import: limits (S06)", () => {
    test("a file over 10 MiB answers 413", async () => {
        const content = `SKU,QTY\n${"x".repeat(10 * 1024 * 1024 + 16)}`;

        expect((await upload("FG", content, tokens.fgImport!, singleFields("SHOPEE"))).status).toBe(413);
    });

    test("a body far over 10 MiB answers 413 before the file is read", async () => {
        const content = `SKU,QTY\n${"x".repeat(11 * 1024 * 1024)}`;

        expect((await upload("FG", content, tokens.fgImport!, singleFields("SHOPEE"))).status).toBe(413);
    });

    test("5,001 data rows answer 413", async () => {
        const rows = Array.from({ length: 5_001 }, (_, index) => `${PREFIX}X${index},1`);

        expect((await upload("FG", ["SKU,QTY", ...rows].join("\n"), tokens.fgImport!, singleFields("SHOPEE"))).status).toBe(413);
    });

    test("more than 50,000 entries answer 413", async () => {
        const codes = Array.from({ length: 11 }, (_, index) => `${PREFIX}C${String(index).padStart(2, "0")}`);
        await prisma.issuanceChannel.createMany({ data: codes.map((code) => ({ code, name: code, created_by: "seed@test.local" })) });
        const rows = Array.from({ length: 5_000 }, (_, index) => [`${PREFIX}R${index}`, ...codes.map(() => "1")].join(","));

        const response = await upload("FG", [["SKU", ...codes].join(","), ...rows].join("\n"), tokens.fgImport!, periodFields());

        expect(response.status).toBe(413);
    });
});

describe.each(["FG", "RM"] as const)("%s item issuance import: execute", (type) => {
    const key = LOWER[type];
    const token = () => tokens[`${key}Import`]!;

    test("AC11 / AC12 single mode: one SKU and one quantity for the chosen channel", async () => {
        await seed(type, `${PREFIX}GOR-30`);

        const { preview, status } = await runImport(type, `SKU,QTY\n${PREFIX}GOR-30,${type === "FG" ? "7" : "1.5"}`, singleFields("SHOPEE"));

        expect(preview).toMatchObject({ write: 1, invalid: 0 });
        expect(status).toMatchObject({ state: "completed", total: 1, processed: 1, written: 1, unchanged: 0, skipped_locked: 0, failed: 0, failed_reason: null });
        expect(await qtyOf(`${PREFIX}GOR-30`, "SHOPEE")).toBe(type === "FG" ? 7 : 1.5);
    });

    test("multi mode writes one record per channel column", async () => {
        await seed(type, `${PREFIX}FO-AAA`);
        const quantities = type === "RM" ? ["1.5", "2"] : ["3", "2"];

        const { status } = await runImport(type, `SKU,SHOPEE,TOKOPEDIA\n${PREFIX}FO-AAA,${quantities.join(",")}`, periodFields());

        expect(status).toMatchObject({ state: "completed", written: 2, failed: 0 });
        expect(await qtyOf(`${PREFIX}FO-AAA`, "SHOPEE")).toBe(Number(quantities[0]));
        expect(await qtyOf(`${PREFIX}FO-AAA`, "TOKOPEDIA")).toBe(2);
        expect(await prisma.itemIssuance.findMany({ where: { item: { sku: `${PREFIX}FO-AAA` } } })).toEqual(
            expect.arrayContaining([expect.objectContaining({ item_type: type, created_by: ACTOR, updated_by: ACTOR, ...PERIOD })]),
        );
    });

    test("a repeat import with the same values gives unchanged only and rewrites nothing", async () => {
        await seed(type, `${PREFIX}SAME`);
        await runImport(type, `SKU,QTY\n${PREFIX}SAME,4`, singleFields("SHOPEE"));
        const before = await prisma.itemIssuance.findFirstOrThrow({ where: { item: { sku: `${PREFIX}SAME` } } });

        const { preview, status } = await runImport(type, `SKU,QTY\n${PREFIX}SAME,4`, singleFields("SHOPEE"));
        const after = await prisma.itemIssuance.findFirstOrThrow({ where: { item: { sku: `${PREFIX}SAME` } } });

        expect(preview).toMatchObject({ write: 0, unchanged: 1 });
        expect(status).toMatchObject({ state: "completed", written: 0, unchanged: 1 });
        expect(after.updated_at).toEqual(before.updated_at);
    });

    test("a 0 over no record writes nothing; a 0 over a record writes the 0", async () => {
        await seed(type, `${PREFIX}Z-NEW`);
        await seed(type, `${PREFIX}Z-OLD`);
        await runImport(type, `SKU,QTY\n${PREFIX}Z-OLD,5`, singleFields("SHOPEE"));

        const { status } = await runImport(type, `SKU,QTY\n${PREFIX}Z-NEW,0\n${PREFIX}Z-OLD,0`, singleFields("SHOPEE"));

        expect(status).toMatchObject({ written: 1, unchanged: 1 });
        expect(await qtyOf(`${PREFIX}Z-NEW`, "SHOPEE")).toBeNull();
        expect(await qtyOf(`${PREFIX}Z-OLD`, "SHOPEE")).toBe(0);
    });

    test("AB5: parallel and repeated executes answer 202 with one job and one effect", async () => {
        await seed(type, `${PREFIX}ONCE`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}ONCE,9`, singleFields("SHOPEE"));

        const first = await Promise.all(Array.from({ length: 5 }, () => execute(type, preview.import_id, token())));
        const queued = ResponseEnqueueItemIssuanceImportSchema.parse(await dataOf(first[0]!));
        expect(first.map((response) => response.status)).toEqual([202, 202, 202, 202, 202]);
        expect(queued).toMatchObject({ import_id: preview.import_id, jobId: preview.import_id });
        expect((await itemIssuanceImportQueue.getJobs(["waiting", "active", "delayed"])).length).toBe(1);

        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const afterRun = await execute(type, preview.import_id, token());
        const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get(type, `/status/${preview.import_id}`, token())));

        expect(afterRun.status).toBe(202);
        expect(await dataOf(afterRun)).toEqual(queued);
        expect(status).toMatchObject({ state: "completed", written: 1 });
        expect(await prisma.itemIssuance.count({ where: { item: { sku: `${PREFIX}ONCE` } } })).toBe(1);
        expect((await itemIssuanceImportQueue.getJobs(["waiting", "active", "delayed", "completed", "failed"])).length).toBe(1);
    });

    test("AB5 / J03: an execute that loses the status lock still leaves one queued job when the winner fails to enqueue", async () => {
        await seed(type, `${PREFIX}RACE-Q`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}RACE-Q,4`, singleFields("SHOPEE"));
        const realAdd = itemIssuanceImportQueue.add.bind(itemIssuanceImportQueue);
        let releaseWinner: () => void = () => {};
        const gate = new Promise<void>((resolve) => { releaseWinner = resolve; });
        const addSpy = spyOn(itemIssuanceImportQueue, "add");
        addSpy.mockClear();
        addSpy.mockImplementationOnce(async () => { await gate; throw new Error("redis enqueue failed"); });
        try {
            // Both requests read "no status" before either creates it, so one of them loses `SET NX`.
            // The winner waits in its gated queue call; the first response to arrive is the loser's.
            const calls = [execute(type, preview.import_id, token()), execute(type, preview.import_id, token())];
            const first = await Promise.race(calls);
            for (let attempt = 0; attempt < 100 && addSpy.mock.calls.length === 0; attempt++) await Bun.sleep(20);
            addSpy.mockImplementation(realAdd as never);
            releaseWinner();
            const [a, b] = await Promise.all(calls);
            const statuses = [a!.status, b!.status].sort();

            // Never a 202 without a job: the loser answers 202 only with the job in the queue.
            const jobs = await itemIssuanceImportQueue.getJobs(["waiting", "active", "delayed"]);
            expect(first.status).toBe(202);
            expect(statuses).toEqual([202, 500]);
            expect(jobs.map((job) => job.id)).toEqual([preview.import_id]);
        } finally {
            releaseWinner();
            addSpy.mockRestore();
        }
    });

    test("execute with no valid entry answers 400 and queues nothing", async () => {
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}NOPE,1`, singleFields("SHOPEE"));

        const response = await execute(type, preview.import_id, token());

        expect(response.status).toBe(400);
        expect(await itemIssuanceImportQueue.getJobs(["waiting", "active", "delayed"])).toHaveLength(0);
    });

    test("AB3 / AC15: execute keeps a locked record and lists it as skipped with a warning", async () => {
        const item = await seed(type, `${PREFIX}GOR-30`);
        const shopee = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "SHOPEE" } });
        await prisma.itemIssuance.create({
            data: { item_id: item.id, item_type: type, channel_id: shopee.id, ...PERIOD, qty: 12, created_by: "seed@test.local", locked_at: new Date(), locked_by: "seed@test.local" },
        });

        const { preview, status } = await runImport(type, `SKU,QTY\n${PREFIX}GOR-30,30`, singleFields("SHOPEE"));

        expect(preview.locked).toBe(1);
        expect(status).toMatchObject({ state: "completed", written: 0, skipped_locked: 1 });
        expect(status.warnings).toEqual([{ row: 2, sku: `${PREFIX}GOR-30`, channel_code: "SHOPEE", message: expect.stringContaining("terkunci") }]);
        expect(await qtyOf(`${PREFIX}GOR-30`, "SHOPEE")).toBe(12);
    });

    test("a record locked after the preview is skipped by the worker", async () => {
        const item = await seed(type, `${PREFIX}LATE`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}LATE,5`, singleFields("SHOPEE"));
        await execute(type, preview.import_id, token());
        const shopee = await prisma.issuanceChannel.findFirstOrThrow({ where: { code: "SHOPEE" } });
        await prisma.itemIssuance.create({
            data: { item_id: item.id, item_type: type, channel_id: shopee.id, ...PERIOD, qty: 1, created_by: "seed@test.local", locked_at: new Date(), locked_by: "seed@test.local" },
        });

        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get(type, `/status/${preview.import_id}`, token())));

        expect(status).toMatchObject({ written: 0, skipped_locked: 1 });
        expect(await qtyOf(`${PREFIX}LATE`, "SHOPEE")).toBe(1);
    });

    test("BR3 at execute: an item trashed after the preview is a failed entry and the others are written", async () => {
        const gone = await seed(type, `${PREFIX}GONE`);
        await seed(type, `${PREFIX}KEEP`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}GONE,5\n${PREFIX}KEEP,6`, singleFields("SHOPEE"));
        await execute(type, preview.import_id, token());
        await prisma.item.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });

        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get(type, `/status/${preview.import_id}`, token())));

        expect(status).toMatchObject({ state: "completed", written: 1, failed: 1 });
        expect(status.warnings).toEqual([expect.objectContaining({ sku: `${PREFIX}GONE`, channel_code: "SHOPEE" })]);
        expect(await qtyOf(`${PREFIX}GONE`, "SHOPEE")).toBeNull();
        expect(await qtyOf(`${PREFIX}KEEP`, "SHOPEE")).toBe(6);
    });

    test("a channel deactivated after the preview is a failed entry", async () => {
        await seed(type, `${PREFIX}CH`);
        const preview = await previewOf(type, `SKU,QTY\n${PREFIX}CH,5`, singleFields("SHOPEE"));
        await execute(type, preview.import_id, token());
        await prisma.issuanceChannel.update({ where: { code: "SHOPEE" }, data: { is_active: false } });

        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get(type, `/status/${preview.import_id}`, token())));

        expect(status).toMatchObject({ written: 0, failed: 1 });
        expect(await qtyOf(`${PREFIX}CH`, "SHOPEE")).toBeNull();
    });

    test("row errors of the preview count as failed and the valid rows are written", async () => {
        await seed(type, `${PREFIX}GOOD`);

        const { status } = await runImport(type, `SKU,QTY\n${PREFIX}GOOD,2\n${PREFIX}MISSING,3`, singleFields("SHOPEE"));

        expect(status).toMatchObject({ state: "completed", total: 2, processed: 2, written: 1, failed: 1 });
        expect(status.warnings[0]).toMatchObject({ row: 3, sku: `${PREFIX}MISSING` });
    });
});

describe("item issuance import: formats and batches", () => {
    const fixtureSkus = [`${PREFIX}GOR-30`, `${PREFIX}A10M-FG`, `${PREFIX}MUSK-50`, `${PREFIX}ROSE-100`];

    test("AC16: the current FG rekap CSV imports in multi mode and the rekap equals the file per SKU and channel", async () => {
        for (const sku of fixtureSkus) await seedFg(sku);
        const fixture = Buffer.from(await Bun.file(new URL("./fg-rekap-2026-10.csv", import.meta.url)).arrayBuffer());
        expect([...fixture.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        const [header, ...rows] = parseCsv(fixture.toString("utf8"));

        const response = await upload("FG", new Uint8Array(fixture), tokens.fgImport!, periodFields());
        const preview = ResponseItemIssuanceImportPreviewSchema.parse(await dataOf(response));
        await execute("FG", preview.import_id, tokens.fgImport!);
        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const rekap = await rekapItemIssuance("FG", QueryItemIssuanceRekapSchema.parse({ ...PERIOD, search: PREFIX, take: 100 }));

        expect(response.status).toBe(200);
        expect(header).toEqual(["SKU", "ALL", "ONLINE", "SHOPEE", "TOKOPEDIA"]);
        expect(preview).toMatchObject({ mode: "multi", invalid: 0, total: 16 });
        // The rekap lists the items with a record: the all-zero SKU has none and reads as 0 on every channel.
        expect(rekap.items.map((entry) => entry.sku).sort()).toEqual([`${PREFIX}A10M-FG`, `${PREFIX}GOR-30`, `${PREFIX}ROSE-100`]);
        for (const [sku, ...cells] of rows) {
            const item = rekap.items.find((entry) => entry.sku === sku);
            header!.slice(1).forEach((code, index) => {
                const qty = item?.channels.find((channel) => channel.channel_code === code)?.qty ?? 0;
                expect([sku, code, qty]).toEqual([sku, code, Number(cells[index])]);
            });
        }
    });

    test("AC16a: ALL is a valid channel column like any other", async () => {
        await seedFg(`${PREFIX}GOR-30`);

        const { status } = await runImport("FG", `SKU,ALL,ONLINE\n${PREFIX}GOR-30,4,6`, periodFields());

        expect(status).toMatchObject({ state: "completed", written: 2 });
        expect(await qtyOf(`${PREFIX}GOR-30`, "ALL")).toBe(4);
        expect(await qtyOf(`${PREFIX}GOR-30`, "ONLINE")).toBe(6);
    });

    test("AC17 import half: the RM rekap CSV imports again with no error and no change", async () => {
        const items = await Promise.all([seedRm(`${PREFIX}BTL-1`), seedRm(`${PREFIX}BTL-2`)]);
        const save = (itemId: string, channels: Array<[string, number]>) =>
            saveItemIssuance("RM", { item_id: itemId, ...PERIOD, channels: channels.map(([channel_code, qty]) => ({ channel_code, qty })) }, ACTOR);
        await save(items[0]!.id, [["SHOPEE", 1.5], ["TOKOPEDIA", 2]]);
        await save(items[1]!.id, [["ALL", 4.25]]);
        const before = await prisma.itemIssuance.findMany({ orderBy: { id: "asc" } });

        const exported = await app.request(`${BASE}/rm/rekap/report/csv`, {
            method: "POST",
            headers: { ...auth(tokens.rmExport!), "Content-Type": "application/json" },
            body: JSON.stringify({ scope: "ALL", query: { ...PERIOD, search: PREFIX } }),
        });
        const file = new Uint8Array(await exported.arrayBuffer());
        const response = await upload("RM", file, tokens.rmImport!, periodFields());
        const preview = ResponseItemIssuanceImportPreviewSchema.parse(await dataOf(response));
        await execute("RM", preview.import_id, tokens.rmImport!);
        await processItemIssuanceImportJob((await itemIssuanceImportQueue.getJob(preview.import_id))!);
        const status = ResponseItemIssuanceImportStatusSchema.parse(await dataOf(await get("RM", `/status/${preview.import_id}`, tokens.rmImport!)));
        const after = await prisma.itemIssuance.findMany({ orderBy: { id: "asc" } });

        expect(exported.status).toBe(200);
        expect(response.status).toBe(200);
        expect(preview).toMatchObject({ invalid: 0, write: 0, locked: 0, mode: "multi" });
        expect(preview.unchanged).toBe(preview.total);
        expect(status).toMatchObject({ state: "completed", written: 0, failed: 0 });
        expect(after).toEqual(before);
    });

    test("more than one batch: 601 entries are all written and counted", async () => {
        const template = await seedFg(`${PREFIX}B0000`);
        const row = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
        await prisma.item.createMany({
            data: Array.from({ length: 600 }, (_, index) => ({
                sku: `${PREFIX}B${String(index + 1).padStart(4, "0")}`, type: "FG" as const, name: `${PREFIX}Bulk`,
                category_id: row.category_id, unit_id: row.unit_id, size_id: row.size_id, gender: "UNISEX" as const,
            })),
        });
        const lines = Array.from({ length: 601 }, (_, index) => `${PREFIX}B${String(index).padStart(4, "0")},${index + 1}`);

        const { status } = await runImport("FG", ["SKU,QTY", ...lines].join("\n"), singleFields("SHOPEE"));

        expect(status).toMatchObject({ state: "completed", total: 601, processed: 601, written: 601, failed: 0 });
        expect(await qtyOf(`${PREFIX}B0600`, "SHOPEE")).toBe(601);
        expect(await prisma.itemIssuance.count({ where: { item: { sku: { startsWith: `${PREFIX}B` } } } })).toBe(601);
    });
});

describe("item issuance import: activity log (BR17, AC26)", () => {
    test("one log row for the preview and one for the execute; the reads write none", async () => {
        await seedFg(`${PREFIX}LOG`);

        const preview = await previewOf("FG", `SKU,QTY\n${PREFIX}LOG,1`, singleFields("SHOPEE"));
        const afterPreview = await logCount(ACTOR);
        await get("FG", `/preview/${preview.import_id}`, tokens.fgImport!);
        await execute("FG", preview.import_id, tokens.fgImport!);
        await get("FG", `/status/${preview.import_id}`, tokens.fgImport!);

        expect(afterPreview).toBe(1);
        expect(await logCount(ACTOR)).toBe(2);
    });
});
