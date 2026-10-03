import { RequestFGBuilderSchema } from "@erp/shared/inventory/fg/builder/builder.schema";
import { z } from "zod";

// safeExtend retains the shared cross-field refinements for the form-only flag.
export const FGBuilderFormSchema = RequestFGBuilderSchema.safeExtend({
  has_recipe: z.boolean().default(false),
});
export type FGBuilderFormValues = z.input<typeof FGBuilderFormSchema>;
