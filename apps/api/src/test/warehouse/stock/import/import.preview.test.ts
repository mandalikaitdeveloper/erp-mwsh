import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
    ITEM_STOCK_IMPORT_MAX_BYTES,
    ITEM_STOCK_IMPORT_MAX_ROWS,
    ResponseItemStockImportPreviewSchema,
    type ResponseItemStockImportPreviewDTO,
} from "@erp/shared/warehouse/stock/import/import.schema";
import { redisClient } from "../../../../config/redis.js";
import { getPreview, preview } from "../../../../modules/application/warehouse/stock/import/import.service.js";
import prisma from "../../../../config/prisma.js";
import { ensureSystemWarehouse, IN_TRANSIT_SLUG } from "../../../fixtures/system-warehouse.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../../../fixtures/qc-warehouse.js";
import { cleanupItemStock, newItem, newWarehouse, trashItem } from "../stock.fixture.js";
import {
    csvFile,
    IMPORT_OWNER,
    IMPORT_PREVIEW_KEY,
    keyNamesOf,
    OTHER_OWNER,
    postGood,
    postInThenOut,
    postReject,
    readStoredPreview,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import preview (AC65 preview part, AC66, AC67, AC68, AC88, AB16, SOP 33; BR41, BR42, BR43, BR46).
// The preview takes no lock, reads the SKUs in one query and the BR43 stock in one query, and stores the result in
// Redis with no month and no date (BR44, A21).

const P = "isp-";
const HAS_STOCK = "Item sudah punya stok di gudang ini. Pakai Adjust.";

type Type = "FG" | "RM";
const run = (type: Type, lines: string[], slug = `${P}gfg-sby`, owner = IMPORT_OWNER): Promise<ResponseItemStockImportPreviewDTO> =>
    preview(type, csvFile(lines), { location_slug: slug }, owner);
const rowOf = (result: ResponseItemStockImportPreviewDTO, rowNumber: number) => {
    const row = result.rows.find((candidate) => candidate.row_number === rowNumber);
    if (!row) throw new Error(`Baris ${rowNumber} tidak ada`);
    return row;
};

describe("preview: rows of the FG screen (AC65 preview part, AC66, SOP 33)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
        await newItem("RM", `${P}FO-AAA`, "FO-AAA");
        await trashItem(await newItem("FG", `${P}X-01`, "X-01"));
    });
    afterAll(() => cleanupItemStock(P));

    test("AC65: two rows are valid and an empty QTY is skipped with no message", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`]);

        expect(ResponseItemStockImportPreviewSchema.safeParse(result).success).toBe(true);
        expect(result.counts).toEqual({ valid: 2, skipped: 1, error: 0 });
        expect(result.location).toEqual({ slug: `${P}gfg-sby`, name: `${P}gfg-sby gudang` });
        expect(result.rows).toEqual([
            { row_number: 2, sku: `${P}GOR-30`, qty: 12, result: "VALID", message: null },
            { row_number: 3, sku: `${P}KTB-OTB`, qty: 8, result: "VALID", message: null },
            { row_number: 4, sku: `${P}NEW-1`, qty: null, result: "SKIPPED", message: null },
        ]);
    });

    test("AC66: unknown SKU, RM item, Trash item, a SKU twice, and a formula cell each get their own row error", async () => {
        const result = await run("FG", [
            "SKU,QTY",
            `${P}ZZZ-9,5`, // 2
            `${P}FO-AAA,5`, // 3
            `${P}X-01,5`, // 4
            `${P}GOR-30,5`, // 5
            `${P}GOR-30,5`, // 6
            "=SUM(A1),5", // 7
            `${P}KTB-OTB,5`, // 8
        ]);

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 6 });
        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: "SKU tidak dikenal." });
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", message: "SKU bukan item FG." });
        expect(rowOf(result, 4)).toMatchObject({ result: "ERROR", message: "Item ada di Sampah." });
        expect(rowOf(result, 5)).toMatchObject({ result: "ERROR", message: "SKU muncul lebih dari satu kali di berkas." });
        expect(rowOf(result, 6)).toMatchObject({ result: "ERROR", message: "SKU muncul lebih dari satu kali di berkas." });
        expect(rowOf(result, 7)).toMatchObject({ result: "ERROR", message: "SKU tidak dikenal." });
        expect(rowOf(result, 8)).toMatchObject({ result: "VALID", qty: 5, message: null });
    });

    test("an RM screen names the other type as 'SKU bukan item RM.'", async () => {
        const result = await run("RM", ["SKU,QTY", `${P}GOR-30,5`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: "SKU bukan item RM." });
    });

    test("SOP 33: a bad SKU with an empty QTY is an error, not a skip; a good SKU with an empty QTY is a skip", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}ZZZ-9,`, `${P}X-01,`, `${P}FO-AAA,`, `${P}GOR-30,`, ",5"]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: "SKU tidak dikenal." });
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", message: "Item ada di Sampah." });
        expect(rowOf(result, 4)).toMatchObject({ result: "ERROR", message: "SKU bukan item FG." });
        expect(rowOf(result, 5)).toMatchObject({ result: "SKIPPED", message: null });
        expect(rowOf(result, 6)).toMatchObject({ result: "ERROR", message: "SKU tidak dikenal." });
        expect(result.counts).toEqual({ valid: 0, skipped: 1, error: 4 });
    });

    test("a SKU cell with spaces is trimmed, and a blank line between rows keeps the file row numbers", async () => {
        const result = await run("FG", ["SKU,QTY", `  ${P}GOR-30 , 3 `, "", `${P}KTB-OTB,4`]);

        expect(rowOf(result, 2)).toMatchObject({ sku: `${P}GOR-30`, qty: 3, result: "VALID" });
        expect(rowOf(result, 4)).toMatchObject({ sku: `${P}KTB-OTB`, qty: 4, result: "VALID" });
    });

    test("the header is read in any order and any case", async () => {
        const result = await run("FG", [" qty , Sku ", `7,${P}GOR-30`]);

        expect(rowOf(result, 2)).toMatchObject({ sku: `${P}GOR-30`, qty: 7, result: "VALID" });
    });
});

