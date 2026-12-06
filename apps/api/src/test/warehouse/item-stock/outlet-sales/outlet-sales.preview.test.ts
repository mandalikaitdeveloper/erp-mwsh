import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    ITEM_STOCK_SALES_IMPORT_MAX_BYTES,
    ITEM_STOCK_SALES_IMPORT_MAX_ROWS,
    ResponseItemStockSalesImportPreviewSchema,
    type ResponseItemStockSalesImportPreviewDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { getPreview, preview } from "../../../../modules/application/warehouse/item-stock/outlet-sales/outlet-sales.service.js";
import { newItem, trashItem } from "../stock.fixture.js";
import {
    clearSalesImportRedis,
    codeOf,
    cleanupSalesImport,
    csvFile,
    daysAgoJakarta,
    insertPostedImport,
    postGoodAt,
    readStoredPreview,
    SALES_OTHER_OWNER,
    SALES_OWNER,
    SALES_PREVIEW_KEY,
    SALES_PREVIEW_PATTERN,
    seedFgItems,
    seedOutlets,
    todayJakarta,
    tomorrowJakarta,
} from "./outlet-sales.fixture.js";

// S7g preview (AC165, AC166, AC168, AC170 preview parts; BR88, BR89, BR91, BR92). The preview takes no lock, reads the outlets, the
// items, the active imports, and the GOOD balances in one query each (D09), and stores the result in Redis under its own prefix.

const P = "osp-";
const code = (tag: string): string => codeOf(P, tag);
const TODAY = "2026-12-07";

type Outlets = Awaited<ReturnType<typeof seedOutlets>>;
let outlets: Outlets;
let items: Record<string, string>;

const run = (lines: string[], salesDate = "2026-12-05", owner = SALES_OWNER, now = new Date(`${TODAY}T05:00:00.000Z`)) =>
    preview(csvFile(lines), { sales_date: new Date(salesDate), original_filename: "penjualan.csv" }, owner, now);
const rowOf = (result: ResponseItemStockSalesImportPreviewDTO, rowNumber: number) => {
    const row = result.rows.find((candidate) => candidate.row_number === rowNumber);
    if (!row) throw new Error(`Baris ${rowNumber} tidak ada`);
    return row;
};
const previewKeys = () => redisClient.keys(SALES_PREVIEW_PATTERN);

beforeEach(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
    outlets = await seedOutlets(P, ["tp", "gc"]);
    items = await seedFgItems(P, ["GOR-30", "KTB-OTB"]);
    await newItem("RM", `${P}GB-2`, "GB-2");
});
afterAll(async () => {
    await cleanupSalesImport(P);
    await clearSalesImportRedis();
});

