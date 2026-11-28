#!/usr/bin/env bun
/**
 * `bun run --cwd apps/api bench:large -- --size 1000000` — manual large-data benchmark (ADR 0014).
 * No CI job and no `bun test` run starts it (BR12). The guard runs first; nothing that opens a
 * connection is imported before it passes.
 *
 * Options:
 *   --size <n>        rows in each table (required). A larger size grows the loaded fixture.
 *   --reset           empty the three tables before the load (a fresh fixture).
 *   --out <dir>       report directory (default: docs/benchmarks).
 *   --profile <name>  local-vps-profile (default) or staging-vps. Env: BENCH_PROFILE.
 *   --levels 1,10,25  concurrency levels. --warmup <n>  --measured <n>
 *   --no-explain      skip the EXPLAIN step.
 *   --date <YYYY-MM-DD>  date of the report file (default: today).
 *   --transport in-process|http  how requests reach the API (default: in-process; ADR 0020 §6).
 *   --cases <ids>     comma-separated flow or case ids to measure (default: every case; ADR 0020 §7).
 * Env: DATABASE_URL (a local _test database whose name contains bench, or BENCH_DATABASE=<name>), BENCH_PGDATA (data directory of the benchmark instance, for pg-cold).
 */
import { assertBenchDatabaseName, assertPgDataDirectory, guardFromEnvironment } from "./guard.js";
import { TRANSPORTS, type Transport } from "./transport.js";

type Options = {
    size: number; reset: boolean; out: string; profile: "local-vps-profile" | "staging-vps";
    levels: number[] | undefined; warmup: number | undefined; measured: number | undefined; explain: boolean; date: string;
    transport: Transport; cases: string[] | undefined;
};

function parseArguments(argv: string[]): Options {
    const value = (name: string): string | undefined => {
        const index = argv.indexOf(name);
        return index >= 0 ? argv[index + 1] : undefined;
    };
    const integer = (name: string): number | undefined => {
        const raw = value(name);
        if (raw === undefined) return undefined;
        const parsed = Number(raw);
        if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`${name} needs a positive integer`);
        return parsed;
    };
    const size = integer("--size");
    if (size === undefined) throw new Error("Usage: bun run --cwd apps/api bench:large -- --size <rows> [--reset] [--out <dir>]");
    const profile = value("--profile") ?? process.env.BENCH_PROFILE ?? "local-vps-profile";
    if (profile !== "local-vps-profile" && profile !== "staging-vps") throw new Error("--profile must be local-vps-profile or staging-vps");
    const levels = value("--levels")?.split(",").map(Number);
    if (levels?.some((level) => !Number.isInteger(level) || level < 1)) throw new Error("--levels needs positive integers, for example 1,10,25");
    const transport = value("--transport") ?? "in-process";
    if (!TRANSPORTS.includes(transport as Transport)) throw new Error("--transport must be in-process or http");
    const cases = value("--cases")?.split(",").map((id) => id.trim()).filter(Boolean);
    return {
        size, reset: argv.includes("--reset"), profile, levels, warmup: integer("--warmup"), measured: integer("--measured"),
        out: value("--out") ?? new URL("../../../../docs/benchmarks", import.meta.url).pathname,
        explain: !argv.includes("--no-explain"), date: value("--date") ?? new Date().toISOString().slice(0, 10),
        transport: transport as Transport, cases,
    };
}

