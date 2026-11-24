import { describe, expect, test } from "bun:test";
import { Client } from "pg";
import {
    assertTestRedis, cloneStatements, DEFAULT_WORKERS, durabilityStatement, lockRun,
    maintenanceDatabaseUrl, MAX_WORKERS, parseEnvironmentFile, parseWorkerCount, planParallelRun,
    redisStartHint, TEST_REDIS_START_COMMAND, unlockRun, workerDatabaseNames,
} from "./test-parallel.js";

const testEnvironment = {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://local@localhost:5432/flamboyan_ats_test?schema=public",
    REDIS_HOST: "127.0.0.1",
    REDIS_PORT: "6379",
    REDIS_DB: "7",
};

const development = 'DATABASE_URL="postgresql://local@localhost:5432/erp_v1"\nREDIS_DB=1';

describe("worker count", () => {
    test("reads --workers, then the environment, then the default", () => {
        expect(parseWorkerCount([], {})).toBe(DEFAULT_WORKERS);
        expect(parseWorkerCount(["--workers=2"], {})).toBe(2);
        expect(parseWorkerCount([], { TEST_PARALLEL_WORKERS: "6" })).toBe(6);
        expect(parseWorkerCount(["--workers=2"], { TEST_PARALLEL_WORKERS: "6" })).toBe(2);
    });

    test("rejects a count that is not a whole number in range", () => {
        for (const value of ["0", "-1", "1.5", "two", ""]) {
            expect(() => parseWorkerCount([`--workers=${value}`], {})).toThrow("workers");
        }
        expect(() => parseWorkerCount(["--workers"], {})).toThrow("workers");
        expect(() => parseWorkerCount([], { TEST_PARALLEL_WORKERS: "0" })).toThrow("workers");
        expect(() => parseWorkerCount([`--workers=${MAX_WORKERS + 1}`], {})).toThrow("workers");
    });
});

