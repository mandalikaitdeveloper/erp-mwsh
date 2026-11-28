/**
 * Reporter of the large-data benchmark (ADR 0014 §7, ADR 0020 §5; BR3, BR6, BR8, BR13).
 *
 * The report is a pure render of recorded results. A row is `pass` or `fail` only at the agreed
 * point (local-vps-profile, 1,000,000 rows, concurrency 10, in-process; ADR 0020 §5, phase 2 BR9);
 * every other row is `info`. Bottleneck candidates follow the two triggers of BR8 (the ratio applies
 * to read cases without auth statements). A field without a value says `n/a` and the reason (AC8).
 */
import os from "node:os";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import type { ExplainRecord } from "./explain-types.js";
import type { PlanSummary } from "./explain.js";
import type { CaseResult, LevelResult, RunResult } from "./runner.js";
import type { ImportCaseResult, ImportFlowId, ImportRunResult } from "./imports.js";
import type { FlowId } from "./flows.js";

export type { ExplainRecord } from "./explain-types.js";

export type Profile = "local-vps-profile" | "staging-vps";

export type EnvironmentInfo = {
    hardware: { cpu_model: string; cpu_cores: number; memory_gb: number; platform: string; bun: string };
    postgres_version: string;
    settings: Record<string, string>;
    indexes: { table: string; name: string; definition: string }[];
    production_reference: string;
};

export type RunRecord = {
    schema_version: 1;
    date: string;
    profile: Profile;
    environment: EnvironmentInfo;
    load_ms: number | null;
    log_level: string;
    run: RunResult;
    explains: Record<string, ExplainRecord>;
};

export type Candidate = { case: string; title: string; reasons: string[] };
export type Status = "pass" | "fail" | "info";
type ThresholdClass = "list/detail" | "report" | "write";

/** ADR 0020 §5 (user, Q2 2026-11-28): p95 limits in ms per class, and the import limit per file. */
export const P95_LIMIT_MS: Record<ThresholdClass, number> = { "list/detail": 300, report: 1_500, write: 150 };
export const IMPORT_LIMIT_MS = 60_000;
export const THRESHOLD_SIZE = 1_000_000;
export const THRESHOLD_CONCURRENCY = 10;
const FLOW_CLASS: Record<FlowId, ThresholdClass> = {
    "activity-log": "list/detail", "fg-stock-read": "list/detail", "fg-detail": "list/detail",
    "issuance-report": "report", "outlet-grid": "report",
    "stock-write": "write", "idempotency-replay": "write",
};
const IMPORT_TITLES: Record<ImportFlowId, string> = { "issuance-import": "FG issuance import", "outlet-upload": "Outlet SALES upload" };
const IMPORT_ORDER: ImportFlowId[] = ["issuance-import", "outlet-upload"];

const transportOf = (record: RunRecord): string => record.run.transport ?? "in-process";
const importsOf = (record: RunRecord): ImportCaseResult[] => record.run.imports ?? [];
/** The one point that gets pass or fail (ADR 0020 §5). */
const atThresholdPoint = (record: RunRecord): boolean =>
    record.profile === "local-vps-profile" && record.run.size === THRESHOLD_SIZE && transportOf(record) === "in-process";
/** A failed integrity check voids the run: every status of the run is `fail`. */
const runFailed = (record: RunRecord): boolean => record.run.checks.some((check) => !check.ok);

export function levelStatus(record: RunRecord, flowCase: CaseResult, level: LevelResult): Status {
    if (runFailed(record)) return "fail";
    if (!atThresholdPoint(record) || level.concurrency !== THRESHOLD_CONCURRENCY) return "info";
    return level.error_rate === 0 && level.p95_ms <= P95_LIMIT_MS[FLOW_CLASS[flowCase.flow]] ? "pass" : "fail";
}

export function importStatus(record: RunRecord, entry: ImportCaseResult, run: ImportRunResult): Status {
    if (runFailed(record)) return "fail";
    if (!atThresholdPoint(record)) return "info";
    return run.total_ms <= IMPORT_LIMIT_MS && run.rows_written === entry.entries ? "pass" : "fail";
}

/** The status of a case for its facts row: the status of its threshold level, else `info`. */
function caseStatus(record: RunRecord, flowCase: CaseResult): Status {
    const level = flowCase.levels.find((entry) => entry.concurrency === THRESHOLD_CONCURRENCY);
    return level ? levelStatus(record, flowCase, level) : runFailed(record) ? "fail" : "info";
}

