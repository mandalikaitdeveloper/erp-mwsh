/**
 * Import flows of the large-data benchmark (ADR 0020 §3, BR5–BR8). An import is one timed sequence,
 * not a concurrent load: preview, execute, and (FG issuance) the worker processor in this process.
 * Each run writes a file built from the fixture codes and a run number, then checks the stored result.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import type { LoadResult } from "./fixtures.js";
import type { PlannedRequest } from "./flows.js";
import { requireGuardedTarget, type BenchTarget } from "./guard.js";
import { requireOwnedOutletStorage } from "./outlet-storage.js";
import type { CheckResult, Sent } from "./runner.js";

/** The upload limit of both imports (`import.service.ts:25`, `OUTLET_UPLOAD_MAX_FILE_BYTES`). */
export const IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const DEFAULT_IMPORT_RUNS = 5;
export const OUTLET_UPLOAD_ROWS = 50_000;
const DAYS_PER_MONTH = 28;
const ISSUANCE_PREFIX = "fg:issuance:import";
const ISSUANCE_IMPORT_PATH = "/api/app/inventory/issuance/fg/import";
const OUTLET_UPLOAD_PATH = "/api/app/outlet/sales/upload";

export type ImportFlowId = "issuance-import" | "outlet-upload";
export const IMPORT_CASES: Record<ImportFlowId, { id: string; title: string }> = {
    "issuance-import": { id: "issuance-import:multi-50k", title: "FG issuance import, multi-channel file" },
    "outlet-upload": { id: "outlet-upload:sales-50k", title: "Outlet SALES upload" },
};

export type ImportFile = { name: string; type: string; text: string; bytes: number; entries: number; expected: Map<string, number> };

type Sender = (planned: PlannedRequest) => Promise<Sent>;
type SamplerLike = { start: () => Promise<void>; stop: () => Promise<{ samples: number; samples_with_wait: number; peak_waiting_sessions: number; peak_runner_rss_mb: number }> };
export type ImportContext = { target: BenchTarget; fixtures: LoadResult; send: Sender; pool: Pool; sampler?: () => SamplerLike };

export type ImportRunResult = {
    run: number;
    /** `insert` when the target period held no row before the run, else `update`. */
    path: "insert" | "update";
    preview_ms: number;
    /** The execute request. */
    enqueue_ms: number;
    /** The worker processor (FG issuance only). */
    worker_ms: number | null;
    total_ms: number;
    rows_written: number;
    lock_waits: { samples: number; samples_with_wait: number; peak_waiting_sessions: number } | null;
    peak_runner_rss_mb: number;
};

export type ImportCaseResult = {
    flow: ImportFlowId;
    case: string;
    title: string;
    file_bytes: number;
    entries: number;
    runs: ImportRunResult[];
};

export type ImportOutcome = { result: ImportCaseResult; checks: CheckResult[] };

const pad = (width: number) => (value: number): string => String(value).padStart(width, "0");
const fixtureItemCodes = (fixtures: LoadResult): string[] =>
    Array.from({ length: fixtures.fg_count }, (_, index) => `BENCH-FG-${pad(4)(index)}`);

/** A quantity of 1..500 from the run and the key. Deterministic, never 0 (a 0 into an empty month is a no-op). */
function quantity(run: number, key: string): number {
    const digest = createHash("md5").update(`433:${run}:${key}`).digest();
    return 1 + (digest.readUInt32BE(0) % 500);
}

/** One multi-channel CSV: `SKU` and one column per channel; every cell holds a quantity (ADR 0020 §3). */
export function buildIssuanceImportFile(input: { itemCodes: string[]; channelCodes: string[]; run: number }): ImportFile {
    const expected = new Map<string, number>();
    const lines = [["SKU", ...input.channelCodes].join(",")];
    for (const code of input.itemCodes) {
        const cells = input.channelCodes.map((channel) => {
            const qty = quantity(input.run, `${code}|${channel}`);
            expected.set(`${code}|${channel}`, qty);
            return String(qty);
        });
        lines.push([code, ...cells].join(","));
    }
    const text = `${lines.join("\n")}\n`;
    return { name: "bench-issuance.csv", type: "text/csv", text, bytes: Buffer.byteLength(text), entries: expected.size, expected };
}

