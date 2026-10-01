import { z } from "zod";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { RecipeImportSnapshotSchema, type RecipeImportSnapshotDTO } from "./import.schema.js";

export const RECIPE_IMPORT_CACHE_PREFIX = "recipe:import";
const CompressedSnapshotSchema = z.object({ encoding: z.literal("gzip-base64"), payload: z.string() });

export const saveRecipeImportSnapshot = async (snapshot: RecipeImportSnapshotDTO, actorEmail: string, ttl = 300): Promise<void> => {
  const compressed = Bun.gzipSync(Buffer.from(JSON.stringify(snapshot)));
  await ImportCacheService.save(RECIPE_IMPORT_CACHE_PREFIX, snapshot.import_id, {
    encoding: "gzip-base64", payload: Buffer.from(compressed).toString("base64"),
  }, actorEmail, ttl);
};

export const getRecipeImportSnapshot = async (importId: string, actorEmail: string): Promise<RecipeImportSnapshotDTO | null> => {
  const cached: unknown = await ImportCacheService.get<unknown>(RECIPE_IMPORT_CACHE_PREFIX, importId, actorEmail);
  if (!cached) return null;
  const compressed = CompressedSnapshotSchema.safeParse(cached);
  // Retained previews created before this change remain usable for their short TTL.
  if (!compressed.success) return RecipeImportSnapshotSchema.parse(cached);
  const decoded: unknown = JSON.parse(Buffer.from(Bun.gunzipSync(Buffer.from(compressed.data.payload, "base64"))).toString("utf8"));
  return RecipeImportSnapshotSchema.parse(decoded);
};
