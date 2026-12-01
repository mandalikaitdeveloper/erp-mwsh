import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import { FIXTURE_ID_LIMIT, loadFixtures, removeFixtures, resetFixtures, type LoadResult } from "../../../scripts/benchmark/fixtures.js";
import { nearestRank, summarizeLatencies } from "../../../scripts/benchmark/stats.js";
import { buildCases, TAKE, type FlowCase } from "../../../scripts/benchmark/flows.js";
import {
    isRestartConnectionError, LockSampler, runBenchmark, runBoundedPool, sumPostgresRssMb, type RunResult,
} from "../../../scripts/benchmark/runner.js";
import { createOwnedOutletStorage, type OwnedOutletStorage } from "../../../scripts/benchmark/outlet-storage.js";

// Small run: size 1,000, concurrency 2 (AC11). The real runs use 1,000,000 and 5,000,000 rows.
const devFile = Bun.file(new URL("../../../.env", import.meta.url));
const target: BenchTarget = assertBenchTarget({
    nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
    redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
    developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
});
const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });
const FG_COUNT = 200;

describe("stats", () => {
    test("nearest-rank p95 and p99 on a known sample", () => {
        const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
        const ten = Array.from({ length: 10 }, (_, i) => i + 1);

        expect(nearestRank(hundred, 95)).toBe(95);
        expect(nearestRank(hundred, 99)).toBe(99);
        expect(nearestRank(ten, 95)).toBe(10);
        expect(nearestRank(ten, 50)).toBe(5);
        expect(nearestRank([7], 99)).toBe(7);
    });

    test("summarizeLatencies sorts the sample and does not mutate it", () => {
        const sample = [5, 1, 4, 2, 3];

        const summary = summarizeLatencies(sample);

        expect(summary).toMatchObject({ count: 5, min: 1, max: 5, p50: 3, p95: 5, p99: 5, mean: 3 });
        expect(sample).toEqual([5, 1, 4, 2, 3]);
    });

    test("summarizeLatencies of an empty sample gives zeros", () => {
        expect(summarizeLatencies([])).toMatchObject({ count: 0, p95: 0, p99: 0 });
    });
});

describe("runBoundedPool (C05)", () => {
    test("never runs more tasks at once than the limit and runs every task once", async () => {
        let running = 0;
        let peak = 0;
        const seen: number[] = [];

        await runBoundedPool(40, 5, async (index) => {
            running += 1;
            peak = Math.max(peak, running);
            seen.push(index);
            await Bun.sleep(1);
            running -= 1;
        });

        expect(peak).toBeLessThanOrEqual(5);
        expect(peak).toBeGreaterThan(1);
        expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i));
    });
});

describe("L1: sampler failure", () => {
    test("stop() throws the loop error after the connection ends", async () => {
        const unhandled: unknown[] = [];
        const record = (reason: unknown): void => { unhandled.push(reason); };
        process.on("unhandledRejection", record);
        const sampler = new LockSampler(target, 5);
        await sampler.start();
        // Close the sampler's own connection so the next sample throws.
        await (sampler as unknown as { client: Client }).client.end();
        await Bun.sleep(60);

        try {
            await expect(sampler.stop()).rejects.toThrow();
            expect(sampler.running).toBe(false);
            expect(unhandled).toEqual([]);
        } finally {
            process.off("unhandledRejection", record);
        }
    });
});