export const PRODUCTION_REFERENCE = "2 vCPU, 8 GB RAM, 80 GB SSD";
/** BR8: a Seq Scan on a table of this many rows or more is a candidate. */
export const SEQ_SCAN_ROW_LIMIT = 1_000_000;
/** BR8: processed rows above this multiple of the returned rows is a candidate. */
export const PROCESSED_FACTOR = 100;
const SETTING_NAMES = [
    "shared_buffers", "effective_cache_size", "work_mem", "maintenance_work_mem", "max_worker_processes",
    "max_parallel_workers", "max_parallel_workers_per_gather", "log_lock_waits", "random_page_cost",
];
/** The values of `postgresql.vps-profile.conf` (ADR 0014 §3). The report warns when the server differs. */
export const VPS_PROFILE_VALUES: Record<string, string> = {
    shared_buffers: "1GB", effective_cache_size: "4GB", work_mem: "8MB", maintenance_work_mem: "256MB",
    max_worker_processes: "2", max_parallel_workers: "2", max_parallel_workers_per_gather: "1", log_lock_waits: "on",
};
const BENCH_TABLES = ["logging_activities", "stock_movements", "fg_stocks", "fg_issuances"] as const;

const FLOW_TITLES: Record<FlowId, string> = {
    "activity-log": "Activity log list",
    "stock-write": "Parallel stock posting",
    "fg-stock-read": "FG stock list and summary",
    "idempotency-replay": "Idempotency replay lookup",
    "fg-detail": "FG detail (control)",
    "issuance-report": "FG issuance reports",
    "outlet-grid": "Outlet SALES grid",
};
const FLOW_ORDER: FlowId[] = ["activity-log", "stock-write", "fg-stock-read", "idempotency-replay", "fg-detail", "issuance-report", "outlet-grid"];
const FLOW_TABLES: Record<FlowId, string[]> = {
    "activity-log": ["logging_activities"],
    "stock-write": ["stock_movements", "fg_stocks"],
    "fg-stock-read": ["fg_stocks"],
    "idempotency-replay": ["stock_movements"],
    // The detail control and the outlet grid read no fixture table that grows with the size step.
    "fg-detail": [],
    "issuance-report": ["fg_issuances"],
    "outlet-grid": [],
};

