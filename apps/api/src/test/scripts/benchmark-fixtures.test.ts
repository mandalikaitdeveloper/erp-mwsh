import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import {
    BENCH_ACCOUNT_EMAIL, BENCH_PERMISSIONS, FIXTURE_ID_LIMIT, loadFixtures, removeFixtures, resetFixtures,
} from "../../../scripts/benchmark/fixtures.js";

// Loads at size 1,000 into the test database (AC4). The real runs use 1,000,000 and 5,000,000 rows.
const devFile = Bun.file(new URL("../../../.env", import.meta.url));
const target: BenchTarget = assertBenchTarget({
    nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
    redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
    developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
});
const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });

async function one<T>(sql: string): Promise<T> {
    const result = await pool.query(sql);
    return result.rows[0] as T;
}
const count = async (table: string): Promise<number> => Number((await one<{ n: string }>(`SELECT count(*) AS n FROM ${table}`)).n);
const topEmails = async (): Promise<{ email: string; n: string }[]> => (await pool.query(
    "SELECT email, count(*) AS n FROM logging_activities GROUP BY email ORDER BY count(*) DESC, email LIMIT 10",
)).rows;

beforeAll(async () => { await removeFixtures(target); });
afterEach(async () => { await resetFixtures(target); });
afterAll(async () => { await removeFixtures(target); await pool.end(); });

describe("loadFixtures", () => {
    test("every table holds exactly the requested number of rows", async () => {
        const result = await loadFixtures(target, { size: 1_000 });

        expect(result.counts).toEqual({ logging_activities: 1_000, stock_movements: 1_000, fg_stocks: 1_000 });
        expect(await count("logging_activities")).toBe(1_000);
        expect(await count("stock_movements")).toBe(1_000);
        expect(await count("fg_stocks")).toBe(1_000);
    });

    test("AC4: two loads on empty tables give the same counts and the same top-10 email frequencies", async () => {
        await loadFixtures(target, { size: 1_000 });
        const first = { counts: await count("logging_activities"), emails: await topEmails() };
        await resetFixtures(target);
        expect(await count("logging_activities")).toBe(0);

        await loadFixtures(target, { size: 1_000 });

        expect(await count("logging_activities")).toBe(first.counts);
        expect(await topEmails()).toEqual(first.emails);
    });

    test("skew: the top 20% of emails hold at least 70% of the activity rows", async () => {
        await loadFixtures(target, { size: 1_000 });

        const rows = (await pool.query("SELECT count(*) AS n FROM logging_activities GROUP BY email ORDER BY count(*) DESC")).rows as { n: string }[];
        const top = rows.slice(0, Math.ceil(rows.length * 0.2)).reduce((sum, row) => sum + Number(row.n), 0);

        expect(top / 1_000).toBeGreaterThanOrEqual(0.7);
    });

    test("fg_stocks keeps its unique key and the database refuses a duplicate key", async () => {
        await loadFixtures(target, { size: 1_000 });

        const distinct = await one<{ n: string }>(
            "SELECT count(*) AS n FROM (SELECT DISTINCT fg_id, location_id, stock_condition, period_month FROM fg_stocks) d",
        );
        expect(Number(distinct.n)).toBe(1_000);
        await expect(pool.query(
            `INSERT INTO fg_stocks (fg_id, location_id, stock_condition, period_month, qty, updated_at)
             SELECT fg_id, location_id, stock_condition, period_month, 1, now() FROM fg_stocks WHERE id = 1`,
        )).rejects.toMatchObject({ code: "23505" });
    });

    test("fg_stocks never uses the HOLD condition and every qty is nonnegative", async () => {
        await loadFixtures(target, { size: 1_000 });

        const bad = await one<{ n: string }>("SELECT count(*) AS n FROM fg_stocks WHERE stock_condition = 'HOLD' OR qty < 0");
        expect(Number(bad.n)).toBe(0);
    });

    test("a load step vacuums the fixture tables and finish_goods", async () => {
        const before = (await one<{ now: Date }>("SELECT clock_timestamp() AS now")).now;

        await loadFixtures(target, { size: 1_000 });

        for (const table of ["logging_activities", "stock_movements", "fg_stocks", "finish_goods"]) {
            let vacuumed: Date | null = null;
            // Statistics reach the view with a short delay.
            for (let attempt = 0; attempt < 50 && vacuumed === null; attempt++) {
                const row = await one<{ last_vacuum: Date | null }>(`SELECT last_vacuum FROM pg_stat_user_tables WHERE relname = '${table}'`);
                if (row.last_vacuum !== null && row.last_vacuum >= before) vacuumed = row.last_vacuum;
                else await Bun.sleep(100);
            }
            expect(vacuumed).not.toBeNull();
        }
    });

    test("growth appends rows without duplicates and keeps the first rows unchanged", async () => {
        await loadFixtures(target, { size: 1_000 });
        const before = await one<{ h: string }>("SELECT md5(string_agg(email || description || created_at::text, ',' ORDER BY id)) AS h FROM logging_activities");

        const result = await loadFixtures(target, { size: 3_000 });

        expect(result.counts).toEqual({ logging_activities: 3_000, stock_movements: 3_000, fg_stocks: 3_000 });
        const ids = await one<{ n: string; d: string; lo: number; hi: number }>(
            "SELECT count(*) AS n, count(DISTINCT id) AS d, min(id) AS lo, max(id) AS hi FROM logging_activities",
        );
        expect({ n: Number(ids.n), d: Number(ids.d), lo: ids.lo, hi: ids.hi }).toEqual({ n: 3_000, d: 3_000, lo: 1, hi: 3_000 });
        const after = await one<{ h: string }>(
            "SELECT md5(string_agg(email || description || created_at::text, ',' ORDER BY id)) AS h FROM logging_activities WHERE id <= 1000",
        );
        expect(after.h).toBe(before.h);
    });

    test("a grown load equals a fresh load of the same size", async () => {
        await loadFixtures(target, { size: 1_000 });
        await loadFixtures(target, { size: 3_000 });
        const grown = await topEmails();
        await resetFixtures(target);

        await loadFixtures(target, { size: 3_000 });

        expect(await topEmails()).toEqual(grown);
    });

    test("rows that benchmark writes add are outside the fixture and the next growth ignores them", async () => {
        await loadFixtures(target, { size: 1_000 });
        await pool.query("INSERT INTO logging_activities (email, activity, description) VALUES ('bench-runner@test.local', 'CREATE', 'written by a flow')");
        const written = await one<{ id: number }>("SELECT max(id) AS id FROM logging_activities");
        expect(written.id).toBeGreaterThanOrEqual(FIXTURE_ID_LIMIT);

        const result = await loadFixtures(target, { size: 2_000 });

        expect(result.counts.logging_activities).toBe(2_000);
        expect(await count("logging_activities")).toBe(2_001);
    });

    test("refuses a size smaller than the loaded fixture", async () => {
        await loadFixtures(target, { size: 2_000 });

        await expect(loadFixtures(target, { size: 1_000 })).rejects.toThrow("smaller than the loaded fixture");
    });

    test("refuses a target that did not pass the guard", async () => {
        const forged = { ...target } as BenchTarget;

        await expect(loadFixtures(forged, { size: 1_000 })).rejects.toThrow("guard");
    });
});

