import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import {
    ProductionRecipeImportJobPayloadSchema,
    ProductionRecipeImportSnapshotSchema,
    ResponseProductionRecipeImportPreviewSchema,
    ResponseProductionRecipeImportResultSchema,
    ResponseProductionRecipeImportStatusSchema,
    ResponseEnqueueProductionRecipeImportSchema,
    type ProductionRecipeImportModeDTO,
    type ProductionRecipeImportSnapshotDTO,
    type ResponseEnqueueProductionRecipeImportDTO,
    type ResponseProductionRecipeImportPreviewDTO,
    type ResponseProductionRecipeImportResultDTO,
    type ResponseProductionRecipeImportStatusDTO,
} from "./import.schema.js";
import { conversionIdsOf, findOpenProdevMembers, readConversionTrees, unitOptionsByComponent } from "../../../../../lib/recipe-write.js";
import { parseProductionRecipeCsv } from "./import-parse.shared.js";
import {
    applyRecipeLoops,
    candidateComponentIds,
    candidateFgIds,
    classifyImportRows,
    toSnapshotGroups,
    type ImportItem,
    type StoredRecipeEdge,
} from "./import-classify.shared.js";
import { getImportSnapshot, extendImportSnapshot, saveImportSnapshot, PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX } from "./import-cache.shared.js";
import { getImportResult } from "./import-result.service.js";
import { FAILED_IMPORT_REASON, jobStateOf, progressOf } from "./import-status.shared.js";
import { enqueueProductionRecipeImport, productionRecipeImportQueue } from "./queue/recipe-import.queue.js";

// Preview, execute, and status of the recipe import (docs/modules/production/recipe/flow.md → Import).
// The worker that writes the rows comes in a later task. Execute only queues the job.

const PREFIX = PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX;
const REQUEST_MARKER_TTL_SECONDS = 3_600;
const LOCK_TTL_SECONDS = 60;
const SNAPSHOT_AFTER_EXECUTE_TTL_SECONDS = 3_600;
// A second request that finds the lock busy waits this long for the first request to enqueue (AB3).
const LOCK_WAIT_STEPS = 20;
const LOCK_WAIT_MS = 50;

const SESSION_NOT_FOUND = "Sesi import tidak ditemukan atau sudah kedaluwarsa";
const ALREADY_EXECUTED = "Import sudah pernah dijalankan; unggah file baru untuk operasi berikutnya";

/** Stored lines that the loop check reads: the lines reachable from the components, except lines of the replaced FG items (BR34). */
const readStoredEdges = async (replacedFgIds: string[], componentIds: string[]): Promise<StoredRecipeEdge[]> => {
    if (componentIds.length === 0) return [];
    return prisma.$queryRaw<StoredRecipeEdge[]>`
        WITH RECURSIVE reach(id, recipe_item_id, component_item_id) AS (
            SELECT l.id, l.recipe_item_id, l.component_item_id
            FROM production_recipe_lines l
            WHERE l.recipe_item_id = ANY(${componentIds}::text[])
              AND NOT (l.recipe_item_id = ANY(${replacedFgIds}::text[]))
            UNION
            SELECT l.id, l.recipe_item_id, l.component_item_id
            FROM production_recipe_lines l
            JOIN reach r ON l.recipe_item_id = r.component_item_id
            WHERE NOT (l.recipe_item_id = ANY(${replacedFgIds}::text[]))
        )
        SELECT r.recipe_item_id AS from_id, rp.sku AS from_sku, r.component_item_id AS to_id, cp.sku AS to_sku
        FROM reach r
        JOIN items rp ON rp.id = r.recipe_item_id
        JOIN items cp ON cp.id = r.component_item_id`;
};

// The fingerprint of the resolved groups: JSON tuples, never a delimited text (L267, api.md → CSV and import format).
const fingerprint = (snapshot: ProductionRecipeImportSnapshotDTO): string =>
    new Bun.CryptoHasher("sha256")
        .update(JSON.stringify({
            groups: snapshot.groups.map((group) => [
                group.fg_item_id,
                group.fg_sku,
                group.items.map((line) => [line.component_item_id, line.rm_sku, line.quantity, line.unit_id, line.use_size_calc, line.row_number]),
                group.errors,
                group.warnings,
            ]),
            orphan_errors: snapshot.orphan_errors,
        }))
        .digest("hex");

