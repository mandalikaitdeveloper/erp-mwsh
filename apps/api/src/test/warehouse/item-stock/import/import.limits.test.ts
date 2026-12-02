import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_STOCK_IMPORT_MAX_BYTES, ITEM_STOCK_IMPORT_MAX_ROWS } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { redisClient } from "../../../../config/redis.js";
import { execute, getPreview, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    IMPORT_OWNER,
    IMPORT_PREVIEW_KEY,
    OTHER_OWNER,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Security review T14 (docs/reviews/2026-12-02-item-stock-opening-import-be-security.md): F1 the parse cap (S22, API4),
// F2 one live preview per owner and item type (S22), I4 an unreadable stored preview is a missing preview (E05).

const P = "isl-";
const NOT_FOUND = { statusCode: 404, code: "IMPORT_NOT_FOUND" };
const TOO_LARGE = { statusCode: 413, message: "Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris." };
const LATEST_KEY = (type: "FG" | "RM", owner: string): string => `item-stock-import:latest:${type}:${owner}`;

const run = (type: "FG" | "RM", lines: string[] | Buffer, owner = IMPORT_OWNER) =>
    preview(type, Buffer.isBuffer(lines) ? lines : csvFile(lines), { location_slug: `${P}gfg-sby` }, owner);

beforeEach(async () => {
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
    await seedWarehouse(P, "gfg-sby");
    await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
    await seedItems(P, "RM", ["FO-AAA"]);
});

afterAll(async () => {
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
});

describe("F1: the parse stops at the row cap (S22, AB18)", () => {
    test("a file of 5 MiB of comma lines answers 413 and builds no preview", async () => {
        const header = "SKU,QTY\n";
        const file = Buffer.from(header + ",\n".repeat(Math.floor((ITEM_STOCK_IMPORT_MAX_BYTES - header.length) / 2)));
        expect(file.length).toBeLessThanOrEqual(ITEM_STOCK_IMPORT_MAX_BYTES);

        await expect(run("FG", file)).rejects.toMatchObject(TOO_LARGE);

        expect(await redisClient.keys("item-stock-import:preview:*")).toEqual([]);
    });

    test("10,000 data rows followed by 5,000 blank lines still give 200", async () => {
        const lines = ["SKU,QTY", ...Array.from({ length: ITEM_STOCK_IMPORT_MAX_ROWS }, (_, index) => `${P}x-${index},1`), ...Array(5_000).fill("")];

        const result = await run("FG", lines);

        expect(result.rows).toHaveLength(ITEM_STOCK_IMPORT_MAX_ROWS);
    }, 60_000);

    // I8: the row number is the physical line of the file, so blank lines count (the contract bound is the byte limit).
    // The cap counts data records, not lines.
    test("9,000 data rows with 1,500 blank lines between them give 200 with the physical row numbers", async () => {
        const lines = ["SKU,QTY"];
        for (let index = 0; index < 9_000; index++) {
            lines.push(`${P}x-${index},1`);
            if (index % 6 === 0) lines.push("");
        }

        const result = await run("FG", lines);

        expect(result.rows).toHaveLength(9_000);
        // Header on line 1, 9,000 data rows, and 1,500 blank lines before the last row: the last row is on line 10,501.
        expect(result.rows[result.rows.length - 1]!.row_number).toBe(10_501);
        expect(Math.max(...result.rows.map((row) => row.row_number))).toBe(10_501);
    }, 60_000);

    test("one data row behind 100,000 blank lines gives 200 with its physical row number", async () => {
        const lines = ["SKU,QTY", ...Array(100_000).fill(""), `${P}GOR-30,1`];

        const result = await run("FG", lines);

        expect(result.rows.map((row) => row.row_number)).toEqual([100_002]);
    }, 60_000);

    test("10,001 data rows answer 413 at the cap", async () => {
        const lines = ["SKU,QTY", ...Array.from({ length: ITEM_STOCK_IMPORT_MAX_ROWS + 1 }, (_, index) => `${P}x-${index},1`)];

        await expect(run("FG", lines)).rejects.toMatchObject(TOO_LARGE);
    }, 60_000);

    test("a file of spaces and line breaks only is still an empty file", async () => {
        await expect(run("FG", Buffer.from(" \r\n \n\t\n"))).rejects.toMatchObject({ code: "IMPORT_FILE_EMPTY" });
    });
});

describe("F2: one live preview per owner and item type (S22)", () => {
    test("a second preview of the same owner and type removes the first preview", async () => {
        const first = await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        const second = await run("FG", ["SKU,QTY", `${P}GOR-30,2`]);

        await expect(getPreview("FG", first.import_id, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
        expect(await redisClient.get(IMPORT_PREVIEW_KEY(first.import_id))).toBeNull();
        expect((await getPreview("FG", second.import_id, IMPORT_OWNER)).import_id).toBe(second.import_id);
        expect(await redisClient.keys("item-stock-import:preview:*")).toEqual([IMPORT_PREVIEW_KEY(second.import_id)]);
    });

    test("the pointer holds the latest import id with the TTL of the preview", async () => {
        await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        const second = await run("FG", ["SKU,QTY", `${P}GOR-30,2`]);

        expect(await redisClient.get(LATEST_KEY("FG", IMPORT_OWNER))).toBe(second.import_id);
        const ttl = await redisClient.ttl(LATEST_KEY("FG", IMPORT_OWNER));
        expect(ttl).toBeGreaterThan(3_500);
        expect(ttl).toBeLessThanOrEqual(3_600);
    });

    test("a preview whose import was executed stays, with its status", async () => {
        const first = await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        await execute("FG", first.import_id, IMPORT_OWNER);

        const second = await run("FG", ["SKU,QTY", `${P}KTB-OTB,2`]);

        expect((await getPreview("FG", first.import_id, IMPORT_OWNER)).import_id).toBe(first.import_id);
        expect((await getPreview("FG", second.import_id, IMPORT_OWNER)).import_id).toBe(second.import_id);
        expect(await redisClient.exists(`item-stock-import:status:${first.import_id}`)).toBe(1);
    });

    test("the preview of another item type or another owner stays", async () => {
        const fg = await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        const rm = await run("RM", ["SKU,QTY", `${P}FO-AAA,1`]);
        const other = await run("FG", ["SKU,QTY", `${P}GOR-30,1`], OTHER_OWNER);

        expect((await getPreview("FG", fg.import_id, IMPORT_OWNER)).import_id).toBe(fg.import_id);
        expect((await getPreview("RM", rm.import_id, IMPORT_OWNER)).import_id).toBe(rm.import_id);
        expect((await getPreview("FG", other.import_id, OTHER_OWNER)).import_id).toBe(other.import_id);
    });
});

describe("I4: an unreadable stored preview is a missing preview (E05)", () => {
    const corrupt = async (importId: string) => {
        await redisClient.setex(IMPORT_PREVIEW_KEY(importId), 3_600, "{not json");
    };

    test("the reload and the execute answer 404", async () => {
        const { import_id } = await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        await corrupt(import_id);

        await expect(getPreview("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
        await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject(NOT_FOUND);
    });

    test("the worker ends the job with an UnrecoverableError", async () => {
        const { import_id } = await run("FG", ["SKU,QTY", `${P}GOR-30,1`]);
        await corrupt(import_id);

        await expect(
            processItemStockImportJob({ data: { import_id, type: "FG", actor_email: IMPORT_OWNER } }),
        ).rejects.toThrow("ITEM_STOCK_IMPORT_PREVIEW_MISSING");
    });
});