const num = (value: number): string => value.toLocaleString("en-US");
const fixed = (value: number): string => value.toFixed(1);
const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
/** `n/a — reason`: strips a leading `n/a:` so the text reads once. */
const na = (reason: string): string => `n/a — ${reason.replace(/^n\/a:\s*/, "")}`;
const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\n/g, " ");
const table = (header: string[], rows: string[][]): string => [
    `| ${header.join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
].join("\n");

export async function collectEnvironment(pool: Pool): Promise<EnvironmentInfo> {
    const version = await pool.query<{ version: string }>("SELECT version() AS version");
    const settings: Record<string, string> = {};
    for (const name of SETTING_NAMES) {
        const result = await pool.query<{ value: string }>("SELECT current_setting($1) AS value", [name]);
        settings[name] = result.rows[0]?.value ?? "";
    }
    const indexes = await pool.query<{ tablename: string; indexname: string; indexdef: string }>(
        "SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = ANY($1) ORDER BY tablename, indexname",
        [[...BENCH_TABLES]],
    );
    return {
        hardware: {
            cpu_model: os.cpus()[0]?.model ?? "unknown", cpu_cores: os.cpus().length, memory_gb: Math.round(os.totalmem() / 2 ** 30),
            platform: `${os.platform()} ${os.arch()}`, bun: Bun.version,
        },
        postgres_version: version.rows[0]?.version ?? "unknown",
        settings,
        indexes: indexes.rows.map((row) => ({ table: row.tablename, name: row.indexname, definition: row.indexdef })),
        production_reference: PRODUCTION_REFERENCE,
    };
}

type CaseNumbers = { processed: number | null; hit: number | null; read: number | null; statements: number | null; error: string | null };

function numbersOf(record: RunRecord, caseId: string): CaseNumbers {
    const explain = record.explains[caseId];
    if (!explain) return { processed: null, hit: null, read: null, statements: null, error: "no EXPLAIN recorded" };
    if ("error" in explain) return { processed: null, hit: null, read: null, statements: null, error: `EXPLAIN failed: ${explain.error}` };
    const plans = explain.plans.filter((plan) => plan.error === null);
    return {
        processed: plans.reduce((sum, plan) => sum + plan.processed_rows, 0),
        hit: plans.reduce((sum, plan) => sum + plan.shared_hit, 0),
        read: plans.reduce((sum, plan) => sum + plan.shared_read, 0),
        statements: explain.statement_count, error: null,
    };
}

/** Tables that the per-request auth statements read. A plan that touches only these does not count for the BR8 ratio. */
const AUTH_TABLES = new Set(["accounts", "refresh_tokens"]);

const isAuthPlan = (plan: PlanSummary): boolean => plan.scans.length > 0 && plan.scans.every((scan) => scan.relation !== null && AUTH_TABLES.has(scan.relation));

/** BR8: processed rows of the plans that count for the ratio trigger (no auth-only plan, no failed plan). */
const ratioProcessedRows = (plans: PlanSummary[]): number =>
    plans.filter((plan) => plan.error === null && !isAuthPlan(plan)).reduce((sum, plan) => sum + plan.processed_rows, 0);

/** BR8: the cases of one run that meet a trigger. A case without a plan cannot be a candidate. */
export function bottleneckCandidates(record: RunRecord): Candidate[] {
    const found: Candidate[] = [];
    for (const flowCase of record.run.cases) {
        const explain = record.explains[flowCase.case];
        if (!explain || "error" in explain) continue;
        const reasons: string[] = [];
        for (const plan of explain.plans) {
            for (const scan of plan.seq_scans) {
                const stored = (record.run.stored as Record<string, number | undefined>)[scan.relation];
                if (stored !== undefined && stored >= SEQ_SCAN_ROW_LIMIT) {
                    reasons.push(`Seq Scan on ${scan.relation} (${num(stored)} rows, ${num(scan.processed_rows)} processed)`);
                }
            }
        }
        const processed = flowCase.kind === "read" ? ratioProcessedRows(explain.plans) : 0;
        if (flowCase.kind === "read" && flowCase.returned_rows !== null && processed > PROCESSED_FACTOR * flowCase.returned_rows) {
            reasons.push(`processed ${num(processed)} rows for ${num(flowCase.returned_rows)} returned (limit ${num(PROCESSED_FACTOR * flowCase.returned_rows)})`);
        }
        if (reasons.length > 0) found.push({ case: flowCase.case, title: flowCase.title, reasons: [...new Set(reasons)] });
    }
    return found;
}

function renderProfile(record: RunRecord): string {
    const { environment: env, profile } = record;
    const lines = [
        "## Run profile",
        "",
        table(["Field", "Value"], [
            ["Profile", `\`${profile}\``],
            ["Production VPS (reference)", env.production_reference],
            ...Object.entries(env.settings).map(([name, value]) => [name, value]),
        ]),
        "",
    ];
    const differs = Object.entries(VPS_PROFILE_VALUES).filter(([name, value]) => env.settings[name] !== value)
        .map(([name, value]) => `${name} = ${env.settings[name] ?? "unknown"} (profile ${value})`);
    if (differs.length > 0) {
        lines.push(`**Warning: the server settings differ from postgresql.vps-profile.conf:** ${differs.join("; ")}. The numbers do not describe the VPS profile.`, "");
    }
    if (profile === "local-vps-profile") {
        lines.push(`**Local run, optimistic.** This machine has more and faster CPU cores than the production VPS (${env.production_reference}), so real latency on the VPS is higher (BR13).`, "");
    }
    return lines.join("\n");
}

const maxOrNull = (values: (number | null)[]): number | null => {
    const present = values.filter((value): value is number => value !== null);
    return present.length === 0 ? null : Math.max(...present);
};

