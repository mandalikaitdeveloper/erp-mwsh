import { z } from "zod";

import {
    QueryRMCategorySchema as SharedQueryRMCategorySchema,
    ResponseRMCategorySchema,
    type ResponseRMCategoryDTO,
} from "@erp/shared/master/rm-category/rm-category.schema";

export { SharedQueryRMCategorySchema as QueryRMCategorySchema, ResponseRMCategorySchema, type ResponseRMCategoryDTO };

// Use z.infer for proper coercion types (shared uses z.input → unknown).
export type QueryRMCategoryDTO = z.infer<typeof SharedQueryRMCategorySchema>;
