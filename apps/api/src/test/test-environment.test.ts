import { describe, expect, test } from "bun:test";
import { assertTestEnvironment, developmentTargets, isLocalTestDatabaseUrl } from "./test-environment.js";

const isolated = {
    nodeEnv: "test", databaseUrl: "postgresql://local@localhost/flamboyan_test",
    redisDb: "1", developmentDatabaseUrl: "postgresql://local@localhost/erp_v1", developmentRedisDb: "0",
};

describe("destructive test environment guard", () => {
    test("accepts isolated local and CI test targets", () => {
        expect(() => assertTestEnvironment(isolated)).not.toThrow();
        expect(() => assertTestEnvironment({ nodeEnv: "test", databaseUrl: isolated.databaseUrl, redisDb: "0" })).not.toThrow();
    });
    test("rejects a child test process inheriting development targets", () => {
        expect(() => assertTestEnvironment({ ...isolated, databaseUrl: isolated.developmentDatabaseUrl, redisDb: "0" })).toThrow("database");
    });
    test("rejects the development database even if its name ends in test", () => {
        expect(() => assertTestEnvironment({ ...isolated, developmentDatabaseUrl: isolated.databaseUrl })).toThrow("development");
    });
    test("rejects shared development Redis before FLUSHDB", () => {
        expect(() => assertTestEnvironment({ ...isolated, redisDb: "0" })).toThrow("Redis");
    });
    test("uses development Redis default 0 when .env omits its index", () => {
        const development = developmentTargets('DATABASE_URL="postgresql://local@localhost/erp_v1"');
        expect(() => assertTestEnvironment({ ...isolated, redisDb: "0", ...development })).toThrow("Redis");
        expect(developmentTargets(undefined).developmentRedisDb).toBeUndefined();
    });
    test("database-only migration guard still rejects dev and needs no Redis", () => {
        expect(() => assertTestEnvironment({ nodeEnv: "test", databaseUrl: isolated.databaseUrl }, true)).not.toThrow();
        expect(() => assertTestEnvironment({ ...isolated, databaseUrl: isolated.developmentDatabaseUrl }, true)).toThrow("database");
    });
    test("rejects missing or malformed settings without exposing credentials", () => {
        for (const databaseUrl of [undefined, "not-a-url", "postgresql://sensitive:password@localhost/erp_v1"]) {
            expect(() => assertTestEnvironment({ ...isolated, databaseUrl })).toThrow("database");
            try { assertTestEnvironment({ ...isolated, databaseUrl }); } catch (error) {
                expect(error instanceof Error ? error.message : "").not.toContain("password");
            }
        }
        expect(() => assertTestEnvironment({ ...isolated, nodeEnv: "development" })).toThrow("NODE_ENV");
        expect(() => assertTestEnvironment({ ...isolated, redisDb: "bad" })).toThrow("Redis");
    });
});

describe("local migration test database", () => {
    const local = (name: string, extra = "") => new URL(`postgresql://local@localhost:5432/${name}${extra}`);
    test("accepts any local database whose name follows the _test rule", () => {
        expect(isLocalTestDatabaseUrl(local("flamboyan_test"))).toBe(true);
        expect(isLocalTestDatabaseUrl(local("flamboyan_rbac_test"))).toBe(true);
        expect(isLocalTestDatabaseUrl(local("flamboyan_baseline_test", "?schema=public"))).toBe(true);
        expect(isLocalTestDatabaseUrl(new URL("postgresql://local@127.0.0.1/flamboyan_test_2"))).toBe(true);
    });
    test("rejects a non-test name, a remote host, another port, extra options, or no user", () => {
        expect(isLocalTestDatabaseUrl(local("flamboyan"))).toBe(false);
        expect(isLocalTestDatabaseUrl(local("contest"))).toBe(false);
        expect(isLocalTestDatabaseUrl(new URL("postgresql://local@db.example.com/flamboyan_test"))).toBe(false);
        expect(isLocalTestDatabaseUrl(new URL("postgresql://local@localhost:6543/flamboyan_test"))).toBe(false);
        expect(isLocalTestDatabaseUrl(local("flamboyan_test", "?sslmode=disable"))).toBe(false);
        expect(isLocalTestDatabaseUrl(new URL("postgresql://localhost/flamboyan_test"))).toBe(false);
        expect(isLocalTestDatabaseUrl(new URL("mysql://local@localhost/flamboyan_test"))).toBe(false);
    });
});
