import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import { loadFixtures, removeFixtures, type LoadResult } from "../../../scripts/benchmark/fixtures.js";
import { createSender } from "../../../scripts/benchmark/runner.js";
import { createOwnedOutletStorage, type OwnedOutletStorage } from "../../../scripts/benchmark/outlet-storage.js";
import {
    buildIssuanceImportFile, buildOutletSalesFile, IMPORT_MAX_FILE_BYTES, outletMismatches, runIssuanceImport, runOutletUpload, sendImportPreview,
} from "../../../scripts/benchmark/imports.js";
import { fgIssuanceImportQueue } from "../../modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js";

// ADR 0020 §3: the import flows at a small size (AC7, AC8, AC9). The real runs use 50,000 entries and rows.
const devFile = Bun.file(new URL("../../../.env", import.meta.url));
const target: BenchTarget = assertBenchTarget({
    nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
    redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
    developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
});
const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });
const FG_COUNT = 40;
const codes = (prefix: string, count: number, width: number) =>
    Array.from({ length: count }, (_, i) => `${prefix}${String(i).padStart(width, "0")}`);
const channelCodes = Array.from({ length: 25 }, (_, i) => `BENCH-CH-${String(i + 1).padStart(2, "0")}`);

describe("import file builders (ADR 0020 §3)", () => {
    test("the full-size FG issuance file has 2,000 rows x 25 channels, every cell at least 1, 50,000 entries, under 10 MiB", () => {
        const file = buildIssuanceImportFile({ itemCodes: codes("BENCH-FG-", 2_000, 4), channelCodes, run: 1 });

        const lines = file.text.trim().split("\n");
        expect(lines[0]).toBe(["SKU", ...channelCodes].join(","));
        expect(lines).toHaveLength(2_001);
        const cells = lines.slice(1).flatMap((line) => line.split(",").slice(1));
        expect(cells).toHaveLength(50_000);
        expect(cells.every((cell) => Number.isInteger(Number(cell)) && Number(cell) >= 1)).toBe(true);
        expect(file.entries).toBe(50_000);
        expect(file.expected.size).toBe(50_000);
        expect(file.bytes).toBeLessThan(IMPORT_MAX_FILE_BYTES);
        expect(file.type).toBe("text/csv");
    });

    test("another run number gives other quantities for the same keys", () => {
        const first = buildIssuanceImportFile({ itemCodes: codes("BENCH-FG-", 10, 4), channelCodes, run: 1 });
        const second = buildIssuanceImportFile({ itemCodes: codes("BENCH-FG-", 10, 4), channelCodes, run: 2 });

        expect([...second.expected.keys()]).toEqual([...first.expected.keys()]);
        expect([...second.expected.values()]).not.toEqual([...first.expected.values()]);
    });

    test("the full-size outlet SALES file has 50,000 unique rows inside one month, under 10 MiB", () => {
        const file = buildOutletSalesFile({
            outletCodes: codes("BENCH-OUT-", 150, 3), productCodes: codes("BENCH-FG-", 2_000, 4), period: { year: 2026, month: 10 }, rows: 50_000, run: 1,
        });

        const rows = JSON.parse(file.text) as { outlet_code: string; product_code: string; date: string; quantity: number }[];
        expect(rows).toHaveLength(50_000);
        expect(new Set(rows.map((row) => `${row.outlet_code}|${row.product_code}|${row.date}`)).size).toBe(50_000);
        expect(rows.every((row) => row.date.startsWith("2026-10-") && row.quantity >= 1)).toBe(true);
        expect(file.bytes).toBeLessThan(IMPORT_MAX_FILE_BYTES);
        expect(file.name.endsWith(".json")).toBe(true);
    });
});

describe("outlet content check (review r1 A1 F1)", () => {
    const file = buildOutletSalesFile({
        outletCodes: ["BENCH-OUT-002"], productCodes: ["BENCH-FG-0000", "BENCH-FG-0001"], period: { year: 2026, month: 10 }, rows: 4, run: 1,
    });
    const rows = () => JSON.parse(file.text) as { outlet_code: string; product_code: string; date: string; quantity: number }[];

    test("the stored rows equal the source rows: no mismatch", () => {
        expect(outletMismatches(rows(), file.expected)).toBe(0);
    });

    test("a changed quantity with the same row count is a mismatch", () => {
        const changed = rows();
        (changed[1] as { quantity: number }).quantity += 1;

        expect(outletMismatches(changed, file.expected)).toBe(1);
    });

    test("a row with an unknown key and a missing source row are mismatches", () => {
        const changed = rows();
        (changed[0] as { date: string }).date = "2026-10-27";

        expect(outletMismatches(changed, file.expected)).toBe(2);
    });
});