/** One SALES JSON file of unique `(outlet, product, date)` rows inside `period`: day fastest, then outlet, then product. */
export function buildOutletSalesFile(input: {
    outletCodes: string[]; productCodes: string[]; period: { year: number; month: number }; rows: number; run: number;
}): ImportFile {
    const capacity = DAYS_PER_MONTH * input.outletCodes.length * input.productCodes.length;
    if (input.rows > capacity) throw new Error(`An outlet file of ${input.rows} rows needs more outlets or products (capacity ${capacity})`);
    const stamp = `${input.period.year}-${pad(2)(input.period.month)}`;
    const expected = new Map<string, number>();
    const rows = Array.from({ length: input.rows }, (_, index) => {
        const day = 1 + (index % DAYS_PER_MONTH);
        const outlet = input.outletCodes[Math.floor(index / DAYS_PER_MONTH) % input.outletCodes.length] as string;
        const product = input.productCodes[Math.floor(index / (DAYS_PER_MONTH * input.outletCodes.length)) % input.productCodes.length] as string;
        const date = `${stamp}-${pad(2)(day)}`;
        const key = `${outlet}|${product}|${date}`;
        const qty = quantity(input.run, key);
        expected.set(key, qty);
        return { outlet_code: outlet, product_code: product, date, quantity: qty };
    });
    const text = JSON.stringify(rows);
    return { name: `bench-sales-${stamp}.json`, type: "application/json", text, bytes: Buffer.byteLength(text), entries: rows.length, expected };
}

type OutletRow = { outlet_code: string; product_code: string; date: string; quantity: number };

/**
 * Rows of the stored file that differ from the source (a changed quantity, an unknown key), plus
 * source rows the file lacks. A count and a hash alone cannot see a changed quantity (review r1 A1 F1).
 */
export function outletMismatches(stored: OutletRow[], expected: Map<string, number>): number {
    let mismatches = 0;
    const seen = new Set<string>();
    for (const row of stored) {
        const key = `${row.outlet_code}|${row.product_code}|${row.date}`;
        seen.add(key);
        if (expected.get(key) !== row.quantity) mismatches += 1;
    }
    for (const key of expected.keys()) if (!seen.has(key)) mismatches += 1;
    return mismatches;
}

export function sendImportPreview(send: Sender, path: string, file: ImportFile): Promise<Sent> {
    return send({ method: "POST", path, form: { field: "file", name: file.name, type: file.type, text: file.text } });
}

function dataOf(sent: Sent, step: string, expected: number): Record<string, unknown> {
    if (sent.status !== expected) throw new Error(`${step} returned ${sent.status}: ${sent.text.slice(0, 300)}`);
    const body = JSON.parse(sent.text) as { data?: Record<string, unknown> };
    if (!body.data) throw new Error(`${step} returned no data`);
    return body.data;
}

/** Runs `work` between the start and the stop of the lock sampler, when the context has one. */
async function sampled<T>(context: ImportContext, work: () => Promise<T>): Promise<{ value: T; lock: ImportRunResult["lock_waits"]; rss: number }> {
    const sampler = context.sampler?.();
    await sampler?.start();
    let value: T;
    let stats: Awaited<ReturnType<SamplerLike["stop"]>> | undefined;
    try {
        value = await work();
    } finally {
        stats = await sampler?.stop();
    }
    const rss = Math.max(stats?.peak_runner_rss_mb ?? 0, Math.round((process.memoryUsage.rss() / 1_048_576) * 10) / 10);
    return { value, lock: stats ? { samples: stats.samples, samples_with_wait: stats.samples_with_wait, peak_waiting_sessions: stats.peak_waiting_sessions } : null, rss };
}

/**
 * FG issuance import (BR5, BR6): preview, execute, then the worker processor in this process with the
 * queued job's data. The queued job, the preview cache, and the import lock are removed after each run.
 */