describe("preview: QTY text (AC67, AC88)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30"]);
        await seedItems(P, "RM", ["FO-AAA", "FO-BBB", "FO-CCC", "FO-DDD", "FO-EEE", "FO-FFF", "FO-GGG"]);
    });
    afterAll(() => cleanupItemStock(P));

    test.each([
        ["2.5", "Jumlah FG harus bilangan bulat, tanpa titik atau koma."],
        ["0", "Jumlah harus lebih dari 0."],
        ["-3", "Jumlah tidak boleh pakai tanda plus atau minus."],
        ["abc", "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5."],
        ["1e3", "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5."],
        ["+5", "Jumlah tidak boleh pakai tanda plus atau minus."],
        ["2 5", "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5."],
        ["1.000", "Jumlah FG harus bilangan bulat, tanpa titik atau koma."],
        ['"1,000"', "Jumlah FG harus bilangan bulat, tanpa titik atau koma."],
        ['"2,5"', "Jumlah FG harus bilangan bulat, tanpa titik atau koma."],
        ["1000000001", "Jumlah terlalu besar."],
    ])("AC67, AC88: FG QTY %s is an error with its own text", async (cell, message) => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,${cell}`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", qty: null, message });
        expect(result.counts).toEqual({ valid: 0, skipped: 0, error: 1 });
    });

    test("AC88: FG QTY 1000 is valid and never reads 1.000 as 1", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,1000`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "VALID", qty: 1000, message: null });
    });

    test("AC67: RM 2.50 is valid and 2.505 is an error; 1e3, +5, and '2 5' are errors on the RM screen too", async () => {
        const result = await run("RM", [
            "SKU,QTY",
            `${P}FO-AAA,2.50`, // 2
            `${P}FO-BBB,2.505`, // 3
            `${P}FO-CCC,1e3`, // 4
            `${P}FO-DDD,+5`, // 5
            `${P}FO-EEE,2 5`, // 6
        ]);

        expect(rowOf(result, 2)).toMatchObject({ result: "VALID", qty: 2.5 });
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", message: "Jumlah RM paling banyak 2 angka di belakang pemisah." });
        expect(rowOf(result, 4)).toMatchObject({ result: "ERROR", message: "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5." });
        expect(rowOf(result, 5)).toMatchObject({ result: "ERROR", message: "Jumlah tidak boleh pakai tanda plus atau minus." });
        expect(rowOf(result, 6)).toMatchObject({ result: "ERROR", message: "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5." });
    });

    test("AC88: a comma file with quoted decimal cells", async () => {
        const result = await run("RM", [
            "SKU,QTY",
            `${P}FO-AAA,"1,000"`, // 2
            `${P}FO-BBB,"2,5"`, // 3
            `${P}FO-CCC,"2,50"`, // 4
            `${P}FO-DDD,2.5`, // 5
            `${P}FO-EEE,"1.000,5"`, // 6
            `${P}FO-FFF,"1,000.5"`, // 7
            `${P}FO-GGG,1.000.000`, // 8
        ]);

        expect(result.counts).toEqual({ valid: 3, skipped: 0, error: 4 });
        for (const row of [3, 4, 5]) expect(rowOf(result, row)).toMatchObject({ result: "VALID", qty: 2.5 });
        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: "Jumlah RM paling banyak 2 angka di belakang pemisah." });
        for (const row of [6, 7, 8]) {
            expect(rowOf(result, row)).toMatchObject({
                result: "ERROR",
                message: "Jumlah punya lebih dari satu pemisah. Jangan pakai pemisah ribuan.",
            });
        }
    });

    test("AC88: a semicolon file needs no quotes for a decimal comma", async () => {
        const result = await run("RM", ["SKU;QTY", `${P}FO-BBB;2,5`, `${P}FO-AAA;1,000`, `${P}FO-EEE;1.000,5`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "VALID", qty: 2.5 });
        expect(rowOf(result, 3)).toMatchObject({ result: "ERROR", message: "Jumlah RM paling banyak 2 angka di belakang pemisah." });
        expect(rowOf(result, 4)).toMatchObject({
            result: "ERROR",
            message: "Jumlah punya lebih dari satu pemisah. Jangan pakai pemisah ribuan.",
        });
    });

    test("AC88: an unquoted comma decimal in a comma file refuses the whole file and stores no preview", async () => {
        const before = await redisClient.keys("item-stock-import:preview:*");

        await expect(run("RM", ["SKU,QTY", `${P}FO-BBB,2,5`])).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_FILE_INVALID",
            message: "Format CSV tidak valid",
        });
        expect(await redisClient.keys("item-stock-import:preview:*")).toEqual(before);
    });

    test("AC71: a comma row in a semicolon file refuses the whole file", async () => {
        await expect(run("FG", ["SKU;QTY", `${P}GOR-30,12`])).rejects.toMatchObject({ statusCode: 400, code: "IMPORT_FILE_INVALID" });
    });
});

