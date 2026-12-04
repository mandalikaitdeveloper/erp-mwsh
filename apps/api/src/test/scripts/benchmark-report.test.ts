import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import type { CaseResult, LevelResult, RunResult } from "../../../scripts/benchmark/runner.js";
import type { FlowExplain, PlanSummary } from "../../../scripts/benchmark/explain.js";
import {
    bottleneckCandidates, collectEnvironment, importStatus, levelStatus, renderReport, writeReport,
    type EnvironmentInfo, type ExplainRecord, type RunRecord,
} from "../../../scripts/benchmark/report.js";
import type { ImportCaseResult, ImportRunResult } from "../../../scripts/benchmark/imports.js";

// The report is a pure render of recorded results: these tests use synthetic runs, no benchmark data.
const FLOWS: { flow: CaseResult["flow"]; ids: string[] }[] = [
    { flow: "activity-log", ids: ["activity-log:page-1", "activity-log:page-500", "activity-log:search-description", "activity-log:search-email"] },
    { flow: "stock-write", ids: ["stock-write:hot-item", "stock-write:distinct-items"] },
    { flow: "fg-stock-read", ids: ["fg-stock:list-page-1", "fg-stock:list-last", "fg-stock:summary-page-1", "fg-stock:summary-last"] },
    { flow: "idempotency-replay", ids: ["idempotency-replay:replay"] },
];

const level = (concurrency: number, overrides: Partial<LevelResult> = {}): LevelResult => ({
    concurrency, warmup: 20, warmup_ok: 20, measured: 200, ok: 200, errors: 0, error_rate: 0,
    p50_ms: 4.2, p95_ms: 9.9, p99_ms: 15.1, min_ms: 1, max_ms: 30, mean_ms: 5,
    lock_waits: { samples: 40, samples_with_wait: 2, peak_waiting_sessions: 3 }, deadlocks: 0,
    peak_runner_rss_mb: 410.5, peak_server_rss_mb: null, ...overrides,
});

const plan = (overrides: Partial<PlanSummary> = {}): PlanSummary => ({
    statement: "SELECT * FROM logging_activities ORDER BY created_at DESC LIMIT $1 OFFSET $2", actual_rows: 20,
    planning_ms: 0.2, execution_ms: 1.1, shared_hit: 12, shared_read: 3, processed_rows: 20,
    scans: [{ node_type: "Index Scan", relation: "logging_activities", index: "logging_activities_created_at_idx", actual_rows: 20, loops: 1, rows_removed: 0, processed_rows: 20 }],
    seq_scans: [], node_types: ["Limit", "Index Scan"], error: null, ...overrides,
});

const flowExplain = (plans: PlanSummary[]): FlowExplain => ({
    status: 200, statement_count: plans.length + 3, statements: plans.map((p) => p.statement), plans, movements_before: null, movements_after: null,
});

function makeRun(size: number, options: { explain?: (id: string) => ExplainRecord; returned?: number | null } = {}): RunRecord {
    const cases: CaseResult[] = FLOWS.flatMap(({ flow, ids }) => ids.map((id): CaseResult => ({
        flow, case: id, title: `Title of ${id}`, kind: id.startsWith("stock-write") || id.startsWith("idempotency") ? "write" : "read",
        request: { method: "GET", path: `/api/app/${id}` }, returned_rows: options.returned === undefined ? 20 : options.returned,
        cold_ms: id.startsWith("activity-log") ? 12.5 : null, cold_note: id.startsWith("activity-log") ? null : "n/a: BENCH_PGDATA is not set",
        warmup_ok: 60, new_movements: null, levels: [level(1), level(10), level(25)],
    })));
    const run: RunResult = {
        size, started_at: "2026-11-25T01:00:00.000Z", finished_at: "2026-11-25T01:30:00.000Z",
        target: { host: "localhost", port: 5440, database: "flamboyan_bench_test" }, transport: "in-process", load_generator: "same Bun process as the API (app.request)",
        stored: { logging_activities: size, stock_movements: size, fg_stocks: size, fg_issuances: size },
        parents: { finish_goods: 2000, warehouses: 20, outlets: 150, accounts: 200 },
        hot: { fg_id: "bench-fg-0000", fg_slug: "bench-fg-0000", location_id: "bench-loc-000", location_slug: "bench-wh-000" },
        current_month: "2026-11", levels: [1, 10, 25], warmup: 20, measured: 200, cases, imports: [],
        checks: [{ id: "AC6-window", description: "Page 500 returns 200 and page 501 returns 422", ok: true, detail: "200, 422" }],
        integrity: { postings: 20, ok: 20, errors: 0, balance_before: 5, balance_after: 25, new_movements: 20 },
        server_memory_note: "n/a: BENCH_PGDATA is not set, so the PostgreSQL pid is unknown", peak_runner_rss_mb: 512,
    };
    const explains: Record<string, ExplainRecord> = {};
    for (const c of cases) explains[c.case] = options.explain ? options.explain(c.case) : flowExplain([plan()]);
    return { schema_version: 1, date: "2026-11-25", profile: "local-vps-profile", environment: ENVIRONMENT, load_ms: 61_000, log_level: "error", run, explains };
}

