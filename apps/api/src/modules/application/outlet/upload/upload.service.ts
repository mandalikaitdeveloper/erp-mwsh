import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import prisma from "../../../../config/prisma.js";
import { acquireFileMutex, cleanupStaleTempFiles, readRevision, replaceJsonFile } from "../../../../lib/atomic-json-file.js";
import { BadRequestError, ConflictError, PayloadTooLargeError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import {
    OUTLET_UPLOAD_MAX_FILE_BYTES,
    OUTLET_UPLOAD_MAX_ROWS,
    ResponseOutletUploadDetailSchema,
    type OutletUploadKindDTO,
    type OutletUploadRowDTO,
    type QueryOutletUploadDTO,
    type RequestOutletUploadDTO,
    type ResponseOutletUploadDTO,
    type ResponseOutletUploadDetailDTO,
    type ResponseOutletUploadPreviewDTO,
} from "./upload.schema.js";
import {
    PreparedUploadSchema,
    acquireRedisLease,
    assertRedisLeaseOwned,
    buildPreviewSession,
    getInvalidPreviewPage,
    getOutletStorageRoot,
    periodLockTag,
    periodLockKey,
    readOwnedPreviewSession,
    readOwnedUploadState,
    releaseRedisLease,
    resolveOutletLockPath,
    resolveOutletPeriodPath,
    savePreviewSession,
    saveUploadReceipt,
    sessionLockKey,
    startLeaseHeartbeat,
    type LeaseHeartbeat,
    type PreparedUpload,
    type RedisLease,
    type UploadPreviewSession,
} from "./upload.shared.js";
import {
    hashUploadOutput,
    mergeUploadRows,
    resolveUploadPeriod,
    serializeUploadRows,
    validateUploadRows,
} from "./upload.utils.js";

const parseUploadText = (text: string): unknown[] => {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new BadRequestError("File bukan JSON yang valid", "INVALID_JSON_FORMAT");
    }
    if (!Array.isArray(parsed)) throw new BadRequestError("Root JSON harus berupa array", "INVALID_JSON_ROOT");
    if (parsed.length === 0) throw new BadRequestError("File JSON kosong", "INVALID_JSON_EMPTY");
    if (parsed.length > OUTLET_UPLOAD_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${OUTLET_UPLOAD_MAX_ROWS} baris`);
    }
    return parsed;
};

const LOOKUP_CHUNK = 1000;

// S10 BR1: an outlet is live; a product code is the SKU of an FG item that is not in Trash, in any status.
// Lookups run 1000 codes per query, so 50k distinct codes never make one query per code (D09).
const loadAvailableMasters = async (outletCodes: string[], productCodes: string[]) => {
    const availableOutlets = new Set<string>();
    const availableProducts = new Set<string>();
    for (let offset = 0; offset < Math.max(outletCodes.length, productCodes.length); offset += LOOKUP_CHUNK) {
        const [outlets, items] = await Promise.all([
            prisma.outlet.findMany({ where: { code: { in: outletCodes.slice(offset, offset + LOOKUP_CHUNK) }, deleted_at: null }, select: { code: true } }),
            prisma.item.findMany({ where: { sku: { in: productCodes.slice(offset, offset + LOOKUP_CHUNK) }, type: "FG", deleted_at: null }, select: { sku: true } }),
        ]);
        for (const row of outlets) availableOutlets.add(row.code);
        for (const row of items) availableProducts.add(row.sku);
    }
    return { availableOutlets, availableProducts };
};

/**
 * Structural validation + master matching + deterministic merge. Reads no active
 * file — the public `preview` orchestration layers file hashing on top.
 */
export const prepareUpload = async (kind: OutletUploadKindDTO, file: File): Promise<PreparedUpload> => {
    if (file.size > OUTLET_UPLOAD_MAX_FILE_BYTES) {
        throw new PayloadTooLargeError("File melebihi batas maksimum 10 MiB");
    }

    const rawRows = parseUploadText(await file.text());
    const { validRows, invalidRows, periods } = validateUploadRows(rawRows);
    const period = resolveUploadPeriod(periods);

    const outletCodes = [...new Set(validRows.map((item) => item.row.outlet_code))];
    const productCodes = [...new Set(validRows.map((item) => item.row.product_code))];
    const { availableOutlets, availableProducts } = await loadAvailableMasters(outletCodes, productCodes);

    const masterRows: OutletUploadRowDTO[] = [];
    for (const item of validRows) {
        const reasons: string[] = [];
        if (!availableOutlets.has(item.row.outlet_code)) reasons.push(`Outlet '${item.row.outlet_code}' tidak ditemukan`);
        if (!availableProducts.has(item.row.product_code)) reasons.push(`Produk '${item.row.product_code}' tidak ditemukan`);
        if (reasons.length === 0) {
            masterRows.push(item.row);
            continue;
        }
        invalidRows.push({
            row_number: item.row_number,
            outlet_code: item.row.outlet_code,
            product_code: item.row.product_code,
            date: item.row.date,
            reasons,
        });
    }
    if (masterRows.length === 0) throw new BadRequestError("Tidak ada baris valid untuk disimpan", "NO_VALID_ROWS");

    const rows = mergeUploadRows(masterRows);
    const totalQuantity = rows.reduce((sum, row) => {
        const next = sum + row.quantity;
        if (!Number.isFinite(next)) throw new BadRequestError("Total quantity tidak valid", "INVALID_QUANTITY_TOTAL");
        return next;
    }, 0);
    invalidRows.sort((a, b) => a.row_number - b.row_number);

    return PreparedUploadSchema.parse({
        kind,
        month: period.month,
        year: period.year,
        original_filename: file.name,
        rows,
        invalid: invalidRows,
        output_hash: hashUploadOutput(serializeUploadRows(rows)),
        summary: {
            total_rows: rawRows.length,
            valid_rows: masterRows.length,
            invalid_rows: invalidRows.length,
            stored_rows: rows.length,
            outlet_count: new Set(rows.map((row) => row.outlet_code)).size,
            product_count: new Set(rows.map((row) => row.product_code)).size,
            total_quantity: totalQuantity,
        },
    });
};

/** Validate + snapshot the active file revision into an owner-bound Redis session. */
export const preview = async (
    kind: OutletUploadKindDTO,
    file: File,
    actorEmail: string,
): Promise<ResponseOutletUploadPreviewDTO> => {
    const prepared = await prepareUpload(kind, file);
    const currentRevision = await readRevision(resolveOutletPeriodPath(kind, prepared.year, prepared.month));
    const uploadId = crypto.randomUUID();
    const session = buildPreviewSession(prepared, {
        upload_id: uploadId,
        owner: actorEmail,
        replaces_existing: currentRevision !== null,
        current_revision: currentRevision,
    });
    await savePreviewSession(uploadId, session);
    return session.preview;
};

/** Owner/kind-scoped preview + paginated invalid report; never exposes valid rows. */
export const getPreview = async (
    kind: OutletUploadKindDTO,
    uploadId: string,
    query: QueryOutletUploadDTO,
    actorEmail: string,
): Promise<ResponseOutletUploadDetailDTO> => {
    const session = await readOwnedPreviewSession(uploadId, actorEmail, kind);
    return ResponseOutletUploadDetailSchema.parse({
        preview: session.preview,
        invalid: getInvalidPreviewPage(session, query),
    });
};

const revalidateMaster = async (rows: OutletUploadRowDTO[]): Promise<void> => {
    const outletCodes = [...new Set(rows.map((row) => row.outlet_code))];
    const productCodes = [...new Set(rows.map((row) => row.product_code))];
    const { availableOutlets, availableProducts } = await loadAvailableMasters(outletCodes, productCodes);
    if (rows.some((row) => !availableOutlets.has(row.outlet_code) || !availableProducts.has(row.product_code))) {
        throw new ConflictError("Master berubah sejak preview, buat preview ulang");
    }
};

const finalizeReceipt = async (
    uploadId: string,
    session: UploadPreviewSession,
    revision: string,
    replaced: boolean,
): Promise<ResponseOutletUploadDTO> => {
    const result: ResponseOutletUploadDTO = {
        upload_id: uploadId,
        kind: session.preview.kind,
        month: session.preview.month,
        year: session.preview.year,
        stored_rows: session.preview.summary.stored_rows,
        invalid_rows: session.preview.summary.invalid_rows,
        replaced,
        revision,
        saved_at: new Date(),
    };
    await saveUploadReceipt(
        uploadId,
        { state: "receipt", owner: session.owner, kind: session.preview.kind, result },
        session.preview.expires_at,
    );
    return result;
};

/**
 * Commit the previewed rows: session → period Redis lease, filesystem mutex,
 * revision/master recheck, atomic rename, then a minimal replay receipt.
 */
export const execute = async (
    kind: OutletUploadKindDTO,
    body: RequestOutletUploadDTO,
    actorEmail: string,
): Promise<ResponseOutletUploadDTO> => {
    const uploadId = body.upload_id;
    const initial = await readOwnedUploadState(uploadId, actorEmail, kind);
    if (initial.state === "receipt") return initial.result;

    const sessionLease = await acquireRedisLease(sessionLockKey(uploadId));
    let periodLease: RedisLease | undefined;
    let heartbeat: LeaseHeartbeat | undefined;
    let mutex: Awaited<ReturnType<typeof acquireFileMutex>> | undefined;
    try {
        const { year, month } = initial.preview;
        periodLease = await acquireRedisLease(periodLockKey(kind, year, month));
        heartbeat = startLeaseHeartbeat(periodLease);
        mutex = await acquireFileMutex(resolveOutletLockPath(kind, year, month));

        const current = await readOwnedUploadState(uploadId, actorEmail, kind);
        if (current.state === "receipt") return current.result;

        const path = resolveOutletPeriodPath(kind, year, month);
        const bytes = Buffer.from(serializeUploadRows(current.rows));
        const expectedHash = current.output_hash;
        const currentRevision = await readRevision(path);

        // Recovery: a prior attempt already committed these exact bytes.
        if (currentRevision === expectedHash) {
            // Matching bytes already present at preview time do not prove a prior commit.
            if (currentRevision === current.preview.current_revision) {
                await revalidateMaster(current.rows);
            }
            return await finalizeReceipt(uploadId, current, expectedHash, true);
        }
        if (currentRevision !== current.preview.current_revision) {
            throw new ConflictError("Data aktif sudah berubah, buat preview ulang");
        }
        await revalidateMaster(current.rows);

        const assertLease = async (): Promise<void> => {
            heartbeat!.assertHealthy();
            await assertRedisLeaseOwned(periodLease!);
        };
        await replaceJsonFile(path, bytes, assertLease, { tempTag: periodLockTag(kind, year, month) });

        const storageRoot = getOutletStorageRoot();
        await cleanupStaleTempFiles(dirname(path), {
            isProtected: (tag) => existsSync(resolve(storageRoot, ".locks", `${tag}.lock`)),
        }).catch(() => []);

        return await finalizeReceipt(uploadId, current, expectedHash, currentRevision !== null);
    } finally {
        if (mutex) await mutex.release().catch(() => {});
        if (heartbeat) {
            try {
                await heartbeat.stop();
            } catch (error) {
                logger.error("Lease heartbeat stopped with failure", { error, uploadId });
            }
        }
        if (periodLease) await releaseRedisLease(periodLease).catch(() => {});
        await releaseRedisLease(sessionLease).catch(() => {});
    }
};
