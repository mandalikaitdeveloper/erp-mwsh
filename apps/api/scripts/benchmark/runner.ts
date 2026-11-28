/**
 * Runner of the large-data benchmark (ADR 0014 §5, BR4, BR5, BR9–BR11).
 *
 * One Bun process imports the Hono `app` and sends requests with `app.request` and a minted access
 * token. The load generator and the API share the process; the report says so. A bounded worker
 * pool sends the requests (plan note N2, C05). A separate `pg` connection samples lock waits and
 * stops in `finally`.
 */
import { Client, Pool } from "pg";
import {
    BENCH_PERMISSIONS, countFixtureRows, FIXTURE_ID_LIMIT, type FixtureCounts, type LoadResult,
} from "./fixtures.js";
import {
    buildCases, caseContext, DEEPEST_ACTIVITY_PAGE, LIST_WINDOW_ROWS, TAKE, type FlowCase, type FlowId, type PlannedRequest,
} from "./flows.js";
import { requireOwnedOutletStorage } from "./outlet-storage.js";
import { IMPORT_CASES, runIssuanceImport, runOutletUpload, type ImportCaseResult, type ImportFlowId } from "./imports.js";
import { requireGuardedTarget, type BenchTarget } from "./guard.js";
import { summarizeLatencies } from "./stats.js";
import type { Transport } from "./transport.js";

export const DEFAULT_LEVELS = [1, 10, 25];
export const DEFAULT_WARMUP = 20;
export const DEFAULT_MEASURED = 200;
const SAMPLE_INTERVAL_MS = 50;

export type LockStats = {
    samples: number;
    samples_with_wait: number;
    peak_waiting_sessions: number;
    peak_runner_rss_mb: number;
    peak_server_rss_mb: number | null;
};

export type LevelResult = {
    concurrency: number;
    warmup: number;
    warmup_ok: number;
    measured: number;
    ok: number;
    errors: number;
    error_rate: number;
    p50_ms: number;
    p95_ms: number;
    p99_ms: number;
    min_ms: number;
    max_ms: number;
    mean_ms: number;
    lock_waits: { samples: number; samples_with_wait: number; peak_waiting_sessions: number };
    deadlocks: number;
    peak_runner_rss_mb: number;
    peak_server_rss_mb: number | null;
};

export type CheckResult = { id: string; description: string; ok: boolean; detail: string };

export type CaseResult = {
    flow: FlowId;
    case: string;
    title: string;
    kind: "read" | "write";
    request: PlannedRequest;
    returned_rows: number | null;
    cold_ms: number | null;
    cold_note: string | null;
    warmup_ok: number;
    /** Movement rows that the whole case created (writes and the replay setup). Null for reads. */
    new_movements: number | null;
    levels: LevelResult[];
};

export type IntegrityResult = {
    postings: number;
    ok: number;
    errors: number;
    balance_before: number;
    balance_after: number;
    new_movements: number;
};

export type RunResult = {
    size: number;
    started_at: string;
    finished_at: string;
    target: { host: string; port: number; database: string };
    transport: Transport;
    load_generator: string;
    stored: FixtureCounts;
    parents: LoadResult["parents"];
    hot: LoadResult["hot"];
    current_month: string;
    levels: number[];
    warmup: number;
    measured: number;
    cases: CaseResult[];
    /** The import flows (ADR 0020 §3); they run before the cases, so the outlet grid reads the uploaded file. */
    imports: ImportCaseResult[];
    checks: CheckResult[];
    integrity: IntegrityResult;
    server_memory_note: string;
    peak_runner_rss_mb: number;
};

