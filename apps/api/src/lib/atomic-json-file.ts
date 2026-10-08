import { createHash, randomUUID } from "node:crypto";
import {
    link,
    mkdir,
    open,
    readFile,
    readdir,
    rename,
    stat,
    unlink,
    type FileHandle,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, resolve, sep } from "node:path";
import { ConflictError, StorageError } from "./errors.js";

/**
 * Generic, path-safe JSON file primitive: SHA-256 revision reads, temp+fsync+
 * atomic-rename replacement, a non-expiring PID-owned filesystem mutex and
 * bounded stale-temp cleanup. No master/business imports.
 */

export type LeaseGuard = () => Promise<void>;

const errorCode = (error: unknown): string | undefined => {
    if (error instanceof Error && "code" in error) {
        const code: unknown = error.code;
        return typeof code === "string" ? code : undefined;
    }
    return undefined;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

const closeQuietly = async (handle: FileHandle): Promise<void> => {
    try {
        await handle.close();
    } catch {
        /* already closed */
    }
};

const unlinkQuietly = async (path: string): Promise<void> => {
    try {
        await unlink(path);
    } catch {
        /* absent or already removed */
    }
};

/** Reject any resolved path that escapes `root`. */
export const resolveStoragePath = (root: string, ...segments: string[]): string => {
    const resolvedRoot = resolve(root);
    const resolved = resolve(resolvedRoot, ...segments);
    if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + sep)) {
        throw new StorageError("Path penyimpanan tidak valid");
    }
    return resolved;
};

/** SHA-256 of the active file; ENOENT is the only "missing" signal. */
export const readRevision = async (path: string): Promise<string | null> => {
    try {
        const bytes = await readFile(path);
        return createHash("sha256").update(bytes).digest("hex");
    } catch (error) {
        if (errorCode(error) === "ENOENT") return null;
        throw new StorageError("Gagal membaca file JSON aktif");
    }
};

/** One handle binds size, bytes and caller hash to the same atomic snapshot. */
export const readBoundedFile = async (path: string, maxBytes: number): Promise<Buffer | null> => {
    let handle: FileHandle | undefined;
    try {
        handle = await open(path, "r");
        const info = await handle.stat();
        if (!info.isFile() || info.size > maxBytes) throw new StorageError("Ukuran file JSON aktif tidak valid");
        const chunks: Buffer[] = [];
        let size = 0;
        while (true) {
            const buffer = Buffer.alloc(Math.min(64 * 1024, maxBytes - size + 1));
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
            if (bytesRead === 0) break;
            size += bytesRead;
            if (size > maxBytes) throw new StorageError("Ukuran file JSON aktif tidak valid");
            chunks.push(buffer.subarray(0, bytesRead));
        }
        return Buffer.concat(chunks, size);
    } catch (error) {
        if (errorCode(error) === "ENOENT") return null;
        if (error instanceof StorageError) throw error;
        throw new StorageError("Gagal membaca file JSON aktif");
    } finally {
        if (handle) await closeQuietly(handle);
    }
};

const SERVER_TEMP_PATTERN = /^\..+\.[A-Za-z0-9._-]+\.\d+\.[0-9a-f-]{36}\.tmp$/;

export const isServerTempFile = (name: string): boolean => SERVER_TEMP_PATTERN.test(name);

export const parseServerTempTag = (name: string): string | null => {
    if (!SERVER_TEMP_PATTERN.test(name)) return null;
    const parts = name.slice(1, -".tmp".length).split(".");
    if (parts.length < 4) return null;
    return parts[parts.length - 3]!;
};

export const tempFilePath = (targetPath: string, tag: string): string =>
    resolve(dirname(targetPath), `.${basename(targetPath)}.${tag}.${process.pid}.${randomUUID()}.tmp`);

const syncDirectory = async (dir: string): Promise<void> => {
    try {
        const handle = await open(dir, "r");
        try {
            await handle.sync();
        } catch {
            /* directory fsync unsupported on this host */
        } finally {
            await closeQuietly(handle);
        }
    } catch {
        /* opening a directory for fsync is unsupported on this host */
    }
};

/**
 * Write `bytes` to a unique temp in the destination directory, flush+close, run
 * the lease guard, then atomically rename over `path`. A failure before rename
 * leaves the previous bytes untouched; `assertLease` throws (ConflictError) when
 * the caller lost coordination. Directory sync after rename is best-effort.
 */
export const replaceJsonFile = async (
    path: string,
    bytes: Buffer,
    assertLease: LeaseGuard,
    options: { tempTag?: string } = {},
): Promise<void> => {
    const dir = dirname(path);
    const tempPath = tempFilePath(path, options.tempTag ?? "json");
    let handle: FileHandle | undefined;
    try {
        await mkdir(dir, { recursive: true });
        handle = await open(tempPath, "wx", 0o600);
        await handle.writeFile(bytes);
        await handle.sync();
        await closeQuietly(handle);
        handle = undefined;
        await assertLease();
        await rename(tempPath, path);
        await syncDirectory(dir);
    } catch (error) {
        if (handle) await closeQuietly(handle);
        await unlinkQuietly(tempPath);
        if (error instanceof StorageError || error instanceof ConflictError) throw error;
        throw new StorageError("Gagal menyimpan file JSON");
    }
};

