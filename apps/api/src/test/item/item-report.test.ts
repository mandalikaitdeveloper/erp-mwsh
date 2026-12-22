import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_FG_REPORT_COLUMN_KEYS, ITEM_RM_REPORT_COLUMN_KEYS } from "@erp/shared/item/item.schema";
import { ITEM_CSV_COLUMNS, ITEM_CSV_TEXT_MARKER, ItemImportFgRowSchema, ItemImportRmRowSchema } from "@erp/shared/item/import/import.schema";
import { ResponseTableReportSchema } from "@erp/shared/report/report.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/item.service.js";
import { escapeCell } from "../../lib/table-report.js";
import { TEST_STAFF_ID } from "../setup.js";

// T10: POST /report/csv of FG and RM items (BR6, BR11, BR14, AC14 export half, AB4, S18).

const REPORT_KEY_COUNT = { FG: ITEM_FG_REPORT_COLUMN_KEYS.length, RM: ITEM_RM_REPORT_COLUMN_KEYS.length } as const;
const PREFIX = "IRP-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9922;
const ACTOR = "item-report-actor@test.local";
const BOM = "﻿";
// S8: a default report is the import header row. The FG key `forecast_group` is on request only and reads "Grup Forecast".
const reportHeaders = (type: "FG" | "RM"): string[] => [...ITEM_CSV_COLUMNS[type].slice(0, REPORT_KEY_COUNT[type] - (type === "FG" ? 1 : 0))];

type Type = "FG" | "RM";
const LOWER = { FG: "fg", RM: "rm" } as const;
const OTHER: Record<Type, Type> = { FG: "RM", RM: "FG" };

const tokens: Record<string, string> = {};
const mint = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
const url = (type: Type) => `/api/app/item/${LOWER[type]}/report/csv`;

const post = (type: Type, body: unknown, token: string | null = tokens[`${LOWER[type]}Read`]!) =>
    app.request(url(type), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });

const seed = (type: Type, sku: string, name = `${PREFIX}Item ${sku}`) =>
    type === "FG"
        ? createItem({ type: "FG", data: { sku, name, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local")
        : createItem(
              { type: "RM", data: { sku, name, category: `${PREFIX}Botol`, unit: UNIT, min_stock: 2.5, is_others: true } },
              "seed@test.local",
          );

// RFC 4180 reader: quoted cells, doubled quotes, CRLF line ends.
const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const char = text[i]!;
        if (quoted) {
            if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
            else if (char === '"') quoted = false;
            else cell += char;
        } else if (char === '"') quoted = true;
        else if (char === ",") { row.push(cell); cell = ""; }
        else if (char === "\r" && text[i + 1] === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i += 1; }
        else cell += char;
    }
    if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
    return rows;
};

const readCsv = async (response: Response) => {
    // `response.text()` drops the BOM; read the bytes to see it.
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer());
    expect(text.startsWith(BOM)).toBe(true);
    expect(text.endsWith("\r\n")).toBe(true);
    return { text, rows: parseCsv(text.slice(BOM.length)) };
};

async function cleanup(): Promise<void> {
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    for (const type of ["FG", "RM"] as const) {
        const key = LOWER[type];
        tokens[`${key}Read`] = await mint([`item:${key}:read`], ACTOR);
        tokens[`${key}Write`] = await mint([`item:${key}:write`], "item-report-writer@test.local");
    }
});

beforeEach(cleanup);
afterAll(cleanup);

