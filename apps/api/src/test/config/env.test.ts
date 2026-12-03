import { describe, expect, test } from "bun:test";

// AC2, AC3: the PO draft lock timeout comes from configuration. env.ts validates when it is imported,
// so each case starts a child bun process from apps/api (L171). CODE be r1 BA-1: the child runs with
// --no-env-file, so a variable that a case deletes cannot load back from apps/api/.env; it gets the
// environment of this test run, plus safe values for the other required variables when they are absent.
const ENV_PATH = new URL("../../config/env.ts", import.meta.url).pathname;
const SCRIPT = (name: string) => `const { env } = await import(${JSON.stringify(ENV_PATH)}); console.log("MS=" + env.${name});`;
const API_DIR = new URL("../../../", import.meta.url).pathname;
const SAFE_REQUIRED: Record<string, string> = {
    DATABASE_URL: "postgresql://env-test@127.0.0.1:5432/env_test",
    PASETO_LOCAL_KEY: "0".repeat(64),
};

async function importEnv(
    value: string | undefined,
    name = "PO_DRAFT_LOCK_TIMEOUT_MS",
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    const childEnv: Record<string, string | undefined> = { ...process.env, NODE_ENV: "test" };
    for (const [key, fallback] of Object.entries(SAFE_REQUIRED)) childEnv[key] ??= fallback;
    if (value === undefined) delete childEnv[name];
    else childEnv[name] = value;
    const child = Bun.spawn([process.execPath, "--no-env-file", "-e", SCRIPT(name)], { cwd: API_DIR, env: childEnv, stdout: "pipe", stderr: "pipe" });
    const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    return { exitCode: await child.exited, stdout, stderr };
}

describe("PO_DRAFT_LOCK_TIMEOUT_MS", () => {
    test("AC3: defaults to 30000 without an override", async () => {
        const result = await importEnv(undefined);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=30000");
    });

    test("reads a configured value", async () => {
        const result = await importEnv("4500");

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=4500");
    });

    test("AC2: the test preload lowers it to 2000", () => {
        expect(process.env.PO_DRAFT_LOCK_TIMEOUT_MS).toBe("2000");
    });
});

describe("TRACKING_ARRIVAL_LOCK_WAIT_MS", () => {
    const NAME = "TRACKING_ARRIVAL_LOCK_WAIT_MS";

    test("defaults to 10000 without an override", async () => {
        const result = await importEnv(undefined, NAME);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=10000");
    });

    test("reads a configured value", async () => {
        const result = await importEnv("450", NAME);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=450");
    });

    test("the test preload lowers it to 800", () => {
        expect(process.env[NAME]).toBe("800");
    });
});

// po-number-format BR7, BR8, AC14: the fragrance number prefix of the deployment. Empty means no prefix.
describe("PURCHASE_FRAGRANCE_PO_PREFIX", () => {
    const NAME = "PURCHASE_FRAGRANCE_PO_PREFIX";

    test("BR8: defaults to empty (no fragrance prefix) without an override", async () => {
        const result = await importEnv(undefined, NAME);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=\n");
    });

    test("BR8: an explicit empty value (the .env.example line) also means no fragrance prefix", async () => {
        const result = await importEnv("", NAME);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=\n");
    });

    test("BR7: reads 3 uppercase letters", async () => {
        const result = await importEnv("FOM", NAME);

        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("MS=FOM");
    });

    test.each(["fom1", "FO", "POI", "POL", "fom", "FOMX"])("AC14: the API start fails with a configuration error for %s", async (value) => {
        const result = await importEnv(value, NAME);

        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toContain(NAME);
        expect(result.stdout).not.toContain("MS=");
    });
});