describe("preview: BR43, the item already has stock (AC68, AB16)", () => {
    let sby = "";
    let ids: Record<string, string> = {};
    beforeEach(async () => {
        await cleanupItemStock(P);
        sby = await seedWarehouse(P, "gfg-sby");
        await seedWarehouse(P, "gfg-cbb");
        ids = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "ABC-10", "FRESH-1"]);
    });
    afterAll(() => cleanupItemStock(P));

    test("AC68: a balance, a live row 0 with two movements, and REJECT only each make the row an error", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);
        await postInThenOut(sby, ids["KTB-OTB"]!, "FG", 5);
        await postReject(sby, ids["ABC-10"]!, "FG", 2);

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,5`, `${P}KTB-OTB,5`, `${P}ABC-10,5`, `${P}FRESH-1,5`]);

        expect(result.counts).toEqual({ valid: 1, skipped: 0, error: 3 });
        for (const row of [2, 3, 4]) expect(rowOf(result, row)).toMatchObject({ result: "ERROR", message: HAS_STOCK });
        expect(rowOf(result, 5)).toMatchObject({ result: "VALID", qty: 5 });
    });

    test("BR43: a movement counts as stock even when no balance row is left (the query reads both tables)", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);
        // A test fixture may write the test database: remove the live row, so only the movement shows the stock.
        await prisma.itemStockBalance.deleteMany({ where: { item_id: ids["GOR-30"]!, warehouse_id: sby } });

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,5`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: HAS_STOCK });
    });

    test("BR43: a balance row counts as stock even when no movement is left (the query reads both tables)", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);
        await prisma.itemStockMovement.deleteMany({ where: { item_id: ids["GOR-30"]!, warehouse_id: sby } });

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,5`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "ERROR", message: HAS_STOCK });
    });

    test("AC68: the same row is valid for a Warehouse where the item has no stock", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,5`], `${P}gfg-cbb`);

        expect(rowOf(result, 2)).toMatchObject({ result: "VALID", qty: 5, message: null });
    });

    test("a row with an empty QTY is a skip even when the item has stock (BR43 asks only valid rows)", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,`]);

        expect(rowOf(result, 2)).toMatchObject({ result: "SKIPPED", message: null });
    });

    test("a QTY error keeps its QTY text even when the item has stock", async () => {
        await postGood(sby, ids["GOR-30"]!, "FG", 10);

        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,2.5`]);

        expect(rowOf(result, 2).message).toBe("Jumlah FG harus bilangan bulat, tanpa titik atau koma.");
    });

    test("AB16: the same file again after the stock exists is refused row by row, the balance stays", async () => {
        const first = await run("FG", ["SKU,QTY", `${P}FRESH-1,9`]);
        expect(first.counts.valid).toBe(1);
        await postGood(sby, ids["FRESH-1"]!, "FG", 9);

        const second = await run("FG", ["SKU,QTY", `${P}FRESH-1,9`]);

        expect(second.counts).toEqual({ valid: 0, skipped: 0, error: 1 });
        expect(rowOf(second, 2).message).toBe(HAS_STOCK);
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: ids["FRESH-1"]!, warehouse_id: sby } });
        expect(Number(balance.qty)).toBe(9);
    });
});

