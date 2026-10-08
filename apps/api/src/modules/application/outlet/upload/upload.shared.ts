import { randomUUID } from "node:crypto";
import { isAbsolute, resolve, sep } from "node:path";
import { z } from "zod";
import { env } from "../../../../config/env.js";
import { redisClient } from "../../../../config/redis.js";
import { ConflictError, NotFoundError, StorageError, BadRequestError } from "../../../../lib/errors.js";
import { isAbsoluteStorageRoot, resolveStoragePath } from "../../../../lib/atomic-json-file.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    OUTLET_UPLOAD_PREVIEW_TTL_SECONDS,
    OutletUploadKindSchema,
    OutletUploadRowSchema,
    OutletUploadSummarySchema,
    ResponseOutletUploadInvalidSchema,
    ResponseOutletUploadPreviewSchema,
    ResponseOutletUploadSchema,
    type OutletUploadKindDTO,
    type QueryOutletUploadDTO,
    type ResponseOutletUploadInvalidDTO,
    type ResponseOutletUploadPreviewDTO,
} from "./upload.schema.js";

const REVISION_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Internal contract between `prepareUpload` and the public service orchestration.
 * Never crosses the wire; validated so a corrupted intermediate cannot leak.
 */
export const PreparedUploadSchema = z.object({
    kind: OutletUploadKindSchema,
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    original_filename: z.string(),
    rows: z.array(OutletUploadRowSchema),
    invalid: z.array(ResponseOutletUploadInvalidSchema),
    output_hash: z.string().regex(REVISION_PATTERN, "Output hash tidak valid"),
    summary: OutletUploadSummarySchema,
});
export type PreparedUpload = z.infer<typeof PreparedUploadSchema>;

/**
 * Redis session payload. Narrows every cached field with Zod instead of trusting
 * the generic cache helper, so owner/kind/rows cannot be spoofed by stale bytes.
 */
export const UploadPreviewSessionSchema = z.object({
    state: z.literal("preview"),
    owner: z.string().min(1),
    preview: ResponseOutletUploadPreviewSchema,
    rows: z.array(OutletUploadRowSchema),
    invalid: z.array(ResponseOutletUploadInvalidSchema),
    output_hash: z.string().regex(REVISION_PATTERN, "Output hash tidak valid"),
});
export type UploadPreviewSession = z.infer<typeof UploadPreviewSessionSchema>;

/** Minimal replay receipt kept after a commit; bulky rows/invalid reports are dropped. */
export const UploadReceiptSchema = z.object({
    state: z.literal("receipt"),
    owner: z.string().min(1),
    kind: OutletUploadKindSchema,
    result: ResponseOutletUploadSchema,
});
export type UploadReceipt = z.infer<typeof UploadReceiptSchema>;

export const UploadStateSchema = z.discriminatedUnion("state", [UploadPreviewSessionSchema, UploadReceiptSchema]);
export type UploadState = z.infer<typeof UploadStateSchema>;

const PREVIEW_PREFIX = "outlet:json:preview";
export const previewSessionKey = (uploadId: string): string => `${PREVIEW_PREFIX}:${uploadId}`;

export const buildPreviewSession = (
    prepared: PreparedUpload,
    args: {
        upload_id: string;
        owner: string;
        replaces_existing: boolean;
        current_revision: string | null;
        now?: Date;
    },
): UploadPreviewSession => {
    const expires_at = new Date((args.now ?? new Date()).getTime() + OUTLET_UPLOAD_PREVIEW_TTL_SECONDS * 1000);
    const preview: ResponseOutletUploadPreviewDTO = {
        upload_id: args.upload_id,
        kind: prepared.kind,
        month: prepared.month,
        year: prepared.year,
        expires_at,
        original_filename: prepared.original_filename,
        replaces_existing: args.replaces_existing,
        current_revision: args.current_revision,
        summary: prepared.summary,
    };
    return UploadPreviewSessionSchema.parse({
        state: "preview",
        owner: args.owner,
        preview,
        rows: prepared.rows,
        invalid: prepared.invalid,
        output_hash: prepared.output_hash,
    });
};

export const savePreviewSession = async (uploadId: string, session: UploadPreviewSession): Promise<void> => {
    const validated = UploadPreviewSessionSchema.parse(session);
    await redisClient.setex(previewSessionKey(uploadId), OUTLET_UPLOAD_PREVIEW_TTL_SECONDS, JSON.stringify(validated));
};

/** Overwrite the session with a minimal receipt, keeping the preview's remaining TTL. */
export const saveUploadReceipt = async (uploadId: string, receipt: UploadReceipt, expiresAt: Date): Promise<void> => {
    const validated = UploadReceiptSchema.parse(receipt);
    const ttl = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    await redisClient.setex(previewSessionKey(uploadId), ttl, JSON.stringify(validated));
};

export const readUploadState = async (uploadId: string): Promise<UploadState | null> => {
    const raw = await redisClient.get(previewSessionKey(uploadId));
    if (!raw) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new BadRequestError("Sesi preview tidak valid", "INVALID_PREVIEW_CACHE");
    }
    const result = UploadStateSchema.safeParse(parsed);
    if (!result.success) throw new BadRequestError("Sesi preview tidak valid", "INVALID_PREVIEW_CACHE");
    return result.data;
};

export const readPreviewSession = async (uploadId: string): Promise<UploadPreviewSession | null> => {
    const state = await readUploadState(uploadId);
    return state && state.state === "preview" ? state : null;
};

/** Missing, wrong owner or wrong kind are all 404 — never reveal another actor's session. */
export const readOwnedPreviewSession = async (
    uploadId: string,
    actorEmail: string,
    kind: OutletUploadKindDTO,
): Promise<UploadPreviewSession> => {
    const state = await readUploadState(uploadId);
    if (!state || state.state !== "preview" || state.owner !== actorEmail || state.preview.kind !== kind) {
        throw new NotFoundError("Preview tidak ditemukan atau sudah kadaluarsa");
    }
    return state;
};

