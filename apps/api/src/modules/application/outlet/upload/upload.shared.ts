import { z } from "zod";
import { redisClient } from "../../../../config/redis.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    OUTLET_UPLOAD_PREVIEW_TTL_SECONDS,
    OutletUploadKindSchema,
    OutletUploadRowSchema,
    OutletUploadSummarySchema,
    ResponseOutletUploadInvalidSchema,
    ResponseOutletUploadPreviewSchema,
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
    owner: z.string().min(1),
    preview: ResponseOutletUploadPreviewSchema,
    rows: z.array(OutletUploadRowSchema),
    invalid: z.array(ResponseOutletUploadInvalidSchema),
    output_hash: z.string().regex(REVISION_PATTERN, "Output hash tidak valid"),
});
export type UploadPreviewSession = z.infer<typeof UploadPreviewSessionSchema>;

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

export const readPreviewSession = async (uploadId: string): Promise<UploadPreviewSession | null> => {
    const raw = await redisClient.get(previewSessionKey(uploadId));
    if (!raw) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new BadRequestError("Sesi preview tidak valid", "INVALID_PREVIEW_CACHE");
    }
    const result = UploadPreviewSessionSchema.safeParse(parsed);
    if (!result.success) throw new BadRequestError("Sesi preview tidak valid", "INVALID_PREVIEW_CACHE");
    return result.data;
};

/** Missing, wrong owner or wrong kind are all 404 — never reveal another actor's session. */
export const readOwnedPreviewSession = async (
    uploadId: string,
    actorEmail: string,
    kind: OutletUploadKindDTO,
): Promise<UploadPreviewSession> => {
    const session = await readPreviewSession(uploadId);
    if (!session || session.owner !== actorEmail || session.preview.kind !== kind) {
        throw new NotFoundError("Preview tidak ditemukan atau sudah kadaluarsa");
    }
    return session;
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