describe("LockSampler", () => {
    let fixtures: LoadResult;
    beforeAll(async () => {
        // Earlier files in the same serial run leave rows in the fixture tables (the preload reset runs once per run). Empty them first.
        await resetFixtures(target);
        fixtures = await loadFixtures(target, { size: 1_000, finishGoods: FG_COUNT, locations: 12, warehouses: 2 });
    });
    afterAll(async () => { await removeFixtures(target); });

    test("counts a session that waits for a row lock and stops in finally", async () => {
        const holder = new Client({ connectionString: target.databaseUrl });
        const waiter = new Client({ connectionString: target.databaseUrl });
        await Promise.all([holder.connect(), waiter.connect()]);
        const sampler = new LockSampler(target, 20);
        await sampler.start();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT id FROM finish_goods WHERE id = $1 FOR UPDATE", [fixtures.hot.fg_id]);
            const blocked = waiter.query("SELECT id FROM finish_goods WHERE id = $1 FOR UPDATE", [fixtures.hot.fg_id]);
            await Bun.sleep(150);
            await holder.query("ROLLBACK");
            await blocked;
        } finally {
            const stats = await sampler.stop();
            await Promise.all([holder.end(), waiter.end()]);
            expect(stats.samples).toBeGreaterThan(0);
            expect(stats.samples_with_wait).toBeGreaterThan(0);
            expect(stats.peak_waiting_sessions).toBeGreaterThanOrEqual(1);
        }

        expect(sampler.running).toBe(false);
    });
});