const ENVIRONMENT: EnvironmentInfo = {
    hardware: { cpu_model: "Apple M4", cpu_cores: 10, memory_gb: 16, platform: "darwin arm64", bun: "1.4.5" },
    postgres_version: "PostgreSQL 18.4 (Homebrew)",
    settings: {
        shared_buffers: "1GB", effective_cache_size: "4GB", work_mem: "8MB", maintenance_work_mem: "256MB",
        max_worker_processes: "2", max_parallel_workers: "2", max_parallel_workers_per_gather: "1", log_lock_waits: "on",
    },
    indexes: [
        { table: "logging_activities", name: "logging_activities_created_at_idx", definition: "CREATE INDEX logging_activities_created_at_idx ON logging_activities (created_at)" },
        { table: "stock_movements", name: "stock_movements_pkey", definition: "CREATE UNIQUE INDEX stock_movements_pkey ON stock_movements (id)" },
        { table: "fg_stocks", name: "fg_stocks_pkey", definition: "CREATE UNIQUE INDEX fg_stocks_pkey ON fg_stocks (id)" },
    ],
    production_reference: "2 vCPU, 8 GB RAM, 80 GB SSD",
};

/** The cells under the column titled `column`, over every table of the report. */
function column(markdown: string, title: string): string[] {
    const cells: string[] = [];
    let index = -1;
    for (const line of markdown.split("\n")) {
        if (!line.startsWith("|")) { index = -1; continue; }
        const parts = line.split("|").slice(1, -1).map((cell) => cell.trim());
        if (parts.includes(title)) { index = parts.indexOf(title); continue; }
        if (/^-+$/.test((parts[0] ?? "").replace(/:/g, "")) ) continue;
        if (index >= 0 && parts[index] !== undefined) cells.push(parts[index] ?? "");
    }
    return cells;
}