function renderRunFacts(record: RunRecord): string {
    const { run, environment: env } = record;
    const levels = run.cases.flatMap((flowCase) => flowCase.levels);
    const serverPeak = maxOrNull(levels.map((level) => level.peak_server_rss_mb));
    const lockSamples = levels.reduce((sum, level) => sum + level.lock_waits.samples, 0);
    const lockWaits = levels.reduce((sum, level) => sum + level.lock_waits.samples_with_wait, 0);
    const indexesByTable = BENCH_TABLES.map((name) => {
        const names = env.indexes.filter((index) => index.table === name).map((index) => `\`${index.name}\``);
        return `${name}: ${names.length > 0 ? names.join(", ") : na("no index recorded")}`;
    }).join("; ");
    return [
        `### Run facts, size ${num(run.size)} rows, ${transportOf(record)}`,
        "",
        table(["Field", "Value"], [
            ["Hardware", `${env.hardware.cpu_model}, ${env.hardware.cpu_cores} cores, ${env.hardware.memory_gb} GB, ${env.hardware.platform}, Bun ${env.hardware.bun}`],
            ["PostgreSQL", env.postgres_version],
            ["Target", `${run.target.host}:${run.target.port}/${run.target.database}`],
            ["Indexes", indexesByTable],
            ["Row counts", BENCH_TABLES.map((name) => `${name}: ${num(run.stored[name])}`).join("; ")],
            ["Parents", `${num(run.parents.finish_goods)} finish goods, ${num(run.parents.warehouses)} warehouses, ${num(run.parents.outlets)} outlets, ${num(run.parents.accounts)} accounts`],
            ["Concurrency levels", run.levels.join(", ")],
            ["Requests per level", `${run.warmup} warm-up, ${run.measured} measured`],
            ["Transport", transportOf(record)],
            ["Load generator", run.load_generator],
            ["Request logging", `Request logging: ${record.log_level}`],
            ["Fixture load time", record.load_ms === null ? na("fixtures were loaded by an earlier run") : `${fixed(record.load_ms / 1000)} s`],
            ["Fixture maintenance", record.load_ms === null ? na("fixtures were loaded by an earlier run") : "VACUUM (ANALYZE) after the load step"],
            ["Peak memory (runner)", `${fixed(run.peak_runner_rss_mb)} MB`],
            ["Peak memory (PostgreSQL)", serverPeak === null ? na(run.server_memory_note) : `${fixed(serverPeak)} MB`],
            ["Lock waits", lockSamples === 0 ? na("no sample recorded") : `${num(lockWaits)} of ${num(lockSamples)} samples saw a session waiting for a lock; deadlocks ${num(levels.reduce((sum, level) => sum + level.deadlocks, 0))}`],
            ["Started", run.started_at],
            ["Cold run", "pg-cold: PostgreSQL restarts before the first read request of a case; the OS file cache stays warm"],
        ]),
        "",
    ].join("\n");
}

function levelRow(record: RunRecord, flowCase: CaseResult, level: LevelResult): string[] {
    return [
        flowCase.case, String(level.concurrency), String(level.measured), String(level.errors), fixed(level.p50_ms), fixed(level.p95_ms), fixed(level.p99_ms),
        percent(level.error_rate), `${level.lock_waits.samples_with_wait}/${level.lock_waits.samples} samples, peak ${level.lock_waits.peak_waiting_sessions}`,
        String(level.deadlocks), fixed(level.peak_runner_rss_mb), level.peak_server_rss_mb === null ? "n/a — PostgreSQL pid unknown" : fixed(level.peak_server_rss_mb),
        levelStatus(record, flowCase, level),
    ];
}

