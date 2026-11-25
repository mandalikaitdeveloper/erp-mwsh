/**
 * Explainer of the large-data benchmark (ADR 0014 §6, BR3, BR10). It runs apart from the timed runs.
 *
 * 1. `captureStatements` records the SQL of one request at the `pg` driver (the Prisma client of the
 *    app has no query event; the production code stays unchanged).
 * 2. Reads run as `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` on the pool.
 * 3. Writes run on one dedicated client inside `BEGIN … ROLLBACK`. The `ROLLBACK` and the client
 *    release run in `finally`, also when `EXPLAIN` throws (AC12b). The row count of
 *    `stock_movements` must stay the same (AC12).
 *
 * The statement text comes from the Prisma output of this same process, never from input. Only the
 * fixed `EXPLAIN (…)` prefix is added, and a statement that is not SELECT, INSERT, UPDATE, DELETE,
 * or WITH is refused (D04). Plans never feed the latency numbers.
 */
import pg from "pg";
import type { Pool } from "pg";
import { z } from "zod";

export type CapturedStatement = { text: string; values: unknown[] };

const CONTROL_STATEMENT = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|SET|SHOW|RESET|DEALLOCATE|DISCARD)\b/i;
const EXPLAINABLE = /^\s*(WITH|SELECT|INSERT|UPDATE|DELETE)\b/i;
const READ_ONLY = /^\s*(WITH|SELECT)\b/i;
const EXPLAIN_PREFIX = "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ";

type QueryFunction = (this: unknown, ...args: unknown[]) => unknown;
const clientPrototype = pg.Client.prototype as unknown as { query: QueryFunction };
let capturing = false;

/**
 * Runs `run` and returns its result with every data statement that a `pg` client sent meanwhile.
 * Transaction control and `SET` statements stay out of the list. One capture at a time.
 */
export async function captureStatements<T>(run: () => Promise<T>): Promise<{ result: T; statements: CapturedStatement[] }> {
    if (capturing) throw new Error("A statement capture is already running");
    capturing = true;
    const original = clientPrototype.query;
    const seen: CapturedStatement[] = [];
    clientPrototype.query = function patched(this: unknown, ...args: unknown[]): unknown {
        const first = args[0];
        if (typeof first === "string") {
            seen.push({ text: first, values: Array.isArray(args[1]) ? args[1] : [] });
        } else if (typeof first === "object" && first !== null && "text" in first && typeof first.text === "string") {
            const values = "values" in first && Array.isArray(first.values) ? first.values : [];
            seen.push({ text: first.text, values });
        }
        return original.apply(this, args);
    };
    try {
        const result = await run();
        return { result, statements: seen.filter((statement) => !CONTROL_STATEMENT.test(statement.text)) };
    } finally {
        clientPrototype.query = original;
        capturing = false;
    }
}

const PlanNode = z.object({
    "Node Type": z.string(),
    Operation: z.string().optional(),
    "Index Name": z.string().optional(),
    "Relation Name": z.string().optional(),
    "Actual Rows": z.number().default(0),
    "Actual Loops": z.number().default(1),
    "Rows Removed by Filter": z.number().optional(),
    "Rows Removed by Index Recheck": z.number().optional(),
    "Shared Hit Blocks": z.number().optional(),
    "Shared Read Blocks": z.number().optional(),
    get Plans() { return z.array(PlanNode).optional(); },
});
type Plan = z.infer<typeof PlanNode>;
const ExplainJson = z.array(z.object({ Plan: PlanNode, "Planning Time": z.number().default(0), "Execution Time": z.number().default(0) }));

function nodes(plan: Plan): Plan[] { return [plan, ...(plan.Plans ?? []).flatMap(nodes)]; }

// A leaf scan reads table rows. Bitmap Index Scan stays out: its Bitmap Heap Scan parent counts the rows.
const ROW_SCAN_TYPES = new Set(["Seq Scan", "Index Scan", "Index Only Scan", "Bitmap Heap Scan", "Sample Scan", "Tid Scan", "Tid Range Scan"]);

export type PlanScan = {
    node_type: string;
    relation: string | null;
    index: string | null;
    actual_rows: number;
    loops: number;
    rows_removed: number;
    processed_rows: number;
};

export type PlanSummary = {
    statement: string;
    actual_rows: number;
    planning_ms: number;
    execution_ms: number;
    shared_hit: number;
    shared_read: number;
    /** Rows that the scan nodes read: (actual rows + rows removed by filter or recheck) × loops. */
    processed_rows: number;
    scans: PlanScan[];
    seq_scans: { relation: string; processed_rows: number }[];
    node_types: string[];
    error: string | null;
};

const SHORT = 300;

