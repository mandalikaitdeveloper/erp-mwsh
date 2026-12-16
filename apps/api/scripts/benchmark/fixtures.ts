/**
 * Fixture loader of the large-data benchmark (ADR 0014 §4, BR2).
 *
 * Every value is a pure function of the row number `n` through an md5 hash, inside
 * `INSERT … SELECT … FROM generate_series` batches (plan note N1). Two loads on empty tables give the
 * same rows. Values bind as parameters; only the fixed table names and the constant hash salts sit in
 * the SQL text (D04).
 *
 * Fixture rows use ids 1..size. Rows that a benchmark flow writes take ids above `FIXTURE_ID_LIMIT`,
 * so a later growth step counts and extends the fixture rows alone.
 */
import { Pool } from "pg";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { requireGuardedTarget, type BenchTarget } from "./guard.js";

export const SEED = 433;
export const BATCH_SIZE = 250_000;
/** Ids from this value up belong to rows that flows write, not to the fixture. */
export const FIXTURE_ID_LIMIT = 1_000_000_000;
export const BENCH_ACCOUNT_EMAIL = "bench-runner@test.local";
/** The keys of the measured flows: phase 1 (BR9) and phase 2 (ADR 0020 §2, §3). */
export const BENCH_PERMISSIONS = [
    "activity_log:read", "inventory:fg-stock:read", "inventory:fg-stock:write",
    "inventory:fg:read", "forecast:read", "inventory:fg-issuance:read", "inventory:fg-issuance:import",
    "outlet:sales:read", "outlet:sales:upload",
] as const;
export const ROW_STEP_SECONDS = 6;
const ROLE_PREFIX = "bench";
const SKEW_POWER = 7;
const BENCH_ITEM_CATEGORY_SLUG = "bench-item-category";
const BENCH_UNIT_SLUG = "bench-unit";
/** A size value that no real size uses; `finish_good_sizes.size` is unique. */
const BENCH_SIZE = 987_654;
const FIXTURE_TABLES = ["logging_activities", "stock_movements", "fg_stocks", "fg_issuances"] as const;
/** Bench issuance channels (ADR 0020 §1, ASSUMPTION A1): the import file uses all of them. */
export const BENCH_CHANNEL_COUNT = 25;
/** Locations that hold a balance of one item in one month; × 2 conditions = 4 rows, the real maximum (#517). */
export const STOCK_LOCATIONS_PER_ITEM = 2;
/** The `fg_issuances` fixture spreads over the first channels only. */
export const FIXTURE_CHANNEL_COUNT = 10;
export const benchChannelCode = (index: number): string => `BENCH-CH-${String(index + 1).padStart(2, "0")}`;
type FixtureTable = (typeof FIXTURE_TABLES)[number];

export type FixtureOptions = {
    /** Rows in each of the fixture tables. */
    size: number;
    finishGoods?: number;
    locations?: number;
    warehouses?: number;
    accounts?: number;
    /** `YYYY-MM`, the latest loaded month. Default: the current business month. */
    currentMonth?: string;
    /** Time of row 0. Default: the first row of an existing fixture, else the start of today. */
    anchor?: Date;
};

export type FixtureCounts = Record<FixtureTable, number>;

export type LoadResult = {
    counts: FixtureCounts;
    parents: { finish_goods: number; warehouses: number; outlets: number; accounts: number };
    account_id: string;
    account_email: string;
    hot: { fg_id: string; fg_slug: string; location_id: string; location_slug: string };
    current_month: string;
    /**
     * The bench channels in code order; the latest month with `fg_issuances` rows (two months before the
     * current one); and the import month (the month before the current one, empty after a load).
     */
    issuance: { channel_codes: string[]; latest_month: { year: number; month: number }; import_month: { year: number; month: number } };
    anchor: string;
    fg_count: number;
    location_count: number;
};

const pad = (width: number) => (value: number): string => String(value).padStart(width, "0");
export const fgId = (index: number): string => `bench-fg-${pad(4)(index)}`;
export const locationId = (index: number): string => `bench-loc-${pad(3)(index)}`;
export const accountEmail = (index: number): string => `bench-account-${pad(4)(index)}@bench.test`;

