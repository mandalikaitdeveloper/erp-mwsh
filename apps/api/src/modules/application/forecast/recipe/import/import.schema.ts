import { z } from "zod";
import {
  RecipeImportIssueSchema,
  RecipeImportModeSchema,
  RecipeImportGroupSchema,
  ResponseFGRecipeImportPreviewSchema,
} from "@erp/shared/forecast/recipe/import/import.schema";

export * from "@erp/shared/forecast/recipe/import/import.schema";

export const FGRecipeImportJobPayloadSchema = z.object({
  import_id: z.uuid(),
  actor_email: z.string().email(),
  mode: RecipeImportModeSchema,
  payload_hash: z.string().length(64),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  orphan_rows: z.number().int().nonnegative(),
  orphan_errors: z.array(RecipeImportIssueSchema),
});
export type FGRecipeImportJobPayloadDTO = z.infer<typeof FGRecipeImportJobPayloadSchema>;

export const RecipeImportSnapshotGroupSchema = RecipeImportGroupSchema.extend({
  fg_id: z.string().nullable(),
  items: z.array(RecipeImportGroupSchema.shape.items.element.extend({ rm_id: z.string() })),
});
export type RecipeImportSnapshotGroupDTO = z.infer<typeof RecipeImportSnapshotGroupSchema>;

export const RecipeImportSnapshotSchema = ResponseFGRecipeImportPreviewSchema.extend({
  groups: z.array(RecipeImportSnapshotGroupSchema),
});
export type RecipeImportSnapshotDTO = z.infer<typeof RecipeImportSnapshotSchema>;
