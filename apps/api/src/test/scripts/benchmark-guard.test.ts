import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
    assertBenchDatabaseName, assertBenchTarget, assertPgDataDirectory, VPS_PROFILE_FILE, type GuardInput,
} from "../../../scripts/benchmark/guard.js";

// The guard runs before any write (BR1). These tests never open a database connection.
const DEV_URL = "postgresql://Flamboyan@localhost:5432/flamboyan_ldb_be?schema=public";
const DEV_ENV = `DATABASE_URL="${DEV_URL}"\nREDIS_DB=14\n`;
const BENCH_URL = "postgresql://Flamboyan@localhost:5440/flamboyan_bench_test?schema=public";

const input = (override: Partial<GuardInput> = {}): GuardInput => ({
    nodeEnv: "test", databaseUrl: BENCH_URL, redisDb: "15", redisHost: "127.0.0.1", redisPort: "6380",
    developmentEnvText: DEV_ENV, ...override,
});

describe("assertBenchTarget", () => {
    test("AC1: accepts a local _test database that differs from the development database", () => {
        const target = assertBenchTarget(input());

        expect(target.database).toBe("flamboyan_bench_test");
        expect(target.host).toBe("localhost");
        expect(target.port).toBe(5440);
        expect(target.developmentPort).toBe(5432);
    });

    test("AC1: accepts 127.0.0.1 and ::1 as the host", () => {
        expect(assertBenchTarget(input({ databaseUrl: "postgresql://u@127.0.0.1:5440/a_test" })).host).toBe("127.0.0.1");
        expect(assertBenchTarget(input({ databaseUrl: "postgresql://u@[::1]:5440/a_test" })).host).toBe("::1");
    });

    test("AC2 and AB1: refuses the development database name without _test", () => {
        expect(() => assertBenchTarget(input({ databaseUrl: DEV_URL })))
            .toThrow("require a database named with _test");
    });

    test("AC3: refuses a test URL that equals the development URL", () => {
        const same = "postgresql://Flamboyan@localhost:5432/flamboyan_ldb_be_test?schema=public";

        expect(() => assertBenchTarget(input({ databaseUrl: same, developmentEnvText: `DATABASE_URL="${same}"\n` })))
            .toThrow("cannot target the development database");
    });

    test("AB2: refuses a remote host even when the name has _test", () => {
        const remote = "postgresql://u@db.example.com:5432/flamboyan_bench_test";

        expect(() => assertBenchTarget(input({ databaseUrl: remote }))).toThrow("local host");
    });

    test("AB2: refuses a remote host without _test, with the _test message first", () => {
        expect(() => assertBenchTarget(input({ databaseUrl: "postgresql://u@db.example.com:5432/flamboyan" })))
            .toThrow("require a database named with _test");
    });

    test("refuses NODE_ENV other than test and the development Redis index", () => {
        expect(() => assertBenchTarget(input({ nodeEnv: "development" }))).toThrow("NODE_ENV=test");
        expect(() => assertBenchTarget(input({ redisDb: "14" }))).toThrow("isolated Redis database");
    });

    test("refuses a missing or invalid URL", () => {
        expect(() => assertBenchTarget(input({ databaseUrl: undefined }))).toThrow("valid test database");
        expect(() => assertBenchTarget(input({ databaseUrl: "not a url" }))).toThrow("valid test database");
    });
});

describe("H1: connection string parameters", () => {
    const base = "postgresql://Flamboyan@localhost:5440/flamboyan_bench_test";

    for (const query of ["host=db.example.com", "port=5432", "hostaddr=10.0.0.1", "options=-c%20search_path%3Dx", "service=prod", "host=a&schema=public"]) {
        test(`refuses ?${query}`, () => {
            expect(() => assertBenchTarget(input({ databaseUrl: `${base}?${query}` }))).toThrow("query parameter");
        });
    }

    test("refuses a fragment", () => {
        expect(() => assertBenchTarget(input({ databaseUrl: `${base}#x` }))).toThrow("fragment");
    });

    test("accepts ?schema=public and no query", () => {
        expect(assertBenchTarget(input({ databaseUrl: `${base}?schema=public` })).port).toBe(5440);
        expect(assertBenchTarget(input({ databaseUrl: base })).port).toBe(5440);
    });
});

describe("L4: Redis host", () => {
    test("refuses a Redis host outside the local host", () => {
        expect(() => assertBenchTarget(input({ redisHost: "redis.example.com" }))).toThrow("Redis host");
    });

    test("accepts localhost, 127.0.0.1, and ::1", () => {
        for (const redisHost of ["localhost", "127.0.0.1", "::1"]) expect(assertBenchTarget(input({ redisHost })).redisDb).toBe(15);
    });
});

