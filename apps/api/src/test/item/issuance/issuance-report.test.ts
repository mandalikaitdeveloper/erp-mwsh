import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ResponseItemIssuanceRekapReportFgSchema,
    ResponseItemIssuanceRekapReportRmSchema,
    ResponseItemIssuanceReportFgSchema,
} from "@erp/shared/item/issuance/issuance.report.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";

// T8: item issuance report routes, print and CSV, both tabs, FG and RM (BR10, BR11, BR17; AC17 export half, AC26; AB6; S18, S06).

const PREFIX = "IIRP-";
const BASE = "/api/app/item/issuance";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9963;
const PERIOD = { year: 2026, month: 10 };
const ACTIVE = `${PREFIX}SHOPEE`;
const INACTIVE = `${PREFIX}LAMA`;
const READER_EMAIL = "item-iss-rpt-reader@test.local";
const EXPORTER_EMAIL = "item-iss-rpt-exporter@test.local";
const ZERO_ID = "00000000-0000-4000-8000-000000000000";
const TOO_LARGE = "Data terlalu besar. Persempit filter; maksimal 50.000 baris.";

const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const tokens = { fgRead: "", fgExport: "", rmRead: "", rmExport: "" };

const seedFg = (sku: string, name = `${PREFIX}Parfum`) =>
    createItem({ type: "FG", data: { sku, name, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, "seed@test.local");
const seedRm = (sku: string, isOthers = true) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: isOthers } }, "seed@test.local");

let activeId = 0;
let inactiveId = 0;

const issue = (itemId: string, type: "FG" | "RM", channelId: number, qty: number, period = PERIOD, locked = false) =>
    prisma.itemIssuance.create({
        data: {
            item_id: itemId, item_type: type, channel_id: channelId, ...period, qty, created_by: "seed@test.local",
            ...(locked && { locked_at: new Date(), locked_by: "seed@test.local" }),
        },
    });

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [READER_EMAIL, EXPORTER_EMAIL] } } });
}

beforeAll(async () => {
    tokens.fgRead = await mint(["item:fg-issuance:read"], READER_EMAIL);
    tokens.fgExport = await mint(["item:fg-issuance:export"], EXPORTER_EMAIL);
    tokens.rmRead = await mint(["item:rm-issuance:read"], READER_EMAIL);
    tokens.rmExport = await mint(["item:rm-issuance:export"], EXPORTER_EMAIL);
});

beforeEach(async () => {
    await cleanup();
    activeId = (await prisma.issuanceChannel.create({ data: { code: ACTIVE, name: "Shopee", created_by: "seed@test.local" } })).id;
    inactiveId = (await prisma.issuanceChannel.create({ data: { code: INACTIVE, name: "Lama", is_active: false, created_by: "seed@test.local" } })).id;
});
afterAll(cleanup);

const post = (path: string, token: string, body: unknown) =>
    app.request(`${BASE}/${path}`, { method: "POST", headers: json(token), body: JSON.stringify(body) });
const activeCodes = async (): Promise<string[]> =>
    (await prisma.issuanceChannel.findMany({ where: { is_active: true }, orderBy: { code: "asc" }, select: { code: true } })).map((row) => row.code);
const parseCsv = (text: string): string[][] =>
    text.replace(/^\uFEFF/, "").split("\r\n").filter((line) => line !== "").map((line) => line.split(","));

const REKAP = { scope: "ALL", query: { ...PERIOD, search: PREFIX } };
const PERIODIC = { scope: "ALL", query: { start_year: 2026, start_month: 9, end_year: 2026, end_month: 10, search: PREFIX } };

