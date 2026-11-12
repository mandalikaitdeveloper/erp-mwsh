import { RequestFGBuilderSchema, type RecipeItemDTO } from "@erp/shared/inventory/fg/builder/builder.schema";
import type { RequestRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { z } from "zod";
import type { SupplierRowFormValues } from "@/features/inventory/rm/rm.schema";

const FGBuilderProductSchema = RequestFGBuilderSchema.shape.fg;

// safeExtend retains the shared cross-field refinements for the form-only flag.
export const FGBuilderFormSchema = RequestFGBuilderSchema.safeExtend({
  has_recipe: z.boolean().default(false),
  // Paired FG stock setting (FG README F1): default off, and the submit always sends the boolean.
  fg: FGBuilderProductSchema.extend({
    count_fg_stock_in_rm_planning: FGBuilderProductSchema.shape.count_fg_stock_in_rm_planning.default(false),
  }),
});

// Form types (FF02): a supplier row may have no currency until a supplier is picked (BR11).
// `toFGBuilderRequest` refuses such a row; the request DTO always carries currency (H06).
type FGBuilderBase = z.input<typeof FGBuilderFormSchema>;
type RMFormValues = Omit<RequestRMDTO, "suppliers"> & { suppliers?: SupplierRowFormValues[] };
export type RecipeItemFormValues =
  | Extract<RecipeItemDTO, { mode: "EXISTING" }>
  | (Omit<Extract<RecipeItemDTO, { mode: "NEW" }>, "rm"> & { rm: RMFormValues });

export type FGBuilderFormValues = Omit<FGBuilderBase, "paired_rm_suppliers" | "recipe"> & {
  paired_rm_suppliers?: SupplierRowFormValues[];
  recipe?: (Omit<NonNullable<FGBuilderBase["recipe"]>, "items"> & { items: RecipeItemFormValues[] }) | null;
};