/** A uniform number in [0, 1) from the row number, the seed, and a salt. 28 bits stay positive in int4. */
const unit = (column: string, salt: string): string =>
    `(('x' || substr(md5(${column}::text || ':${SEED}:${salt}'), 1, 7))::bit(28)::int / 268435456.0)`;

const DESCRIPTION_WORDS = [
    "invoice", "payment", "stock", "supplier", "report", "export", "import", "approval", "receipt", "transfer",
    "adjustment", "forecast", "outlet", "warehouse", "recipe", "planning", "schedule", "document", "customer", "audit",
];

function positiveInteger(name: string, value: number): number {
    if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
    return value;
}

const wordList = `ARRAY[${DESCRIPTION_WORDS.map((word) => `'${word}'`).join(",")}]`;

/** One batch per table: inserts rows `$1..$2`. Each statement uses only the placeholders that `batchParameters` lists for it. */
const BATCH_SQL: Record<FixtureTable, string> = {
    logging_activities: `
        INSERT INTO logging_activities (id, email, activity, description, created_at)
        SELECT s.n,
               'bench-account-' || lpad(floor($4::int * power(s.u_email, ${SKEW_POWER}))::int::text, 4, '0') || '@bench.test',
               (ARRAY['CREATE','UPDATE','DELETE','CLEAN','LOGIN','LOGOUT'])[1 + floor(s.u_act * 6)::int]::"LogActivities",
               'Bench ' || (${wordList})[1 + floor(s.u_word * ${DESCRIPTION_WORDS.length})::int] || ' record ' || s.n,
               $3::timestamptz - s.n * interval '${ROW_STEP_SECONDS} seconds'
          FROM (SELECT n, ${unit("n", "email")} AS u_email, ${unit("n", "act")} AS u_act, ${unit("n", "word")} AS u_word
                  FROM generate_series($1::int, $2::int) AS n) s`,
    stock_movements: `
        INSERT INTO stock_movements (id, entity_type, entity_id, location_id, period_month, type, qty, qty_before, qty_after,
                                     reason, created_by, created_at)
        SELECT s.n, 'FG'::"MovementEntityType",
               'bench-fg-' || lpad(floor($4::int * power(s.u_fg, ${SKEW_POWER}))::int::text, 4, '0'),
               'bench-loc-' || lpad(floor($5::int * power(s.u_loc, ${SKEW_POWER}))::int::text, 3, '0'),
               date_trunc('month', $3::timestamptz - s.n * interval '${ROW_STEP_SECONDS} seconds')::date,
               s.kind::"MovementType", s.qty, s.before,
               CASE WHEN s.kind = 'OUT' THEN s.before - s.qty ELSE s.before + s.qty END,
               'bench movement', 'bench-account-0000@bench.test',
               $3::timestamptz - s.n * interval '${ROW_STEP_SECONDS} seconds'
          FROM (SELECT n, ${unit("n", "mfg")} AS u_fg, ${unit("n", "mloc")} AS u_loc,
                       (ARRAY['IN','OUT','CORRECTION'])[1 + floor(${unit("n", "mkind")} * 3)::int] AS kind,
                       1 + floor(${unit("n", "mqty")} * 100)::int AS qty,
                       100 + floor(${unit("n", "mbefore")} * 10000)::int AS before
                  FROM generate_series($1::int, $2::int) AS n) s`,
    // Real density (#517, development database 2026-11-28): at most 4 rows per item and month. The row
    // number decodes into item (fastest) x location slot ($7 slots) x condition x month, so the unique key
    // holds and a partial month still covers every item. Slot k of item i sits at location
    // (i + k * floor(L / slots)) mod L, so the slots differ. Quantity carries the skew.
    fg_stocks: `
        INSERT INTO fg_stocks (id, fg_id, location_id, stock_condition, period_month, qty, qty_before, updated_by, updated_at)
        SELECT s.n,
               'bench-fg-' || lpad(s.item::text, 4, '0'),
               'bench-loc-' || lpad(((s.item + s.slot * ($5::int / $7::int)) % $5::int)::text, 3, '0'),
               (ARRAY['GOOD','REJECT'])[1 + s.idx / ($4::int * $7::int)]::"StockCondition",
               ($6::date - (s.month_back || ' months')::interval)::date,
               floor(1000 * power(s.u_qty, 3))::int, 0, 'bench',
               $3::timestamptz - s.n * interval '1 second'
          FROM (SELECT n, idx, idx % $4::int AS item, (idx / $4::int) % $7::int AS slot, month_back, u_qty
                  FROM (SELECT n, (n - 1) % ($4::int * $7::int * 2) AS idx, (n - 1) / ($4::int * $7::int * 2) AS month_back,
                               ${unit("n", "sqty")} AS u_qty
                          FROM generate_series($1::int, $2::int) AS n) raw) s`,
    // The row number decodes into item (fastest) x channel x month, months back from two months before the
    // current one, so the unique key holds and the latest month is complete. The month before the current
    // one stays empty: it is the latest closed period, the only target the FG issuance import accepts
    // (`assertIssuancePeriodClosed`), so import run 1 takes the insert path (ADR 0020 §1, §3). Quantity
    // carries the skew and is at least 1.
    fg_issuances: `
        INSERT INTO fg_issuances (id, fg_id, channel_id, year, month, qty, created_by, created_at, updated_at)
        SELECT s.n,
               'bench-fg-' || lpad((s.idx % $4::int)::text, 4, '0'),
               ($5::int[])[1 + (s.idx / $4::int) % cardinality($5::int[])],
               extract(year FROM s.period)::int, extract(month FROM s.period)::int,
               1 + floor(500 * power(s.u_qty, 3))::int, 'bench',
               $3::timestamptz - s.n * interval '1 second', $3::timestamptz - s.n * interval '1 second'
          FROM (SELECT n, (n - 1) AS idx,
                       ($6::date - ((2 + (n - 1) / ($4::int * cardinality($5::int[]))) || ' months')::interval)::date AS period,
                       ${unit("n", "iqty")} AS u_qty
                  FROM generate_series($1::int, $2::int) AS n) s`,
};

