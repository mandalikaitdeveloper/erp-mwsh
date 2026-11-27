import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import {
    ItemIssuanceImportCacheSchema,
    StoredItemIssuanceImportStatusSchema,
    type ItemIssuanceImportCache,
    type StoredItemIssuanceImportStatus,
} from "./import.schema.js";

// Redis keys of one import. The preview and the status stay one hour (flow.md → Import).
export const ISSUANCE_IMPORT_PREVIEW_PREFIX = "item-issuance-import:preview";
export const ISSUANCE_IMPORT_STATUS_PREFIX = "item-issuance-import:status";
export const ISSUANCE_IMPORT_TTL_SECONDS = 3_600;
export const issuanceImportLockKey = (importId: string): string => `item-issuance-import:${importId}`;

// A value that fails its schema reads as an expired session, never as an unchecked cast.
export const readIssuanceImportPreview = async (importId: string, ownerEmail: string): Promise<ItemIssuanceImportCache | null> => {
    const raw = await ImportCacheService.get<unknown>(ISSUANCE_IMPORT_PREVIEW_PREFIX, importId, ownerEmail);
    if (raw === null) return null;
    const parsed = ItemIssuanceImportCacheSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

export const readIssuanceImportStatus = async (importId: string, ownerEmail: string): Promise<StoredItemIssuanceImportStatus | null> => {
    const raw = await ImportCacheService.get<unknown>(ISSUANCE_IMPORT_STATUS_PREFIX, importId, ownerEmail);
    if (raw === null) return null;
    const parsed = StoredItemIssuanceImportStatusSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
};

export const writeIssuanceImportStatus = (importId: string, ownerEmail: string, stored: StoredItemIssuanceImportStatus): Promise<void> =>
    ImportCacheService.save(ISSUANCE_IMPORT_STATUS_PREFIX, importId, stored, ownerEmail, ISSUANCE_IMPORT_TTL_SECONDS);

// `SET NX`: the first execute of an import creates the status, every repeat finds it (AB5, S11).
// The value has the envelope of `ImportCacheService`, so `readIssuanceImportStatus` reads it.
export const createIssuanceImportStatus = async (
    importId: string,
    ownerEmail: string,
    stored: StoredItemIssuanceImportStatus,
): Promise<boolean> =>
    (await redisClient.set(
        `${ISSUANCE_IMPORT_STATUS_PREFIX}:${importId}`,
        JSON.stringify({ owner: ownerEmail, data: stored }),
        "EX",
        ISSUANCE_IMPORT_TTL_SECONDS,
        "NX",
    )) === "OK";

export const removeIssuanceImportStatus = (importId: string): Promise<void> =>
    ImportCacheService.remove(ISSUANCE_IMPORT_STATUS_PREFIX, importId);