describe("parallel run plan", () => {
    test("derives the worker databases and the child environment from .env.test", () => {
        const plan = planParallelRun({ environment: testEnvironment, development, argv: [] });

        expect(plan.databaseName).toBe("flamboyan_ats_test");
        expect(workerDatabaseNames(plan.databaseName, 3))
            .toEqual(["flamboyan_ats_test_w1", "flamboyan_ats_test_w2", "flamboyan_ats_test_w3"]);
        expect(plan.workers).toBe(DEFAULT_WORKERS);
        expect(plan.childEnvironment.NODE_ENV).toBe("test");
        expect(plan.childEnvironment.DATABASE_URL).toBe(testEnvironment.DATABASE_URL);
    });

    test("refuses a .env.test that does not name a _test database (AC7)", () => {
        const developmentDatabase = { ...testEnvironment, DATABASE_URL: development.split("\n")[0]!.slice("DATABASE_URL=".length).replace(/"/g, "") };
        expect(() => planParallelRun({ environment: developmentDatabase, development, argv: [] })).toThrow("_test");
        expect(() => planParallelRun({ environment: { ...testEnvironment, DATABASE_URL: undefined }, development, argv: [] })).toThrow("database");
    });

    test("refuses the development database even when its name passes the _test rule (AC7)", () => {
        const developmentWithTestName = `DATABASE_URL="${testEnvironment.DATABASE_URL}"`;
        expect(() => planParallelRun({ environment: testEnvironment, development: developmentWithTestName, argv: [] }))
            .toThrow("development");
    });

    test("refuses a remote Postgres host and a non-loopback Redis host (AC11)", () => {
        const remoteDatabase = { ...testEnvironment, DATABASE_URL: "postgresql://local@db.example.com:5432/flamboyan_ats_test" };
        expect(() => planParallelRun({ environment: remoteDatabase, development, argv: [] })).toThrow("local Postgres");
        expect(() => planParallelRun({ environment: { ...testEnvironment, REDIS_HOST: "cache.example.com" }, development, argv: [] }))
            .toThrow("loopback");
    });

    test("refuses the development Redis index and a missing host (AC11)", () => {
        expect(() => planParallelRun({ environment: { ...testEnvironment, REDIS_DB: "1" }, development, argv: [] })).toThrow("Redis");
        expect(() => planParallelRun({ environment: { ...testEnvironment, REDIS_HOST: undefined }, development, argv: [] })).toThrow("loopback");
    });

    test("refuses a Postgres URL with a port other than 5432", () => {
        const otherPort = { ...testEnvironment, DATABASE_URL: "postgresql://local@localhost:6543/flamboyan_ats_test" };
        expect(() => planParallelRun({ environment: otherPort, development, argv: [] })).toThrow("local Postgres");
    });
});

describe("destructive statements", () => {
    test("drops, clones, and disables only synchronous_commit on the worker database", () => {
        expect(cloneStatements("flamboyan_ats_test", 2)).toEqual([
            'DROP DATABASE IF EXISTS "flamboyan_ats_test_w2"',
            'CREATE DATABASE "flamboyan_ats_test_w2" TEMPLATE "flamboyan_ats_test"',
            'ALTER DATABASE "flamboyan_ats_test_w2" SET synchronous_commit = off',
        ]);
        expect(durabilityStatement("flamboyan_ats_test"))
            .toBe('ALTER DATABASE "flamboyan_ats_test" SET synchronous_commit = off');
    });

    test("never changes a server setting or another durability setting (BR7)", () => {
        const statements = [...cloneStatements("flamboyan_ats_test", 1), durabilityStatement("flamboyan_ats_test")];
        for (const statement of statements) expect(statement).not.toMatch(/fsync|full_page_writes|ALTER SYSTEM|TABLESPACE/);
    });

    test("quotes an identifier that holds a double quote", () => {
        expect(cloneStatements('we"ird_test', 1)[0]).toBe('DROP DATABASE IF EXISTS "we""ird_test_w1"');
    });

    test("keeps the maintenance connection on the postgres database", () => {
        expect(maintenanceDatabaseUrl("postgresql://local@localhost:5432/flamboyan_ats_test?schema=public"))
            .toBe("postgresql://local@localhost:5432/postgres");
        expect(() => maintenanceDatabaseUrl("not-a-url")).toThrow("maintenance database");
    });
});

describe("environment file", () => {
    test("reads key=value lines and strips quotes and comments", () => {
        expect(parseEnvironmentFile('A=1\n# note\n\nB="two words"\nC=\'x\'\nD=a=b')).toEqual({
            A: "1", B: "two words", C: "x", D: "a=b",
        });
    });
});

describe("test Redis start command", () => {
    test("names the start command of the test Redis (AC5b)", () => {
        expect(TEST_REDIS_START_COMMAND)
            .toBe("redis-server --port 6380 --save '' --appendonly no --daemonize yes");
        expect(redisStartHint("127.0.0.1")).toContain(TEST_REDIS_START_COMMAND);
        expect(redisStartHint("127.0.0.1")).toContain("127.0.0.1:6380");
    });

    test("stops with the start command when the test Redis does not answer (AC5b)", async () => {
        await expect(assertTestRedis("127.0.0.1", 1)).rejects.toThrow(/redis-server --port 6380/);
    });
});

describe("run lock", () => {
    test("a second session cannot take the lock of a run in progress (AC10, N5)", async () => {
        const connectionString = maintenanceDatabaseUrl(process.env.DATABASE_URL ?? "");
        const owner = new Client({ connectionString });
        const second = new Client({ connectionString });
        await owner.connect();
        await second.connect();
        const name = `run-lock-test-${crypto.randomUUID()}`;
        try {
            expect(await lockRun(owner, name)).toBe(true);
            expect(await lockRun(second, name)).toBe(false);

            await unlockRun(owner, name);
            expect(await lockRun(second, name)).toBe(true);
            await unlockRun(second, name);
        } finally {
            await owner.end();
            await second.end();
        }
    });
});