describe("import flows at a small size", () => {
    let fixtures: LoadResult;
    let storage: OwnedOutletStorage;
    let send: Awaited<ReturnType<typeof createSender>>;
    const monthCount = async (year: number, month: number): Promise<number> => Number((await pool.query(
        "SELECT count(*) AS n FROM fg_issuances WHERE year = $1 AND month = $2", [year, month],
    )).rows[0].n);
    const otherMonths = async (year: number, month: number): Promise<number> => Number((await pool.query(
        "SELECT count(*) AS n FROM fg_issuances WHERE NOT (year = $1 AND month = $2)", [year, month],
    )).rows[0].n);

    beforeAll(async () => {
        fixtures = await loadFixtures(target, { size: 1_000, finishGoods: FG_COUNT, locations: 12, warehouses: 2 });
        storage = await createOwnedOutletStorage();
        send = await createSender(fixtures);
    }, 120_000);
    afterAll(async () => {
        await storage.restore();
        await removeFixtures(target);
        await pool.end();
    });

    test("AC7: the import writes exactly the file quantities into the import month, run 2 updates in place, other months stay", async () => {
        const { year, month } = fixtures.issuance.import_month;
        const othersBefore = await otherMonths(year, month);

        const outcome = await runIssuanceImport({ target, fixtures, send, pool }, { runs: 2 });

        expect(outcome.result.entries).toBe(FG_COUNT * 25);
        expect(outcome.result.runs.map((run) => run.path)).toEqual(["insert", "update"]);
        for (const run of outcome.result.runs) {
            expect(run.preview_ms).toBeGreaterThan(0);
            expect(run.enqueue_ms).toBeGreaterThan(0);
            expect(run.worker_ms ?? 0).toBeGreaterThan(0);
            expect(run.total_ms).toBeGreaterThanOrEqual(run.preview_ms + run.enqueue_ms);
            expect(run.rows_written).toBe(FG_COUNT * 25);
        }
        expect(outcome.checks.every((check) => check.ok)).toBe(true);
        expect(await monthCount(year, month)).toBe(FG_COUNT * 25);
        expect(await otherMonths(year, month)).toBe(othersBefore);
        const expected = buildIssuanceImportFile({ itemCodes: codes("BENCH-FG-", FG_COUNT, 4), channelCodes, run: 2 }).expected;
        const stored = (await pool.query(
            `SELECT f.code, c.code AS channel, i.qty FROM fg_issuances i JOIN finish_goods f ON f.id = i.fg_id
               JOIN issuance_channels c ON c.id = i.channel_id WHERE i.year = $1 AND i.month = $2`, [year, month],
        )).rows as { code: string; channel: string; qty: number }[];
        expect(new Map(stored.map((row) => [`${row.code}|${row.channel}`, row.qty]))).toEqual(expected);
        expect(await fgIssuanceImportQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed")).toMatchObject({
            waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0,
        });
    }, 120_000);

    test("AC8: a file of 5,001 SKU rows returns 413 and queues no job", async () => {
        const file = buildIssuanceImportFile({ itemCodes: codes("BENCH-XX-", 5_001, 4), channelCodes: ["BENCH-CH-01"], run: 1 });

        const response = await sendImportPreview(send, "/api/app/inventory/issuance/fg/import/preview", file);

        expect(response.status).toBe(413);
        expect(await fgIssuanceImportQueue.getJobCounts("waiting", "active", "delayed")).toMatchObject({ waiting: 0, active: 0, delayed: 0 });
    });

    test("AC9: after the upload the grid revision equals the SHA-256 of the stored file, which holds every source row", async () => {
        const outcome = await runOutletUpload({ target, fixtures, send, pool }, { runs: 2, rows: 500 });

        expect(outcome.result.runs).toHaveLength(2);
        expect(outcome.checks.every((check) => check.ok && check.detail.includes("mismatches 0"))).toBe(true);
        const [year, month] = fixtures.current_month.split("-").map(Number) as [number, number];
        const bytes = await readFile(join(storage.dir, "sales", `${fixtures.current_month}.json`));
        expect((JSON.parse(bytes.toString("utf8")) as unknown[]).length).toBe(500);
        const grid = JSON.parse((await send({ method: "GET", path: `/api/app/outlet/sales/grid?year=${year}&month=${month}` })).text) as { data: { revision: string } };
        expect(grid.data.revision).toBe(createHash("sha256").update(bytes).digest("hex"));
    }, 120_000);

    test("BR1: the outlet upload refuses a storage that the run does not own, before any request", async () => {
        const previous = process.env.OUTLET_JSON_STORAGE_DIR;
        process.env.OUTLET_JSON_STORAGE_DIR = "/srv/outlet";
        try {
            await expect(runOutletUpload({ target, fixtures, send, pool }, { runs: 1, rows: 10 })).rejects.toThrow("owned outlet storage");
        } finally {
            process.env.OUTLET_JSON_STORAGE_DIR = previous;
        }
    });
});