export async function runIssuanceImport(context: ImportContext, options: { runs?: number } = {}): Promise<ImportOutcome> {
    requireGuardedTarget(context.target);
    const { processFGIssuanceImportJob } = await import("../../src/modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.js");
    const { fgIssuanceImportQueue } = await import("../../src/modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js");
    const { ImportCacheService } = await import("../../src/lib/utils/import.cache.js");
    const { redisClient } = await import("../../src/config/redis.js");
    const { year, month } = context.fixtures.issuance.import_month;
    const itemCodes = fixtureItemCodes(context.fixtures);
    const channelCodes = context.fixtures.issuance.channel_codes;
    const count = async (sql: string): Promise<number> => Number((await context.pool.query<{ n: string }>(sql, [year, month])).rows[0]?.n ?? 0);
    const monthRows = () => count("SELECT count(*) AS n FROM fg_issuances WHERE year = $1 AND month = $2");
    const otherRows = () => count("SELECT count(*) AS n FROM fg_issuances WHERE NOT (year = $1 AND month = $2)");
    const othersBefore = await otherRows();
    const runs: ImportRunResult[] = [];
    const checks: CheckResult[] = [];
    let fileBytes = 0;
    let entries = 0;

    for (let run = 1; run <= (options.runs ?? DEFAULT_IMPORT_RUNS); run += 1) {
        const file = buildIssuanceImportFile({ itemCodes, channelCodes, run });
        if (file.bytes >= IMPORT_MAX_FILE_BYTES) throw new Error(`The import file has ${file.bytes} bytes, above the 10 MiB limit`);
        fileBytes = file.bytes;
        entries = file.entries;
        const path = (await monthRows()) === 0 ? "insert" : "update";
        const { value: timing, lock, rss } = await sampled(context, async () => {
            const started = performance.now();
            const preview = dataOf(await sendImportPreview(context.send, `${ISSUANCE_IMPORT_PATH}/preview`, file), "Import preview", 201);
            const importId = String(preview.import_id);
            const previewMs = performance.now() - started;
            const enqueue = await context.send({ method: "POST", path: `${ISSUANCE_IMPORT_PATH}/execute`, body: { import_id: importId, year, month } });
            dataOf(enqueue, "Import execute", 202);
            const enqueueMs = performance.now() - started - previewMs;
            const job = await fgIssuanceImportQueue.getJob(importId);
            if (!job) throw new Error(`The execute step queued no job ${importId}`);
            const workerStarted = performance.now();
            try {
                await processFGIssuanceImportJob({ data: job.data, updateProgress: async () => undefined });
            } finally {
                await job.remove();
                await ImportCacheService.remove(ISSUANCE_PREFIX, importId);
                await redisClient.del(`${ISSUANCE_PREFIX}:lock:${importId}`);
            }
            const workerMs = performance.now() - workerStarted;
            return { previewMs, enqueueMs, workerMs, totalMs: performance.now() - started };
        });

        const stored = (await context.pool.query<{ code: string; channel: string; qty: number }>(
            `SELECT f.code, c.code AS channel, i.qty FROM fg_issuances i JOIN finish_goods f ON f.id = i.fg_id
               JOIN issuance_channels c ON c.id = i.channel_id WHERE i.year = $1 AND i.month = $2`, [year, month],
        )).rows;
        const mismatches = stored.filter((row) => file.expected.get(`${row.code}|${row.channel}`) !== row.qty).length;
        const others = await otherRows();
        checks.push({
            id: `AC7-issuance-import-run-${run}`, description: `Import run ${run}: the import month holds exactly the file quantities; other months unchanged`,
            ok: stored.length === file.entries && mismatches === 0 && others === othersBefore,
            detail: `rows ${stored.length} of ${file.entries}, mismatches ${mismatches}, other months ${others} (before ${othersBefore})`,
        });
        runs.push({
            run, path, preview_ms: timing.previewMs, enqueue_ms: timing.enqueueMs, worker_ms: timing.workerMs, total_ms: timing.totalMs,
            rows_written: stored.length, lock_waits: lock, peak_runner_rss_mb: rss,
        });
    }
    const flow = IMPORT_CASES["issuance-import"];
    return { result: { flow: "issuance-import", case: flow.id, title: flow.title, file_bytes: fileBytes, entries, runs }, checks };
}