type Resolved = Required<Pick<FixtureOptions, "finishGoods" | "locations" | "warehouses" | "accounts">> & { currentMonth: string };
type Parameter = number | Date | string | number[];

/** Parameters per table, in placeholder order. A statement must use every placeholder it receives. */
function batchParameters(table: FixtureTable, from: number, to: number, anchor: Date, resolved: Resolved, channelIds: number[]): Parameter[] {
    const firstMonth = `${resolved.currentMonth}-01`;
    if (table === "logging_activities") return [from, to, anchor, resolved.accounts];
    if (table === "stock_movements") return [from, to, anchor, resolved.finishGoods, resolved.locations];
    if (table === "fg_issuances") return [from, to, anchor, resolved.finishGoods, channelIds, firstMonth];
    return [from, to, anchor, resolved.finishGoods, resolved.locations, firstMonth, Math.min(STOCK_LOCATIONS_PER_ITEM, resolved.locations)];
}

const monthText = ({ year, month }: { year: number; month: number }): string => `${year}-${String(month).padStart(2, "0")}`;

/** The month before `YYYY-MM`. */
export function previousMonth(currentMonth: string): { year: number; month: number } {
    const [year, month] = currentMonth.split("-").map(Number) as [number, number];
    return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

function resolve(options: FixtureOptions): Resolved {
    // Active locations on the development database, 2026-11-28: 9 warehouses and 32 outlets (#517).
    const locations = positiveInteger("locations", options.locations ?? 41);
    const warehouses = Math.min(positiveInteger("warehouses", options.warehouses ?? 9), locations);
    return {
        finishGoods: positiveInteger("finishGoods", options.finishGoods ?? 2_000),
        accounts: positiveInteger("accounts", options.accounts ?? 200),
        locations, warehouses,
        currentMonth: options.currentMonth ?? currentPeriodMonth(),
    };
}

async function tableCount(pool: Pool, table: FixtureTable): Promise<{ count: number; max: number }> {
    // The table name comes from the fixed FIXTURE_TABLES list, never from input.
    const result = await pool.query<{ n: string; m: number | null }>(
        `SELECT count(*) AS n, max(id) AS m FROM ${table} WHERE id < $1`, [FIXTURE_ID_LIMIT],
    );
    return { count: Number(result.rows[0]?.n ?? 0), max: result.rows[0]?.m ?? 0 };
}

async function loadParents(pool: Pool, resolved: Resolved, anchor: Date): Promise<{ accountId: string; channelIds: number[] }> {
    // Reuse the RBAC fixtures of route tests: Division + Position + Role, and an ACTIVE account with a profile.
    const { createAccountFixture, createRoleFixture } = await import("../../src/test/fixtures/rbac.js");
    const { default: prisma } = await import("../../src/config/prisma.js");
    const existingRole = await prisma.role.findUnique({ where: { slug: `${ROLE_PREFIX}-reader` }, select: { id: true } });
    const roleId = existingRole?.id ?? (await createRoleFixture(ROLE_PREFIX, "reader", { permissions: [...BENCH_PERMISSIONS] })).roleId;
    const existingAccount = await prisma.account.findUnique({ where: { email: BENCH_ACCOUNT_EMAIL }, select: { id: true } });
    const accountId = existingAccount?.id ?? await createAccountFixture(ROLE_PREFIX, "runner", roleId);

    await pool.query(
        `INSERT INTO finish_goods (id, code, slug, name, created_at, updated_at)
         SELECT 'bench-fg-' || lpad(i::text, 4, '0'), 'BENCH-FG-' || lpad(i::text, 4, '0'), 'bench-fg-' || lpad(i::text, 4, '0'),
                'Bench FG ' || i, $2::timestamptz, $2::timestamptz - i * interval '1 second'
           FROM generate_series(0, $1::int - 1) AS i
         ON CONFLICT DO NOTHING`, [resolved.finishGoods, anchor],
    );
    // One FG item per benchmark FG, with the finish_goods code as its SKU: the outlet upload (BR1) matches
    // product codes against live FG item SKUs. One batched INSERT per table, no per-row query (D09).
    await pool.query(
        `INSERT INTO item_categories (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING`, [BENCH_ITEM_CATEGORY_SLUG, "Bench Category"],
    );
    await pool.query(`INSERT INTO units (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING`, [BENCH_UNIT_SLUG, "Bench Unit"]);
    await pool.query(`INSERT INTO finish_good_sizes (size) VALUES ($1) ON CONFLICT (size) DO NOTHING`, [BENCH_SIZE]);
    await pool.query(
        `INSERT INTO items (id, sku, type, name, category_id, unit_id, size_id, gender, created_at, updated_at)
         SELECT 'bench-item-' || lpad(g.i::text, 4, '0'), 'BENCH-FG-' || lpad(g.i::text, 4, '0'), 'FG'::"ItemType",
                'Bench FG ' || g.i, c.id, u.id, z.id, 'UNISEX'::"GENDER", $2::timestamptz, $2::timestamptz
           FROM generate_series(0, $1::int - 1) AS g(i),
                (SELECT id FROM item_categories WHERE slug = $3) c,
                (SELECT id FROM units WHERE slug = $4) u,
                (SELECT id FROM finish_good_sizes WHERE size = $5::int) z
         ON CONFLICT DO NOTHING`, [resolved.finishGoods, anchor, BENCH_ITEM_CATEGORY_SLUG, BENCH_UNIT_SLUG, BENCH_SIZE],
    );
    await pool.query(
        `INSERT INTO warehouses (id, slug, name, type, created_at, updated_at)
         SELECT 'bench-loc-' || lpad(i::text, 3, '0'), 'bench-wh-' || lpad(i::text, 3, '0'), 'Bench Warehouse ' || i,
                ARRAY['FINISH_GOODS']::"WarehouseType"[], $2::timestamptz, $2::timestamptz
           FROM generate_series(0, $1::int - 1) AS i
         ON CONFLICT DO NOTHING`, [resolved.warehouses, anchor],
    );
    await pool.query(
        `INSERT INTO outlets (id, slug, code, name, created_at, updated_at)
         SELECT 'bench-loc-' || lpad(i::text, 3, '0'), 'bench-out-' || lpad(i::text, 3, '0'), 'BENCH-OUT-' || lpad(i::text, 3, '0'),
                'Bench Outlet ' || i, $3::timestamptz, $3::timestamptz
           FROM generate_series($1::int, $2::int - 1) AS i
         ON CONFLICT DO NOTHING`, [resolved.warehouses, resolved.locations, anchor],
    );
    await pool.query(
        `INSERT INTO accounts (id, email, password, status, role_id, created_at, updated_at)
         SELECT 'bench-account-' || lpad(i::text, 4, '0'), 'bench-account-' || lpad(i::text, 4, '0') || '@bench.test',
                'not-a-login', 'ACTIVE'::"STATUS", $2, $3::timestamptz, $3::timestamptz
           FROM generate_series(0, $1::int - 1) AS i
         ON CONFLICT DO NOTHING`, [resolved.accounts, roleId, anchor],
    );
    await pool.query(
        `INSERT INTO issuance_channels (code, name, is_active, created_by, created_at, updated_at)
         SELECT 'BENCH-CH-' || lpad(i::text, 2, '0'), 'Bench Channel ' || i, true, 'bench', $2::timestamptz, $2::timestamptz
           FROM generate_series(1, $1::int) AS i
         ON CONFLICT (code) DO NOTHING`, [BENCH_CHANNEL_COUNT, anchor],
    );
    const channels = await pool.query<{ id: number }>(
        "SELECT id FROM issuance_channels WHERE code LIKE 'BENCH-CH-%' ORDER BY code LIMIT $1", [FIXTURE_CHANNEL_COUNT],
    );
    return { accountId, channelIds: channels.rows.map((row) => row.id) };
}

async function anchorOf(pool: Pool, option: Date | undefined): Promise<Date> {
    const first = await pool.query<{ created_at: Date }>("SELECT created_at FROM logging_activities WHERE id = 1");
    const row = first.rows[0];
    if (row) return new Date(row.created_at.getTime() + ROW_STEP_SECONDS * 1_000);
    if (option) return option;
    const today = new Date();
    return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
}

/** Rows of the fixture in each table (ids below `FIXTURE_ID_LIMIT`). */
export async function countFixtureRows(pool: Pool): Promise<FixtureCounts> {
    const counts = { logging_activities: 0, stock_movements: 0, fg_stocks: 0, fg_issuances: 0 };
    for (const table of FIXTURE_TABLES) counts[table] = (await tableCount(pool, table)).count;
    return counts;
}

/**
 * Loads the parents, then appends rows until each table holds exactly `size` fixture rows. A second
 * call with a larger size is the growth step. It runs `VACUUM (ANALYZE)` after the step (N1).
 */
export async function loadFixtures(target: BenchTarget, options: FixtureOptions): Promise<LoadResult> {
    requireGuardedTarget(target);
    if (process.env.DATABASE_URL !== target.databaseUrl) {
        throw new Error("DATABASE_URL differs from the guarded target; the parent fixtures use the Prisma client of the environment");
    }
    const size = positiveInteger("size", options.size);
    if (size >= FIXTURE_ID_LIMIT) throw new Error("size must stay below the fixture id limit");
    const resolved = resolve(options);
    const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });
    try {
        const anchor = await anchorOf(pool, options.anchor);
        const { accountId, channelIds } = await loadParents(pool, resolved, anchor);
        for (const table of FIXTURE_TABLES) {
            const { count, max } = await tableCount(pool, table);
            if (count > size) throw new Error(`size ${size} is smaller than the loaded fixture of ${table} (${count} rows)`);
            if (count !== max) throw new Error(`${table} is not a contiguous fixture (${count} rows, max id ${max}); reset it first`);
            for (let from = count + 1; from <= size; from += BATCH_SIZE) {
                const to = Math.min(from + BATCH_SIZE - 1, size);
                await pool.query(BATCH_SQL[table], batchParameters(table, from, to, anchor, resolved, channelIds));
            }
            // Flow writes take ids from the sequence; move it above the fixture range (never backward).
            await pool.query(
                `SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST(nextval(pg_get_serial_sequence($1, 'id')), $2::bigint))`,
                [table, FIXTURE_ID_LIMIT],
            );
        }
        // A production table is vacuumed on a regular cycle: measure "after VACUUM", and keep autovacuum
        // off the measured window. VACUUM cannot run in a transaction; the table list is fixed (D04).
        for (const table of [...FIXTURE_TABLES, "finish_goods"]) await pool.query(`VACUUM (ANALYZE) ${table}`);
        const counts = await countFixtureRows(pool);
        for (const table of FIXTURE_TABLES) {
            if (counts[table] !== size) throw new Error(`${table} holds ${counts[table]} rows, expected exactly ${size}`);
        }
        return {
            counts, account_id: accountId, account_email: BENCH_ACCOUNT_EMAIL,
            parents: {
                finish_goods: resolved.finishGoods, warehouses: resolved.warehouses,
                outlets: resolved.locations - resolved.warehouses, accounts: resolved.accounts,
            },
            hot: { fg_id: fgId(0), fg_slug: fgId(0), location_id: locationId(0), location_slug: "bench-wh-000" },
            current_month: resolved.currentMonth, anchor: anchor.toISOString(),
            issuance: {
                channel_codes: Array.from({ length: BENCH_CHANNEL_COUNT }, (_, index) => benchChannelCode(index)),
                latest_month: previousMonth(monthText(previousMonth(resolved.currentMonth))),
                import_month: previousMonth(resolved.currentMonth),
            },
            fg_count: resolved.finishGoods, location_count: resolved.locations,
        };
    } finally {
        await pool.end();
    }
}

