import { z } from "zod";
import {
    ProductionRecipeImportGroupSchema,
    ProductionRecipeImportModeSchema,
    ResponseProductionRecipeImportPreviewSchema,
} from "@erp/shared/production/recipe/import/import.schema";

// The contract lives in @erp/shared (H01). This file re-exports it and adds only the backend-only schemas:
// the job payload (J04: ids and counts only) and the Redis snapshot that keeps the item ids (S05).
export * from "@erp/shared/production/recipe/import/import.schema";

export const ProductionRecipeImportJobPayloadSchema = z.object({
    import_id: z.uuid(),
    actor_email: z.string().email(),
    mode: ProductionRecipeImportModeSchema,
    payload_hash: z.string().length(64),
    total_fg: z.number().int().nonnegative(),
    total_rows: z.number().int().nonnegative(),
    orphan_rows: z.number().int().nonnegative(),
});
export type ProductionRecipeImportJobPayloadDTO = z.infer<typeof ProductionRecipeImportJobPayloadSchema>;

// The snapshot keeps the item ids of each group and line. The public preview response strips them.
const SnapshotItemSchema = ProductionRecipeImportGroupSchema.shape.items.element.extend({
    component_item_id: z.string(),
});

export const ProductionRecipeImportSnapshotGroupSchema = ProductionRecipeImportGroupSchema.extend({
    fg_item_id: z.string().nullable(),
    items: z.array(SnapshotItemSchema),
});
export type ProductionRecipeImportSnapshotGroupDTO = z.infer<typeof ProductionRecipeImportSnapshotGroupSchema>;

export const ProductionRecipeImportSnapshotSchema = ResponseProductionRecipeImportPreviewSchema.extend({
    groups: z.array(ProductionRecipeImportSnapshotGroupSchema),
});
export type ProductionRecipeImportSnapshotDTO = z.infer<typeof ProductionRecipeImportSnapshotSchema>;