describe("parents", () => {
    test("loads 2,000 finish goods, 170 locations, 200 accounts, and the benchmark account", async () => {
        const result = await loadFixtures(target, { size: 1_000 });

        expect(result.parents).toEqual({ finish_goods: 2_000, warehouses: 20, outlets: 150, accounts: 200 });
        const fg = await one<{ n: string }>("SELECT count(*) AS n FROM finish_goods WHERE slug LIKE 'bench-fg-%'");
        expect(Number(fg.n)).toBe(2_000);
        const locations = await one<{ n: string }>(
            "SELECT (SELECT count(*) FROM warehouses WHERE slug LIKE 'bench-wh-%') + (SELECT count(*) FROM outlets WHERE slug LIKE 'bench-out-%') AS n",
        );
        expect(Number(locations.n)).toBe(170);
        const accounts = await one<{ n: string }>("SELECT count(*) AS n FROM accounts WHERE email LIKE 'bench-account-%'");
        expect(Number(accounts.n)).toBe(200);
    });

    test("the benchmark account is active and its role holds the keys of the four flows", async () => {
        const result = await loadFixtures(target, { size: 1_000 });

        const account = await one<{ status: string; permissions: string[]; id: string }>(
            `SELECT a.id, a.status, r.permissions FROM accounts a JOIN roles r ON r.id = a.role_id WHERE a.email = '${BENCH_ACCOUNT_EMAIL}'`,
        );
        expect(account.status).toBe("ACTIVE");
        expect([...account.permissions].sort()).toEqual([...BENCH_PERMISSIONS].sort());
        expect(result.account_id).toBe(account.id);
    });

    test("the hot item holds a GOOD balance of the latest month at the first warehouse", async () => {
        const result = await loadFixtures(target, { size: 1_000 });

        const row = await one<{ n: string }>(
            `SELECT count(*) AS n FROM fg_stocks WHERE fg_id = '${result.hot.fg_id}' AND location_id = '${result.hot.location_id}'
               AND stock_condition = 'GOOD' AND period_month = '${result.current_month}-01'`,
        );
        expect(Number(row.n)).toBe(1);
        const warehouse = await one<{ slug: string }>(`SELECT slug FROM warehouses WHERE id = '${result.hot.location_id}'`);
        expect(warehouse.slug).toBe(result.hot.location_slug);
    });

    test("loading again does not duplicate parents", async () => {
        await loadFixtures(target, { size: 1_000 });

        await loadFixtures(target, { size: 1_500 });

        expect(await count("finish_goods WHERE slug LIKE 'bench-fg-%'")).toBe(2_000);
        expect(await count("accounts WHERE email LIKE 'bench-account-%'")).toBe(200);
    });
});

describe("VPS profile file", () => {
    const profile = readFileSync(new URL("../../../scripts/benchmark/postgresql.vps-profile.conf", import.meta.url), "utf8");

    test("sets the values of ADR 0014 §3", () => {
        for (const line of [
            "shared_buffers = 1GB", "effective_cache_size = 4GB", "work_mem = 8MB", "maintenance_work_mem = 256MB",
            "max_worker_processes = 2", "max_parallel_workers = 2", "max_parallel_workers_per_gather = 1", "log_lock_waits = on",
        ]) expect(profile).toContain(line);
    });
});