describe("AC165: sales date and header (BR88)", () => {
    test("a date after today in Asia/Jakarta is refused with STOCK_DATE_INVALID and no preview is stored", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);

        await expect(run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`], "2026-12-08")).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_DATE_INVALID",
        });

        expect(await previewKeys()).toEqual([]);
    });

    test("today and an earlier date are accepted; the date sets no time", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);
        const lines = ["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`];

        const today = await run(lines, TODAY);
        const old = await run(lines, "2025-01-31");

        expect(today.sales_date).toBe(TODAY);
        expect(old.sales_date).toBe("2025-01-31");
        expect(await prisma.itemStockMovement.count({ where: { item_id: items["GOR-30"]!, outlet_id: outlets.tp!.id } })).toBe(1);
    });

    test("the day is the day in Asia/Jakarta: 18:00 UTC is already tomorrow there", async () => {
        const lines = ["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`];

        await expect(run(lines, "2026-12-08", SALES_OWNER, new Date("2026-12-07T16:59:00.000Z"))).rejects.toMatchObject({ code: "STOCK_DATE_INVALID" });
        const result = await run(lines, "2026-12-08", SALES_OWNER, new Date("2026-12-07T17:01:00.000Z"));

        expect(result.sales_date).toBe("2026-12-08");
    });

    test("a header with semicolons, in lower case and in another order, is accepted", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);

        const result = await run(["qty; Outlet ;sku", `2;${code("tp")};${P}GOR-30`]);

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
        expect(rowOf(result, 2)).toMatchObject({ outlet_code: code("tp"), sku: `${P}GOR-30`, qty: 2, kind: "SALE", result: "VALID" });
    });

    test("a header without QTY is refused with IMPORT_HEADER_INVALID and names QTY", async () => {
        const failure = await run(["OUTLET,SKU", `${code("tp")},${P}GOR-30`]).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 400, code: "IMPORT_HEADER_INVALID" });
        expect((failure as Error).message).toContain("QTY");
        expect(await previewKeys()).toEqual([]);
    });

    test("an extra column and a repeated column are named", async () => {
        await expect(run(["OUTLET,SKU,QTY,NOTE", "a,b,1,c"])).rejects.toMatchObject({ code: "IMPORT_HEADER_INVALID", message: expect.stringContaining("NOTE") });
        await expect(run(["OUTLET,SKU,SKU,QTY", "a,b,c,1"])).rejects.toMatchObject({ code: "IMPORT_HEADER_INVALID", message: expect.stringContaining("SKU") });
    });

    test("an empty file, a header-only file, and a malformed file are refused with their codes", async () => {
        await expect(preview(Buffer.from(" \n\n"), { sales_date: new Date("2026-12-05"), original_filename: "a.csv" }, SALES_OWNER)).rejects.toMatchObject({ code: "IMPORT_FILE_EMPTY" });
        await expect(run(["OUTLET,SKU,QTY"])).rejects.toMatchObject({ code: "IMPORT_FILE_EMPTY" });
        await expect(run(['OUTLET,SKU,QTY', '"open,1,1'])).rejects.toMatchObject({ code: "IMPORT_FILE_INVALID" });
    });

    test("a file over 5 MiB answers 413 before it is parsed; more than 10,000 data rows answer 413", async () => {
        await expect(preview(Buffer.alloc(ITEM_STOCK_SALES_IMPORT_MAX_BYTES + 1, 0x61), { sales_date: new Date("2026-12-05"), original_filename: "a.csv" }, SALES_OWNER))
            .rejects.toMatchObject({ statusCode: 413 });
        const rows = Array.from({ length: ITEM_STOCK_SALES_IMPORT_MAX_ROWS + 1 }, () => "X,Y,1");

        await expect(run(["OUTLET,SKU,QTY", ...rows])).rejects.toMatchObject({ statusCode: 413 });
    });
});

