/**
 * Target guard of the large-data benchmark (ADR 0014 §2, BR1). It runs before any connection and
 * any write. It reuses `assertTestEnvironment` and adds a local-host check and a data directory
 * check for `pg_ctl restart`.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assertTestEnvironment, developmentTargets } from "../../src/test/test-environment.js";

/** The include file that every benchmark PostgreSQL instance loads (ADR 0014 §3). */
export const VPS_PROFILE_FILE = "postgresql.vps-profile.conf";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

declare const benchTargetBrand: unique symbol;

/** A target that passed the guard. Only `assertBenchTarget` creates it; the loader and runner require it. */
export type BenchTarget = {
    readonly databaseUrl: string;
    readonly host: string;
    readonly port: number;
    readonly database: string;
    readonly redisDb: number;
    readonly developmentPort: number;
    readonly [benchTargetBrand]: true;
};

export type GuardInput = {
    nodeEnv?: string;
    databaseUrl?: string;
    redisDb?: string;
    redisHost?: string;
    redisPort?: string;
    /** Text of `apps/api/.env`, the development target. Undefined when the file is missing. */
    developmentEnvText?: string;
};

const issued = new WeakSet<object>();

/** True only for a target object that `assertBenchTarget` returned. Loader and runner check it at run time. */
export function isGuardedTarget(target: BenchTarget): boolean {
    return issued.has(target);
}

/** Throws unless the target passed the guard. Every function that writes calls it first. */
export function requireGuardedTarget(target: BenchTarget): void {
    if (!isGuardedTarget(target)) throw new Error("The benchmark target did not pass the guard (assertBenchTarget)");
}

function portOf(url: URL): number {
    return Number(url.port || "5432");
}

/** Refuses the target before any write. Throws an `Error` whose message names the failed rule. */
export function assertBenchTarget(input: GuardInput): BenchTarget {
    assertTestEnvironment({
        nodeEnv: input.nodeEnv, databaseUrl: input.databaseUrl, redisDb: input.redisDb,
        redisHost: input.redisHost, redisPort: input.redisPort,
        ...developmentTargets(input.developmentEnvText),
    });
    // assertTestEnvironment accepted the URL, so it parses.
    const database = new URL(input.databaseUrl ?? "");
    // The WHATWG parser keeps the brackets of an IPv6 host.
    const host = database.hostname.replace(/^\[(.*)\]$/, "$1");
    if (!LOCAL_HOSTS.has(host)) {
        throw new Error(`The benchmark requires a local host (localhost, 127.0.0.1, or ::1), not ${host}`);
    }
    const development = developmentTargets(input.developmentEnvText).developmentDatabaseUrl;
    const target = {
        databaseUrl: input.databaseUrl ?? "",
        host,
        port: portOf(database),
        database: database.pathname.replace(/^\//, ""),
        redisDb: Number(input.redisDb ?? "0"),
        developmentPort: development ? portOf(new URL(development)) : 5432,
    } as BenchTarget;
    issued.add(target);
    return target;
}

/** Reads the process environment and `apps/api/.env`, then runs `assertBenchTarget`. */
export async function guardFromEnvironment(): Promise<BenchTarget> {
    const file = Bun.file(new URL("../../.env", import.meta.url));
    return assertBenchTarget({
        nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL,
        redisDb: process.env.REDIS_DB ?? "0", redisHost: process.env.REDIS_HOST,
        redisPort: process.env.REDIS_PORT,
        developmentEnvText: (await file.exists()) ? await file.text() : undefined,
    });
}

/**
 * AB4: stops before `pg_ctl restart` unless the data directory belongs to the benchmark instance.
 * The `postmaster.pid` port must equal the URL port and differ from the development port. The
 * `postgresql.conf` must include the VPS profile file.
 */
export function assertPgDataDirectory(pgdata: string, target: BenchTarget): void {
    const pidFile = join(pgdata, "postmaster.pid");
    if (!existsSync(pidFile)) {
        throw new Error(`BENCH_PGDATA has no postmaster.pid: ${pgdata}. Start the benchmark instance first`);
    }
    // postmaster.pid line 4 holds the port (PostgreSQL docs, "The Server's Data Directory").
    const port = Number(readFileSync(pidFile, "utf8").split("\n")[3]?.trim());
    if (!Number.isInteger(port)) throw new Error("BENCH_PGDATA postmaster.pid has no valid port line");
    if (port === target.developmentPort) {
        throw new Error(`BENCH_PGDATA runs on the development port ${port}. Refusing to restart it`);
    }
    if (port !== target.port) {
        throw new Error(`BENCH_PGDATA port ${port} does not match the benchmark URL port ${target.port}`);
    }
    const configFile = join(pgdata, "postgresql.conf");
    const config = existsSync(configFile) ? readFileSync(configFile, "utf8") : "";
    const includes = config.split("\n").some((line) => /^\s*include(?:_if_exists)?\b/.test(line) && line.includes(VPS_PROFILE_FILE));
    if (!includes) throw new Error(`BENCH_PGDATA postgresql.conf does not include ${VPS_PROFILE_FILE}`);
}
