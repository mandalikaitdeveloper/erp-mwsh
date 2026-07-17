import { z } from "zod";

import {
    QueryCategorySchema as SharedQueryFGCategorySchema,
    ResponseCategorySchema as ResponseFGCategorySchema,
    type ResponseCategoryDTO as ResponseFGCategoryDTO,
} from "@erp/shared/master/fg-category/fg-category.schema";

export { SharedQueryFGCategorySchema as QueryFGCategorySchema, ResponseFGCategorySchema, type ResponseFGCategoryDTO };

// Use z.infer for proper coercion types (shared uses z.input → unknown).
export type QueryFGCategoryDTO = z.infer<typeof SharedQueryFGCategorySchema>;