describe("AC166: error rows, zero rows (BR89)", () => {
    test("five error rows: unknown outlet, RM item, a duplicate pair (both rows), and a QTY that is not a number", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);
        await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);

        const result = await run([
            "OUTLET,SKU,QTY",
            `OTL-XX,${P}GOR-30,1`,
            `${code("tp")},${P}GB-2,1`,
            `${code("tp")},${P}GOR-30,1`,
            `${code("tp")},${P}GOR-30,1`,
            `${code("gc")},${P}GOR-30,abc`,
        ]);

        expect(ResponseItemStockSalesImportPreviewSchema.safeParse(result).success).toBe(true);
        expect(result.counts).toEqual({ valid: 0, skipped: 0, error: 5 });
        expect(result.rows.map((row) => [row.row_number, row.result, row.message])).toEqual([
            [2, "ERROR", "Outlet 'OTL-XX' tidak ditemukan"],
            [3, "ERROR", `SKU '${P}GB-2' bukan item FG`],
            [4, "ERROR", "Outlet dan SKU ini muncul lebih dari sekali"],
            [5, "ERROR", "Outlet dan SKU ini muncul lebih dari sekali"],
            [6, "ERROR", expect.stringContaining("abc")],
        ]);
        expect(result.outlets).toEqual([]);
        expect(await prisma.itemStockMovement.count({ where: { item_id: items["GOR-30"]! } })).toBe(2);
    });

    test("an outlet and an item in Trash, and an unknown SKU, each get their own message", async () => {
        const trashedOutlet = (await seedOutlets(P, ["trash"]))["trash"]!;
        await prisma.outlet.update({ where: { id: trashedOutlet.id }, data: { deleted_at: new Date() } });
        const trashedItem = await newItem("FG", `${P}X-01`, "X-01");
        await trashItem(trashedItem);

        const result = await run(["OUTLET,SKU,QTY", `${trashedOutlet.code},${P}GOR-30,1`, `${code("tp")},${P}X-01,1`, `${code("tp")},${P}NOPE,1`]);

        expect(result.rows.map((row) => row.message)).toEqual([
            `Outlet '${trashedOutlet.code}' ada di Trash`,
            `Item '${P}X-01' ada di Trash`,
            `SKU '${P}NOPE' tidak ditemukan`,
        ]);
    });

    test("the error order is outlet, SKU, duplicate pair, QTY: a row with all four causes shows the outlet", async () => {
        const result = await run(["OUTLET,SKU,QTY", "NOPE,NOPE-SKU,abc", "NOPE,NOPE-SKU,abc", `${code("tp")},NOPE-SKU,abc`, `${code("tp")},${P}GOR-30,abc`]);

        expect(result.rows.map((row) => row.message)).toEqual([
            "Outlet 'NOPE' tidak ditemukan",
            "Outlet 'NOPE' tidak ditemukan",
            "SKU 'NOPE-SKU' tidak ditemukan",
            expect.stringContaining("abc"),
        ]);
    });

    test("QTY that is not whole is an error: 1,5 and 2.50; 1.000 is ambiguous; empty is an error, not a skip", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);

        const result = await run([
            "OUTLET,SKU,QTY",
            `${code("tp")},${P}GOR-30,"1,5"`,
            `${code("gc")},${P}GOR-30,2.50`,
            `${code("tp")},${P}KTB-OTB,1.000`,
            `${code("gc")},${P}KTB-OTB,`,
        ]);

        expect(result.counts).toEqual({ valid: 0, skipped: 0, error: 4 });
        expect(result.rows[0]!.message).toBe("Jumlah harus bilangan bulat");
        expect(result.rows[1]!.message).toBe("Jumlah harus bilangan bulat");
        expect(result.rows[2]!.message).toContain("ambigu");
        expect(result.rows[3]!.message).toBe("Jumlah harus bilangan bulat");
    });

    test("a QTY above the bound is an error; a negative QTY is a CUSTOMER_RETURN", async () => {
        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,99999999999`, `${code("gc")},${P}GOR-30,-3`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: "Jumlah terlalu besar" });
        expect(rowOf(result, 3)).toMatchObject({ qty: -3, kind: "CUSTOMER_RETURN", good_qty: null, result: "VALID", message: null });
    });

    test("a zero row is SKIPPED and posts nothing; a sale row beside it is VALID with GOOD on hand 5", async () => {
        await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`, `${code("gc")},${P}GOR-30,1`]);

        expect(result.counts).toEqual({ valid: 1, skipped: 1, error: 0 });
        expect(rowOf(result, 2)).toMatchObject({ qty: 0, kind: null, result: "SKIPPED", message: "Dilewati: jumlah 0" });
        expect(rowOf(result, 3)).toMatchObject({ qty: 1, kind: "SALE", good_qty: 5, result: "VALID" });
        expect(result.outlets).toEqual([{ slug: outlets.gc!.slug, code: code("gc"), name: outlets.gc!.name, sales_qty: 1, customer_return_qty: 0 }]);
    });

    test("A43: a file with only a zero row shows 0 valid and 1 skipped, and no import exists", async () => {
        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);

        expect(result.counts).toEqual({ valid: 0, skipped: 1, error: 0 });
        expect(result.outlets).toEqual([]);
        expect(await prisma.itemStockSalesImport.count({ where: { slug: { startsWith: P } } })).toBe(0);
    });

    test("a zero row of an unknown outlet is still an error; the row number is the physical line, blank lines count", async () => {
        const result = await run(["OUTLET,SKU,QTY", "", `NOPE,${P}GOR-30,0`]);

        expect(result.rows).toHaveLength(1);
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", message: "Outlet 'NOPE' tidak ditemukan" });
    });

    test("the totals are per outlet, over the VALID rows only, sorted by code", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 9);
        await postGoodAt(outlets.tp!.id, items["KTB-OTB"]!, 9);

        const result = await run([
            "OUTLET,SKU,QTY",
            `${code("tp")},${P}GOR-30,4`,
            `${code("tp")},${P}KTB-OTB,-2`,
            `${code("gc")},${P}GOR-30,-5`,
            `${code("gc")},${P}KTB-OTB,abc`,
        ]);

        expect(result.counts).toEqual({ valid: 3, skipped: 0, error: 1 });
        expect(result.outlets.map((outlet) => [outlet.code, outlet.sales_qty, outlet.customer_return_qty])).toEqual([
            [code("gc"), 0, 5],
            [code("tp"), 4, 2],
        ]);
    });
});