describe("runBenchmark at size 1,000", () => {
    let fixtures: LoadResult;
    let result: RunResult;
    let coldCalls = 0;
    let startBalance = 0;
    let endBalance = 0;
    let movementsBefore = 0;
    let storage: OwnedOutletStorage;

    const balance = async (): Promise<number> => Number((await pool.query<{ qty: number }>(
        `SELECT qty FROM fg_stocks WHERE fg_id = $1 AND location_id = $2 AND stock_condition = 'GOOD' AND period_month = $3`,
        [fixtures.hot.fg_id, fixtures.hot.location_id, `${fixtures.current_month}-01`],
    )).rows[0]?.qty ?? 0);
    const movements = async (): Promise<number> => Number((await pool.query<{ n: string }>(
        "SELECT count(*) AS n FROM stock_movements WHERE id >= $1", [FIXTURE_ID_LIMIT],
    )).rows[0]?.n ?? 0);

    beforeAll(async () => {
        fixtures = await loadFixtures(target, { size: 1_000, finishGoods: FG_COUNT, locations: 12, warehouses: 2 });
        storage = await createOwnedOutletStorage();
        startBalance = await balance();
        movementsBefore = await movements();
        result = await runBenchmark(target, fixtures, {
            levels: [2], warmup: 2, measured: 6, integrityPostings: 20, importRuns: 1, outletRows: 500,
            coldStart: async () => { coldCalls += 1; },
        });
        endBalance = await balance();
    }, 120_000);
    afterAll(async () => { await storage.restore(); await removeFixtures(target); await pool.end(); });

    const find = (id: string) => {
        const found = result.cases.find((c) => c.case === id);
        if (!found) throw new Error(`missing case ${id}`);
        return found;
    };

    test("AC11, BR3, BR4: each flow returns 2xx at concurrency 2", () => {
        expect(new Set(result.cases.map((c) => c.flow))).toEqual(
            new Set(["activity-log", "stock-write", "fg-stock-read", "idempotency-replay", "fg-detail", "issuance-report", "outlet-grid"]),
        );
        for (const flow of result.cases) {
            expect(flow.levels).toHaveLength(1);
            expect(flow.levels[0]).toMatchObject({ concurrency: 2, measured: 6, warmup: 2, errors: 0, error_rate: 0 });
            expect(flow.levels[0]?.p95_ms).toBeGreaterThan(0);
            expect(flow.levels[0]?.p99_ms).toBeGreaterThanOrEqual(flow.levels[0]?.p95_ms ?? 0);
        }
    });

    test("AC11: the activity log flow uses GET /api/app/activity-logs and returns the page size", () => {
        const page1 = find("activity-log:page-1");

        expect(page1.request.path).toStartWith("/api/app/activity-logs?");
        expect(page1.returned_rows).toBe(TAKE);
    });

    test("AC6 and BR4: the deepest activity log page is 500 at take=20 and page 501 returns 422", () => {
        expect(find("activity-log:page-500").request.path).toContain("page=500");
        expect(find("activity-log:page-500").request.path).toContain(`take=${TAKE}`);
        const window = result.checks.find((c) => c.id === "AC6-window");

        expect(window).toMatchObject({ ok: true });
    });

    test("AC6b: the FG stock list and summary at the last page return rows with stock values", () => {
        const lastPage = Math.ceil(FG_COUNT / TAKE);

        for (const id of ["fg-stock:list-last", "fg-stock:summary-last"]) {
            expect(find(id).request.path).toContain(`page=${lastPage}`);
            expect(find(id).returned_rows).toBeGreaterThan(0);
        }
        expect(result.checks.find((c) => c.id === "AC6b-list-values")).toMatchObject({ ok: true });
        expect(result.checks.find((c) => c.id === "AC6b-summary-values")).toMatchObject({ ok: true });
    });

    test("BR4: the detail control reads the hot item", () => {
        expect(find("fg-detail:hot").request.path).toBe(`/api/app/inventory/fg/${fixtures.hot.fg_slug}`);
    });

    test("BR3: the analytics cases use a 12-month window that ends at the latest loaded month", () => {
        const { year, month } = fixtures.issuance.latest_month;
        const startIndex = year * 12 + (month - 1) - 11;
        const window = `start_year=${Math.floor(startIndex / 12)}&start_month=${(startIndex % 12) + 1}&end_year=${year}&end_month=${month}`;

        for (const id of ["issuance-report:analytics-list", "issuance-report:analytics-summary"]) {
            expect(find(id).request.path).toContain(window);
        }
        expect(find("issuance-report:analytics-list").request.path).toStartWith("/api/app/forecast/sales-analytics?");
        expect(find("issuance-report:analytics-summary").request.path).toStartWith("/api/app/forecast/sales-analytics/summary?");
    });

    test("BR3 and AC5: the rekap reads the latest month; its last page returns rows and the page beyond the window returns 400", () => {
        const { year, month } = fixtures.issuance.latest_month;
        const lastPage = Math.ceil(FG_COUNT / TAKE);

        expect(find("issuance-report:rekap-page-1").request.path).toContain(`year=${year}&month=${month}`);
        expect(find("issuance-report:rekap-last").request.path).toContain(`page=${lastPage}`);
        expect(find("issuance-report:rekap-last").returned_rows).toBeGreaterThan(0);
        expect(result.checks.find((c) => c.id === "AC5-rekap-window")).toMatchObject({ ok: true });
    });

    test("BR5 to BR8: both import flows run once before the cases, and every import check holds", () => {
        expect(result.imports.map((entry) => entry.case)).toEqual(["issuance-import:multi-50k", "outlet-upload:sales-50k"]);
        expect(result.imports.map((entry) => entry.entries)).toEqual([FG_COUNT * 25, 500]);
        const importChecks = result.checks.filter((check) => check.id.startsWith("AC7-issuance-import") || check.id.startsWith("AC9-outlet-upload"));
        expect(importChecks).toHaveLength(2);
        expect(importChecks.every((check) => check.ok)).toBe(true);
        expect(find("outlet-grid:sales").returned_rows).toBeGreaterThan(0);
    });

    test("BR7: the outlet grid reads the import month from the owned storage", () => {
        const [year, month] = fixtures.current_month.split("-").map(Number) as [number, number];

        expect(find("outlet-grid:sales").request.path).toStartWith(`/api/app/outlet/sales/grid?year=${year}&month=${month}`);
        expect(process.env.OUTLET_JSON_STORAGE_DIR).toBe(storage.dir);
    });

    test("AC7b and S11: each posting sends its own key and creates one new movement; only the replay reuses a key", () => {
        for (const id of ["stock-write:hot-item", "stock-write:distinct-items"]) {
            const stockCase = find(id);
            expect(stockCase.new_movements).toBe(stockCase.warmup_ok + stockCase.levels.reduce((sum, level) => sum + level.ok, 0));
        }
        // Warm-up postings are real postings too; the replay case adds exactly one movement (its setup).
        expect(find("idempotency-replay:replay").new_movements).toBe(1);
        expect(result.checks.find((c) => c.id === "AC7b-unique-keys")).toMatchObject({ ok: true });
    });

    test("AC7 and AB3: 20 parallel postings on the hot item add exactly 20, and the balance never goes negative", () => {
        expect(result.integrity).toMatchObject({ postings: 20, ok: 20, errors: 0 });
        expect(Number.isFinite(result.integrity.balance_before)).toBe(true);
        expect(result.integrity.balance_after - result.integrity.balance_before).toBe(20);
        expect(result.checks.find((c) => c.id === "AC7-hot-balance")).toMatchObject({ ok: true });
        expect(result.checks.find((c) => c.id === "AB3-no-negative")).toMatchObject({ ok: true });
    });

    test("AC7: the final hot balance equals the start balance plus every posted quantity", async () => {
        const hot = result.cases.filter((c) => c.case === "stock-write:hot-item");
        const hotOk = hot.reduce((sum, c) => sum + c.levels.reduce((n, level) => n + level.ok, 0) + c.warmup_ok, 0);

        // qty 1 per posting: integrity run + hot-item case (warm-up and measured). Replay setup posts to the hot item too.
        expect(endBalance - startBalance).toBe(result.integrity.ok + hotOk + 1);
        expect(endBalance).toBeGreaterThanOrEqual(0);
        expect(await movements()).toBeGreaterThan(movementsBefore);
    });

    test("the replay returns the first result", () => {
        expect(result.checks.find((c) => c.id === "replay-first-result")).toMatchObject({ ok: true });
    });

    test("cold start runs once before each read case and the cold latency is recorded", () => {
        const reads = result.cases.filter((c) => c.kind === "read");

        expect(coldCalls).toBeGreaterThanOrEqual(reads.length);
        for (const c of reads) expect(c.cold_ms).toBeGreaterThan(0);
        for (const c of result.cases.filter((x) => x.kind === "write")) expect(c.cold_ms).toBeNull();
    });

    test("lock sampler and memory fields have values", () => {
        const level = find("stock-write:hot-item").levels[0];

        expect(level?.lock_waits.samples).toBeGreaterThan(0);
        expect(level?.peak_runner_rss_mb).toBeGreaterThan(0);
        expect(level?.deadlocks).toBe(0);
        expect(level?.peak_server_rss_mb).toBeNull();
        expect(result.server_memory_note).toContain("BENCH_PGDATA");
    });

    test("stored row counts are the exact fixture counts", () => {
        expect(result.stored).toEqual({ logging_activities: 1_000, stock_movements: 1_000, fg_stocks: 1_000, fg_issuances: 1_000 });
    });
});

