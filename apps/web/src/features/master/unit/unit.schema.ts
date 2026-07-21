import { z } from "zod";

import {
    QueryUnitSchema as SharedQueryUnitSchema,
    ResponseUnitSchema,
    type ResponseUnitDTO,
    RequestUnitSchema,
    type RequestUnitDTO,
} from "@erp/shared/master/unit/unit.schema";

export { RequestUnitSchema, type RequestUnitDTO };
export { ResponseUnitSchema, type ResponseUnitDTO };

export const UNIT_SORT_KEYS = ["name", "slug", "id"] as const;

const QuerySchemaSort = z.object({
    sortBy: z.enum(UNIT_SORT_KEYS).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

export const QueryUnitSchema = SharedQueryUnitSchema.merge(QuerySchemaSort);
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;
