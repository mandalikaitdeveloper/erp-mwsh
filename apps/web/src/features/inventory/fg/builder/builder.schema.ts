import {
  RequestFGBuilderSchema,
  ResponseFGBuilderSchema,
  type RequestFGBuilderDTO,
  type ResponseFGBuilderDTO,
  type RecipeItemDTO,
} from "@erp/shared/inventory/fg/builder/builder.schema";
import { z } from "zod";

export { RequestFGBuilderSchema, ResponseFGBuilderSchema };
export type { RequestFGBuilderDTO, ResponseFGBuilderDTO, RecipeItemDTO };

// `has_recipe` exists only to drive step visibility. It is stripped before the
// request is sent — the server infers recipe presence from the payload.
export const FGBuilderFormSchema = RequestFGBuilderSchema.and(z.object({
  has_recipe: z.boolean().default(false),
}));
export type FGBuilderFormValues = z.input<typeof FGBuilderFormSchema>;