describe("AC168: shortage (BR91)", () => {
    test("a sale above GOOD on hand is an error with the GOOD on hand; the other outlet stays VALID", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 2);
        await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,3`, `${code("gc")},${P}GOR-30,1`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", good_qty: 2, message: "Melebihi stok Good outlet (Stok: 2)" });
        expect(rowOf(result, 3)).toMatchObject({ result: "VALID", good_qty: 5 });
        expect(await prisma.itemStockBalance.findFirst({ where: { outlet_id: outlets.gc!.id, item_id: items["GOR-30"]! } }).then((row) => Number(row!.qty))).toBe(5);
    });

    test("a sale of exactly GOOD on hand passes; an item with no balance row has GOOD 0 and refuses a sale", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 4);

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,4`, `${code("tp")},${P}KTB-OTB,1`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "VALID", good_qty: 4 });
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", good_qty: 0, message: "Melebihi stok Good outlet (Stok: 0)" });
    });

    test("a customer return needs no stock at the outlet and carries no GOOD on hand", async () => {
        const result = await run(["OUTLET,SKU,QTY", `${code("gc")},${P}GOR-30,-7`]);

        expect(rowOf(result, 2)).toMatchObject({ kind: "CUSTOMER_RETURN", good_qty: null, result: "VALID" });
    });
});