describe("preview: file, header, Warehouse, and limits (AC71, AC73, BR46)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await ensureSystemWarehouse();
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30"]);
    });
    afterAll(() => cleanupItemStock(P));

    test("a file over 5 MiB answers 413 before it is parsed", async () => {
        const big = Buffer.alloc(ITEM_STOCK_IMPORT_MAX_BYTES + 1, "a");

        await expect(preview("FG", big, { location_slug: `${P}gfg-sby` }, IMPORT_OWNER)).rejects.toMatchObject({
            statusCode: 413,
            code: "PAYLOAD_TOO_LARGE",
        });
    });

    test("more than 10,000 data rows answer 413; a blank row is not a data row", async () => {
        const lines = ["SKU,QTY", ...Array.from({ length: ITEM_STOCK_IMPORT_MAX_ROWS + 1 }, (_, index) => `${P}ZZ-${index},1`)];

        await expect(run("FG", lines)).rejects.toMatchObject({ statusCode: 413, code: "PAYLOAD_TOO_LARGE" });
        const exact = await run("FG", [...lines.slice(0, ITEM_STOCK_IMPORT_MAX_ROWS + 1), "", ""]);
        expect(exact.rows).toHaveLength(ITEM_STOCK_IMPORT_MAX_ROWS);
    }, 60_000);

    test("a header with an extra column answers IMPORT_HEADER_INVALID and names the column", async () => {
        await expect(run("FG", ["SKU,QTY,NOTE", `${P}GOR-30,1,x`])).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_HEADER_INVALID",
            message: "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada. Kolom tidak dikenal: NOTE.",
        });
    });

    test("a header without QTY answers IMPORT_HEADER_INVALID", async () => {
        const failure = await run("FG", ["SKU,CODE", `${P}GOR-30,1`]).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 400, code: "IMPORT_HEADER_INVALID" });
    });

    test("a header split by a vertical bar, and a header with both delimiters, answer IMPORT_HEADER_INVALID", async () => {
        await expect(run("FG", ["SKU|QTY", `${P}GOR-30|1`])).rejects.toMatchObject({ statusCode: 400, code: "IMPORT_HEADER_INVALID" });
        await expect(run("FG", ["SKU,QTY;NOTE", `${P}GOR-30,1`])).rejects.toMatchObject({ statusCode: 400, code: "IMPORT_HEADER_INVALID" });
    });

    test("a header and no data row, and an empty file, answer IMPORT_FILE_EMPTY", async () => {
        await expect(run("FG", ["SKU,QTY"])).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_FILE_EMPTY",
            message: "File kosong atau hanya berisi header",
        });
        await expect(run("FG", [])).rejects.toMatchObject({ statusCode: 400, code: "IMPORT_FILE_EMPTY" });
    });

    test("a file with a BOM and a semicolon header is accepted", async () => {
        const file = Buffer.from(`﻿SKU;QTY\r\n${P}GOR-30;4\r\n`, "utf8");

        const result = await preview("FG", file, { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);

        expect(result.rows).toEqual([{ row_number: 2, sku: `${P}GOR-30`, qty: 4, result: "VALID", message: null }]);
    });

    test("AC73: an unknown Warehouse answers 404, and a trashed, QC, or in-transit Warehouse answers 400", async () => {
        const trashed = await newWarehouse({ slug: `${P}trash`, name: "trash", types: ["FINISH_GOODS"] });
        await prisma.warehouse.update({ where: { id: trashed }, data: { deleted_at: new Date() } });
        await ensureQcWarehouse();
        const rows = ["SKU,QTY", `${P}GOR-30,1`];

        await expect(run("FG", rows, `${P}nope`)).rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });
        for (const slug of [`${P}trash`, QC_WAREHOUSE_SLUG, IN_TRANSIT_SLUG]) {
            await expect(run("FG", rows, slug)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        }
    });
});