describe("M1: assertBenchDatabaseName (entry check)", () => {
    const named = (name: string) => assertBenchTarget(input({ databaseUrl: `postgresql://u@localhost:5440/${name}` }));

    test("refuses the shared flamboyan_test", () => {
        expect(() => assertBenchDatabaseName(named("flamboyan_test"))).toThrow("bench");
    });

    test("accepts flamboyan_bench_test", () => {
        expect(() => assertBenchDatabaseName(named("flamboyan_bench_test"))).not.toThrow();
    });

    test("accepts another name only when BENCH_DATABASE equals it", () => {
        expect(() => assertBenchDatabaseName(named("flamboyan_test"), "flamboyan_test")).not.toThrow();
        expect(() => assertBenchDatabaseName(named("flamboyan_test"), "other_test")).toThrow("BENCH_DATABASE");
    });
});

describe("assertPgDataDirectory (AB4)", () => {
    // A unique directory per run: a fixed /tmp path can belong to another user on a shared runner (EACCES).
    let root = "";
    const target = () => assertBenchTarget(input());

    function makeDataDirectory(name: string, options: { port: number; include?: boolean }): string {
        const directory = join(root, name);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, "postmaster.pid"), `4242\n${directory}\n1700000000\n${options.port}\n/tmp\nlocalhost\n`);
        const include = options.include === false ? "" : `include '${VPS_PROFILE_FILE}'\n`;
        writeFileSync(join(directory, "postgresql.conf"), `port = ${options.port}\n${include}`);
        return directory;
    }

    beforeAll(() => { root = mkdtempSync(join(tmpdir(), "large-data-benchmark-guard-")); });
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    test("accepts a data directory of the benchmark port with the profile include", () => {
        const directory = makeDataDirectory("ok", { port: 5440 });

        expect(() => assertPgDataDirectory(directory, target())).not.toThrow();
    });

    test("refuses a postmaster port that differs from the URL port", () => {
        const directory = makeDataDirectory("other-port", { port: 5441 });

        expect(() => assertPgDataDirectory(directory, target())).toThrow("does not match the benchmark URL port");
    });

    test("refuses the development port", () => {
        const onDevelopmentPort = assertBenchTarget(input({ databaseUrl: "postgresql://u@localhost:5432/flamboyan_bench_test" }));
        const directory = makeDataDirectory("dev-port", { port: 5432 });

        expect(() => assertPgDataDirectory(directory, onDevelopmentPort)).toThrow("development port");
    });

    test("refuses a data directory without the profile include", () => {
        const directory = makeDataDirectory("no-include", { port: 5440, include: false });

        expect(() => assertPgDataDirectory(directory, target())).toThrow(VPS_PROFILE_FILE);
    });

    function withConfigLine(name: string, line: string): string {
        const directory = makeDataDirectory(name, { port: 5440, include: false });
        writeFileSync(join(directory, "postgresql.conf"), `port = 5440\n${line}\n`);
        return directory;
    }

    test.each([
        ["bak-suffix", `include 'postgresql.vps-profile.conf.bak'`],
        ["name-prefix", `include 'old-postgresql.vps-profile.conf'`],
        ["commented", `# include 'postgresql.vps-profile.conf'`],
    ])("refuses the include line %s", (name, line) => {
        const directory = withConfigLine(`refuse-${name}`, line);

        expect(() => assertPgDataDirectory(directory, target())).toThrow(VPS_PROFILE_FILE);
    });

    test.each([
        ["plain", `include 'postgresql.vps-profile.conf'`],
        ["if-exists-equals", `include_if_exists = 'postgresql.vps-profile.conf'`],
        ["absolute", `include '/Users/x/pg-bench.noindex/data/postgresql.vps-profile.conf'`],
        ["trailing-comment", `include 'postgresql.vps-profile.conf' # benchmark`],
    ])("accepts the include line %s", (name, line) => {
        const directory = withConfigLine(`accept-${name}`, line);

        expect(() => assertPgDataDirectory(directory, target())).not.toThrow();
    });

    test("refuses a data directory without postmaster.pid", () => {
        const directory = join(root, "stopped");
        mkdirSync(directory, { recursive: true });

        expect(() => assertPgDataDirectory(directory, target())).toThrow("postmaster.pid");
    });
});

describe("benchmark entry", () => {
    test("AB1: the entry exits non-zero before it opens a connection", async () => {
        const entry = new URL("../../../scripts/benchmark/index.ts", import.meta.url).pathname;
        const child = Bun.spawn(["bun", entry, "--size", "1000"], {
            // Port 5999 has no server: a connection attempt would show another error than the guard message.
            env: { ...process.env, NODE_ENV: "test", DATABASE_URL: "postgresql://u@localhost:5999/flamboyan" },
            stdout: "pipe", stderr: "pipe",
        });
        const [stderr, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);

        expect(code).not.toBe(0);
        expect(stderr).toContain("require a database named with _test");
    });
});