describe.each(["FG", "RM"] as const)("%s item report CSV", (type) => {
    const key = LOWER[type];
    // S8: the export holds the report keys of the contract. The forecast columns of the FG import file are optional and not exported.
    const columns = reportHeaders(type);

    test("401 without a token", async () => {
        expect((await post(type, { scope: "ALL" }, null)).status).toBe(401);
    });

    test("403 for a write-only token and for the read key of the other type, and no log row", async () => {
        const writeOnly = await post(type, { scope: "ALL" }, tokens[`${key}Write`]!);
        const otherType = await post(type, { scope: "ALL" }, tokens[`${LOWER[OTHER[type]]}Read`]!);

        expect([writeOnly.status, otherType.status]).toEqual([403, 403]);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("AC14: an export of 3 items has the import header row, 3 data rows, and re-imports without errors", async () => {
        for (const sku of ["B", "A", "C"]) await seed(type, `${PREFIX}${sku}`);
        await seed(OTHER[type], `${PREFIX}OTHER`);

        const response = await post(type, { scope: "ALL", query: { sortBy: "sku", sortOrder: "asc" } });

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
        expect(response.headers.get("content-disposition")).toContain("attachment");
        const { rows } = await readCsv(response);
                expect(rows[0]).toEqual(reportHeaders(type));
        const data = rows.slice(1).filter((row) => row[0]!.startsWith(PREFIX));
        expect(rows).toHaveLength(1 + data.length);
        expect(data.map((row) => row[0])).toEqual([`${PREFIX}A`, `${PREFIX}B`, `${PREFIX}C`]);
        const schema = type === "FG" ? ItemImportFgRowSchema : ItemImportRmRowSchema;
        for (const row of data) {
            const parsed = schema.safeParse(Object.fromEntries(columns.map((column, index) => [column, row[index]!])));
            expect(parsed.error?.issues ?? []).toEqual([]);
        }
        // S2B: the purchase cells are blank for an item without supplier rows; FG adds PLAN PURCHASE (FALSE here).
        expect(data[0]).toEqual(
            type === "FG"
                ? [`${PREFIX}A`, `${PREFIX}Item ${PREFIX}A`, `${PREFIX}Parfum`, UNIT, "ACTIVE", String(SIZE), "WOMEN", "FALSE", "FALSE", "Tidak", "", "", "", "", "", ""]
                : [`${PREFIX}A`, `${PREFIX}Item ${PREFIX}A`, `${PREFIX}Botol`, UNIT, "ACTIVE", "2.5", "TRUE", "Tidak", "", "", "", "", "", ""],
        );
        expect(rows.some((row) => row[0] === `${PREFIX}OTHER`)).toBe(false);
    });

    test("AC5 (qc special-test-required): a flagged item exports SPECIAL TEST REQUIRED Ya", async () => {
        const flagged = await seed(type, `${PREFIX}STR`);
        // The DB CHECK items_special_test_required_purchasable_check needs plan_purchase true on an FG item.
        await prisma.item.update({
            where: { id: flagged.id },
            data: { special_test_required: true, ...(type === "FG" ? { plan_purchase: true } : {}) },
        });

        const { rows } = await readCsv(await post(type, { scope: "ALL", query: { search: `${PREFIX}STR` } }));

        const headers = reportHeaders(type);
        const row = rows.find((candidate) => candidate[0] === `${PREFIX}STR`)!;
        expect(row[headers.indexOf("SPECIAL TEST REQUIRED")]).toBe("Ya");
        if (type === "FG") expect(row[headers.indexOf("PLAN PURCHASE")]).toBe("TRUE");
    });

    test("AB4: a text cell that starts with a formula character carries the marker, so a spreadsheet shows text", async () => {
        await seed(type, `${PREFIX}F1`, "=HYPERLINK(\"http://x\")");
        await seed(type, `${PREFIX}F2`, "Name, with \"quote\"");

        const { text, rows } = await readCsv(await post(type, { scope: "ALL", query: { search: PREFIX, sortBy: "sku", sortOrder: "asc" } }));

        expect(rows[1]![1]).toBe(`${ITEM_CSV_TEXT_MARKER}=HYPERLINK("http://x")`);
        expect(rows[2]![1]).toBe("Name, with \"quote\"");
        expect(text).toContain(`"Name, with ""quote"""`);
        expect(rows.slice(1).every((row) => !/^[=+\-@\t\r]/.test(row[1]!))).toBe(true);
    });

    test("BR11 round trip: a name and a category with a formula prefix come back unchanged", async () => {
        const created =
            type === "FG"
                ? await createItem({ type: "FG", data: { sku: `${PREFIX}RT`, name: "=SUM(A1)", category: "@cat", unit: UNIT, size: SIZE, gender: "MEN", description: "-note" } }, "seed@test.local")
                : await createItem({ type: "RM", data: { sku: `${PREFIX}RT`, name: "=SUM(A1)", category: "@cat", unit: UNIT, description: "-note" } }, "seed@test.local");

        const { rows } = await readCsv(await post(type, { scope: "ALL", query: { search: `${PREFIX}RT` } }));

        expect(rows).toHaveLength(2);
        const schema = type === "FG" ? ItemImportFgRowSchema : ItemImportRmRowSchema;
        const parsed = schema.parse(Object.fromEntries(columns.map((column, index) => [column, rows[1]![index]!])));
        expect(parsed).toMatchObject({ SKU: created.sku, NAME: "=SUM(A1)", CATEGORY: "@cat" });
    });

    test("AC20: the file has no DESCRIPTION column and holds no stored description, and a body with `description` answers 422 (validator status)", async () => {
        await seed(type, `${PREFIX}D1`);
        await prisma.item.update({ where: { sku: `${PREFIX}D1` }, data: { description: "Botol kaca" } });

        const { text, rows } = await readCsv(await post(type, { scope: "ALL", query: { search: `${PREFIX}D1` } }));

        expect(rows[0]).toEqual(reportHeaders(type));
        expect(rows[0]).not.toContain("DESCRIPTION");
        expect(text).not.toContain("Botol kaca");
        const refused = await post(type, { scope: "ALL", columns: ["sku", "description"] });
        expect(refused.status).toBe(422);
    });

    test("ALL applies the list filters: view and search", async () => {
        const live = await seed(type, `${PREFIX}LIVE`);
        const stopped = await seed(type, `${PREFIX}STOP`);
        await prisma.item.update({ where: { id: stopped.id }, data: { status: "DISCONTINUE" } });

        const main = await readCsv(await post(type, { scope: "ALL", query: { search: PREFIX } }));
        const discontinue = await readCsv(await post(type, { scope: "ALL", query: { search: PREFIX, view: "discontinue" } }));

        expect(main.rows.slice(1).map((row) => row[0])).toEqual([live.sku]);
        expect(discontinue.rows.slice(1).map((row) => row[0])).toEqual([`${PREFIX}STOP`]);
    });

    test("SELECTED exports only the chosen items, in the requested sort", async () => {
        const a = await seed(type, `${PREFIX}S-A`);
        await seed(type, `${PREFIX}S-B`);
        const c = await seed(type, `${PREFIX}S-C`);

        const { rows } = await readCsv(
            await post(type, { scope: "SELECTED", selected_ids: [a.id, c.id], query: { sortBy: "sku", sortOrder: "desc" } }),
        );

        expect(rows.slice(1).map((row) => row[0])).toEqual([c.sku, a.sku]);
    });

    test("SELECTED with an id of the other type answers 409, and the other SKU is not leaked", async () => {
        const own = await seed(type, `${PREFIX}OWN`);
        const foreign = await seed(OTHER[type], `${PREFIX}FOREIGN`);

        const response = await post(type, { scope: "SELECTED", selected_ids: [own.id, foreign.id] });

        expect(response.status).toBe(409);
        expect(await response.text()).not.toContain(`${PREFIX}FOREIGN`);
    });

    test("SELECTED with a Trash id answers 409 in the main view", async () => {
        const item = await seed(type, `${PREFIX}GONE`);
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });

        expect((await post(type, { scope: "SELECTED", selected_ids: [item.id] })).status).toBe(409);
    });

    if (type === "FG") {
        test("forecast_group column holds the group name, empty without a group, in the CSV and in the print", async () => {
            const group = await prisma.forecastGroup.create({ data: { name: `${PREFIX}Grup`, name_key: `${PREFIX}grup`.toLowerCase() } });
            try {
                const grouped = await seed("FG", `${PREFIX}GRP`);
                await seed("FG", `${PREFIX}FREE`);
                await prisma.finishGoodForecastParam.update({ where: { item_id: grouped.id }, data: { forecast_group_id: group.id } });
                const body = { scope: "ALL", query: { search: PREFIX, sortBy: "sku", sortOrder: "asc" }, columns: ["sku", "forecast_group"] };

                const { rows } = await readCsv(await post("FG", body));
                const printed = await app.request("/api/app/item/fg/report/print", {
                    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens.fgRead}` }, body: JSON.stringify(body),
                });
                const print = (await printed.json()) as { data: { columns: Array<{ key: string; label: string }>; rows: Array<Record<string, unknown>> } };

                expect(rows).toEqual([["SKU", "Grup Forecast"], [`${PREFIX}FREE`, ""], [`${PREFIX}GRP`, `${PREFIX}Grup`]]);
                expect(print.data.columns).toEqual([{ key: "sku", label: "SKU" }, { key: "forecast_group", label: "Grup Forecast" }]);
                expect(print.data.rows.map((row) => row.forecast_group)).toEqual([null, `${PREFIX}Grup`]);
            } finally {
                await prisma.finishGoodForecastParam.deleteMany({ where: { forecast_group_id: group.id } });
                await prisma.forecastGroup.delete({ where: { id: group.id } });
            }
        });
    }

    test("columns option exports only the chosen columns in the requested order", async () => {
        await seed(type, `${PREFIX}COL`);

        const { rows } = await readCsv(await post(type, { scope: "ALL", query: { search: PREFIX }, columns: ["name", "sku"] }));

        expect(rows[0]).toEqual(["NAME", "SKU"]);
        expect(rows[1]).toEqual([`${PREFIX}Item ${PREFIX}COL`, `${PREFIX}COL`]);
    });

    test("422 for a column of the other type and for paging fields in the query", async () => {
        const foreignColumn = type === "FG" ? "min_stock" : "size";

        const wrongColumn = await post(type, { scope: "ALL", columns: ["sku", foreignColumn] });
        const paging = await post(type, { scope: "ALL", query: { page: 2 } });
        const mixed = await post(type, { scope: "ALL", selected_ids: ["11111111-1111-4111-8111-111111111111"] });

        expect([wrongColumn.status, paging.status, mixed.status]).toEqual([422, 422, 422]);
    });

    test("400 when the filter holds more than 50,000 rows, before any row is read", async () => {
        const seeded = await seed(type, `${PREFIX}CAP-0`);
        await prisma.$executeRaw`
            INSERT INTO items (id, sku, type, name, category_id, unit_id, status, size_id, gender, min_stock, is_others, updated_at)
            SELECT gen_random_uuid()::text, ${`${PREFIX}CAP-`} || g, template.type, 'cap', template.category_id, template.unit_id,
                   'ACTIVE', template.size_id, template.gender, template.min_stock, template.is_others, now()
            FROM generate_series(1, 50000) AS g, (SELECT * FROM items WHERE id = ${seeded.id}) AS template`;

        const response = await post(type, { scope: "ALL", query: { search: PREFIX } });

        expect(response.status).toBe(400);
        expect(((await response.json()) as { message: string }).message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    }, 120_000);

    test("413 when the body is over 16 MiB", async () => {
        const response = await app.request(url(type), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[`${key}Read`]!}` },
            body: JSON.stringify({ scope: "ALL", query: { search: "x".repeat(17 * 1024 * 1024) } }),
        });

        expect(response.status).toBe(413);
    });

    test("one CREATE log row names the type, scope, and column count, and no SKU", async () => {
        await seed(type, `${PREFIX}LOG`);

        await post(type, { scope: "ALL", query: { search: PREFIX } });

        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.activity).toBe("CREATE");
        expect(logs[0]!.description).toBe(`Report ${key} item: csv, scope=ALL, columns=default`);
    });
});

