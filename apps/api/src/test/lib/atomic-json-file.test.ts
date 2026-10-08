import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { ConflictError, StorageError } from "../../lib/errors.js";
import {
    acquireFileMutex,
    cleanupStaleTempFiles,
    isServerTempFile,
    parseServerTempTag,
    readRevision,
    replaceJsonFile,
    resolveStoragePath,
    STALE_TEMP_MAX_AGE_MS,
    tempFilePath,
} from "../../lib/atomic-json-file.js";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

const roots: string[] = [];
const makeRoot = async (): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), "atj-"));
    roots.push(root);
    return root;
};

afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const write = async (path: string, content: string): Promise<void> => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
};

describe("readRevision", () => {
    test("returns null for a missing file and the sha256 for an existing one", async () => {
        const root = await makeRoot();
        const path = join(root, "sales", "2026-04.json");
        expect(await readRevision(path)).toBeNull();
        await replaceJsonFile(path, Buffer.from("[1]"), async () => {});
        expect(await readRevision(path)).toBe(sha(Buffer.from("[1]")));
    });

    test("rejects a file path instead of swallowing unknown I/O errors", async () => {
        const root = await makeRoot();
        const dir = join(root, "adir");
        await replaceJsonFile(join(dir, "child.json"), Buffer.from("[]"), async () => {});
        await expect(readRevision(dir)).rejects.toThrow(StorageError);
    });
});

describe("resolveStoragePath", () => {
    test("keeps paths under the root and rejects escapes", () => {
        const root = "/var/lib/erp/outlet-json";
        expect(resolveStoragePath(root, "sales", "2026-04.json")).toBe("/var/lib/erp/outlet-json/sales/2026-04.json");
        expect(() => resolveStoragePath(root, "..", "..", "etc", "passwd")).toThrow(StorageError);
    });
});

describe("replaceJsonFile", () => {
    test("first write creates exact bytes and replacement swaps them atomically", async () => {
        const root = await makeRoot();
        const path = join(root, "sales", "2026-04.json");
        await replaceJsonFile(path, Buffer.from('{"a":1}'), async () => {});
        expect(await readFile(path, "utf8")).toBe('{"a":1}');
        await replaceJsonFile(path, Buffer.from('[{"b":2}]'), async () => {});
        expect(await readFile(path, "utf8")).toBe('[{"b":2}]');

        const names = await readdir(join(root, "sales"));
        expect(names.filter(isServerTempFile)).toHaveLength(0);
    });

    test("a failed lease guard preserves the previous bytes and cleans the temp", async () => {
        const root = await makeRoot();
        const path = join(root, "sales", "2026-04.json");
        await replaceJsonFile(path, Buffer.from("old"), async () => {});
        await expect(
            replaceJsonFile(path, Buffer.from("new"), async () => {
                throw new ConflictError("lease lost");
            }),
        ).rejects.toThrow(ConflictError);
        expect(await readFile(path, "utf8")).toBe("old");
        const names = await readdir(join(root, "sales"));
        expect(names.filter(isServerTempFile)).toHaveLength(0);
    });
});

