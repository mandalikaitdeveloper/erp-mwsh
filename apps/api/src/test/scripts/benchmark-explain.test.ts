import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client, Pool } from "pg";
import pg from "pg";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import { loadFixtures, removeFixtures, resetFixtures, type LoadResult } from "../../../scripts/benchmark/fixtures.js";
import { buildCases } from "../../../scripts/benchmark/flows.js";
import { createSender } from "../../../scripts/benchmark/runner.js";
import {
    captureStatements, explainFlow, explainReads, explainWrite, summarizePlan, type CapturedStatement,
} from "../../../scripts/benchmark/explain.js";

// Size 1,000. The real runs explain at 1,000,000 and 5,000,000 rows.
const devFile = Bun.file(new URL("../../../.env", import.meta.url));
const target: BenchTarget = assertBenchTarget({
    nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
    redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
    developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
});

let fixtures: LoadResult;
let send: Awaited<ReturnType<typeof createSender>>;
let pool: Pool;
const countMovements = async (): Promise<number> => Number((await pool.query<{ n: string }>("SELECT count(*) AS n FROM stock_movements")).rows[0]?.n);

beforeAll(async () => {
    // Earlier files in the same serial run leave rows in the fixture tables (the preload reset runs once per run). Empty them first.
    await resetFixtures(target);
    fixtures = await loadFixtures(target, { size: 1_000, finishGoods: 200, locations: 12, warehouses: 2 });
    send = await createSender(fixtures);
    pool = new Pool({ connectionString: target.databaseUrl, max: 1 });
}, 60_000);
afterAll(async () => { await pool.end(); await removeFixtures(target); });

const caseById = (id: string) => {
    const found = buildCases({ fg_count: 200, hot: fixtures.hot, current_month: fixtures.current_month, latest_issuance: fixtures.issuance.latest_month }).find((c) => c.id === id);
    if (!found) throw new Error(`missing case ${id}`);
    return found;
};

describe("captureStatements", () => {
    test("records the SQL and values of one request and restores the driver afterwards", async () => {
        const original = pg.Client.prototype.query;

        const { statements, result } = await captureStatements(() => send(caseById("activity-log:page-1").request(0)));

        expect(result.status).toBe(200);
        expect(statements.some((s) => /FROM "public"\."logging_activities"/i.test(s.text) && /LIMIT/i.test(s.text))).toBe(true);
        expect(statements.some((s) => /count/i.test(s.text))).toBe(true);
        expect(statements.every((s) => !/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(s.text))).toBe(true);
        expect(pg.Client.prototype.query).toBe(original);
    });
});

describe("explainReads (AC5 shape)", () => {
    test("a read plan returns actual rows, buffers, processed rows, and scan nodes", async () => {
        const { statements } = await captureStatements(() => send(caseById("activity-log:page-1").request(0)));

        const plans = await explainReads(pool, statements);

        const list = plans.find((p) => p.scans.some((scan) => scan.relation === "logging_activities") && p.actual_rows === 20);
        expect(list).toBeDefined();
        expect(list?.actual_rows).toBe(20);
        expect(typeof list?.shared_hit).toBe("number");
        expect(typeof list?.shared_read).toBe("number");
        expect(list?.processed_rows).toBeGreaterThanOrEqual(20);
        expect(list?.scans.length).toBeGreaterThan(0);
        expect(list?.scans[0]).toMatchObject({ relation: "logging_activities" });
        expect(plans.every((p) => p.error === null)).toBe(true);
    });
});

describe("summarizePlan", () => {
    const plan = (node: Record<string, unknown>) => ({ "Planning Time": 0.1, "Execution Time": 1.5, Plan: node });

    test("processed rows add the rows removed by the filter and multiply by the loops", () => {
        const summary = summarizePlan("SELECT 1", [plan({
            "Node Type": "Limit", "Actual Rows": 20, "Actual Loops": 1, "Actual Total Time": 1,
            "Shared Hit Blocks": 5, "Shared Read Blocks": 2,
            Plans: [{
                "Node Type": "Seq Scan", "Relation Name": "logging_activities", "Actual Rows": 20, "Actual Loops": 2,
                "Rows Removed by Filter": 30, "Actual Total Time": 1,
            }],
        })]);

        expect(summary).toMatchObject({ actual_rows: 20, shared_hit: 5, shared_read: 2, processed_rows: 100, execution_ms: 1.5, planning_ms: 0.1 });
        expect(summary.seq_scans).toEqual([{ relation: "logging_activities", processed_rows: 100 }]);
    });

    test("a Bitmap Index Scan does not count twice and an index scan is not a seq scan", () => {
        const summary = summarizePlan("SELECT 1", [plan({
            "Node Type": "Bitmap Heap Scan", "Relation Name": "t", "Actual Rows": 10, "Actual Loops": 1, "Actual Total Time": 1,
            "Rows Removed by Index Recheck": 5,
            Plans: [{ "Node Type": "Bitmap Index Scan", "Index Name": "i", "Actual Rows": 15, "Actual Loops": 1, "Actual Total Time": 1 }],
        })]);

        expect(summary.processed_rows).toBe(15);
        expect(summary.seq_scans).toEqual([]);
    });

    test("refuses an empty plan", () => {
        expect(() => summarizePlan("SELECT 1", [])).toThrow("Missing EXPLAIN result");
    });
});

