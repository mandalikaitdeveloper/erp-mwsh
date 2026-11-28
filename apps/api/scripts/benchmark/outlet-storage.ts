/**
 * Outlet JSON storage owned by the benchmark run (ADR 0020 §4, BR1, AB1). The run never reads or
 * writes the `OUTLET_JSON_STORAGE_DIR` that the environment had: it creates a new directory under the
 * OS temp directory, points the variable at it (the storage module reads `process.env` first,
 * `src/lib/outlet-json-storage.ts:15`), and removes it in `restore()`.
 */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const PREFIX = "bench-outlet-";
/** Directories that this process created and has not restored yet. */
const owned = new Set<string>();

export type OwnedOutletStorage = { dir: string; restore: () => Promise<void> };

/** Stops the run before any write when the owned directory already holds a file (AC2). */
export async function assertEmptyOwnedDirectory(dir: string): Promise<void> {
    const entries = await readdir(dir);
    if (entries.length > 0) throw new Error(`The benchmark outlet storage ${dir} is not empty; stop before any write`);
}

/** Throws unless `OUTLET_JSON_STORAGE_DIR` points at a directory this run owns (BR1). Outlet flows call it before any request. */
export function requireOwnedOutletStorage(): void {
    const current = process.env.OUTLET_JSON_STORAGE_DIR;
    if (!current || !owned.has(current)) {
        throw new Error("The outlet flows need the owned outlet storage of this run (createOwnedOutletStorage, ADR 0020 §4)");
    }
}

export async function createOwnedOutletStorage(): Promise<OwnedOutletStorage> {
    const root = resolve(tmpdir());
    const dir = await mkdtemp(join(root, PREFIX));
    await assertEmptyOwnedDirectory(dir);
    const previous = process.env.OUTLET_JSON_STORAGE_DIR;
    process.env.OUTLET_JSON_STORAGE_DIR = dir;
    owned.add(dir);
    return {
        dir,
        restore: async () => {
            owned.delete(dir);
            if (previous === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
            else process.env.OUTLET_JSON_STORAGE_DIR = previous;
            // Remove only the directory this run created.
            if (dirname(dir) === root && basename(dir).startsWith(PREFIX)) await rm(dir, { recursive: true, force: true });
        },
    };
}