describe("item issuance report routes: 401 and 403", () => {
    test("answers 401 without a token on the four report routes of both types", async () => {
        const calls = ["fg", "rm"].flatMap((type) =>
            ["report/csv", "report/print", "rekap/report/csv", "rekap/report/print"].map((path) =>
                app.request(`${BASE}/${type}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(REKAP) })));

        const statuses = (await Promise.all(calls)).map((response) => response.status);

        expect(statuses).toEqual(Array(8).fill(401));
    });

    test("403 on CSV without :export, also with :read, and on print without :read", async () => {
        const statuses = [
            (await post("fg/report/csv", tokens.fgRead, PERIODIC)).status,
            (await post("fg/rekap/report/csv", tokens.fgRead, REKAP)).status,
            (await post("rm/rekap/report/csv", tokens.rmRead, REKAP)).status,
            (await post("fg/report/print", tokens.fgExport, PERIODIC)).status,
            (await post("fg/rekap/report/print", tokens.fgExport, REKAP)).status,
            (await post("fg/rekap/report/csv", tokens.rmExport, REKAP)).status,
        ];

        expect(statuses).toEqual([403, 403, 403, 403, 403, 403]);
    });
});

describe("rekap CSV (BR11, AC17 export half, AB6)", () => {
    test("default file = SKU plus the active channel codes, no inactive channel, BOM and CRLF", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        await issue(fg.id, "FG", activeId, 12);
        await issue(fg.id, "FG", inactiveId, 3);

        const response = await post("fg/rekap/report/csv", tokens.fgExport, REKAP);
        const bytes = new Uint8Array(await response.clone().arrayBuffer());
        const text = await response.text();
        const [header, row] = parseCsv(text);

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toContain("text/csv");
        expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        expect(text.endsWith("\r\n")).toBe(true);
        expect(header).toEqual(["SKU", ...(await activeCodes())]);
        expect(header).not.toContain(INACTIVE);
        expect(row![0]).toBe(`${PREFIX}GOR-30`);
        expect(row![header!.indexOf(ACTIVE)]).toBe("12");
    });

    test("RM default file has the same import columns (A1)", async () => {
        const rm = await seedRm(`${PREFIX}BTL-1`);
        await issue(rm.id, "RM", activeId, 4.5);

        const response = await post("rm/rekap/report/csv", tokens.rmExport, REKAP);
        const [header, row] = parseCsv(await response.text());

        expect(response.status).toBe(200);
        expect(header).toEqual(["SKU", ...(await activeCodes())]);
        expect(row![header!.indexOf(ACTIVE)]).toBe("4.5");
    });

    test("BR1: the RM rekap CSV holds an item with Others off and skips an RM item in Trash", async () => {
        const off = await seedRm(`${PREFIX}PKG-BOX-50`, false);
        const trashed = await seedRm(`${PREFIX}PKG-TRASH`, false);
        await issue(off.id, "RM", activeId, 120);
        await issue(trashed.id, "RM", activeId, 9);
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        const response = await post("rm/rekap/report/csv", tokens.rmExport, REKAP);
        const [header, ...body] = parseCsv(await response.text());
        const mine = body.filter((cells) => cells[0]?.startsWith(PREFIX));

        expect(response.status).toBe(200);
        expect(mine.map((cells) => [cells[0], cells[header!.indexOf(ACTIVE)]])).toEqual([[`${PREFIX}PKG-BOX-50`, "120"]]);
    });

    test("a channel without a record is a 0 cell", async () => {
        const fg = await seedFg(`${PREFIX}GOR-31`);
        await issue(fg.id, "FG", activeId, 1);
        await prisma.issuanceChannel.create({ data: { code: `${PREFIX}ZZZ`, name: "Zzz", created_by: "seed@test.local" } });

        const [header, row] = parseCsv(await (await post("fg/rekap/report/csv", tokens.fgExport, REKAP)).text());

        expect(row![header!.indexOf(`${PREFIX}ZZZ`)]).toBe("0");
    });

    test("AB6 escapes a name that starts with a formula character", async () => {
        const fg = await seedFg(`${PREFIX}GOR-32`, "=HYPERLINK(1)");
        await issue(fg.id, "FG", activeId, 1);

        const response = await post("fg/rekap/report/csv", tokens.fgExport, { ...REKAP, columns: ["sku", "name"] });
        const [header, row] = parseCsv(await response.text());

        expect(header).toEqual(["SKU", "Nama"]);
        expect(row).toEqual([`${PREFIX}GOR-32`, "'=HYPERLINK(1)"]);
    });

    test("an explicit column list may add an inactive channel; its label is the code", async () => {
        const fg = await seedFg(`${PREFIX}GOR-33`);
        await issue(fg.id, "FG", inactiveId, 3);

        const [header, row] = parseCsv(await (await post("fg/rekap/report/csv", tokens.fgExport, { ...REKAP, columns: ["sku", `channel_${INACTIVE}`] })).text());

        expect(header).toEqual(["SKU", INACTIVE]);
        expect(row).toEqual([`${PREFIX}GOR-33`, "3"]);
    });

    test("400 for a column that the filter does not offer", async () => {
        const fg = await seedFg(`${PREFIX}GOR-34`);
        await issue(fg.id, "FG", activeId, 1);

        const response = await post("fg/rekap/report/csv", tokens.fgExport, { ...REKAP, columns: ["sku", "channel_NOPE-CHANNEL"] });

        expect(response.status).toBe(400);
    });

    test("FG items of a type never show in the RM file", async () => {
        const fg = await seedFg(`${PREFIX}GOR-35`);
        await issue(fg.id, "FG", activeId, 1);

        const [, ...rows] = parseCsv(await (await post("rm/rekap/report/csv", tokens.rmExport, REKAP)).text());

        expect(rows).toEqual([]);
    });
});

describe("period CSV", () => {
    test("default file = SKU plus the active channels, summed over the range", async () => {
        const fg = await seedFg(`${PREFIX}GOR-40`);
        await issue(fg.id, "FG", activeId, 5, { year: 2026, month: 9 });
        await issue(fg.id, "FG", activeId, 7, { year: 2026, month: 10 });
        await issue(fg.id, "FG", activeId, 100, { year: 2026, month: 8 });
        await issue(fg.id, "FG", inactiveId, 1);

        const [header, row] = parseCsv(await (await post("fg/report/csv", tokens.fgExport, PERIODIC)).text());

        expect(header).toEqual(["SKU", ...(await activeCodes())]);
        expect(row![0]).toBe(`${PREFIX}GOR-40`);
        expect(row![header!.indexOf(ACTIVE)]).toBe("12");
    });

    test("an item without a record in the range is not a row", async () => {
        const fg = await seedFg(`${PREFIX}GOR-41`);
        await issue(fg.id, "FG", activeId, 5, { year: 2026, month: 3 });

        const [, ...rows] = parseCsv(await (await post("fg/report/csv", tokens.fgExport, PERIODIC)).text());

        expect(rows).toEqual([]);
    });
});

describe("print data", () => {
    test("period tab: default columns, periods, and the full channel list (an inactive channel can be picked)", async () => {
        const fg = await seedFg(`${PREFIX}GOR-50`);
        await issue(fg.id, "FG", activeId, 5, { year: 2026, month: 9 });
        await issue(fg.id, "FG", activeId, 7, { year: 2026, month: 10 }, true);

        const response = await post("fg/report/print", tokens.fgRead, PERIODIC);
        const body = ResponseItemIssuanceReportFgSchema.parse(((await response.json()) as { data: unknown }).data);

        expect(response.status).toBe(200);
        expect(body.columns.map((column) => column.key)).toEqual([
            "sku", "name", "unit", "size", "period_2026_9", "period_2026_10", "total_qty", "locked", "updated_at",
        ]);
        expect(body.periods).toEqual([{ year: 2026, month: 9 }, { year: 2026, month: 10 }]);
        expect(body.channels.map((channel) => channel.code)).toContain(INACTIVE);
        expect(body.total).toBe(1);
        expect(body.rows[0]).toMatchObject({ sku: `${PREFIX}GOR-50`, period_2026_9: 5, period_2026_10: 7, total_qty: 12, locked: true, size: SIZE });
    });

    test("rekap tab: the RM default has no size column and holds the channel columns", async () => {
        const rm = await seedRm(`${PREFIX}BTL-2`);
        await issue(rm.id, "RM", activeId, 2);

        const response = await post("rm/rekap/report/print", tokens.rmRead, REKAP);
        const body = ResponseItemIssuanceRekapReportRmSchema.parse(((await response.json()) as { data: unknown }).data);
        const keys = body.columns.map((column) => column.key);

        expect(response.status).toBe(200);
        expect(keys.slice(0, 3)).toEqual(["sku", "name", "unit"]);
        expect(keys).not.toContain("size");
        expect(keys).toContain(`channel_${ACTIVE}`);
        expect(keys.slice(-2)).toEqual(["total_qty", "locked"]);
        expect(body).toMatchObject({ year: 2026, month: 10, total: 1 });
    });

    test("SELECTED scope prints only the chosen items, in the list order", async () => {
        const first = await seedFg(`${PREFIX}GOR-51`);
        const second = await seedFg(`${PREFIX}GOR-52`);
        const third = await seedFg(`${PREFIX}GOR-53`);
        for (const item of [first, second, third]) await issue(item.id, "FG", activeId, 1);

        const response = await post("fg/rekap/report/print", tokens.fgRead, {
            scope: "SELECTED", selected_ids: [third.id, first.id],
            query: { ...PERIOD, sortBy: "sku", sortOrder: "asc" },
        });
        const body = ResponseItemIssuanceRekapReportFgSchema.parse(((await response.json()) as { data: unknown }).data);

        expect(response.status).toBe(200);
        expect(body.rows.map((row) => row.sku)).toEqual([`${PREFIX}GOR-51`, `${PREFIX}GOR-53`]);
    });
});

describe("limits and stale selection", () => {
    test("409 when a selected id no longer matches the filter, on print and CSV, both tabs", async () => {
        const fg = await seedFg(`${PREFIX}GOR-60`);
        await issue(fg.id, "FG", activeId, 1);
        const selected = { scope: "SELECTED", selected_ids: [fg.id, ZERO_ID] };

        const responses = [
            await post("fg/rekap/report/print", tokens.fgRead, { ...selected, query: PERIOD }),
            await post("fg/rekap/report/csv", tokens.fgExport, { ...selected, query: PERIOD }),
            await post("fg/report/print", tokens.fgRead, selected),
            await post("fg/report/csv", tokens.fgExport, selected),
        ];

        expect(responses.map((response) => response.status)).toEqual([409, 409, 409, 409]);
        expect(((await responses[0]!.json()) as { message: string }).message).toBe("Pilihan data berubah. Refresh dan pilih ulang.");
        expect(await prisma.loggingActivity.count({ where: { email: { in: [READER_EMAIL, EXPORTER_EMAIL] } } })).toBe(0);
    });

    test("S18 400 when the filter holds more than 50,000 items, on both tabs, before any log row", async () => {
        const seeded = await seedFg(`${PREFIX}CAP-0`);
        await prisma.$executeRaw`
            INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, min_stock, is_others, updated_at)
            SELECT gen_random_uuid()::text, ${`${PREFIX}CAP-`} || g, template.type, 'cap', template.category_id, template.unit_id,
                   'ACTIVE', template.size_id, template.gender, template.min_stock, template.is_others, now()
            FROM generate_series(1, 50000) AS g, (SELECT * FROM items WHERE id = ${seeded.id}) AS template`;
        await prisma.$executeRaw`
            INSERT INTO item_issuances (item_id, item_type, channel_id, year, month, qty, created_by, updated_at)
            SELECT id, type, ${activeId}, 2026, 10, 1, 'seed@test.local', now() FROM items WHERE sku LIKE ${`${PREFIX}CAP-%`}`;
        // Fresh planner statistics: without them the first count query can pass the 60 s request timeout under host load.
        await prisma.$executeRaw`ANALYZE items`;
        await prisma.$executeRaw`ANALYZE item_issuances`;

        const responses = [
            await post("fg/rekap/report/csv", tokens.fgExport, REKAP),
            await post("fg/rekap/report/print", tokens.fgRead, REKAP),
            await post("fg/report/csv", tokens.fgExport, PERIODIC),
            await post("fg/report/print", tokens.fgRead, PERIODIC),
        ];

        expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400]);
        expect(((await responses[0]!.json()) as { message: string }).message).toBe(TOO_LARGE);
        expect(await prisma.loggingActivity.count({ where: { email: { in: [READER_EMAIL, EXPORTER_EMAIL] } } })).toBe(0);
    }, 180_000);

    test("S06 413 for a body over 16 MiB, before validation and before any log row", async () => {
        // Build the 17 MiB string once; the four requests share it.
        const search = "x".repeat(17 * 1024 * 1024);
        const statuses: number[] = [];
        for (const [path, token] of [["fg/report/csv", tokens.fgExport], ["fg/report/print", tokens.fgRead], ["fg/rekap/report/csv", tokens.fgExport], ["fg/rekap/report/print", tokens.fgRead]] as const) {
            const response = await post(path, token, { scope: "ALL", query: { search } });
            statuses.push(response.status);
        }

        expect(statuses).toEqual([413, 413, 413, 413]);
        expect(await prisma.loggingActivity.count({ where: { email: { in: [READER_EMAIL, EXPORTER_EMAIL] } } })).toBe(0);
    }, 180_000);

    test("422 for paging fields, a rekap request without a period, and another type's column", async () => {
        const statuses = [
            (await post("fg/report/print", tokens.fgRead, { scope: "ALL", query: { page: 2 } })).status,
            (await post("fg/rekap/report/print", tokens.fgRead, { scope: "ALL" })).status,
            (await post("rm/rekap/report/print", tokens.rmRead, { ...REKAP, columns: ["sku", "size"] })).status,
        ];

        expect(statuses).toEqual([422, 422, 422]);
    });
});

describe("activity log (BR17, AC26)", () => {
    test("one log row per print and per CSV, with scope and column count and no SKU", async () => {
        const fg = await seedFg(`${PREFIX}GOR-70`);
        await issue(fg.id, "FG", activeId, 1);

        await post("fg/rekap/report/print", tokens.fgRead, REKAP);
        const afterPrint = await prisma.loggingActivity.findMany({ where: { email: READER_EMAIL } });
        await post("fg/rekap/report/csv", tokens.fgExport, REKAP);
        const afterCsv = await prisma.loggingActivity.findMany({ where: { email: EXPORTER_EMAIL } });
        await post("fg/report/print", tokens.fgRead, PERIODIC);
        await post("fg/report/csv", tokens.fgExport, { scope: "SELECTED", selected_ids: [fg.id], query: { start_year: 2026, start_month: 10, end_year: 2026, end_month: 10 }, columns: ["sku", "name"] });

        expect(afterPrint).toHaveLength(1);
        expect(afterCsv).toHaveLength(1);
        expect(afterPrint[0]!.description).toBe("Report fg item issuance: rekap print, scope=ALL, columns=default");
        expect(afterCsv[0]!.description).toBe("Report fg item issuance: rekap csv, scope=ALL, columns=default");
        expect(await prisma.loggingActivity.count({ where: { email: READER_EMAIL } })).toBe(2);
        expect(await prisma.loggingActivity.count({ where: { email: EXPORTER_EMAIL } })).toBe(2);
        const descriptions = (await prisma.loggingActivity.findMany({ where: { email: { in: [READER_EMAIL, EXPORTER_EMAIL] } } })).map((row) => row.description).join("\n");
        expect(descriptions).not.toContain(PREFIX);
        expect(descriptions).toContain("period csv, scope=SELECTED, columns=2");
    });
});