export type RunOptions = {
    levels?: number[];
    warmup?: number;
    measured?: number;
    /** Parallel postings of the integrity run on the hot item (AC7). */
    integrityPostings?: number;
    /** Restarts PostgreSQL before a read case (`pg-cold`). Absent: the report says why cold is `n/a`. */
    coldStart?: () => Promise<void>;
    /** Resident memory of the local PostgreSQL processes in MB, or null. */
    serverMemory?: () => Promise<number | null>;
    /** Replaces the four flows. Used by tests that need a failing request. */
    cases?: FlowCase[];
    /** Flow or case ids to keep (`--cases`). Undefined keeps every case. */
    only?: string[];
    /** Base URL of the API child (`--transport http`). Undefined sends through `app.request` in this process. */
    baseUrl?: string;
    /** Runs per import flow (default 5) and rows of the outlet file (default 50,000). Tests use small values. */
    importRuns?: number;
    outletRows?: number;
};

const IMPORT_FLOWS = Object.keys(IMPORT_CASES) as ImportFlowId[];

/**
 * The import flows that `--cases` names by flow or case id; every import flow without a filter. The
 * outlet grid needs the uploaded file, so naming it also selects the outlet upload (review r1 A2 F1).
 */
export function selectImports(only: string[] | undefined): ImportFlowId[] {
    if (!only) return IMPORT_FLOWS;
    const gridNamed = only.some((id) => id === "outlet-grid" || id.startsWith("outlet-grid:"));
    return IMPORT_FLOWS.filter((flow) => only.includes(flow) || only.includes(IMPORT_CASES[flow].id) || (flow === "outlet-upload" && gridNamed));
}

export const isImportId = (id: string): boolean => IMPORT_FLOWS.some((flow) => id === flow || id === IMPORT_CASES[flow].id);

/** Keeps the cases whose flow or case id is named, in their order. An unknown id throws (ADR 0020 §7). */
export function selectCases(cases: FlowCase[], only: string[] | undefined): FlowCase[] {
    if (!only) return cases;
    const known = new Set(cases.flatMap((flowCase) => [flowCase.flow, flowCase.id]));
    const unknown = only.filter((id) => !known.has(id));
    if (unknown.length > 0) throw new Error(`Unknown --cases id: ${unknown.join(", ")}`);
    return cases.filter((flowCase) => only.includes(flowCase.flow) || only.includes(flowCase.id));
}

/**
 * Runs `total` tasks with at most `limit` in flight (C05). A task gets its index 0..total-1.
 * A task that throws stops the pool and the error reaches the caller.
 */
export async function runBoundedPool(total: number, limit: number, task: (index: number) => Promise<void>): Promise<void> {
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < total) {
            const index = next;
            next += 1;
            await task(index);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, total) }, worker));
}

const mb = (bytes: number): number => Math.round((bytes / 1_048_576) * 10) / 10;

/**
 * Samples `pg_stat_activity` on its own connection every `intervalMs` and counts sessions with
 * `wait_event_type = 'Lock'`. It also tracks the peak RSS of the runner (and of PostgreSQL when a
 * `serverMemory` function exists). `stop()` ends the connection; callers call it in `finally`.
 */
export class LockSampler {
    running = false;
    private client: Client | null = null;
    private loop: Promise<void> | null = null;
    private failure: unknown = null;
    private stats: LockStats = { samples: 0, samples_with_wait: 0, peak_waiting_sessions: 0, peak_runner_rss_mb: 0, peak_server_rss_mb: null };

    constructor(
        private readonly target: BenchTarget,
        private readonly intervalMs: number = SAMPLE_INTERVAL_MS,
        private readonly serverMemory?: () => Promise<number | null>,
    ) {
        requireGuardedTarget(target);
    }

    async start(): Promise<void> {
        this.client = new Client({ connectionString: this.target.databaseUrl });
        await this.client.connect();
        this.running = true;
        // L1: keep a loop error instead of leaving an unhandled rejection; stop() throws it.
        this.loop = this.sampleUntilStopped().catch((error: unknown) => {
            this.failure = error;
            this.running = false;
        });
    }