/** POST preview: parses the file, checks each row, and stores the snapshot for the caller (BR16–BR18, BR29, BR34). */
export const preview = async (buffer: Buffer, actorEmail: string): Promise<ResponseProductionRecipeImportPreviewDTO> => {
    const csv = parseProductionRecipeCsv(buffer);
    const skus = [...new Set(csv.rows.flatMap((row) => [row.values["FG SKU"]?.trim() ?? "", row.values["RM SKU"]?.trim() ?? ""]))]
        .filter((sku) => sku.length > 0);
    // One read for every SKU of the file (D09): the items of the file, FG and RM alike.
    const items = await prisma.item.findMany({
        where: { sku: { in: skus } },
        select: {
            id: true,
            sku: true,
            type: true,
            status: true,
            deleted_at: true,
            is_others: true,
            plan_purchase: true,
            unit_id: true,
            unit_conversion_id: true,
            unit: { select: { name: true } },
        },
    });
    const itemsBySku = new Map<string, ImportItem>(items.map((item) => [item.sku, item]));

    // BR45: one read of the conversions and levels of the RM SKUs of the file (D09), then the unit options per component.
    const rmSkus = new Set(csv.rows.map((row) => row.values["RM SKU"]?.trim() ?? ""));
    const components = items.filter((item) => rmSkus.has(item.sku));
    const unitOptions = unitOptionsByComponent(components, await readConversionTrees(prisma, conversionIdsOf(components)));

    // S9a BR14: one read of the FG items of the file that an OPEN Projection manages (D09).
    const managed = await findOpenProdevMembers(prisma, items.filter((item) => item.type === "FG").map((item) => item.id));
    const classification = classifyImportRows(csv.rows, itemsBySku, unitOptions, managed);
    const stored = await readStoredEdges(candidateFgIds(classification), candidateComponentIds(classification));
    applyRecipeLoops(classification, stored);

    const groups = toSnapshotGroups(classification);
    const validFg = groups.filter((group) => group.errors.length === 0).length;
    const snapshot = ProductionRecipeImportSnapshotSchema.parse({
        import_id: crypto.randomUUID(),
        payload_hash: "0".repeat(64),
        total_fg: groups.length,
        total_rows: classification.rows.length,
        valid_fg: validFg,
        invalid_fg: groups.length - validFg,
        orphan_rows: classification.orphan_errors.length,
        warning_rows: classification.rows.filter((row) => row.status === "warning").length,
        rows: classification.rows,
        groups,
        orphan_errors: classification.orphan_errors,
    });
    snapshot.payload_hash = fingerprint(snapshot);
    await saveImportSnapshot(snapshot, actorEmail);
    return ResponseProductionRecipeImportPreviewSchema.parse(snapshot);
};

/** GET preview: the stored preview of the caller. Another caller or an expired session answers 404 (AB6). */
export const getPreview = async (importId: string, actorEmail: string): Promise<ResponseProductionRecipeImportPreviewDTO> => {
    const snapshot = await getImportSnapshot(importId, actorEmail);
    if (!snapshot) throw new NotFoundError(SESSION_NOT_FOUND);
    return ResponseProductionRecipeImportPreviewSchema.parse(snapshot);
};

const requestMarkerKey = (importId: string): string => `${PREFIX}:request:${importId}`;
const lockKey = (importId: string): string => `${PREFIX}:lock:${importId}`;

// Deletes the key only while it still holds the value of this request (compare-and-delete).
const COMPARE_AND_DELETE = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";
const deleteIfHolds = (key: string, value: string): Promise<unknown> => redisClient.eval(COMPARE_AND_DELETE, 1, key, value);

const ownsRequestMarker = async (importId: string, actorEmail: string): Promise<boolean> => {
    const raw = await redisClient.get(requestMarkerKey(importId));
    if (!raw) return false;
    try {
        const marker = JSON.parse(raw) as { actor_email?: unknown };
        return marker.actor_email === actorEmail;
    } catch {
        return false;
    }
};

// The job of an earlier execute of the same session. Another owner, another mode, or a failed job answers an error.
const retainedJobResponse = async (
    importId: string,
    actorEmail: string,
    mode: ProductionRecipeImportModeDTO,
): Promise<ResponseEnqueueProductionRecipeImportDTO | null> => {
    const job = await productionRecipeImportQueue.getJob(importId);
    if (!job) return null;
    const payload = ProductionRecipeImportJobPayloadSchema.parse(job.data);
    if (payload.actor_email !== actorEmail) throw new NotFoundError("Sesi import tidak ditemukan");
    if (payload.mode !== mode) throw new ConflictError("Mode import berbeda dari permintaan sebelumnya");
    const state = jobStateOf(await job.getState());
    if (!state) throw new NotFoundError("Sesi import tidak ditemukan");
    if (state === "failed") throw new BadRequestError("Import gagal dan tidak dapat dijalankan ulang; unggah file baru");
    return ResponseEnqueueProductionRecipeImportSchema.parse({ import_id: importId, state });
};