describe("AC170: one active import per outlet and sales date (BR92)", () => {
    test("a posted import of 2026-12-05 for OTL-TP: each OTL-TP row is an error, a file with OTL-GC rows only is valid, another date is valid", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);
        await postGoodAt(outlets.gc!.id, items["GOR-30"]!, 5);
        const posted = await insertPostedImport(P, "ipo1", [outlets.tp!.id], "2026-12-05");

        const both = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`, `${code("gc")},${P}GOR-30,1`], "2026-12-05");
        const gcOnly = await run(["OUTLET,SKU,QTY", `${code("gc")},${P}GOR-30,1`], "2026-12-05");
        const otherDate = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`], "2026-12-06");

        expect(rowOf(both, 2)).toMatchObject({
            result: "ERROR",
            message: `Outlet ini sudah diimpor untuk tanggal 2026-12-05 (${posted.documentNumber})`,
        });
        expect(rowOf(both, 3).result).toBe("VALID");
        expect(both.counts).toEqual({ valid: 1, skipped: 0, error: 1 });
        expect(gcOnly.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
        expect(otherDate.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });

    test("a cancelled import (its outlet row inactive) no longer blocks the date", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);
        await insertPostedImport(P, "ipo2", [outlets.tp!.id], "2026-12-05", { active: false });

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,1`], "2026-12-05");

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 0 });
    });

    test("a zero row of an imported outlet is still SKIPPED: BR92 applies to the rows that post", async () => {
        await insertPostedImport(P, "ipo3", [outlets.tp!.id], "2026-12-05");

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`], "2026-12-05");

        expect(result.counts).toEqual({ valid: 0, skipped: 1, error: 0 });
    });

    test("the cause that comes first wins: an imported outlet with a shortage shows the import", async () => {
        await insertPostedImport(P, "ipo4", [outlets.tp!.id], "2026-12-05");

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,9`], "2026-12-05");

        expect(result.rows[0]!.message).toContain("sudah diimpor");
        expect(result.rows[0]!.good_qty).toBeNull();
    });
});

describe("the stored preview (BR94; S7d pattern)", () => {
    test("Redis holds the preview under the owner with its own prefix, ids on VALID rows only, no S7d key", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 5);

        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,2`, `NOPE,${P}GOR-30,1`, `${code("tp")},${P}KTB-OTB,0`], "2026-12-05");

        const stored = await readStoredPreview(result.import_id);
        expect(stored!.owner).toBe(SALES_OWNER);
        const data = stored!.data as { sales_date: string; original_filename: string; entries: Array<Record<string, unknown>>; outlets: Array<Record<string, unknown>> };
        expect(data.sales_date).toBe("2026-12-05");
        expect(data.original_filename).toBe("penjualan.csv");
        expect(data.entries.map((entry) => [entry.result, entry.outlet_id === null, entry.item_id === null])).toEqual([
            ["VALID", false, false],
            ["ERROR", true, true],
            ["SKIPPED", true, true],
        ]);
        expect(data.outlets).toEqual([expect.objectContaining({ id: outlets.tp!.id, sales_qty: 2, customer_return_qty: 0 })]);
        expect(await redisClient.keys("item-stock-import:*")).toEqual([]);
        expect(await redisClient.ttl(SALES_PREVIEW_KEY(result.import_id))).toBeGreaterThan(3_500);
    });

    test("the stored original file name is the base name without control characters, 255 at most", async () => {
        const result = await preview(csvFile(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]), { sales_date: new Date("2026-12-05"), original_filename: "C:\\data\\x/jual\u0007an.csv" }, SALES_OWNER);

        expect(((await readStoredPreview(result.import_id))!.data as { original_filename: string }).original_filename).toBe("jualan.csv");
        const long = await preview(csvFile(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]), { sales_date: new Date("2026-12-05"), original_filename: `${"a".repeat(300)}.csv` }, SALES_OWNER);
        expect(((await readStoredPreview(long.import_id))!.data as { original_filename: string }).original_filename).toHaveLength(255);
    });

    test("the preview reload returns the same body for its owner and 404 for another owner or an unknown id", async () => {
        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);

        expect(await getPreview(result.import_id, SALES_OWNER)).toEqual(result);
        await expect(getPreview(result.import_id, SALES_OTHER_OWNER)).rejects.toMatchObject({ statusCode: 404, code: "IMPORT_NOT_FOUND" });
        await expect(getPreview(crypto.randomUUID(), SALES_OWNER)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("a stored value that is not valid reads as a missing preview", async () => {
        const result = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);
        await redisClient.setex(SALES_PREVIEW_KEY(result.import_id), 60, JSON.stringify({ owner: SALES_OWNER, data: { import_id: "x" } }));

        await expect(getPreview(result.import_id, SALES_OWNER)).rejects.toMatchObject({ statusCode: 404 });
        await redisClient.setex(SALES_PREVIEW_KEY(result.import_id), 60, "not json");
        await expect(getPreview(result.import_id, SALES_OWNER)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("one live preview per owner: a new preview removes the older one; another owner keeps theirs", async () => {
        const first = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);
        const foreign = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`], "2026-12-05", SALES_OTHER_OWNER);

        const second = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);

        expect(await readStoredPreview(first.import_id)).toBeNull();
        expect(await readStoredPreview(second.import_id)).not.toBeNull();
        expect(await readStoredPreview(foreign.import_id)).not.toBeNull();
    });

    test("an older preview whose import already has a status stays until its TTL", async () => {
        const first = await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);
        await redisClient.setex(`item-stock-sales-import:status:${first.import_id}`, 60, "x");

        await run(["OUTLET,SKU,QTY", `${code("tp")},${P}GOR-30,0`]);

        expect(await readStoredPreview(first.import_id)).not.toBeNull();
    });
});

describe("D09: one query each, no query per row", () => {
    test("the number of database calls does not depend on the number of rows", async () => {
        await postGoodAt(outlets.tp!.id, items["GOR-30"]!, 99);
        const file = (rows: number) => ["OUTLET,SKU,QTY", ...Array.from({ length: rows }, (_, index) => `${code("tp")},${P}${index === 0 ? "GOR-30" : `X${index}`},1`)];
        // Counts the SQL statements that reach the database driver.
        const statements = spyOn(Client.prototype, "query");
        try {
            statements.mockClear();
            await run(file(3));
            const few = statements.mock.calls.length;
            statements.mockClear();
            await run(file(60));
            const many = statements.mock.calls.length;

            expect(few).toBeGreaterThan(0);
            expect(many).toBe(few);
        } finally {
            statements.mockRestore();
        }
    });
});

describe("the date helpers of the fixture", () => {
    test("tomorrow is after today and an earlier day is before it", () => {
        expect(tomorrowJakarta() > todayJakarta()).toBe(true);
        expect(daysAgoJakarta(3) < todayJakarta()).toBe(true);
    });
});