    private async sampleOnce(): Promise<void> {
        const client = this.client;
        if (!client) return;
        const result = await client.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
        );
        const waiting = result.rows[0]?.n ?? 0;
        this.stats.samples += 1;
        if (waiting > 0) this.stats.samples_with_wait += 1;
        this.stats.peak_waiting_sessions = Math.max(this.stats.peak_waiting_sessions, waiting);
        this.stats.peak_runner_rss_mb = Math.max(this.stats.peak_runner_rss_mb, mb(process.memoryUsage.rss()));
        const server = this.serverMemory ? await this.serverMemory() : null;
        if (server !== null) this.stats.peak_server_rss_mb = Math.max(this.stats.peak_server_rss_mb ?? 0, server);
    }

    private async sampleUntilStopped(): Promise<void> {
        while (this.running) {
            await this.sampleOnce();
            await Bun.sleep(this.intervalMs);
        }
    }

    async stop(): Promise<LockStats> {
        this.running = false;
        try {
            await this.loop;
        } finally {
            this.loop = null;
            const client = this.client;
            this.client = null;
            await client?.end().catch(() => undefined);
        }
        if (this.failure !== null) throw this.failure;
        return { ...this.stats };
    }
}

export type Sent = { status: number; ms: number; text: string };
type AppLike = { request: (path: string, init: RequestInit) => Response | Promise<Response> };

/**
 * Sends a planned request with the token of the benchmark account: through `app.request` in this
 * process, or with `fetch` to the API child when `baseUrl` is set (ADR 0020 §6).
 */
export async function createSender(fixtures: LoadResult, baseUrl?: string): Promise<(planned: PlannedRequest) => Promise<Sent>> {
    const { encryptAccess } = await import("../../src/lib/paseto.js");
    const token = await encryptAccess({
        sub: fixtures.account_id, role: "bench-reader", perms: [...BENCH_PERMISSIONS], is_system: false, email: fixtures.account_email,
    });
    const request: AppLike["request"] = baseUrl
        ? (path, init) => fetch(`${baseUrl}${path}`, init)
        : ((await import("../../src/app.js")) as { default: AppLike }).default.request;
    return async (planned) => {
        let form: FormData | null = null;
        if (planned.form) {
            form = new FormData();
            form.append(planned.form.field, new File([planned.form.text], planned.form.name, { type: planned.form.type }));
        }
        const started = performance.now();
        const response = await request(planned.path, {
            method: planned.method,
            headers: { Authorization: `Bearer ${token}`, ...(planned.body ? { "content-type": "application/json" } : {}) },
            ...(planned.body ? { body: JSON.stringify(planned.body) } : {}),
            ...(form ? { body: form } : {}),
        });
        const text = await response.text();
        return { status: response.status, ms: performance.now() - started, text };
    };
}

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

function parseData(sent: Sent): Record<string, unknown> | null {
    try {
        const body = JSON.parse(sent.text) as { data?: Record<string, unknown> };
        return body.data ?? null;
    } catch {
        return null;
    }
}