// ─── Filesystem mutex (fencing beyond the Redis TTL) ───────────────────────

export type FileMutex = {
    lockPath: string;
    token: string;
    release: () => Promise<void>;
};

type LockMetadata = { pid: number; token: string };

const readLockMetadata = async (lockPath: string): Promise<LockMetadata | null> => {
    try {
        const raw: unknown = JSON.parse(await readFile(lockPath, "utf8"));
        if (!isRecord(raw)) return null;
        if (typeof raw.pid !== "number" || typeof raw.token !== "string") return null;
        return { pid: raw.pid, token: raw.token };
    } catch {
        return null;
    }
};

/** Only ESRCH proves the owner is gone; EPERM/unknown/invalid stay fail-closed. */
const ownerIsAlive = (pid: number): boolean => {
    if (!Number.isInteger(pid) || pid <= 0) return true;
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return errorCode(error) !== "ESRCH";
    }
};

const publishLock = async (path: string, token: string): Promise<boolean> => {
    const tempPath = tempFilePath(path, "mutex");
    let handle: FileHandle | undefined;
    try {
        handle = await open(tempPath, "wx", 0o600);
        await handle.writeFile(JSON.stringify({ pid: process.pid, token, created_at: Date.now() }));
        await handle.sync();
        await closeQuietly(handle);
        handle = undefined;
        // Publish fully initialized metadata atomically; link never replaces an existing owner.
        await link(tempPath, path);
        return true;
    } catch (error) {
        if (errorCode(error) === "EEXIST") return false;
        throw new StorageError("Gagal membuat lock penyimpanan");
    } finally {
        if (handle) await closeQuietly(handle);
        await unlinkQuietly(tempPath);
    }
};

const reclaimOrphanLock = async (lockPath: string): Promise<boolean> => {
    const initial = await readLockMetadata(lockPath);
    if (!initial || ownerIsAlive(initial.pid)) return false;
    const recoveryPath = `${lockPath}.recovery`;
    // Recovery also needs owner metadata so a crash during reclamation is recoverable.
    let recovery: FileMutex;
    try {
        recovery = await acquireFileMutex(recoveryPath);
    } catch (error) {
        if (error instanceof ConflictError) return false;
        throw error;
    }
    try {
        const metadata = await readLockMetadata(lockPath);
        if (!metadata || ownerIsAlive(metadata.pid)) return false;
        await unlinkQuietly(lockPath);
        return true;
    } finally {
        await recovery.release();
    }
};

const releaseFileMutex = async (lockPath: string, token: string): Promise<void> => {
    const metadata = await readLockMetadata(lockPath);
    if (!metadata || metadata.token !== token) return;
    await unlinkQuietly(lockPath);
};

/** Acquire a non-expiring per-period mutex; existing live owner or unreadable metadata → 409. */
export const acquireFileMutex = async (lockPath: string): Promise<FileMutex> => {
    await mkdir(dirname(lockPath), { recursive: true });
    const token = randomUUID();
    for (let attempt = 0; attempt < 2; attempt++) {
        if (await publishLock(lockPath, token)) {
            return { lockPath, token, release: () => releaseFileMutex(lockPath, token) };
        }
        if (attempt === 0 && await reclaimOrphanLock(lockPath)) continue;
        throw new ConflictError("Periode ini sedang disimpan oleh proses lain");
    }
    throw new ConflictError("Periode ini sedang disimpan oleh proses lain");
};

// ─── Stale temp cleanup ────────────────────────────────────────────────────

export const STALE_TEMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Remove only server-generated temp files older than `maxAgeMs` whose period is
 * not protected by a live lease. Never touches active JSON or unknown files.
 */
export const cleanupStaleTempFiles = async (
    dir: string,
    options: {
        maxAgeMs?: number;
        now?: number;
        isProtected?: (tag: string) => boolean | Promise<boolean>;
    } = {},
): Promise<string[]> => {
    const maxAgeMs = options.maxAgeMs ?? STALE_TEMP_MAX_AGE_MS;
    const now = options.now ?? Date.now();
    let entries: string[];
    try {
        entries = await readdir(dir);
    } catch (error) {
        if (errorCode(error) === "ENOENT") return [];
        throw new StorageError("Gagal membaca direktori penyimpanan");
    }

    const removed: string[] = [];
    for (const entry of entries) {
        if (!isServerTempFile(entry)) continue;
        const full = resolveStoragePath(dir, entry);
        let info: Awaited<ReturnType<typeof stat>>;
        try {
            info = await stat(full);
        } catch {
            continue;
        }
        if (!info.isFile()) continue;
        if (now - info.mtimeMs <= maxAgeMs) continue;
        const tag = parseServerTempTag(entry);
        if (tag && options.isProtected && await options.isProtected(tag)) continue;
        try {
            await unlink(full);
            removed.push(entry);
        } catch {
            /* raced with another cleanup */
        }
    }
    return removed;
};

/** True when the path is an absolute directory usable as a storage root. */
export const isAbsoluteStorageRoot = (root: string): boolean => isAbsolute(root);