// T28: POST /report/print (BR25, AC27, S06, S18) and the list order of the report (BR11).

const printUrl = (type: Type) => `/api/app/item/${LOWER[type]}/report/print`;
const printPost = (type: Type, body: unknown, token: string | null = tokens[`${LOWER[type]}Read`]!) =>
    app.request(printUrl(type), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });
const dataOf = async (response: Response) =>
    ResponseTableReportSchema.parse(((await response.json()) as { data: unknown }).data);

describe.each(["FG", "RM"] as const)("%s item report print", (type) => {
    const key = LOWER[type];

    test("401 without a token", async () => {
        expect((await printPost(type, { scope: "ALL" }, null)).status).toBe(401);
    });

    test("403 for a write-only token and for the read key of the other type, and no log row", async () => {
        const writeOnly = await printPost(type, { scope: "ALL" }, tokens[`${key}Write`]!);
        const otherType = await printPost(type, { scope: "ALL" }, tokens[`${LOWER[OTHER[type]]}Read`]!);

        expect([writeOnly.status, otherType.status]).toEqual([403, 403]);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("AC27: 2 selected items and the columns SKU and NAME print 2 rows and 2 columns, and write one activity row", async () => {
        const a = await seed(type, `${PREFIX}P-A`);
        await seed(type, `${PREFIX}P-B`);
        const c = await seed(type, `${PREFIX}P-C`);

        const response = await printPost(type, { scope: "SELECTED", selected_ids: [a.id, c.id], columns: ["sku", "name"], query: { sortBy: "sku", sortOrder: "asc" } });

        expect(response.status).toBe(200);
        const report = await dataOf(response);
        expect(report).toEqual({
            title: `Item ${type}`,
            columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "NAME" }],
            rows: [{ sku: a.sku, name: a.name }, { sku: c.sku, name: c.name }],
            total: 2,
        });
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!).toMatchObject({ activity: "CREATE", description: `Report ${key} item: print, scope=SELECTED, columns=2` });
        expect(logs[0]!.description).not.toContain(PREFIX);
    });

    test("AC20: the print has no description column and no stored description, and a body with `description` answers 422 (validator status)", async () => {
        await seed(type, `${PREFIX}P-D1`);
        await prisma.item.update({ where: { sku: `${PREFIX}P-D1` }, data: { description: "Botol kaca" } });

        const response = await printPost(type, { scope: "ALL", query: { search: `${PREFIX}P-D1` } });

        const report = await dataOf(response);
        expect(report.columns.map((column) => column.key)).not.toContain("description");
        expect(JSON.stringify(report)).not.toContain("Botol kaca");
        expect((await printPost(type, { scope: "ALL", columns: ["sku", "description"] })).status).toBe(422);
    });

    test("ALL prints the import columns of the type by default, with the list filters, and writes the print log text", async () => {
        const live = await seed(type, `${PREFIX}P-LIVE`);
        const stop = await seed(type, `${PREFIX}P-STOP`);
        await prisma.item.update({ where: { id: stop.id }, data: { status: "DISCONTINUE" } });

        const report = await dataOf(await printPost(type, { scope: "ALL", query: { search: PREFIX } }));

        expect(report.columns.map((column) => column.label)).toEqual(reportHeaders(type));
        expect(report.rows.map((row) => row.sku)).toEqual([live.sku]);
        expect((await prisma.loggingActivity.findFirstOrThrow({ where: { email: ACTOR } })).description).toBe(
            `Report ${key} item: print, scope=ALL, columns=default`,
        );
    });

    test("ALL orders by the category name, ascending and descending, and breaks ties by id", async () => {
        const make = (sku: string, category: string) =>
            type === "FG"
                ? createItem({ type: "FG", data: { sku, name: sku, category, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local")
                : createItem({ type: "RM", data: { sku, name: sku, category, unit: UNIT } }, "seed@test.local");
        await make(`${PREFIX}K-1`, `${PREFIX}Mmm`);
        await make(`${PREFIX}K-2`, `${PREFIX}Aaa`);
        await make(`${PREFIX}K-3`, `${PREFIX}Zzz`);

        const asc = await dataOf(await printPost(type, { scope: "ALL", query: { search: PREFIX, sortBy: "category", sortOrder: "asc" }, columns: ["sku", "category"] }));
        const desc = await dataOf(await printPost(type, { scope: "ALL", query: { search: PREFIX, sortBy: "category", sortOrder: "desc" }, columns: ["sku"] }));

        expect(asc.rows.map((row) => row.sku)).toEqual([`${PREFIX}K-2`, `${PREFIX}K-1`, `${PREFIX}K-3`]);
        expect(desc.rows.map((row) => row.sku)).toEqual([`${PREFIX}K-3`, `${PREFIX}K-1`, `${PREFIX}K-2`]);
    });

    test("SELECTED orders by the category name too", async () => {
        const make = (sku: string, category: string) =>
            type === "FG"
                ? createItem({ type: "FG", data: { sku, name: sku, category, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local")
                : createItem({ type: "RM", data: { sku, name: sku, category, unit: UNIT } }, "seed@test.local");
        const m = await make(`${PREFIX}K-1`, `${PREFIX}Mmm`);
        const a = await make(`${PREFIX}K-2`, `${PREFIX}Aaa`);

        const { rows } = await dataOf(await printPost(type, { scope: "SELECTED", selected_ids: [m.id, a.id], query: { sortBy: "category", sortOrder: "asc" }, columns: ["sku"] }));

        expect(rows.map((row) => row.sku)).toEqual([a.sku, m.sku]);
    });

    test("409 for a stale selection and no log row", async () => {
        const own = await seed(type, `${PREFIX}P-OWN`);
        const gone = await seed(type, `${PREFIX}P-GONE`);
        await prisma.item.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });

        const stale = await printPost(type, { scope: "SELECTED", selected_ids: [own.id, gone.id] });

        expect(stale.status).toBe(409);
        expect(((await stale.json()) as { message: string }).message).toBe("Pilihan data berubah. Refresh dan pilih ulang.");
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("422 for a column of the other type, paging fields, and an empty selection", async () => {
        const foreignColumn = type === "FG" ? "min_stock" : "size";

        const statuses = [
            (await printPost(type, { scope: "ALL", columns: ["sku", foreignColumn] })).status,
            (await printPost(type, { scope: "ALL", query: { page: 2 } })).status,
            (await printPost(type, { scope: "SELECTED", selected_ids: [] })).status,
        ];

        expect(statuses).toEqual([422, 422, 422]);
    });

    test("S06: 413 for a body over 16 MiB, before validation and before any log row", async () => {
        const response = await app.request(printUrl(type), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[`${key}Read`]!}` },
            body: JSON.stringify({ scope: "ALL", query: { search: "x".repeat(17 * 1024 * 1024) } }),
        });

        expect(response.status).toBe(413);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });
});

describe("CSV order by category", () => {
    test("the CSV of ALL sorts by the category name, not by the object (FG)", async () => {
        await createItem({ type: "FG", data: { sku: `${PREFIX}Q-1`, name: "q1", category: `${PREFIX}Mmm`, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local");
        await createItem({ type: "FG", data: { sku: `${PREFIX}Q-2`, name: "q2", category: `${PREFIX}Aaa`, unit: UNIT, size: SIZE, gender: "WOMEN" } }, "seed@test.local");

        const { rows } = await readCsv(await post("FG", { scope: "ALL", query: { search: PREFIX, sortBy: "category", sortOrder: "asc" }, columns: ["sku"] }));

        expect(rows.slice(1).map((row) => row[0])).toEqual([`${PREFIX}Q-2`, `${PREFIX}Q-1`]);
    });
});

describe("L4: full-width formula characters in the export", () => {
    test.each(["＝", "＋", "－", "＠"])("a text cell that starts with %s gets the ' prefix from escapeCell", (lead) => {
        expect(escapeCell(`${lead}SUM(A1)`)).toBe(`'${lead}SUM(A1)`);
    });

    test("a supplier name that starts with ＝ exports with the text marker, and the RM import row schema reads it back", async () => {
        const token = await mint(["item:rm:read", "supplier:read"], ACTOR);
        await prisma.supplier.create({
            data: { code: `${PREFIX}SUP`, name: "＝PT Kaca", slug: "irp-sup", country: "Indonesia", source: "LOCAL", currency: "IDR" },
        });
        await createItem(
            {
                type: "RM",
                data: {
                    sku: `${PREFIX}SN`,
                    name: `${PREFIX}Botol`,
                    category: `${PREFIX}Botol`,
                    unit: UNIT,
                    min_stock: 2.5,
                    is_others: true,
                    suppliers: [{ supplier_slug: "irp-sup", unit_price: 100, currency: "IDR", is_preferred: true }],
                },
            },
            "seed@test.local",
        );

        const { rows } = await readCsv(await post("RM", { scope: "ALL", query: { search: `${PREFIX}SN` } }, token));

        const columns = ITEM_CSV_COLUMNS.RM;
        expect(rows).toHaveLength(2);
        expect(rows[1]![columns.indexOf("SUPPLIER NAME")]).toBe(`${ITEM_CSV_TEXT_MARKER}＝PT Kaca`);
        const parsed = ItemImportRmRowSchema.safeParse(Object.fromEntries(columns.map((column, index) => [column, rows[1]![index]!])));
        expect(parsed.error?.issues ?? []).toEqual([]);
        expect(parsed.data?.["SUPPLIER NAME"]).toBe("＝PT Kaca");
    });
});