// A busy lock means another request of the same session is enqueuing. Wait briefly for its job (AB3).
const waitForRetainedJob = async (
    importId: string,
    actorEmail: string,
    mode: ProductionRecipeImportModeDTO,
): Promise<ResponseEnqueueProductionRecipeImportDTO> => {
    for (let step = 0; step < LOCK_WAIT_STEPS; step += 1) {
        await Bun.sleep(LOCK_WAIT_MS);
        const retained = await retainedJobResponse(importId, actorEmail, mode);
        if (retained) return retained;
    }
    throw new ConflictError("Import sedang diproses oleh permintaan lain");
};

// Runs under the lock: the job is queued once, with the id of the import (J02, J03).
const enqueueOnce = async (
    importId: string,
    actorEmail: string,
    mode: ProductionRecipeImportModeDTO,
): Promise<ResponseEnqueueProductionRecipeImportDTO> => {
    const raced = await retainedJobResponse(importId, actorEmail, mode);
    if (raced) return raced;
    if (await ownsRequestMarker(importId, actorEmail)) throw new ConflictError(ALREADY_EXECUTED);
    const snapshot = await getImportSnapshot(importId, actorEmail);
    if (!snapshot) throw new NotFoundError(SESSION_NOT_FOUND);
    if (snapshot.valid_fg === 0) throw new BadRequestError("Tidak ada grup FG valid untuk diimpor");

    const requestMarker = JSON.stringify({ actor_email: actorEmail, mode, payload_hash: snapshot.payload_hash });
    const marker = await redisClient.set(requestMarkerKey(importId), requestMarker, "EX", REQUEST_MARKER_TTL_SECONDS, "NX");
    if (marker !== "OK") throw new ConflictError(ALREADY_EXECUTED);

    try {
        const payload = ProductionRecipeImportJobPayloadSchema.parse({
            import_id: importId,
            actor_email: actorEmail,
            mode,
            payload_hash: snapshot.payload_hash,
            total_fg: snapshot.total_fg,
            total_rows: snapshot.total_rows,
            orphan_rows: snapshot.orphan_rows,
        });
        await extendImportSnapshot(importId, SNAPSHOT_AFTER_EXECUTE_TTL_SECONDS);
        await enqueueProductionRecipeImport(payload);
    } catch (error) {
        // No job exists, so a retry must not answer "already executed" (S11). A failed release keeps the marker until its TTL.
        await deleteIfHolds(requestMarkerKey(importId), requestMarker).catch(() => undefined);
        throw error;
    }
    return ResponseEnqueueProductionRecipeImportSchema.parse({ import_id: importId, state: "queued" });
};

/** POST execute: queues the job once per session. A repeat answers the same job (202); another mode answers 409 (BR20). */
export const execute = async (
    importId: string,
    actorEmail: string,
    mode: ProductionRecipeImportModeDTO,
): Promise<ResponseEnqueueProductionRecipeImportDTO> => {
    const retained = await retainedJobResponse(importId, actorEmail, mode);
    if (retained) return retained;

    const token = crypto.randomUUID();
    const acquired = await redisClient.set(lockKey(importId), token, "EX", LOCK_TTL_SECONDS, "NX");
    if (acquired !== "OK") return waitForRetainedJob(importId, actorEmail, mode);
    try {
        return await enqueueOnce(importId, actorEmail, mode);
    } finally {
        await deleteIfHolds(lockKey(importId), token);
    }
};

// A finished job keeps its result as the return value; a broken value is a conflict, not a 500.
const parseFinishedResult = (returnValue: unknown): ResponseProductionRecipeImportResultDTO => {
    const parsed = ResponseProductionRecipeImportResultSchema.safeParse(returnValue);
    if (!parsed.success) throw new ConflictError("Hasil import selesai tidak valid");
    return parsed.data;
};

/** GET status: the job state, the progress, and the result of the caller's job (api.md → Import status). */
export const getStatus = async (importId: string, actorEmail: string): Promise<ResponseProductionRecipeImportStatusDTO> => {
    const job = await productionRecipeImportQueue.getJob(importId);
    if (!job) throw new NotFoundError("Sesi import tidak ditemukan");
    const payload = ProductionRecipeImportJobPayloadSchema.parse(job.data);
    if (payload.actor_email !== actorEmail) throw new NotFoundError("Sesi import tidak ditemukan");
    const state = jobStateOf(await job.getState());
    if (!state) throw new NotFoundError("Sesi import tidak ditemukan");

    const result = state === "completed"
        ? parseFinishedResult(job.returnvalue)
        : await getImportResult(payload, (await getImportSnapshot(importId, actorEmail))?.orphan_errors ?? []);
    return ResponseProductionRecipeImportStatusSchema.parse({
        import_id: importId,
        state,
        progress: progressOf(state, result.groups.length, payload.total_fg),
        attempts_made: job.attemptsMade,
        failed_reason: state === "failed" ? FAILED_IMPORT_REASON : null,
        result,
    });
};
