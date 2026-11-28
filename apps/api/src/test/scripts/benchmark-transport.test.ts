import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { assertBenchTarget, type BenchTarget } from "../../../scripts/benchmark/guard.js";
import { startApiChild, withApiChild } from "../../../scripts/benchmark/transport.js";
import { assertEmptyOwnedDirectory, createOwnedOutletStorage } from "../../../scripts/benchmark/outlet-storage.js";
import { selectCases, selectImports } from "../../../scripts/benchmark/runner.js";
import type { FlowCase } from "../../../scripts/benchmark/flows.js";

// ADR 0020 §4 and §6: the http transport (AC13, AB3, AB4) and the owned outlet storage (AC1, AC2, AB1).
const devFile = Bun.file(new URL("../../../.env", import.meta.url));
const target: BenchTarget = assertBenchTarget({
    nodeEnv: process.env.NODE_ENV, databaseUrl: process.env.DATABASE_URL, redisDb: process.env.REDIS_DB,
    redisHost: process.env.REDIS_HOST, redisPort: process.env.REDIS_PORT,
    developmentEnvText: (await devFile.exists()) ? await devFile.text() : undefined,
});

const isAlive = (pid: number): boolean => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

/** A non-loopback IPv4 address of this machine, or null when it has none. */
const lanAddress = (): string | null => {
    for (const entries of Object.values(networkInterfaces())) {
        for (const entry of entries ?? []) if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
    return null;
};

describe("http transport (ADR 0020 §6)", () => {
    test("AC13, AB3: the API child listens on 127.0.0.1 only and answers /health", async () => {
        const child = await startApiChild(target);
        try {
            expect(new URL(child.baseUrl).hostname).toBe("127.0.0.1");
            const health = await fetch(`${child.baseUrl}/health`);
            expect(health.status).toBe(200);
            const lan = lanAddress();
            if (lan) {
                await expect(fetch(`http://${lan}:${new URL(child.baseUrl).port}/health`, { signal: AbortSignal.timeout(2_000) })).rejects.toThrow();
            }
        } finally {
            await child.stop();
        }
        expect(isAlive(child.pid)).toBe(false);
    }, 60_000);

    test("AB4: a failed run still stops the API child", async () => {
        let pid = 0;

        await expect(withApiChild(target, async (child) => {
            pid = child.pid;
            throw new Error("forced run failure");
        })).rejects.toThrow("forced run failure");

        expect(pid).toBeGreaterThan(0);
        expect(isAlive(pid)).toBe(false);
    }, 60_000);

    test("refuses a target that did not pass the guard", async () => {
        const forged = { ...target } as BenchTarget;

        await expect(startApiChild(forged)).rejects.toThrow("guard");
    });
});

describe("owned outlet storage (ADR 0020 §4)", () => {
    const previous = process.env.OUTLET_JSON_STORAGE_DIR;
    let sentinel = "";

    afterEach(async () => {
        if (previous === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
        else process.env.OUTLET_JSON_STORAGE_DIR = previous;
        if (sentinel) await rm(sentinel, { recursive: true, force: true });
        sentinel = "";
    });

    test("AC1, AB1: the storage is a new temp directory, and the configured directory is never touched", async () => {
        sentinel = await mkdtemp(join(tmpdir(), "bench-sentinel-"));
        await writeFile(join(sentinel, "keep.json"), "[]");
        const before = { files: await readdir(sentinel), mtime: (await stat(sentinel)).mtimeMs };
        process.env.OUTLET_JSON_STORAGE_DIR = sentinel;

        const storage = await createOwnedOutletStorage();
        const dir = storage.dir;
        expect(dir).not.toBe(sentinel);
        expect(dir.startsWith(tmpdir())).toBe(true);
        expect(await readdir(dir)).toEqual([]);
        expect(process.env.OUTLET_JSON_STORAGE_DIR).toBe(dir);
        await writeFile(join(dir, "written.json"), "[]");

        await storage.restore();

        expect(process.env.OUTLET_JSON_STORAGE_DIR).toBe(sentinel);
        await expect(stat(dir)).rejects.toMatchObject({ code: "ENOENT" });
        expect(await readdir(sentinel)).toEqual(before.files);
        expect((await stat(sentinel)).mtimeMs).toBe(before.mtime);
    });

    test("restore removes the variable when none was set before", async () => {
        delete process.env.OUTLET_JSON_STORAGE_DIR;

        const storage = await createOwnedOutletStorage();
        await storage.restore();

        expect(process.env.OUTLET_JSON_STORAGE_DIR).toBeUndefined();
    });

    test("AC2: a non-empty owned directory stops the run before any write", async () => {
        sentinel = await mkdtemp(join(tmpdir(), "bench-outlet-"));
        await writeFile(join(sentinel, "stale.json"), "[]");

        await expect(assertEmptyOwnedDirectory(sentinel)).rejects.toThrow("not empty");
    });
});

describe("--cases (ADR 0020 §7)", () => {
    const fake = (flow: FlowCase["flow"], id: string): FlowCase => ({
        flow, id, title: id, kind: "read", request: () => ({ method: "GET", path: "/" }),
    });
    const cases = [
        fake("activity-log", "activity-log:page-1"), fake("fg-stock-read", "fg-stock:list-page-1"),
        fake("fg-stock-read", "fg-stock:summary-page-1"), fake("stock-write", "stock-write:hot-item"),
    ];

    test("keeps every case without a filter", () => {
        expect(selectCases(cases, undefined)).toEqual(cases);
    });

    test("keeps the named flows and cases only, in the plan order", () => {
        const kept = selectCases(cases, ["stock-write:hot-item", "fg-stock-read"]).map((c) => c.id);

        expect(kept).toEqual(["fg-stock:list-page-1", "fg-stock:summary-page-1", "stock-write:hot-item"]);
    });

    test("review r1 A2 F1: selecting the outlet grid also runs the outlet upload that fills it", () => {
        expect(selectImports(["outlet-grid:sales"])).toEqual(["outlet-upload"]);
        expect(selectImports(["outlet-grid"])).toEqual(["outlet-upload"]);
        expect(selectImports(["fg-stock-read"])).toEqual([]);
        expect(selectImports(undefined)).toEqual(["issuance-import", "outlet-upload"]);
    });

    test("rejects an unknown flow or case id", () => {
        expect(() => selectCases(cases, ["fg-stock:missing"])).toThrow("Unknown --cases id: fg-stock:missing");
    });
});
