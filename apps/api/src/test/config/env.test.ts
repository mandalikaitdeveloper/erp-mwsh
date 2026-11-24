import { describe, expect, test } from "bun:test";

// AC2, AC3: the PO draft lock timeout comes from configuration. env.ts validates when it is imported,
// so each case starts a child bun process; the child runs from apps/api and loads .env.test (L171).
const ENV_PATH = new URL("../../config/env.ts", import.meta.url).pathname;
const SCRIPT = (name: string) => `const { env } = await import(${JSON.stringify(ENV_PATH)}); console.log("MS=" + env.${name});`;
const API_DIR = new URL("../../../", import.meta.url).pathname;

async function importEnv(
    value: string | undefined,
    name = "PO_DRAFT_LOCK_TIMEOUT_MS",
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    const childEnv: Record<string, string | undefined> = { ...process.env, NODE_ENV: "test" };
    if (value === undefined) delete childEnv[name];
    else childEnv[name] = value;
    const child = Bun.spawn([process.execPath, "-e", SCRIPT(name)], { cwd: API_DIR, env: childEnv, stdout: "pipe", stderr: "pipe" });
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