try {
    const options = parseArguments(process.argv.slice(2));
    const target = await guardFromEnvironment();
    assertBenchDatabaseName(target, process.env.BENCH_DATABASE);
    const pgdata = process.env.BENCH_PGDATA;
    // AB4: check the data directory before any restart and before any write.
    if (pgdata) assertPgDataDirectory(pgdata, target);
    // A request log line per call would distort the latency numbers. Set before the app loads.
    process.env.LOG_LEVEL = "error";

    const { Pool } = await import("pg");
    const { loadFixtures, resetFixtures } = await import("./fixtures.js");
    const { createSender, isImportId, postgresMemoryReader, restartPostgres, runBenchmark, selectCases } = await import("./runner.js");
    const { buildCases, caseContext } = await import("./flows.js");
    const { explainFlow } = await import("./explain.js");
    const { collectEnvironment, writeReport } = await import("./report.js");
    const { startApiChild } = await import("./transport.js");
    const { createOwnedOutletStorage } = await import("./outlet-storage.js");

    if (options.reset) await resetFixtures(target);
    console.log(`Loading fixtures: ${options.size.toLocaleString("en-US")} rows in each table on ${target.host}:${target.port}/${target.database}`);
    const loadStarted = performance.now();
    const fixtures = await loadFixtures(target, { size: options.size });
    const loadMs = performance.now() - loadStarted;
    console.log(`Loaded in ${(loadMs / 1000).toFixed(1)} s: ${JSON.stringify(fixtures.counts)}`);

    // The owned outlet storage covers the whole run, the EXPLAIN pass included, and exists before the
    // API child starts, so the child inherits it. The environment's own directory is never read (ADR 0020 §4).
    const storage = await createOwnedOutletStorage();
    try {
        let run: Awaited<ReturnType<typeof runBenchmark>>;
        const child = options.transport === "http" ? await startApiChild(target) : null;
        try {
            run = await runBenchmark(target, fixtures, {
                levels: options.levels, warmup: options.warmup, measured: options.measured, only: options.cases, baseUrl: child?.baseUrl,
                coldStart: pgdata ? () => restartPostgres(pgdata, target) : undefined,
                serverMemory: pgdata ? postgresMemoryReader(pgdata) : undefined,
            });
        } finally {
            await child?.stop();
        }
        if (pgdata) run.server_memory_note = "PostgreSQL processes of the local instance (ps, sum of rss; shared memory counts once per process, so the sum is a ceiling)";
        console.log(`Measured ${run.cases.length} cases at concurrency ${run.levels.join(", ")}`);

        const pool = new Pool({ connectionString: target.databaseUrl, max: 2 });
        const explains: Record<string, Awaited<ReturnType<typeof explainFlow>> | { error: string }> = {};
        try {
            // EXPLAIN captures the SQL in this process; the transport does not change the SQL.
            const send = await createSender(fixtures);
            if (options.explain) {
                // The import flows have no EXPLAIN step; their timings come from the run.
                const caseIds = options.cases?.filter((id) => !isImportId(id));
                const cases = selectCases(buildCases(caseContext(fixtures)), caseIds);
                for (const flowCase of cases) {
                    try {
                        // The replay request needs its first posting before the captured request.
                        if (flowCase.setup) await send(flowCase.setup);
                        const planned = flowCase.request(0);
                        explains[flowCase.id] = await explainFlow({
                            pool, kind: flowCase.id.startsWith("stock-write") ? "write" : "read", run: () => send(planned), body: planned.body,
                            // The captured posting committed one movement. Delete it inside the rolled-back transaction, so its key does not collide.
                            undo: (body) => body ? [{
                                text: "DELETE FROM stock_movements WHERE idempotency_scope = $1 AND idempotency_key = $2::uuid",
                                values: [`FG_STOCK_ADJUST:${fixtures.account_id}`, String(body.idempotency_key)],
                            }] : [],
                        });
                    } catch (error) {
                        explains[flowCase.id] = { error: error instanceof Error ? error.message : String(error) };
                    }
                }
            }
            const environment = await collectEnvironment(pool);
            const { reportPath, rawPath } = await writeReport(options.out, {
                schema_version: 1, date: options.date, profile: options.profile, environment, load_ms: loadMs, log_level: process.env.LOG_LEVEL, run, explains,
            });
            console.log(`Report: ${reportPath}\nRaw: ${rawPath}`);
        } finally {
            await pool.end();
        }
    } finally {
        await storage.restore();
    }
    process.exit(0);
} catch (error) {
    console.error(`Benchmark refused: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
}