export async function runBenchmark(target: BenchTarget, fixtures: LoadResult, options: RunOptions = {}): Promise<RunResult> {
    requireGuardedTarget(target);
    if (process.env.DATABASE_URL !== target.databaseUrl) {
        throw new Error("DATABASE_URL differs from the guarded target; the app would use another database");
    }
    const levels = options.levels ?? DEFAULT_LEVELS;
    const warmup = options.warmup ?? DEFAULT_WARMUP;
    const measured = options.measured ?? DEFAULT_MEASURED;
    const send = await createSender(fixtures, options.baseUrl);
    const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });
    const checks: CheckResult[] = [];
    const startedAt = new Date();
    let peakRunnerRss = 0;
    const movementScope = `FG_STOCK_ADJUST:${fixtures.account_id}`;

    const balance = async (): Promise<number> => Number((await pool.query<{ qty: number }>(
        `SELECT qty FROM fg_stocks WHERE fg_id = $1 AND location_id = $2 AND stock_condition = 'GOOD' AND period_month = $3`,
        [fixtures.hot.fg_id, fixtures.hot.location_id, `${fixtures.current_month}-01`],
    )).rows[0]?.qty ?? 0);
    const movements = async (): Promise<number> => Number((await pool.query<{ n: string }>(
        "SELECT count(*) AS n FROM stock_movements WHERE id >= $1 AND idempotency_scope = $2", [FIXTURE_ID_LIMIT, movementScope],
    )).rows[0]?.n ?? 0);
    const deadlocks = async (): Promise<number> => Number((await pool.query<{ n: string }>(
        "SELECT deadlocks AS n FROM pg_stat_database WHERE datname = current_database()",
    )).rows[0]?.n ?? 0);
    const addCheck = (id: string, description: string, ok: boolean, detail: string): void => {
        checks.push({ id, description, ok, detail });
    };

    const runLevel = async (flowCase: FlowCase, concurrency: number): Promise<LevelResult> => {
        let warmupOk = 0;
        await runBoundedPool(warmup, concurrency, async (index) => {
            const sent = await send(flowCase.request(index));
            if (isSuccess(sent.status)) warmupOk += 1;
        });
        const sampler = new LockSampler(target, SAMPLE_INTERVAL_MS, options.serverMemory);
        const deadlocksBefore = await deadlocks();
        const latencies: number[] = [];
        let errors = 0;
        await sampler.start();
        let lock: LockStats;
        try {
            await runBoundedPool(measured, concurrency, async (index) => {
                const sent = await send(flowCase.request(warmup + index));
                latencies.push(sent.ms);
                if (!isSuccess(sent.status)) errors += 1;
            });
        } finally {
            lock = await sampler.stop();
        }
        const summary = summarizeLatencies(latencies);
        peakRunnerRss = Math.max(peakRunnerRss, lock.peak_runner_rss_mb);
        return {
            concurrency, warmup, warmup_ok: warmupOk, measured, ok: measured - errors, errors, error_rate: errors / measured,
            p50_ms: summary.p50, p95_ms: summary.p95, p99_ms: summary.p99, min_ms: summary.min, max_ms: summary.max, mean_ms: summary.mean,
            lock_waits: { samples: lock.samples, samples_with_wait: lock.samples_with_wait, peak_waiting_sessions: lock.peak_waiting_sessions },
            deadlocks: (await deadlocks()) - deadlocksBefore,
            peak_runner_rss_mb: lock.peak_runner_rss_mb, peak_server_rss_mb: lock.peak_server_rss_mb,
        };
    };

    const runCase = async (flowCase: FlowCase): Promise<CaseResult> => {
        const movementsBefore = flowCase.kind === "write" ? await movements() : null;
        let first: Record<string, unknown> | null = null;
        if (flowCase.setup) {
            const setup = await send(flowCase.setup);
            if (!isSuccess(setup.status)) throw new Error(`Setup of ${flowCase.id} returned ${setup.status}: ${setup.text.slice(0, 200)}`);
            first = parseData(setup);
        }
        let coldMs: number | null = null;
        let coldNote: string | null = null;
        let returned: number | null = null;
        let sample: Sent | null = null;
        if (flowCase.kind === "read") {
            if (options.coldStart) await options.coldStart();
            else coldNote = "n/a: BENCH_PGDATA is not set, so PostgreSQL is not restarted";
            sample = await send(flowCase.request(0));
            if (!isSuccess(sample.status)) throw new Error(`Sample of ${flowCase.id} returned ${sample.status}: ${sample.text.slice(0, 200)}`);
            if (options.coldStart) coldMs = sample.ms;
            // A list returns `items`; the outlet grid returns `rows`.
            const data = parseData(sample);
            const items = data?.items ?? data?.rows;
            returned = Array.isArray(items) ? items.length : null;
        } else {
            returned = 1;
        }
        const hotCase = flowCase.id === "stock-write:hot-item";
        const balanceBefore = hotCase ? await balance() : null;
        const results: LevelResult[] = [];
        for (const concurrency of levels) results.push(await runLevel(flowCase, concurrency));
        const warmupOk = results.reduce((sum, level) => sum + level.warmup_ok, 0);
        const okTotal = results.reduce((sum, level) => sum + level.ok, 0);
        const created = movementsBefore === null ? null : (await movements()) - movementsBefore;

        if (hotCase && balanceBefore !== null) {
            const after = await balance();
            const posted = warmupOk + okTotal;
            addCheck("AC7-hot-balance-case", "Hot item balance = start + posted quantities (qty 1 each)", after - balanceBefore === posted,
                `start ${balanceBefore}, posted ${posted}, end ${after}`);
        }
        if (flowCase.kind === "write" && flowCase.id !== "idempotency-replay:replay") {
            addCheck(`AC7b-keys-${flowCase.id}`, "One new movement per posting: every posting used its own key", created === warmupOk + okTotal,
                `postings ${warmupOk + okTotal}, new movements ${created}`);
        }
        if (flowCase.id === "idempotency-replay:replay") {
            const again = await send(flowCase.request(0));
            const replayed = parseData(again);
            addCheck("replay-first-result", "The replay returns the first result and only the setup posting created a movement",
                isSuccess(again.status) && replayed?.replayed === true && replayed.movement_id === first?.movement_id && replayed.qty === first?.qty && created === 1,
                `status ${again.status}, first movement ${String(first?.movement_id)}, replay movement ${String(replayed?.movement_id)}, new movements ${created}`);
        }
        if (sample && flowCase.id === "fg-stock:list-last") {
            const items = (parseData(sample)?.items ?? []) as { total?: number; locations?: unknown[] }[];
            const withStock = items.filter((item) => (item.locations?.length ?? 0) > 0 && (item.total ?? 0) > 0).length;
            addCheck("AC6b-list-values", "FG stock list, last page: rows with stock values", withStock > 0, `${withStock} of ${items.length} rows have stock`);
        }
        if (sample && flowCase.id === "fg-stock:summary-last") {
            const items = (parseData(sample)?.items ?? []) as { months?: { total_qty?: number }[] }[];
            const withStock = items.filter((item) => item.months?.some((month) => (month.total_qty ?? 0) > 0)).length;
            addCheck("AC6b-summary-values", "FG stock summary, last page: rows with stock values", withStock > 0, `${withStock} of ${items.length} rows have stock`);
        }
        return {
            flow: flowCase.flow, case: flowCase.id, title: flowCase.title, kind: flowCase.kind, request: flowCase.request(0),
            returned_rows: returned, cold_ms: coldMs, cold_note: coldNote, warmup_ok: warmupOk, new_movements: created, levels: results,
        };
    };

    try {
        const allCases = options.cases ?? buildCases(caseContext(fixtures));
        const caseIds = options.only?.filter((id) => !isImportId(id));
        const cases = selectCases(allCases, options.only === undefined ? undefined : caseIds);
        const imports = options.cases && !options.only ? [] : selectImports(options.only);
        // BR1: an outlet case or upload runs only on the storage that this run owns.
        if (cases.some((flowCase) => flowCase.flow.startsWith("outlet-")) || imports.includes("outlet-upload")) requireOwnedOutletStorage();
        const stored = await countFixtureRows(pool);

        const deepest = await send({ method: "GET", path: `/api/app/activity-logs?take=${TAKE}&page=${DEEPEST_ACTIVITY_PAGE}` });
        const beyond = await send({ method: "GET", path: `/api/app/activity-logs?take=${TAKE}&page=${DEEPEST_ACTIVITY_PAGE + 1}` });
        addCheck("AC6-window", `Page ${DEEPEST_ACTIVITY_PAGE} at take=${TAKE} returns 200 and page ${DEEPEST_ACTIVITY_PAGE + 1} returns 422`,
            deepest.status === 200 && beyond.status === 422, `page ${DEEPEST_ACTIVITY_PAGE}: ${deepest.status}, page ${DEEPEST_ACTIVITY_PAGE + 1}: ${beyond.status}`);

        const rekapLast = cases.find((c) => c.id === "issuance-report:rekap-last");
        if (rekapLast) {
            // AC5: the page after the list window is refused with the route's validation status (400).
            const beyondPage = LIST_WINDOW_ROWS / TAKE + 1;
            const beyondPath = rekapLast.request(0).path.replace(/page=\d+/, `page=${beyondPage}`);
            const beyondRekap = await send({ method: "GET", path: beyondPath });
            addCheck("AC5-rekap-window", `Rekap page ${beyondPage} at take=${TAKE} (beyond the list window) returns 400`,
                beyondRekap.status === 400, `page ${beyondPage}: ${beyondRekap.status}`);
        }

        // AC7: parallel postings on the hot item, each with its own key.
        // The integrity run always posts on the hot item, also when --cases leaves the write flow out.
        const hotRequest = allCases.find((c) => c.id === "stock-write:hot-item");
        const postings = options.integrityPostings ?? 20;
        const integrityBefore = { balance: await balance(), movements: await movements() };
        let integrityOk = 0;
        await runBoundedPool(postings, postings, async (index) => {
            const sent = await send((hotRequest ?? allCases[0] as FlowCase).request(index));
            if (isSuccess(sent.status)) integrityOk += 1;
        });
        const integrity: IntegrityResult = {
            postings, ok: integrityOk, errors: postings - integrityOk,
            balance_before: integrityBefore.balance, balance_after: await balance(),
            new_movements: (await movements()) - integrityBefore.movements,
        };
        addCheck("AC7-hot-balance", `${postings} parallel postings on one item: balance = start + posted`,
            integrity.balance_after - integrity.balance_before === integrity.ok && integrity.errors === 0,
            `start ${integrity.balance_before}, posted ${integrity.ok}, end ${integrity.balance_after}, errors ${integrity.errors}`);
        addCheck("AC7b-unique-keys", "Parallel postings with their own keys create one movement each", integrity.new_movements === integrity.ok,
            `postings ${integrity.ok}, new movements ${integrity.new_movements}`);

        const importResults: ImportCaseResult[] = [];
        const importContext = { target, fixtures, send, pool, sampler: () => new LockSampler(target, SAMPLE_INTERVAL_MS, options.serverMemory) };
        for (const flow of imports) {
            const outcome = flow === "issuance-import"
                ? await runIssuanceImport(importContext, { runs: options.importRuns })
                : await runOutletUpload(importContext, { runs: options.importRuns, rows: options.outletRows });
            importResults.push(outcome.result);
            checks.push(...outcome.checks);
        }

        const caseResults: CaseResult[] = [];
        for (const flowCase of cases) caseResults.push(await runCase(flowCase));

        const negative = Number((await pool.query<{ n: string }>(
            "SELECT count(*) AS n FROM fg_stocks WHERE updated_at >= $1 AND qty < 0", [startedAt],
        )).rows[0]?.n ?? 0);
        addCheck("AB3-no-negative", "No balance written by this run is negative", negative === 0, `${negative} negative balances`);

        const sizes = Object.values(stored);
        return {
            size: Math.max(...sizes), started_at: startedAt.toISOString(), finished_at: new Date().toISOString(),
            target: { host: target.host, port: target.port, database: target.database },
            transport: options.baseUrl ? "http" : "in-process",
            load_generator: options.baseUrl
                ? "separate Bun process; the API runs in a child process on 127.0.0.1 (fetch)"
                : "same Bun process as the API (app.request)",
            stored, parents: fixtures.parents, hot: fixtures.hot, current_month: fixtures.current_month,
            levels, warmup, measured, cases: caseResults, imports: importResults, checks, integrity,
            server_memory_note: options.serverMemory ? "PostgreSQL processes of the local instance (ps, sum of rss)" : "n/a: BENCH_PGDATA is not set, so the PostgreSQL pid is unknown",
            peak_runner_rss_mb: Math.max(peakRunnerRss, mb(process.memoryUsage.rss())),
        };
    } finally {
        await pool.end();
    }
}