describe("renderReport", () => {
    const report = renderReport([makeRun(1_000_000), makeRun(5_000_000)]);

    test("BR9 (replaces phase 1 BR7): a status is pass, fail, or info; only the 1M, c=10 rows are pass or fail", () => {
        const statuses = column(report, "Status");

        expect(statuses.length).toBeGreaterThan(10);
        expect(new Set(statuses)).toEqual(new Set(["pass", "info"]));
        // 11 cases have one c=10 row each at 1M; the facts table repeats the c=10 status per case.
        expect(statuses.filter((status) => status === "pass")).toHaveLength(11 * 2);
        expect(report).not.toContain("| baseline |");
    });

    test("AC10 and AC13: four flows × two sizes, each case with concurrency 1, 10, 25 and 200 measured requests", () => {
        for (const name of ["Activity log list", "Parallel stock posting", "FG stock list and summary", "Idempotency replay lookup"]) {
            expect(report).toContain(`## Flow: ${name}`);
        }
        for (const heading of ["### Size 1,000,000 rows", "### Size 5,000,000 rows"]) {
            expect(report.split(heading).length - 1).toBe(4);
        }
        const concurrency = column(report, "Concurrency");
        const measured = column(report, "Measured");
        expect(concurrency.filter((c) => c === "1")).toHaveLength(11 * 2);
        expect(concurrency.filter((c) => c === "10")).toHaveLength(11 * 2);
        expect(concurrency.filter((c) => c === "25")).toHaveLength(11 * 2);
        expect(new Set(measured)).toEqual(new Set(["200"]));
    });

    test("AC4b: the exact row count of each table appears for each size", () => {
        expect(report).toContain("logging_activities: 1,000,000");
        expect(report).toContain("stock_movements: 5,000,000");
        expect(report).toContain("fg_stocks: 5,000,000");
    });

    test("AC8: every BR6 field has a value, or n/a with a reason", () => {
        for (const label of ["Hardware", "PostgreSQL", "Indexes", "Row counts", "Concurrency levels", "Peak memory (runner)", "Peak memory (PostgreSQL)", "Lock waits", "Query plans"]) {
            expect(report).toContain(label);
        }
        for (const heading of ["p95 ms", "p99 ms", "Error rate"]) expect(column(report, heading).length).toBeGreaterThan(0);
        expect(report).toContain("n/a — BENCH_PGDATA is not set");
        const empty = report.split("\n").filter((line) => line.startsWith("|") && /\|\s*\|/.test(line));
        expect(empty).toEqual([]);
    });

    test("the run facts table records the fixture maintenance", () => {
        expect(report).toContain("| Fixture maintenance | VACUUM (ANALYZE) after the load step |");
    });

    test("AC16: the header shows the profile, the PostgreSQL limits, and the optimistic label", () => {
        const head = report.split("## Flow:")[0] ?? "";

        expect(head).toContain("`local-vps-profile`");
        expect(head).toContain("shared_buffers");
        expect(head).toContain("1GB");
        expect(head).toContain("work_mem");
        expect(head).toContain("8MB");
        expect(head).toContain("max_parallel_workers");
        expect(head).toContain("optimistic");
        expect(head).toContain("2 vCPU, 8 GB RAM, 80 GB SSD");
    });

    test("the header warns when the server settings differ from the VPS profile file", () => {
        const record = makeRun(1_000);
        const drifted = renderReport([{ ...record, environment: { ...record.environment, settings: { ...record.environment.settings, shared_buffers: "128MB" } } }]);

        expect(drifted).toContain("Warning: the server settings differ from postgresql.vps-profile.conf");
        expect(drifted).toContain("shared_buffers = 128MB (profile 1GB)");
        expect(report).not.toContain("Warning: the server settings differ");
    });

    test("a staging VPS run carries no optimistic label", () => {
        const staging = renderReport([{ ...makeRun(1_000), profile: "staging-vps" }]);

        expect(staging).toContain("`staging-vps`");
        expect(staging.toLowerCase()).not.toContain("optimistic");
    });

    test("the report shows the load generator and logging notes", () => {
        expect(report).toContain("same Bun process as the API");
        expect(report).toContain("Request logging: error");
    });
});