describe("owned outlet storage guard (BR1)", () => {
    test("refuses an outlet case when the storage is not owned by the run, before any request", async () => {
        const fixtures = await loadFixtures(target, { size: 1_000, finishGoods: FG_COUNT, locations: 12, warehouses: 2 });
        const previous = process.env.OUTLET_JSON_STORAGE_DIR;
        process.env.OUTLET_JSON_STORAGE_DIR = "/srv/outlet";
        try {
            await expect(runBenchmark(target, fixtures, { levels: [1], warmup: 0, measured: 1, integrityPostings: 1, only: ["outlet-grid"] }))
                .rejects.toThrow("owned outlet storage");
        } finally {
            if (previous === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
            else process.env.OUTLET_JSON_STORAGE_DIR = previous;
            await removeFixtures(target);
        }
    }, 60_000);
});

describe("errors and keys", () => {
    test("a non-2xx response counts as an error in the level result", async () => {
        const failing: FlowCase = {
            flow: "stock-write", id: "stock-write:failing", title: "Posting to an unknown item", kind: "write",
            request: () => ({
                method: "POST", path: "/api/app/inventory/fg/stock/adjust",
                body: { fg_slug: "bench-no-such-item", location_slug: "bench-wh-000", mode: "IN", qty: 1, reason: "bench", idempotency_key: crypto.randomUUID() },
            }),
        };
        const fixtures = await loadFixtures(target, { size: 1_000, finishGoods: FG_COUNT, locations: 12, warehouses: 2 });
        try {
            const run = await runBenchmark(target, fixtures, { levels: [2], warmup: 1, measured: 4, integrityPostings: 1, cases: [failing] });

            expect(run.cases[0]?.levels[0]).toMatchObject({ measured: 4, ok: 0, errors: 4, error_rate: 1 });
            expect(run.cases[0]?.new_movements).toBe(0);
        } finally {
            await removeFixtures(target);
        }
    }, 60_000);

    test("the case builder gives each posting a new UUID key", () => {
        const cases = buildCases({ fg_count: FG_COUNT, hot: { fg_slug: "a", location_slug: "b" }, current_month: "2026-11", latest_issuance: { year: 2026, month: 10 } });
        const hot = cases.find((c) => c.id === "stock-write:hot-item");
        const keys = new Set([0, 1, 2, 3].map((i) => (hot?.request(i).body as { idempotency_key: string }).idempotency_key));

        expect(keys.size).toBe(4);
        for (const key of keys) expect(key).toMatch(/^[0-9a-f-]{36}$/);
    });

    test("only the replay case reuses a key", () => {
        const cases = buildCases({ fg_count: FG_COUNT, hot: { fg_slug: "a", location_slug: "b" }, current_month: "2026-11", latest_issuance: { year: 2026, month: 10 } });
        const keyOf = (id: string, i: number): string => (cases.find((c) => c.id === id)?.request(i).body as { idempotency_key: string }).idempotency_key;

        expect(keyOf("idempotency-replay:replay", 0)).toBe(keyOf("idempotency-replay:replay", 7));
        expect(keyOf("stock-write:distinct-items", 0)).not.toBe(keyOf("stock-write:distinct-items", 1));
    });
});

describe("cold start helpers", () => {
    test("sumPostgresRssMb adds the postmaster and its children only", () => {
        const ps = [" 100 1 2048", " 101 100 1024", " 102 100 1024", " 200 1 99999", " 201 200 99999", "bad line"].join("\n");

        expect(sumPostgresRssMb(ps, 100)).toBe(4);
        expect(sumPostgresRssMb(ps, 999)).toBe(0);
    });

    test("isRestartConnectionError accepts the errors of a server restart and nothing else", () => {
        expect(isRestartConnectionError({ code: "57P01", message: "terminating connection due to administrator command" })).toBe(true);
        expect(isRestartConnectionError(new Error("Connection terminated unexpectedly"))).toBe(true);
        expect(isRestartConnectionError({ code: "ECONNRESET" })).toBe(true);
        expect(isRestartConnectionError(new Error("syntax error at or near SELECT"))).toBe(false);
        expect(isRestartConnectionError(null)).toBe(false);
    });

    test("restartPostgres refuses a data directory of another port before it restarts anything", async () => {
        // A unique directory per run: a fixed /tmp path can belong to another user on a shared runner (EACCES).
        const directory = mkdtempSync(join(tmpdir(), "large-data-benchmark-restart-"));
        try {
            await Bun.write(`${directory}/postmaster.pid`, `1\n${directory}\n1\n5999\n/tmp\n`);
            await Bun.write(`${directory}/postgresql.conf`, "include 'postgresql.vps-profile.conf'\n");
            const { restartPostgres } = await import("../../../scripts/benchmark/runner.js");

            await expect(restartPostgres(directory, target)).rejects.toThrow("does not match the benchmark URL port");
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});