/** Reads the JSON that `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` returns. */
export function summarizePlan(statement: string, raw: unknown): PlanSummary {
    const [parsed] = ExplainJson.parse(raw);
    if (!parsed) throw new Error("Missing EXPLAIN result");
    const all = nodes(parsed.Plan);
    const scans: PlanScan[] = all.filter((node) => ROW_SCAN_TYPES.has(node["Node Type"])).map((node) => {
        const removed = (node["Rows Removed by Filter"] ?? 0) + (node["Rows Removed by Index Recheck"] ?? 0);
        return {
            node_type: node["Node Type"], relation: node["Relation Name"] ?? null, index: node["Index Name"] ?? null,
            actual_rows: node["Actual Rows"], loops: node["Actual Loops"], rows_removed: removed,
            processed_rows: (node["Actual Rows"] + removed) * node["Actual Loops"],
        };
    });
    return {
        statement: statement.replace(/\s+/g, " ").trim().slice(0, SHORT),
        actual_rows: parsed.Plan["Actual Rows"], planning_ms: parsed["Planning Time"], execution_ms: parsed["Execution Time"],
        shared_hit: parsed.Plan["Shared Hit Blocks"] ?? 0, shared_read: parsed.Plan["Shared Read Blocks"] ?? 0,
        processed_rows: scans.reduce((sum, scan) => sum + scan.processed_rows, 0),
        scans,
        seq_scans: scans.filter((scan) => scan.node_type === "Seq Scan" && scan.relation).map((scan) => ({ relation: scan.relation ?? "", processed_rows: scan.processed_rows })),
        node_types: [...new Set(all.map((node) => node.Operation ?? node["Node Type"]))],
        error: null,
    };
}

type Queryable = { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };

async function explainOne(client: Queryable, statement: CapturedStatement): Promise<PlanSummary> {
    const result = await client.query(`${EXPLAIN_PREFIX}${statement.text}`, statement.values);
    return summarizePlan(statement.text, result.rows[0]?.["QUERY PLAN"]);
}

function assertExplainable(statements: readonly CapturedStatement[]): void {
    for (const statement of statements) {
        if (!EXPLAINABLE.test(statement.text)) throw new Error(`Statement is not explainable: ${statement.text.slice(0, 60)}`);
    }
}

const failedPlan = (statement: CapturedStatement, message: string): PlanSummary => ({
    statement: statement.text.replace(/\s+/g, " ").trim().slice(0, SHORT), actual_rows: 0, planning_ms: 0, execution_ms: 0,
    shared_hit: 0, shared_read: 0, processed_rows: 0, scans: [], seq_scans: [], node_types: [], error: message,
});

/**
 * Explains read statements on the pool. A statement that fails stays in the list with its error, so
 * one odd statement does not hide the others. A statement that could write is refused, not run.
 */
export async function explainReads(pool: Pool, statements: readonly CapturedStatement[]): Promise<PlanSummary[]> {
    const plans: PlanSummary[] = [];
    for (const statement of statements) {
        if (!READ_ONLY.test(statement.text)) {
            plans.push(failedPlan(statement, "not explained: a write statement in a read flow"));
            continue;
        }
        try {
            plans.push(await explainOne(pool, statement));
        } catch (error) {
            plans.push(failedPlan(statement, error instanceof Error ? error.message : String(error)));
        }
    }
    return plans;
}

export type WriteExplain = { plans: PlanSummary[]; movements_before: number; movements_after: number };

async function countMovements(pool: Pool): Promise<number> {
    const result = await pool.query<{ n: string }>("SELECT count(*) AS n FROM stock_movements");
    return Number(result.rows[0]?.n ?? 0);
}

/**
 * Explains statements that write, in order, on one dedicated client inside `BEGIN … ROLLBACK`.
 * `undo` statements run first in the same transaction (for example, the delete of the row that the
 * captured request committed, so a repeated key does not collide). A throw rolls back, releases the
 * client, and reaches the caller (AC12b). A changed row count of `stock_movements` is an error (AC12).
 */
export async function explainWrite(pool: Pool, statements: readonly CapturedStatement[], undo: readonly CapturedStatement[]): Promise<WriteExplain> {
    assertExplainable(statements);
    const before = await countMovements(pool);
    const plans: PlanSummary[] = [];
    const client = await pool.connect();
    let broken = false;
    try {
        await client.query("BEGIN");
        await client.query("SET LOCAL statement_timeout = '120s'");
        for (const statement of undo) await client.query(statement.text, statement.values);
        for (const statement of statements) plans.push(await explainOne(client, statement));
    } finally {
        try {
            await client.query("ROLLBACK");
        } catch {
            broken = true;
        }
        // release(true) destroys a connection whose rollback failed.
        client.release(broken);
    }
    const after = await countMovements(pool);
    if (after !== before) throw new Error(`stock_movements changed during EXPLAIN: ${before} -> ${after}`);
    return { plans, movements_before: before, movements_after: after };
}

export type FlowExplain = {
    status: number;
    /** Data statements of the whole request, middleware lookups included (T09 helper). */
    statement_count: number;
    statements: string[];
    plans: PlanSummary[];
    movements_before: number | null;
    movements_after: number | null;
};

export type ExplainFlowInput = {
    pool: Pool;
    kind: "read" | "write";
    /** Sends the request once; the SQL of this run is captured. */
    run: () => Promise<{ status: number }>;
    /** Statements that remove what the captured request committed, run first in the write transaction. */
    undo?: (body: Record<string, unknown> | undefined) => CapturedStatement[];
    body?: Record<string, unknown>;
};

export async function explainFlow(input: ExplainFlowInput): Promise<FlowExplain> {
    const { result, statements } = await captureStatements(input.run);
    if (result.status < 200 || result.status >= 300) throw new Error(`The explained request returned ${result.status}`);
    const base = { status: result.status, statement_count: statements.length, statements: statements.map((s) => s.text.replace(/\s+/g, " ").trim().slice(0, SHORT)) };
    if (input.kind === "read") {
        return { ...base, plans: await explainReads(input.pool, statements), movements_before: null, movements_after: null };
    }
    const written = await explainWrite(input.pool, statements, input.undo?.(input.body) ?? []);
    return { ...base, plans: written.plans, movements_before: written.movements_before, movements_after: written.movements_after };
}