/** Empties the fixture tables and restarts their ids. The parents stay. */
export async function resetFixtures(target: BenchTarget): Promise<void> {
    requireGuardedTarget(target);
    const pool = new Pool({ connectionString: target.databaseUrl, max: 1 });
    try {
        await pool.query(`TRUNCATE TABLE ${FIXTURE_TABLES.join(", ")} RESTART IDENTITY CASCADE`);
    } finally {
        await pool.end();
    }
}

/** Removes the tables' rows and every parent fixture. Used by tests and by a manual cleanup. */
export async function removeFixtures(target: BenchTarget): Promise<void> {
    await resetFixtures(target);
    const { cleanupRbacFixtures } = await import("../../src/test/fixtures/rbac.js");
    const pool = new Pool({ connectionString: target.databaseUrl, max: 1 });
    try {
        await pool.query("DELETE FROM items WHERE id LIKE 'bench-item-%'");
        await pool.query("DELETE FROM item_categories WHERE slug = $1", [BENCH_ITEM_CATEGORY_SLUG]);
        await pool.query("DELETE FROM units WHERE slug = $1", [BENCH_UNIT_SLUG]);
        await pool.query("DELETE FROM finish_good_sizes WHERE size = $1", [BENCH_SIZE]);
        await pool.query("DELETE FROM finish_goods WHERE id LIKE 'bench-fg-%'");
        await pool.query("DELETE FROM warehouses WHERE id LIKE 'bench-loc-%'");
        await pool.query("DELETE FROM outlets WHERE id LIKE 'bench-loc-%'");
        await pool.query("DELETE FROM issuance_channels WHERE code LIKE 'BENCH-CH-%'");
    } finally {
        await pool.end();
    }
    await cleanupRbacFixtures(ROLE_PREFIX);
}
