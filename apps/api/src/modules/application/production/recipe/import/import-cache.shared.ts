import { z } from "zod";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { ProductionRecipeImportSnapshotSchema, type ProductionRecipeImportSnapshotDTO } from "./import.schema.js";

// The preview snapshot lives in Redis for the owner only (flow.md → Import, step 1). It is gzip-compressed.
export const PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX = "production-recipe:import";
const PREVIEW_TTL_SECONDS = 300;
const CompressedSnapshotSchema = z.object({ encoding: z.literal("gzip-base64"), payload: z.string() });

export const saveImportSnapshot = async (snapshot: ProductionRecipeImportSnapshotDTO, actorEmail: string): Promise<void> => {
    const compressed = Bun.gzipSync(Buffer.from(JSON.stringify(snapshot)));
    await ImportCacheService.save(
        PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX,
        snapshot.import_id,
        { encoding: "gzip-base64", payload: Buffer.from(compressed).toString("base64") },
        actorEmail,
        PREVIEW_TTL_SECONDS,
    );
};

/** The snapshot of the owner, or null for another owner and for an expired session (AB6). */
export const getImportSnapshot = async (importId: string, actorEmail: string): Promise<ProductionRecipeImportSnapshotDTO | null> => {
    const cached: unknown = await ImportCacheService.get<unknown>(PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX, importId, actorEmail);
    if (!cached) return null;
    const compressed = CompressedSnapshotSchema.parse(cached);
    const decoded: unknown = JSON.parse(Buffer.from(Bun.gunzipSync(Buffer.from(compressed.payload, "base64"))).toString("utf8"));
    return ProductionRecipeImportSnapshotSchema.parse(decoded);
};

/** Keeps the snapshot for one hour after execute, so the status can read its orphan rows (flow.md → Guarantees). */
export const extendImportSnapshot = (importId: string, ttlSeconds: number): Promise<void> =>
    ImportCacheService.extendTTL(PRODUCTION_RECIPE_IMPORT_CACHE_PREFIX, importId, ttlSeconds);