describe("explainWrite (AC12, AC12b)", () => {
    const insert = (): CapturedStatement => ({
        text: `INSERT INTO stock_movements (entity_type, entity_id, location_id, period_month, type, qty, qty_before, qty_after, reason, created_by)
               VALUES ('FG'::"MovementEntityType", $1, $2, CURRENT_DATE, 'IN'::"MovementType", 1, 0, 1, 'explain test', 'explain-test')`,
        values: ["explain-item", "explain-location"],
    });

    test("AC12: a write plan runs and stock_movements has the same row count afterwards", async () => {
        const before = await countMovements();

        const result = await explainWrite(pool, [insert()], []);

        expect(result.plans).toHaveLength(1);
        expect(result.plans[0]?.node_types).toContain("Insert");
        expect(result.movements_before).toBe(before);
        expect(result.movements_after).toBe(before);
        expect(await countMovements()).toBe(before);
    });

    test("AC12b: an EXPLAIN that throws rolls back, releases the client, and the pool still works", async () => {
        const before = await countMovements();
        const broken: CapturedStatement = { text: "SELECT * FROM benchmark_no_such_table", values: [] };

        await expect(explainWrite(pool, [insert(), broken], [])).rejects.toThrow("benchmark_no_such_table");

        expect(await countMovements()).toBe(before);
        expect(pool.idleCount).toBe(1);
        expect(pool.waitingCount).toBe(0);
        expect((await pool.query("SELECT 1 AS one")).rows[0]).toEqual({ one: 1 });
    });

    test("refuses a statement that is not a SELECT, INSERT, UPDATE, DELETE, or WITH", async () => {
        const before = await countMovements();

        await expect(explainWrite(pool, [{ text: "TRUNCATE stock_movements", values: [] }], [])).rejects.toThrow("not explainable");

        expect(await countMovements()).toBe(before);
    });

    test("the undo statements run first inside the same transaction and are rolled back", async () => {
        await pool.query(
            `INSERT INTO stock_movements (entity_type, entity_id, location_id, period_month, type, qty, qty_before, qty_after, reason, created_by, idempotency_scope, idempotency_key)
             VALUES ('FG', 'undo-item', 'undo-location', CURRENT_DATE, 'IN', 1, 0, 1, 'undo test', 'explain-test', 'EXPLAIN_TEST', '00000000-0000-4000-8000-000000000001')`,
        );
        const before = await countMovements();
        const repeat: CapturedStatement = {
            text: `INSERT INTO stock_movements (entity_type, entity_id, location_id, period_month, type, qty, qty_before, qty_after, reason, created_by, idempotency_scope, idempotency_key)
                   VALUES ('FG', 'undo-item', 'undo-location', CURRENT_DATE, 'IN', 1, 0, 1, 'undo test', 'explain-test', 'EXPLAIN_TEST', '00000000-0000-4000-8000-000000000001')`,
            values: [],
        };
        const undo: CapturedStatement = { text: "DELETE FROM stock_movements WHERE idempotency_scope = $1", values: ["EXPLAIN_TEST"] };

        await expect(explainWrite(pool, [repeat], [])).rejects.toThrow("duplicate key");
        const result = await explainWrite(pool, [repeat], [undo]);

        expect(result.plans).toHaveLength(1);
        expect(await countMovements()).toBe(before);
        await pool.query("DELETE FROM stock_movements WHERE idempotency_scope = 'EXPLAIN_TEST'");
    });
});

describe("explainFlow: statement count per flow", () => {
    test("every flow records its statement count and its plans", async () => {
        const counts: Record<string, number> = {};
        for (const id of ["activity-log:page-1", "fg-stock:list-last", "fg-stock:summary-last", "stock-write:hot-item", "idempotency-replay:replay"]) {
            const flowCase = caseById(id);
            const before = await countMovements();

            const planned = flowCase.request(0);
            const explained = await explainFlow({
                pool, kind: flowCase.kind, run: () => send(planned),
                undo: (body) => body ? [{ text: "DELETE FROM stock_movements WHERE idempotency_key = $1::uuid", values: [String(body.idempotency_key)] }] : [],
                body: planned.body,
            });

            counts[id] = explained.statement_count;
            expect(explained.statement_count).toBeGreaterThan(0);
            expect(explained.plans.length).toBeGreaterThan(0);
            if (id === "activity-log:page-1") expect(explained.statements.filter((text) => text.includes("logging_activities")).length).toBe(2);
            expect(explained.status).toBeGreaterThanOrEqual(200);
            expect(explained.status).toBeLessThan(300);
            if (flowCase.kind === "write") expect(explained.movements_after).toBe(explained.movements_before);
            expect(await countMovements()).toBeGreaterThanOrEqual(before);
        }
        // The list runs a page query and a count on logging_activities, plus the middleware lookups. The adjust runs many more statements.
        expect(counts["stock-write:hot-item"]).toBeGreaterThan(counts["activity-log:page-1"] ?? 0);
    }, 60_000);
});