describe("filesystem mutex", () => {
    test("competing orphan recoveries grant only one owner", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const child = Bun.spawn(["sleep", "0"]);
        await child.exited;
        await write(lockPath, JSON.stringify({ pid: child.pid, token: "orphan" }));
        await write(`${lockPath}.recovery`, JSON.stringify({ pid: child.pid, token: "dead-recovery" }));
        const results = await Promise.allSettled([acquireFileMutex(lockPath), acquireFileMutex(lockPath)]);
        try {
            expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
            for (const result of results) {
                if (result.status === "rejected") expect(result.reason).toBeInstanceOf(ConflictError);
            }
        } finally {
            for (const result of results) {
                if (result.status === "fulfilled") await result.value.release();
            }
        }
    });

    test("reclaims a dead recovery owner before recovering the main lock", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const child = Bun.spawn(["sleep", "0"]);
        await child.exited;
        await write(lockPath, JSON.stringify({ pid: child.pid, token: "orphan" }));
        await write(`${lockPath}.recovery`, JSON.stringify({ pid: child.pid, token: "dead-recovery" }));
        const mutex = await acquireFileMutex(lockPath);
        expect(await readRevision(`${lockPath}.recovery`)).toBeNull();
        await mutex.release();
        expect(await readRevision(lockPath)).toBeNull();
    });

    test("a live recovery owner blocks reclamation", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const child = Bun.spawn(["sleep", "0"]);
        await child.exited;
        await write(lockPath, JSON.stringify({ pid: child.pid, token: "orphan" }));
        const recovery = JSON.stringify({ pid: process.pid, token: "live-recovery" });
        await write(`${lockPath}.recovery`, recovery);
        await expect(acquireFileMutex(lockPath)).rejects.toThrow(ConflictError);
        expect(await readFile(`${lockPath}.recovery`, "utf8")).toBe(recovery);
    });

    test("acquire then release round-trips; a live owner blocks a second acquire", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const mutex = await acquireFileMutex(lockPath);
        await expect(acquireFileMutex(lockPath)).rejects.toThrow(ConflictError);
        await mutex.release();
        expect(await readRevision(lockPath)).toBeNull();
    });

    test("a stale owner cannot release a newer owner's lock", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const mutex = await acquireFileMutex(lockPath);
        await write(lockPath, JSON.stringify({ pid: process.pid, token: "newer-owner" }));
        await mutex.release();
        const metadata = JSON.parse(await readFile(lockPath, "utf8")) as { token: string };
        expect(metadata.token).toBe("newer-owner");
    });

    test("unreadable or missing metadata fails closed", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        await write(lockPath, "not-json");
        await expect(acquireFileMutex(lockPath)).rejects.toThrow(ConflictError);
    });

    test("reclaims only when the owner PID is proven dead", async () => {
        const root = await makeRoot();
        const lockPath = join(root, ".locks", "SALES-2026-04.lock");
        const child = Bun.spawn(["sleep", "0"]);
        await child.exited;
        await write(lockPath, JSON.stringify({ pid: child.pid, token: "orphan" }));
        const mutex = await acquireFileMutex(lockPath);
        const metadata = JSON.parse(await readFile(lockPath, "utf8")) as { pid: number };
        expect(metadata.pid).toBe(process.pid);
        await mutex.release();
    });
});

describe("cleanupStaleTempFiles", () => {
    test("removes aged orphans but preserves fresh and protected temps and non-temp files", async () => {
        const root = await makeRoot();
        const target = join(root, "sales", "2026-04.json");
        const freshTag = "sales-2026-04";
        const fresh = tempFilePath(target, freshTag);
        const aged = tempFilePath(target, freshTag);
        const protectedAged = tempFilePath(target, "sales-2026-05");
        const unknown = join(root, "sales", "keep.json");
        for (const path of [fresh, aged, protectedAged, unknown]) {
            await write(path, "x");
        }
        const old = new Date(Date.now() - STALE_TEMP_MAX_AGE_MS - 60_000);
        for (const path of [aged, protectedAged, unknown]) await utimes(path, old, old);

        expect(isServerTempFile(basename(fresh))).toBe(true);
        expect(parseServerTempTag(basename(aged))).toBe(freshTag);

        const removed = await cleanupStaleTempFiles(join(root, "sales"), {
            isProtected: async (tag) => tag === "sales-2026-05",
        });
        expect(removed).toEqual([basename(aged)]);
        expect(await stat(fresh).then(() => true)).toBe(true);
        expect(await stat(protectedAged).then(() => true)).toBe(true);
        expect(await stat(unknown).then(() => true)).toBe(true);
        expect(await stat(aged).catch(() => null)).toBeNull();
    });

    test("a missing directory is a no-op", async () => {
        expect(await cleanupStaleTempFiles("/tmp/does-not-exist-atj-xyz")).toEqual([]);
    });
});