// ADR 0024 rules (S7d only): the decode (UTF-16 LE BOM, UTF-8 with or without a BOM, Windows-1252), the delimiter from
// the first CSV record outside quotes, and the 100 KiB record limit measured after the decode (AC90, AC93, AC71).
describe("preview: CSV rules of ADR 0024 (AC90, AC93, AC71)", () => {
    const WAREHOUSE = `${P}gfg-sby`;
    const asPreview = (type: Type, file: Buffer) => preview(type, file, { location_slug: WAREHOUSE }, IMPORT_OWNER);
    const BODY = `SKU;QTY\r\n${P}FO-AAA;2,5\r\n@9;1\r\n`;
    // The byte 0xD1 is Ñ in Windows-1252. It is not valid UTF-8.
    const windows1252 = (text: string): Buffer => Buffer.from(text.replace("@", "Ñ"), "latin1");
    const utf8Bom = (text: string): Buffer => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
    const utf16Bom = (text: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);

    beforeEach(async () => {
        await cleanupItemStock(P);
        await ensureSystemWarehouse();
        await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30"]);
        await seedItems(P, "RM", ["FO-AAA", "FO-BBB"]);
    });
    afterAll(() => cleanupItemStock(P));

    test("AC90: a Windows-1252 file with 2,5 and the byte 0xD1 gives QTY 2.5 and a row error with the sku Ñ-9, never a replacement character", async () => {
        const result = await asPreview("RM", windows1252(BODY.replace("@9", "@-9")));

        expect(result.rows).toEqual([
            { row_number: 2, sku: `${P}FO-AAA`, qty: 2.5, result: "VALID", message: null },
            { row_number: 3, sku: "Ñ-9", qty: 1, result: "ERROR", message: "SKU tidak dikenal." },
        ]);
        expect(JSON.stringify(result)).not.toContain("�");
    });

    test("AC90: UTF-8 with a BOM and UTF-16 LE with a BOM give the same preview as Windows-1252, and no BOM in the first header cell", async () => {
        const text = BODY.replace("@9", "Ñ-9");
        const reference = await asPreview("RM", windows1252(BODY.replace("@9", "@-9")));

        for (const file of [utf8Bom(text), utf16Bom(text), Buffer.from(text, "utf8")]) {
            const result = await asPreview("RM", file);
            expect(result.rows).toEqual(reference.rows);
            expect(result.counts).toEqual(reference.counts);
        }
    });

    test("a file of bytes that no encoding explains never crashes the decode: the answer is a 400", async () => {
        const noise = Buffer.from([0xff, 0xff, 0x80, 0x81, 0xc3, 0x0a, 0xe2, 0x82, 0x3b, 0x0a]);

        await expect(asPreview("RM", noise)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("AC93: a comma inside a quoted cell does not change the semicolon delimiter", async () => {
        const result = await asPreview("RM", Buffer.from(`SKU;QTY\n"${P}FO-AAA";"2,5"\n${P}FO-BBB;3\n`, "utf8"));

        expect(result.rows.map(({ sku, qty, result: outcome }) => ({ sku, qty, outcome }))).toEqual([
            { sku: `${P}FO-AAA`, qty: 2.5, outcome: "VALID" },
            { sku: `${P}FO-BBB`, qty: 3, outcome: "VALID" },
        ]);
    });

    test("AC93: three commas inside quotes and one semicolon outside give a semicolon file and name the column SKU,A,B,C", async () => {
        await expect(asPreview("RM", Buffer.from(`"SKU,A,B,C";QTY\nx;1\n`, "utf8"))).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_HEADER_INVALID",
            message: "Header harus SKU dan QTY, dipisah koma atau titik koma. Kolom lain tidak boleh ada. Kolom tidak dikenal: SKU,A,B,C.",
        });
    });

    test("AC93: a quoted header cell with a line break ends the header record at the first line break outside quotes", async () => {
        const result = await asPreview("FG", Buffer.from(`"SKU\n",QTY\n${P}GOR-30,12\n`, "utf8"));

        expect(result.rows).toEqual([{ row_number: 3, sku: `${P}GOR-30`, qty: 12, result: "VALID", message: null }]);
    });

    test("AC71: the header SKU|QTY has no delimiter and answers IMPORT_HEADER_INVALID that names SKU|QTY", async () => {
        await expect(asPreview("FG", Buffer.from(`SKU|QTY\n${P}GOR-30|1\n`, "utf8"))).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_HEADER_INVALID",
            message: expect.stringContaining("SKU|QTY"),
        });
    });

    test("AC71: the header SKU,QTY;NOTE is a tie, reads as a comma file, and names the column QTY;NOTE", async () => {
        await expect(asPreview("FG", Buffer.from(`SKU,QTY;NOTE\n${P}GOR-30,1\n`, "utf8"))).rejects.toMatchObject({
            statusCode: 400,
            code: "IMPORT_HEADER_INVALID",
            message: expect.stringContaining("QTY;NOTE"),
        });
    });

    test("a record above 100 KiB after the decode answers 400 IMPORT_FILE_INVALID, though the file is under 100 KiB before it", async () => {
        // Each 0x80 byte is the euro sign in Windows-1252 and three bytes in UTF-8: 40,000 bytes become 120,000.
        const cell = Buffer.alloc(40_000, 0x80);
        const file = Buffer.concat([Buffer.from("SKU;QTY\n"), cell, Buffer.from(";1\n")]);
        expect(file.length).toBeLessThan(100 * 1024);

        await expect(asPreview("RM", file)).rejects.toMatchObject({ statusCode: 400, code: "IMPORT_FILE_INVALID", message: "Format CSV tidak valid" });
    });

    test("a Windows-1252 record that stays under 100 KiB after the decode is a row error, not a file error", async () => {
        const cell = Buffer.alloc(30_000, 0x80);
        const file = Buffer.concat([Buffer.from("SKU;QTY\n"), cell, Buffer.from(";1\n")]);

        const result = await asPreview("RM", file);

        expect(result.counts).toEqual({ valid: 0, skipped: 0, error: 1 });
    });
});