function renderFlowSize(record: RunRecord, flow: FlowId): string {
    const { run } = record;
    const cases = run.cases.filter((flowCase) => flowCase.flow === flow);
    const stored = FLOW_TABLES[flow].map((name) => `${name}: ${num((run.stored as Record<string, number | undefined>)[name] ?? 0)}`).join("; ")
        || na("the flow reads no fixture table that grows with the size step");
    const facts = cases.map((flowCase) => {
        const numbers = numbersOf(record, flowCase.case);
        const cold = flowCase.cold_ms !== null ? fixed(flowCase.cold_ms) : na(flowCase.cold_note ?? "write flow, no cold run");
        return [
            flowCase.case, stored, flowCase.returned_rows === null ? na("the response has no item list") : num(flowCase.returned_rows),
            numbers.processed === null ? na(numbers.error ?? "no plan") : num(numbers.processed),
            numbers.hit === null ? na("no plan") : num(numbers.hit), numbers.read === null ? na("no plan") : num(numbers.read),
            numbers.statements === null ? na("no plan") : String(numbers.statements), cold, caseStatus(record, flowCase),
        ];
    });
    const plans = cases.map((flowCase) => {
        const explain = record.explains[flowCase.case];
        if (!explain) return `- \`${flowCase.case}\`: ${na("no EXPLAIN recorded")}`;
        if ("error" in explain) return `- \`${flowCase.case}\`: EXPLAIN failed: ${explain.error}`;
        const top = [...explain.plans].sort((a, b) => b.execution_ms - a.execution_ms).slice(0, 3).map((plan) =>
            plan.error ? `  - EXPLAIN failed: ${plan.error}` : `  - ${fixed(plan.execution_ms)} ms, ${num(plan.processed_rows)} processed, ${plan.node_types.join(" > ")}${plan.seq_scans.length > 0 ? `, Seq Scan on ${plan.seq_scans.map((scan) => scan.relation).join(", ")}` : ""}: \`${plan.statement.slice(0, 160)}\``);
        return [`- \`${flowCase.case}\`: ${explain.statement_count} statements`, ...top].join("\n");
    });
    return [
        `### Size ${num(run.size)} rows, ${transportOf(record)}`,
        "",
        table(["Case", "Concurrency", "Measured", "Errors", "p50 ms", "p95 ms", "p99 ms", "Error rate", "Lock waits", "Deadlocks", "Runner RSS MB", "PostgreSQL RSS MB", "Status"],
            cases.flatMap((flowCase) => flowCase.levels.map((level) => levelRow(record, flowCase, level)))),
        "",
        table(["Case", "Rows stored", "Rows returned", "Rows processed", "Buffers hit", "Buffers read", "Statements", "Cold ms", "Status"], facts),
        "",
        "#### Query plans",
        "",
        ...plans,
        "",
    ].join("\n");
}

function renderThresholds(): string {
    return [
        "## Thresholds",
        "",
        `A row is \`pass\` or \`fail\` only at profile \`local-vps-profile\`, ${num(THRESHOLD_SIZE)} rows, concurrency ${THRESHOLD_CONCURRENCY}, transport \`in-process\` (imports: one file at a time). Every other row is \`info\`. A failed integrity check turns every status of its run into \`fail\` (ADR 0020 §5).`,
        "",
        table(["Class", "Flows", "Pass when"], [
            ["list/detail", "activity log, FG stock list and summary, FG detail", `p95 ≤ ${num(P95_LIMIT_MS["list/detail"])} ms and 0% errors`],
            ["report", "FG issuance reports, outlet SALES grid", `p95 ≤ ${num(P95_LIMIT_MS.report)} ms and 0% errors`],
            ["write", "stock posting, idempotency replay", `p95 ≤ ${num(P95_LIMIT_MS.write)} ms and 0% errors`],
            ["import", "FG issuance import, outlet SALES upload", `total ≤ ${num(IMPORT_LIMIT_MS / 1000)} s per file and every entry written`],
        ]),
        "",
    ].join("\n");
}

function renderImportSize(record: RunRecord, flow: ImportFlowId): string {
    const entries = importsOf(record).filter((entry) => entry.flow === flow);
    const rows = entries.flatMap((entry) => entry.runs.map((run) => [
        entry.case, String(run.run), run.path, fixed(run.preview_ms), fixed(run.enqueue_ms),
        run.worker_ms === null ? na("no worker step") : fixed(run.worker_ms), fixed(run.total_ms), num(run.rows_written), num(entry.entries),
        run.lock_waits === null ? na("no sample recorded") : `${run.lock_waits.samples_with_wait}/${run.lock_waits.samples} samples, peak ${run.lock_waits.peak_waiting_sessions}`,
        fixed(run.peak_runner_rss_mb), importStatus(record, entry, run),
    ]));
    const summary = entries.map((entry) => {
        const totals = entry.runs.map((run) => run.total_ms).sort((a, b) => a - b);
        const median = totals[Math.ceil(totals.length / 2) - 1] ?? 0;
        return `- \`${entry.case}\`: file ${num(Math.round(entry.file_bytes / 1024))} KB, ${num(entry.entries)} entries; total p50 ${fixed(median)} ms, max ${fixed(totals.at(-1) ?? 0)} ms over ${entry.runs.length} runs`;
    });
    return [
        `### Size ${num(record.run.size)} rows, ${transportOf(record)}`,
        "",
        table(["Case", "Run", "Path", "Preview ms", "Execute ms", "Worker ms", "Total ms", "Rows written", "Entries", "Lock waits", "Runner RSS MB", "Status"], rows),
        "",
        ...summary,
        "",
    ].join("\n");
}

