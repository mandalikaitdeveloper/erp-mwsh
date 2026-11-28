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

        expect(result.counts).toEqual({ logging_activities: 1_000, stock_movements: 1_000, fg_stocks: 1_000, fg_issuances: 1_000 });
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

        expect(result.counts).toEqual({ logging_activities: 3_000, stock_movements: 3_000, fg_stocks: 3_000, fg_issuances: 3_000 });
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
    test("loads 2,000 finish goods, 41 locations (9 warehouses, 32 outlets), 200 accounts, and the benchmark account", async () => {
        const result = await loadFixtures(target, { size: 1_000 });

        expect(result.parents).toEqual({ finish_goods: 2_000, warehouses: 9, outlets: 32, accounts: 200 });
        const fg = await one<{ n: string }>("SELECT count(*) AS n FROM finish_goods WHERE slug LIKE 'bench-fg-%'");
        expect(Number(fg.n)).toBe(2_000);
        const locations = await one<{ n: string }>(
            "SELECT (SELECT count(*) FROM warehouses WHERE slug LIKE 'bench-wh-%') + (SELECT count(*) FROM outlets WHERE slug LIKE 'bench-out-%') AS n",
        );
        expect(Number(locations.n)).toBe(41);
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

describe("fg_issuances fixture (phase 2, ADR 0020 §1)", () => {
    // AC3: the frequency (row count) of each (item, channel) pair; the quantity sum breaks ties and carries the skew.
    const topPairs = async (): Promise<{ fg_id: string; channel_id: number; n: string; q: string }[]> => (await pool.query(
        `SELECT i.fg_id, c.code AS channel_id, count(*) AS n, sum(i.qty) AS q FROM fg_issuances i JOIN issuance_channels c ON c.id = i.channel_id
          GROUP BY i.fg_id, c.code ORDER BY count(*) DESC, sum(i.qty) DESC, i.fg_id, c.code LIMIT 10`,
    )).rows;

    test("AC3: two loads give the same count and the same top-10 (item, channel) frequencies, with no duplicate key", async () => {
        await loadFixtures(target, { size: 1_000 });
        const first = { counts: await count("fg_issuances"), pairs: await topPairs() };
        await resetFixtures(target);
        expect(await count("fg_issuances")).toBe(0);

        await loadFixtures(target, { size: 1_000 });

        expect(await count("fg_issuances")).toBe(first.counts);
        expect(await topPairs()).toEqual(first.pairs);
        const distinct = await one<{ n: string }>(
            "SELECT count(*) AS n FROM (SELECT DISTINCT fg_id, channel_id, year, month FROM fg_issuances) d",
        );
        expect(Number(distinct.n)).toBe(1_000);
        await expect(pool.query(
            `INSERT INTO fg_issuances (fg_id, channel_id, year, month, qty, created_by, updated_at)
             SELECT fg_id, channel_id, year, month, 1, 'bench', now() FROM fg_issuances WHERE id = 1`,
        )).rejects.toMatchObject({ code: "23505" });
    });

    test("25 active bench channels exist and the fixture rows use only the first 10", async () => {
        // 40 items x 10 channels = 400 rows per month, so 1,000 rows reach every fixture channel.
        const result = await loadFixtures(target, { size: 1_000, finishGoods: 40 });

        const channels = (await pool.query("SELECT code, is_active FROM issuance_channels WHERE code LIKE 'BENCH-CH-%' ORDER BY code")).rows as { code: string; is_active: boolean }[];
        expect(channels.map((row) => row.code)).toEqual(Array.from({ length: 25 }, (_, i) => `BENCH-CH-${String(i + 1).padStart(2, "0")}`));
        expect(channels.every((row) => row.is_active)).toBe(true);
        const used = (await pool.query(
            "SELECT DISTINCT c.code FROM fg_issuances i JOIN issuance_channels c ON c.id = i.channel_id ORDER BY c.code",
        )).rows.map((row: { code: string }) => row.code);
        expect(used).toEqual(channels.slice(0, 10).map((row) => row.code));
        expect(result.issuance.channel_codes).toEqual(channels.map((row) => row.code));
    });

    test("the current and the import month hold no row, the latest loaded month holds every item, and every qty is at least 1", async () => {
        const result = await loadFixtures(target, { size: 1_000, finishGoods: 40 });

        const [year, month] = result.current_month.split("-").map(Number) as [number, number];
        const back = (months: number) => {
            const index = year * 12 + (month - 1) - months;
            return { year: Math.floor(index / 12), month: (index % 12) + 1 };
        };
        expect(result.issuance.import_month).toEqual(back(1));
        for (const period of [{ year, month }, back(1)]) {
            const rows = await pool.query("SELECT count(*) AS n FROM fg_issuances WHERE year = $1 AND month = $2", [period.year, period.month]);
            expect(Number(rows.rows[0].n)).toBe(0);
        }
        const latest = result.issuance.latest_month;
        expect(latest).toEqual(back(2));
        const items = await pool.query(
            "SELECT count(DISTINCT fg_id) AS n, count(*) AS rows FROM fg_issuances WHERE year = $1 AND month = $2", [latest.year, latest.month],
        );
        expect(Number(items.rows[0].n)).toBe(40);
        expect(Number(items.rows[0].rows)).toBe(400);
        const low = await one<{ n: string }>("SELECT count(*) AS n FROM fg_issuances WHERE qty < 1");
        expect(Number(low.n)).toBe(0);
    });

    test("removeFixtures deletes the fg_issuances rows and the bench channels", async () => {
        await loadFixtures(target, { size: 1_000 });

        await removeFixtures(target);

        expect(await count("fg_issuances")).toBe(0);
        const channels = await one<{ n: string }>("SELECT count(*) AS n FROM issuance_channels WHERE code LIKE 'BENCH-CH-%'");
        expect(Number(channels.n)).toBe(0);
    });
});

describe("realistic fg_stocks density (#517)", () => {
    test("each item of a full month has 4 rows: 2 distinct locations, GOOD and REJECT at each", async () => {
        // 40 items x 2 locations x 2 conditions = 160 rows per month; 1,000 rows fill 6 full months.
        await loadFixtures(target, { size: 1_000, finishGoods: 40, locations: 12, warehouses: 2 });

        const perItem = (await pool.query(
            `SELECT fg_id, count(*) AS n, count(DISTINCT location_id) AS locations,
                    count(*) FILTER (WHERE stock_condition = 'GOOD') AS good, count(*) FILTER (WHERE stock_condition = 'REJECT') AS reject
               FROM fg_stocks WHERE period_month = (SELECT max(period_month) FROM fg_stocks) GROUP BY fg_id`,
        )).rows as { n: string; locations: string; good: string; reject: string }[];
        expect(perItem).toHaveLength(40);
        expect(perItem.every((row) => Number(row.n) === 4 && Number(row.locations) === 2 && Number(row.good) === 2 && Number(row.reject) === 2)).toBe(true);
        const distinct = await one<{ n: string }>(
            "SELECT count(*) AS n FROM (SELECT DISTINCT fg_id, location_id, stock_condition, period_month FROM fg_stocks) d",
        );
        expect(Number(distinct.n)).toBe(1_000);
    });

    test("the hot item keeps its GOOD balance row at the hot location in the current month", async () => {
        const result = await loadFixtures(target, { size: 1_000, finishGoods: 40, locations: 12, warehouses: 2 });

        const hot = await pool.query(
            "SELECT count(*) AS n FROM fg_stocks WHERE fg_id = $1 AND location_id = $2 AND stock_condition = 'GOOD' AND period_month = $3",
            [result.hot.fg_id, result.hot.location_id, `${result.current_month}-01`],
        );
        expect(Number(hot.rows[0].n)).toBe(1);
    });

    test("one location gives one slot per item, and the unique key still holds", async () => {
        await loadFixtures(target, { size: 200, finishGoods: 40, locations: 1, warehouses: 1 });

        const distinct = await one<{ n: string }>(
            "SELECT count(*) AS n FROM (SELECT DISTINCT fg_id, location_id, stock_condition, period_month FROM fg_stocks) d",
        );
        expect(Number(distinct.n)).toBe(200);
    });
});