describe("preview: stored result and reload (BR44, AC72, AC76)", () => {
    let sby = "";
    beforeEach(async () => {
        await cleanupItemStock(P);
        sby = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
    });
    afterAll(() => cleanupItemStock(P));

    test("the stored preview holds the owner, the type, the Warehouse, the entries, and a fingerprint, and no month or date", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,`, `${P}ZZZ-9,3`]);

        const stored = await readStoredPreview(result.import_id);
        expect(stored?.owner).toBe(IMPORT_OWNER);
        expect(stored?.data).toMatchObject({ type: "FG", import_id: result.import_id, warehouse: { id: sby, slug: `${P}gfg-sby` } });
        expect(String(stored?.data.fingerprint)).toMatch(/^[0-9a-f]{64}$/);
        expect(stored?.data.entries).toHaveLength(3);
        const names = keyNamesOf(stored?.data).concat(keyNamesOf(result)).map((name) => name.toLowerCase());
        expect(names.filter((name) => /month|period|date|year|time|posted_at/.test(name))).toEqual([]);
    });

    test("the stored preview lives one hour", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`]);

        const ttl = await redisClient.ttl(IMPORT_PREVIEW_KEY(result.import_id));

        expect(ttl).toBeGreaterThan(3_500);
        expect(ttl).toBeLessThanOrEqual(3_600);
    });

    test("the preview takes no database lock and writes no row", async () => {
        const before = await prisma.itemStockMovement.count();

        await run("FG", ["SKU,QTY", `${P}GOR-30,12`]);

        expect(await prisma.itemStockMovement.count()).toBe(before);
    });

    test("the reload gives the same preview to the owner", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,`, `${P}ZZZ-9,3`]);

        expect(await getPreview("FG", result.import_id, IMPORT_OWNER)).toEqual(result);
    });

    test("AC72: a foreign owner, the other type, and an unknown import_id answer 404 IMPORT_NOT_FOUND", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`]);
        const expected = { statusCode: 404, code: "IMPORT_NOT_FOUND", message: "Pratinjau tidak ditemukan. Unggah file lagi." };

        await expect(getPreview("FG", result.import_id, OTHER_OWNER)).rejects.toMatchObject(expected);
        await expect(getPreview("RM", result.import_id, IMPORT_OWNER)).rejects.toMatchObject(expected);
        await expect(getPreview("FG", crypto.randomUUID(), IMPORT_OWNER)).rejects.toMatchObject(expected);
    });

    test("a stored value that fails its schema reads as a missing preview", async () => {
        const result = await run("FG", ["SKU,QTY", `${P}GOR-30,12`]);
        await redisClient.setex(IMPORT_PREVIEW_KEY(result.import_id), 60, JSON.stringify({ owner: IMPORT_OWNER, data: { broken: true } }));

        await expect(getPreview("FG", result.import_id, IMPORT_OWNER)).rejects.toMatchObject({ statusCode: 404, code: "IMPORT_NOT_FOUND" });
    });
});