describe("threshold status (BR9, BR10, ADR 0020 §5)", () => {
    const record = makeRun(1_000_000);
    const caseOf = (flow: CaseResult["flow"], id = `${flow}:x`): CaseResult => ({ ...record.run.cases[0] as CaseResult, flow, case: id });

    test("AC10: a list row at 1M, c=10 with p95 280 ms passes, 320 ms fails, and the same case at c=25 is info", () => {
        const list = caseOf("activity-log");

        expect(levelStatus(record, list, level(10, { p95_ms: 280 }))).toBe("pass");
        expect(levelStatus(record, list, level(10, { p95_ms: 320 }))).toBe("fail");
        expect(levelStatus(record, list, level(25, { p95_ms: 280 }))).toBe("info");
    });

    test("every class keeps its own limit: detail 300 ms, report 1,500 ms, write 150 ms", () => {
        expect(levelStatus(record, caseOf("fg-detail"), level(10, { p95_ms: 300 }))).toBe("pass");
        expect(levelStatus(record, caseOf("issuance-report"), level(10, { p95_ms: 1_500 }))).toBe("pass");
        expect(levelStatus(record, caseOf("issuance-report"), level(10, { p95_ms: 1_501 }))).toBe("fail");
        expect(levelStatus(record, caseOf("stock-write"), level(10, { p95_ms: 150 }))).toBe("pass");
        expect(levelStatus(record, caseOf("idempotency-replay"), level(10, { p95_ms: 151 }))).toBe("fail");
    });

    test("AC12: the outlet grid counts as a report, so p95 1,400 ms passes", () => {
        expect(levelStatus(record, caseOf("outlet-grid"), level(10, { p95_ms: 1_400 }))).toBe("pass");
    });

    test("an error above 0 fails a row that meets its latency limit", () => {
        expect(levelStatus(record, caseOf("activity-log"), level(10, { p95_ms: 10, errors: 1, error_rate: 0.005 }))).toBe("fail");
    });

    test("a 5M row, an http row, and a staging-vps row are info", () => {
        const list = caseOf("activity-log");

        expect(levelStatus(makeRun(5_000_000), list, level(10))).toBe("info");
        expect(levelStatus({ ...record, run: { ...record.run, transport: "http" } }, list, level(10))).toBe("info");
        expect(levelStatus({ ...record, profile: "staging-vps" }, list, level(10))).toBe("info");
    });

    test("a failed integrity check turns every status of the run into fail", () => {
        const failed: RunRecord = { ...record, run: { ...record.run, checks: [{ id: "AB3-no-negative", description: "x", ok: false, detail: "1 negative" }] } };

        expect(levelStatus(failed, caseOf("activity-log"), level(10))).toBe("fail");
        expect(levelStatus(failed, caseOf("activity-log"), level(25))).toBe("fail");
    });

    const importRun = (overrides: Partial<ImportRunResult> = {}): ImportRunResult => ({
        run: 1, path: "insert", preview_ms: 900, enqueue_ms: 40, worker_ms: 7_000, total_ms: 7_940, rows_written: 50_000,
        lock_waits: { samples: 100, samples_with_wait: 0, peak_waiting_sessions: 0 }, peak_runner_rss_mb: 600, ...overrides,
    });
    const importCase: ImportCaseResult = {
        flow: "issuance-import", case: "issuance-import:multi-50k", title: "FG issuance import", file_bytes: 320_000, entries: 50_000, runs: [importRun()],
    };

    test("AC11: an import of 61 s fails, 59 s passes, and a short write fails", () => {
        expect(importStatus(record, importCase, importRun({ total_ms: 61_000 }))).toBe("fail");
        expect(importStatus(record, importCase, importRun({ total_ms: 59_000 }))).toBe("pass");
        expect(importStatus(record, importCase, importRun({ rows_written: 49_999 }))).toBe("fail");
        expect(importStatus(makeRun(5_000_000), importCase, importRun())).toBe("info");
    });

    test("the report shows the thresholds, the transport, and one import row per run with its path", () => {
        const withImports: RunRecord = {
            ...record, run: { ...record.run, imports: [{ ...importCase, runs: [importRun(), importRun({ run: 2, path: "update", total_ms: 8_100 })] }] },
        };
        const markdown = renderReport([withImports]);

        expect(markdown).toContain("## Thresholds");
        expect(markdown).toContain("| Transport | in-process |");
        expect(markdown).toContain("### Size 1,000,000 rows, in-process");
        expect(markdown).toContain("## Flow: FG issuance import");
        expect(markdown).toMatch(/\| issuance-import:multi-50k \| 1 \| insert \|/);
        expect(markdown).toMatch(/\| issuance-import:multi-50k \| 2 \| update \|/);
    });

    test("an http run of one flow renders under its own heading, and the other flows skip it", () => {
        const http: RunRecord = {
            ...record, run: { ...record.run, transport: "http", cases: record.run.cases.filter((flowCase) => flowCase.flow === "fg-stock-read") },
        };
        const markdown = renderReport([record, http]);

        expect(markdown).toContain("### Size 1,000,000 rows, http");
        expect(markdown).toContain("### Candidates at 1,000,000 rows, in-process");
        expect(markdown).toContain("### Candidates at 1,000,000 rows, http");
        expect(markdown).toMatch(/\| 1,000,000, http \| AC6-window \|/);
        const activity = markdown.split("## Flow: Activity log list")[1]?.split("## Flow:")[0] ?? "";
        expect(activity).not.toContain(", http");
    });
});