/** One line of `ps -axo pid=,ppid=,rss=`: the process id, its parent id, and its resident set in KB. */
const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/;

/**
 * Sums the resident memory in MB of the postmaster and its children. Shared memory counts once per
 * process, so the sum can overstate the real use. It is a ceiling, and the report says so.
 */
export function sumPostgresRssMb(psOutput: string, postmasterPid: number): number {
    let kilobytes = 0;
    for (const line of psOutput.split("\n")) {
        const match = PS_LINE.exec(line);
        if (!match) continue;
        const [pid, parent, rss] = [Number(match[1]), Number(match[2]), Number(match[3])];
        if (pid === postmasterPid || parent === postmasterPid) kilobytes += rss;
    }
    return Math.round((kilobytes / 1024) * 10) / 10;
}

/** The memory reader for the local instance in `BENCH_PGDATA`: line 1 of `postmaster.pid` is the pid. */
export function postgresMemoryReader(pgdata: string): () => Promise<number | null> {
    return async () => {
        const pidText = (await Bun.file(`${pgdata}/postmaster.pid`).text()).split("\n")[0]?.trim();
        const pid = Number(pidText);
        if (!Number.isInteger(pid)) return null;
        const child = Bun.spawn(["ps", "-axo", "pid=,ppid=,rss="], { stdout: "pipe", stderr: "ignore" });
        const output = await new Response(child.stdout).text();
        await child.exited;
        return sumPostgresRssMb(output, pid);
    };
}