/**
 * Outlet SALES upload (BR7, BR8): preview and execute on the storage that this run owns. After each run
 * the stored file holds every source row, and its SHA-256 equals the execute and grid revisions.
 */
export async function runOutletUpload(context: ImportContext, options: { runs?: number; rows?: number } = {}): Promise<ImportOutcome> {
    requireGuardedTarget(context.target);
    requireOwnedOutletStorage();
    const { fixtures } = context;
    const outletCodes = Array.from({ length: fixtures.location_count - fixtures.parents.warehouses },
        (_, index) => `BENCH-OUT-${pad(3)(fixtures.parents.warehouses + index)}`);
    const [year, month] = fixtures.current_month.split("-").map(Number) as [number, number];
    const storedPath = join(process.env.OUTLET_JSON_STORAGE_DIR as string, "sales", `${fixtures.current_month}.json`);
    const runs: ImportRunResult[] = [];
    const checks: CheckResult[] = [];
    let fileBytes = 0;
    let entries = 0;

    for (let run = 1; run <= (options.runs ?? DEFAULT_IMPORT_RUNS); run += 1) {
        const file = buildOutletSalesFile({
            outletCodes, productCodes: fixtureItemCodes(fixtures), period: { year, month }, rows: options.rows ?? OUTLET_UPLOAD_ROWS, run,
        });
        if (file.bytes >= IMPORT_MAX_FILE_BYTES) throw new Error(`The outlet file has ${file.bytes} bytes, above the 10 MiB limit`);
        fileBytes = file.bytes;
        entries = file.entries;
        const path = await Bun.file(storedPath).exists() ? "update" : "insert";
        const { value: timing, lock, rss } = await sampled(context, async () => {
            const started = performance.now();
            const preview = dataOf(await sendImportPreview(context.send, `${OUTLET_UPLOAD_PATH}/preview`, file), "Outlet preview", 201);
            const previewMs = performance.now() - started;
            const executed = dataOf(await context.send({ method: "POST", path: `${OUTLET_UPLOAD_PATH}/execute`, body: { upload_id: String(preview.upload_id) } }), "Outlet execute", 200);
            const executeMs = performance.now() - started - previewMs;
            return { previewMs, executeMs, totalMs: performance.now() - started, revision: String(executed.revision) };
        });

        const bytes = await readFile(storedPath);
        const stored = JSON.parse(bytes.toString("utf8")) as OutletRow[];
        const storedRows = stored.length;
        const mismatches = outletMismatches(stored, file.expected);
        const sha = createHash("sha256").update(bytes).digest("hex");
        const grid = JSON.parse((await context.send({ method: "GET", path: `/api/app/outlet/sales/grid?year=${year}&month=${month}` })).text) as { data?: { revision?: string } };
        checks.push({
            id: `AC9-outlet-upload-run-${run}`, description: `Upload run ${run}: the stored file holds exactly the source rows; its SHA-256 equals the execute and grid revisions`,
            ok: storedRows === file.entries && mismatches === 0 && sha === timing.revision && grid.data?.revision === sha,
            detail: `stored ${storedRows} of ${file.entries}, mismatches ${mismatches}, file ${sha.slice(0, 12)}, execute ${timing.revision.slice(0, 12)}, grid ${String(grid.data?.revision).slice(0, 12)}`,
        });
        runs.push({
            run, path, preview_ms: timing.previewMs, enqueue_ms: timing.executeMs, worker_ms: null, total_ms: timing.totalMs,
            rows_written: storedRows, lock_waits: lock, peak_runner_rss_mb: rss,
        });
    }
    const flow = IMPORT_CASES["outlet-upload"];
    return { result: { flow: "outlet-upload", case: flow.id, title: flow.title, file_bytes: fileBytes, entries, runs }, checks };
}