describe("bottleneckCandidates (BR8, AC15)", () => {
    const seq = (relation: string, rows: number): PlanSummary => plan({
        statement: `SELECT * FROM ${relation}`, processed_rows: rows,
        scans: [{ node_type: "Seq Scan", relation, index: null, actual_rows: rows, loops: 1, rows_removed: 0, processed_rows: rows }],
        seq_scans: [{ relation, processed_rows: rows }], node_types: ["Seq Scan"],
    });
    const withPlan = (size: number, id: string, plans: PlanSummary[], returned = 20): RunRecord => {
        const record = makeRun(size, { explain: (caseId) => flowExplain(caseId === id ? plans : [plan()]), returned });
        return record;
    };

    test("a Seq Scan on a table of 1,000,000 rows is a candidate", () => {
        const found = bottleneckCandidates(withPlan(1_000_000, "activity-log:search-description", [seq("logging_activities", 1_000_000)]));

        expect(found.map((c) => c.case)).toEqual(["activity-log:search-description"]);
        expect(found[0]?.reasons.join(" ")).toContain("Seq Scan on logging_activities");
    });

    test("a Seq Scan on a table below 1,000,000 rows is not a candidate", () => {
        expect(bottleneckCandidates(withPlan(999_999, "activity-log:search-description", [seq("logging_activities", 999_999)], 20_000))).toEqual([]);
    });

    test("processed rows above 100 × returned rows is a candidate, equal is not", () => {
        const above = bottleneckCandidates(withPlan(1_000, "activity-log:page-1", [plan({ processed_rows: 2_001 })]));
        const equal = bottleneckCandidates(withPlan(1_000, "activity-log:page-1", [plan({ processed_rows: 2_000 })]));

        expect(above.map((c) => c.case)).toEqual(["activity-log:page-1"]);
        expect(above[0]?.reasons.join(" ")).toContain("2,001");
        expect(equal).toEqual([]);
    });

    const onTable = (relation: string, rows: number): PlanSummary => plan({
        statement: `SELECT * FROM ${relation} WHERE id = $1`, processed_rows: rows,
        scans: [{ node_type: "Index Scan", relation, index: `${relation}_pkey`, actual_rows: rows, loops: 1, rows_removed: 0, processed_rows: rows }],
        seq_scans: [], node_types: ["Index Scan"],
    });

    test("AC17: a write case at 359 processed for 1 returned is not a candidate; a read case at 1,001,562 for 20 is", () => {
        const write = bottleneckCandidates(withPlan(1_000_000, "stock-write:hot-item", [onTable("fg_stocks", 359)], 1));
        const read = bottleneckCandidates(withPlan(1_000_000, "fg-stock:list-last", [onTable("fg_stocks", 1_001_562)], 20));

        expect(write).toEqual([]);
        expect(read.map((c) => c.case)).toEqual(["fg-stock:list-last"]);
        expect(read[0]?.reasons.join(" ")).toContain("1,001,562");
    });

    test("AC18: a read case whose large ratio comes only from the auth statement is not a candidate", () => {
        const auth = [onTable("accounts", 5_000), onTable("refresh_tokens", 5_000)];
        const only = bottleneckCandidates(withPlan(1_000, "activity-log:page-1", auth, 20));
        const mixed = bottleneckCandidates(withPlan(1_000, "activity-log:page-1", [...auth, onTable("logging_activities", 2_001)], 20));

        expect(only).toEqual([]);
        expect(mixed.map((c) => c.case)).toEqual(["activity-log:page-1"]);
        expect(mixed[0]?.reasons.join(" ")).toContain("2,001 rows");
    });

    test("the Seq Scan trigger still applies to a write case", () => {
        const found = bottleneckCandidates(withPlan(1_000_000, "stock-write:hot-item", [seq("stock_movements", 1_000_000)], 1));

        expect(found.map((c) => c.case)).toEqual(["stock-write:hot-item"]);
    });

    test("the report text says the ratio covers read cases without auth statements", () => {
        const text = renderReport([makeRun(1_000)]);

        expect(text).toContain("read case");
        expect(text).toContain("accounts");
        expect(text).toContain("refresh_tokens");
    });

    test("a case whose EXPLAIN failed is listed as unexplained, not as a candidate", () => {
        const record = makeRun(1_000_000, { explain: () => ({ error: "boom" }) });

        expect(bottleneckCandidates(record)).toEqual([]);
        expect(renderReport([record])).toContain("EXPLAIN failed: boom");
    });

    test("the report lists candidates and says that no issue exists before the user approves", () => {
        const text = renderReport([withPlan(1_000_000, "activity-log:search-description", [seq("logging_activities", 1_000_000)])]);

        expect(text).toContain("## Bottleneck candidates");
        expect(text).toContain("activity-log:search-description");
        expect(text).toContain("no GitHub issue exists until the user approves");
    });

    test("the report says so when a size has no candidate", () => {
        expect(renderReport([makeRun(1_000)])).toContain("No candidate at this size");
    });
});

