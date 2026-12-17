import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtemp, open, readFile, rm as removeDir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { databaseNameOf, describeDatabase } from "../../../../scripts/item-migration/args.js";
import { HELP_TEXT, main, runDryRun, writeReportAfterCommit } from "../../../../scripts/item-migration/index.js";
import { MAX_MAPPING_BYTES, parseMappingFile } from "../../../../scripts/item-migration/mapping-file.js";
import { csvOf, NOTHING_WRITTEN, resetApplyWorld, seedFg, stageOneTwoCounts } from "./apply-fixture.js";

// Fixes of the S12a security review (docs/reviews/2026-12-17-item-s12a-be-security.md, findings 1–6 and 8).

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const databaseUrl = (): string => process.env.DATABASE_URL!;

/** Holds `statement` in an open transaction of a second connection until `release()` is called. */
async function holdLock(statement: "table" | "advisory"): Promise<{ release: () => Promise<void> }> {
    let release = () => {};
    let ready = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        if (statement === "table") await tx.$executeRaw`LOCK TABLE "fg_stocks" IN ROW EXCLUSIVE MODE`;
        else await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('item-migration'))`;
        ready();
        await released;
    }, { timeout: 60_000 });
    await Promise.race([locked, holder]);
    return { release: async () => { release(); await holder; } };
}

describe("finding 1: LOCK TABLE on the legacy source tables", () => {
    test("a writer lock on fg_stocks ends the run with a lock timeout and nothing written", async () => {
        await seedFg("GOR-30");
        const held = await holdLock("table");

        try {
            const result = await runApply(prisma, { mapping: null, lockTimeout: "1s" });

            expect(result.exitCode).toBe(1);
            expect(result.lines.join("\n")).toMatch(/mengunci/i);
            expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        } finally {
            await held.release();
        }
    }, 20_000);
});

describe("finding 3: lock_timeout comes before the advisory lock", () => {
    test("a held advisory lock ends the run within the timeout with a clear error and nothing written", async () => {
        await seedFg("GOR-30");
        const held = await holdLock("advisory");
        const started = Date.now();

        try {
            const result = await Promise.race([
                runApply(prisma, { mapping: null, lockTimeout: "1s" }),
                Bun.sleep(8_000).then(() => "hang" as const),
            ]);

            expect(result).not.toBe("hang");
            expect(Date.now() - started).toBeLessThan(8_000);
            expect(result).toMatchObject({ exitCode: 1 });
            expect((result as { lines: string[] }).lines.join("\n")).toMatch(/mengunci/i);
            expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        } finally {
            await held.release();
        }
    }, 20_000);
});

describe("finding 2: the report file opens before the transaction", () => {
    test("a report path in a missing directory exits 2 before the first write", async () => {
        await seedFg("GOR-30");
        const directory = await mkdtemp(join(tmpdir(), "item-migration-hardening-"));

        try {
            const code = await main(["--apply", "--confirm-db", databaseNameOf(databaseUrl()), "--report", join(directory, "missing", "r.json")], { DATABASE_URL: databaseUrl() });

            expect(code).toBe(2);
            expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        } finally {
            await removeDir(directory, { recursive: true });
        }
    });

    test("an existing report file is never overwritten (flag wx)", async () => {
        await seedFg("GOR-30");
        const directory = await mkdtemp(join(tmpdir(), "item-migration-hardening-"));
        const reportPath = join(directory, "r.json");
        await writeFile(reportPath, "keep");

        try {
            const code = await main(["--apply", "--confirm-db", databaseNameOf(databaseUrl()), "--report", reportPath], { DATABASE_URL: databaseUrl() });

            expect(code).toBe(2);
            expect(await readFile(reportPath, "utf8")).toBe("keep");
            expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        } finally {
            await removeDir(directory, { recursive: true });
        }
    });

    test("the report file gets mode 0600", async () => {
        await seedFg("GOR-30");
        const directory = await mkdtemp(join(tmpdir(), "item-migration-hardening-"));
        const reportPath = join(directory, "r.json");
        const log = spyOn(console, "log").mockImplementation(() => {});

        try {
            const code = await main(["--apply", "--confirm-db", databaseNameOf(databaseUrl()), "--report", reportPath], { DATABASE_URL: databaseUrl() });

            expect(code).toBe(0);
            expect((await stat(reportPath)).mode & 0o777).toBe(0o600);
        } finally {
            log.mockRestore();
            await removeDir(directory, { recursive: true });
        }
    });

    test("a failed write after the commit prints the report JSON to stdout and returns code 4", async () => {
        const directory = await mkdtemp(join(tmpdir(), "item-migration-hardening-"));
        const handle = await open(join(directory, "r.json"), "wx", 0o600);
        await handle.close();
        const log = spyOn(console, "log").mockImplementation(() => {});

        try {
            const code = await writeReportAfterCommit(handle, { mode: "APPLY", cutover_month: null, counts: null, refusals: [], mapping_refusals: [], blockers: [] }, 0);

            expect(code).toBe(4);
            expect(log.mock.calls.map((call) => String(call[0])).join("\n")).toContain('"mode": "APPLY"');
        } finally {
            log.mockRestore();
            await removeDir(directory, { recursive: true });
        }
    });
});

describe("finding 4: the Database line", () => {
    test("describeDatabase holds host, port, and name, never the user or the password", () => {
        const line = describeDatabase("postgresql://appuser:s3cret%21pw@db.example.com:6543/flamboyan?schema=public");

        expect(line).toBe("Database: db.example.com:6543/flamboyan");
        expect(line).not.toContain("s3cret");
        expect(line).not.toContain("appuser");
    });

    test("a dry run prints the line before its first query and the line holds no password", async () => {
        const log = spyOn(console, "log").mockImplementation(() => {});

        try {
            await main([], { DATABASE_URL: "postgresql://appuser:s3cret@localhost:5432/whatever" });

            const printed = log.mock.calls.map((call) => String(call[0]));
            expect(printed[0]).toBe("Database: localhost:5432/whatever");
            expect(printed.join("\n")).not.toContain("s3cret");
        } finally {
            log.mockRestore();
        }
    });
});

describe("finding 6: mapping file size and control characters", () => {
    test("a mapping file over 5 MB exits 2 before it is read", async () => {
        const directory = await mkdtemp(join(tmpdir(), "item-migration-hardening-"));
        const path = join(directory, "big.csv");
        await writeFile(path, Buffer.alloc(MAX_MAPPING_BYTES + 1, 0x61));
        const error = spyOn(console, "error").mockImplementation(() => {});

        try {
            const code = await main(["--mapping", path], { DATABASE_URL: databaseUrl() });

            expect(code).toBe(2);
            expect(error.mock.calls.map((call) => String(call[0])).join("\n")).toMatch(/5 MB/);
        } finally {
            error.mockRestore();
            await removeDir(directory, { recursive: true });
        }
    });

    test("a control character in an echoed KIND becomes ?", () => {
        const parsed = parseMappingFile(csvOf("BAD\u001b[31mKIND,FG,GOR-30,x"));

        expect(parsed.refusals).toHaveLength(1);
        expect(parsed.refusals[0]!.reason).toContain("BAD?[31mKIND");
        expect(parsed.refusals[0]!.reason).not.toContain("\u001b");
    });

    test("a control character in an echoed SOURCE_CODE becomes ?", async () => {
        const result = await runDryRun(prisma, { mapping: csvOf("SKU,FG,NO\u0007PE,NEW-1") });

        expect(result.refusals).toHaveLength(1);
        expect(result.refusals[0]!.reason).toContain("NO?PE");
        expect(JSON.stringify(result.refusals)).not.toContain("\\u0007");
    });
});

describe("finding 8: an unexpected error exits 3", () => {
    test("a database error prints a safe message and returns 3", async () => {
        const error = spyOn(console, "error").mockImplementation(() => {});
        const broken = { $transaction: async () => { throw new Error("connect ECONNREFUSED postgresql://appuser:s3cret@localhost/x"); } };

        try {
            const code = await main([], { DATABASE_URL: databaseUrl() }, broken as unknown as typeof prisma);

            expect(code).toBe(3);
            const printed = error.mock.calls.map((call) => String(call[0])).join("\n");
            expect(printed).toMatch(/Kesalahan tak terduga/);
            expect(printed).not.toContain("s3cret");
        } finally {
            error.mockRestore();
        }
    });

    test("--help prints every exit code and returns 0", async () => {
        const log = spyOn(console, "log").mockImplementation(() => {});

        try {
            const code = await main(["--help"], {});

            expect(code).toBe(0);
            for (const exit of ["0", "1", "2", "3", "4"]) expect(HELP_TEXT).toMatch(new RegExp(`^\\s+${exit}\\s`, "m"));
            expect(log).toHaveBeenCalledWith(HELP_TEXT);
        } finally {
            log.mockRestore();
        }
    });
});