export const readOwnedUploadState = async (
    uploadId: string,
    actorEmail: string,
    kind: OutletUploadKindDTO,
): Promise<UploadState> => {
    const state = await readUploadState(uploadId);
    const stateKind = state?.state === "preview" ? state.preview.kind : state?.kind;
    if (!state || state.owner !== actorEmail || stateKind !== kind) {
        throw new NotFoundError("Preview tidak ditemukan atau sudah kadaluarsa");
    }
    return state;
};

export const getInvalidPreviewPage = (
    session: UploadPreviewSession,
    query: QueryOutletUploadDTO,
): PaginatedResponse<ResponseOutletUploadInvalidDTO, QueryOutletUploadDTO> => {
    const { skip, take } = GetPagination(Number(query.page), Number(query.take));
    return {
        items: session.invalid.slice(skip, skip + take),
        total: session.invalid.length,
        page: Number(query.page),
        take,
        query,
    };
};

// ─── Redis compare-token lease + heartbeat ─────────────────────────────────

const RENEW_SCRIPT =
    "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end return 0";
const RELEASE_SCRIPT =
    "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0";

export const REDIS_LEASE_TTL_MS = 120_000;
export const REDIS_LEASE_RENEW_MS = 30_000;

export type RedisLease = { key: string; token: string };

export const acquireRedisLease = async (key: string, ttlMs = REDIS_LEASE_TTL_MS): Promise<RedisLease> => {
    const token = randomUUID();
    const result = await redisClient.set(key, token, "PX", ttlMs, "NX");
    if (result !== "OK") throw new ConflictError("Proses lain sedang menyimpan periode ini");
    return { key, token };
};

export const renewRedisLease = async (lease: RedisLease, ttlMs = REDIS_LEASE_TTL_MS): Promise<boolean> => {
    const reply = await redisClient.eval(RENEW_SCRIPT, 1, lease.key, lease.token, String(ttlMs));
    return Number(reply) === 1;
};

export const releaseRedisLease = async (lease: RedisLease): Promise<void> => {
    await redisClient.eval(RELEASE_SCRIPT, 1, lease.key, lease.token);
};

export const assertRedisLeaseOwned = async (lease: RedisLease): Promise<void> => {
    const current = await redisClient.get(lease.key);
    if (current !== lease.token) throw new ConflictError("Lease penyimpanan hilang");
};

export type LeaseHeartbeat = { assertHealthy: () => void; stop: () => Promise<void> };

/** Awaited 30s renewal with observable failures — no floating rejection. */
export const startLeaseHeartbeat = (
    lease: RedisLease,
    intervalMs = REDIS_LEASE_RENEW_MS,
): LeaseHeartbeat => {
    let stopped = false;
    let failure: Error | null = null;
    let chain: Promise<void> = Promise.resolve();
    const timer = setInterval(() => {
        chain = chain
            .then(async () => {
                if (stopped || failure) return;
                const ok = await renewRedisLease(lease).catch((error: unknown) => {
                    failure = error instanceof Error ? error : new Error("Lease renewal gagal");
                    return false;
                });
                if (!ok && !failure) failure = new ConflictError("Lease penyimpanan hilang");
            })
            .catch((error: unknown) => {
                failure = error instanceof Error ? error : new Error("Lease renewal gagal");
            });
    }, intervalMs);
    return {
        assertHealthy: () => {
            if (failure) throw failure;
        },
        stop: async () => {
            stopped = true;
            clearInterval(timer);
            await chain;
            if (failure) throw failure;
        },
    };
};

// ─── Storage configuration + path builders ─────────────────────────────────

const KIND_DIR: Record<OutletUploadKindDTO, string> = { SALES: "sales", BARDAT: "bardat" };
const FORBIDDEN_ROOT_SEGMENTS = ["src", "public", "static", "dist"];

/** Resolve the absolute, persistent storage root; reject missing/relative/app-local roots. */
export const getOutletStorageRoot = (): string => {
    const configured = (process.env.OUTLET_JSON_STORAGE_DIR ?? env.OUTLET_JSON_STORAGE_DIR ?? "").trim();
    if (configured.length === 0) throw new StorageError("Konfigurasi storage OUTLET_JSON_STORAGE_DIR belum diatur");
    if (!isAbsoluteStorageRoot(configured)) throw new StorageError("Konfigurasi storage OUTLET_JSON_STORAGE_DIR harus absolute");
    const resolved = resolve(configured);
    const cwd = resolve(process.cwd());
    for (const segment of FORBIDDEN_ROOT_SEGMENTS) {
        const forbidden = resolve(cwd, segment);
        if (resolved === forbidden || resolved.startsWith(forbidden + sep)) {
            throw new StorageError("Konfigurasi storage tidak boleh berada di dalam direktori aplikasi");
        }
    }
    return resolved;
};

export const periodStamp = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;
export const periodLockTag = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    `${kind}-${periodStamp(year, month)}`;

export const resolveOutletPeriodPath = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    resolveStoragePath(getOutletStorageRoot(), KIND_DIR[kind], `${periodStamp(year, month)}.json`);

export const resolveOutletLockPath = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    resolveStoragePath(getOutletStorageRoot(), ".locks", `${periodLockTag(kind, year, month)}.lock`);

const EXECUTE_PREFIX = "outlet:json:execute";
export const sessionLockKey = (uploadId: string): string => `${EXECUTE_PREFIX}:session:${uploadId}`;
export const periodLockKey = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    `${EXECUTE_PREFIX}:period:${periodLockTag(kind, year, month)}`;