function renderCandidates(records: RunRecord[]): string {
    const lines = [
        "## Bottleneck candidates",
        "",
        `A case is a candidate when its plan has a Seq Scan on a table of ${num(SEQ_SCAN_ROW_LIMIT)} rows or more, or when a read case processes more than ${PROCESSED_FACTOR} times the rows it returns (BR8). The ratio skips write cases and the auth statements (plans that touch only accounts or refresh_tokens). The Seq Scan trigger covers every case. The list is input for a decision: no GitHub issue exists until the user approves a candidate.`,
        "",
    ];
    for (const record of records) {
        const found = bottleneckCandidates(record);
        lines.push(`### Candidates at ${num(record.run.size)} rows, ${transportOf(record)}`, "");
        if (found.length === 0) lines.push("No candidate at this size.", "");
        else lines.push(...found.map((candidate) => `- \`${candidate.case}\` (${candidate.title}): ${candidate.reasons.join("; ")}`), "");
    }
    return lines.join("\n");
}

function renderChecks(records: RunRecord[]): string {
    const rows = records.flatMap((record) => record.run.checks.map((check) => [`${num(record.run.size)}, ${transportOf(record)}`, check.id, check.description, check.ok ? "ok" : "not ok", check.detail]));
    return ["## Integrity and boundary checks", "", table(["Size", "Check", "What it proves", "Result", "Detail"], rows), ""].join("\n");
}

/** Renders every run of the same date into one report. Runs sort by size. */
export function renderReport(records: RunRecord[]): string {
    // Sort by size, then in-process before http, so each size reads in the same order.
    const sorted = [...records].sort((a, b) => a.run.size - b.run.size || transportOf(a).localeCompare(transportOf(b)) * -1);
    const first = sorted[0];
    if (!first) throw new Error("renderReport needs at least one run");
    const hasFlow = (record: RunRecord, flow: FlowId): boolean => record.run.cases.some((flowCase) => flowCase.flow === flow);
    const hasImport = (record: RunRecord, flow: ImportFlowId): boolean => importsOf(record).some((entry) => entry.flow === flow);
    const flows = FLOW_ORDER.filter((flow) => sorted.some((record) => hasFlow(record, flow)));
    const importFlows = IMPORT_ORDER.filter((flow) => sorted.some((record) => hasImport(record, flow)));
    return [
        `# Large-data benchmark (${first.date})`,
        "",
        "Statuses follow the agreed thresholds (see Thresholds). `info` rows are measured but not judged.",
        "",
        renderProfile(first),
        renderThresholds(),
        ...sorted.map(renderRunFacts),
        ...flows.flatMap((flow) => [
            `## Flow: ${FLOW_TITLES[flow]}`, "",
            ...sorted.filter((record) => hasFlow(record, flow)).map((record) => renderFlowSize(record, flow)),
        ]),
        ...importFlows.flatMap((flow) => [
            `## Flow: ${IMPORT_TITLES[flow]}`, "",
            ...sorted.filter((record) => hasImport(record, flow)).map((record) => renderImportSize(record, flow)),
        ]),
        renderChecks(sorted),
        renderCandidates(sorted),
    ].join("\n");
}

/** Writes the raw JSON of this run, then renders every raw file of the same date into one report. */
export async function writeReport(outDirectory: string, record: RunRecord): Promise<{ reportPath: string; rawPath: string }> {
    const rawDirectory = join(outDirectory, "raw");
    await mkdir(rawDirectory, { recursive: true });
    // One raw file per size and transport, so an http run never overwrites the in-process run of the same size.
    const suffix = transportOf(record) === "in-process" ? "" : `-${transportOf(record)}`;
    const rawPath = join(rawDirectory, `${record.date}-${record.run.size}${suffix}.json`);
    await writeFile(rawPath, `${JSON.stringify(record, null, 2)}\n`);
    const prefix = `${record.date}-`;
    const files = (await readdir(rawDirectory)).filter((file) => file.startsWith(prefix) && file.endsWith(".json"));
    const records: RunRecord[] = [];
    for (const file of files) records.push(JSON.parse(await readFile(join(rawDirectory, file), "utf8")) as RunRecord);
    const reportPath = join(outDirectory, `${record.date}-large-data.md`);
    await writeFile(reportPath, renderReport(records));
    return { reportPath, rawPath };
}