describe("writeReport", () => {
    // A unique directory per run: a fixed /tmp path can belong to another user on a shared runner (EACCES).
    let root = "";
    beforeAll(() => { root = mkdtempSync(join(tmpdir(), "large-data-benchmark-report-")); });
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    test("writes one raw JSON file per run and merges the sizes of the same date into one report", async () => {
        const first = await writeReport(root, makeRun(1_000_000));
        const second = await writeReport(root, makeRun(5_000_000));

        expect(first.reportPath).toBe(second.reportPath);
        const http = await writeReport(root, { ...makeRun(1_000_000), run: { ...makeRun(1_000_000).run, transport: "http" } });

        expect(http.reportPath).toBe(second.reportPath);
        expect(readdirSync(join(root, "raw")).sort()).toEqual(["2026-11-25-1000000-http.json", "2026-11-25-1000000.json", "2026-11-25-5000000.json"]);
        const markdown = readFileSync(second.reportPath, "utf8");
        expect(markdown).toContain("### Size 1,000,000 rows");
        expect(markdown).toContain("### Size 5,000,000 rows");
        expect(JSON.parse(readFileSync(second.rawPath, "utf8")).run.size).toBe(5_000_000);
    });
});

describe("collectEnvironment", () => {
    const devFile = Bun.file(new URL("../../../.env", import.meta.url));
    let target: BenchTarget;
    let pool: Pool;
    beforeAll(async () => {
        target = assertBenchTarget({
            nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
            redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
            developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
        });
        pool = new Pool({ connectionString: target.databaseUrl, max: 1 });
    });
    afterAll(async () => { await pool.end(); });

    test("reads the version, the settings, and the indexes of the four fixture tables from the server", async () => {
        const info = await collectEnvironment(pool);

        expect(info.postgres_version).toContain("PostgreSQL");
        for (const name of ["shared_buffers", "work_mem", "max_parallel_workers", "effective_cache_size"]) expect(info.settings[name]).toBeDefined();
        expect(info.hardware.cpu_cores).toBeGreaterThan(0);
        const tables = new Set(info.indexes.map((index) => index.table));
        expect(tables).toEqual(new Set(["logging_activities", "stock_movements", "fg_stocks", "fg_issuances"]));
    });
});

describe("AC14: no CI job and no test run starts the benchmark", () => {
    const repo = new URL("../../../../../", import.meta.url);

    test("the workflows and the test entry do not mention the benchmark", () => {
        const workflows = new URL(".github/workflows/", repo).pathname;
        for (const file of readdirSync(workflows)) {
            const text = readFileSync(join(workflows, file), "utf8");
            expect(text).not.toMatch(/bench:large|scripts\/benchmark/);
        }
        const entry = readFileSync(new URL("apps/api/scripts/test-parallel.ts", repo), "utf8");
        expect(entry).not.toMatch(/bench:large|scripts\/benchmark/);
    });

    test("only the bench:large script starts it; no test script mentions it and no test:k6 script exists", () => {
        const scripts = JSON.parse(readFileSync(new URL("apps/api/package.json", repo), "utf8")).scripts as Record<string, string>;

        expect(scripts["bench:large"]).toContain("scripts/benchmark/index.ts");
        expect(scripts["bench:large"]).toContain("NODE_ENV=test");
        for (const [name, command] of Object.entries(scripts)) {
            expect(name.startsWith("test:k6")).toBe(false);
            if (name !== "bench:large") expect(command).not.toMatch(/benchmark/);
        }
    });

    test("no benchmark file is a bun test file", () => {
        const files = readdirSync(new URL("apps/api/scripts/benchmark/", repo).pathname);

        expect(files.filter((file) => /\.test\.ts$/.test(file))).toEqual([]);
    });
});