/** A stopped or restarted server ends the pooled connections of the app. These errors are expected then. */
export function isRestartConnectionError(error: unknown): boolean {
    if (typeof error !== "object" || error === null) return false;
    const code = "code" in error ? String(error.code) : "";
    const message = "message" in error ? String(error.message) : "";
    return ["57P01", "57P02", "57P03", "08003", "08006", "ECONNRESET", "ECONNREFUSED"].includes(code)
        || /terminating connection|connection terminated|server closed the connection/i.test(message);
}

const READY_ATTEMPTS = 60;

/**
 * `pg_ctl restart` for the `pg-cold` run (ADR 0014 §5). The data directory check (AB4) runs first and
 * stops the run before any restart. The pooled connections of the app end with the server; the pool
 * has no error listener, so the expected connection errors are ignored while the restart runs.
 */
export async function restartPostgres(pgdata: string, target: BenchTarget): Promise<void> {
    requireGuardedTarget(target);
    const { assertPgDataDirectory } = await import("./guard.js");
    assertPgDataDirectory(pgdata, target);
    const ignore = (error: Error): void => { if (!isRestartConnectionError(error)) throw error; };
    process.on("uncaughtException", ignore);
    try {
        const child = Bun.spawn(["pg_ctl", "-D", pgdata, "restart", "-w", "-m", "fast"], { stdout: "ignore", stderr: "pipe" });
        const [stderr, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
        if (code !== 0) throw new Error(`pg_ctl restart failed (${code}): ${stderr.slice(0, 300)}`);
        for (let attempt = 1; attempt <= READY_ATTEMPTS; attempt += 1) {
            const probe = new Client({ connectionString: target.databaseUrl });
            try {
                await probe.connect();
                await probe.query("SELECT 1");
                await probe.end();
                break;
            } catch (error) {
                await probe.end().catch(() => undefined);
                if (attempt === READY_ATTEMPTS) throw error;
                await Bun.sleep(500);
            }
        }
        // Let the pool drop the ended connections before the next request.
        await Bun.sleep(300);
    } finally {
        process.off("uncaughtException", ignore);
    }
}
