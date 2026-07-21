import { z } from "zod";

import {
    RequestDivisionSchema as SharedRequestDivisionSchema,
    type RequestDivisionDTO,
    QueryDivisionSchema as SharedQueryDivisionSchema,
    ResponseDivisionSchema as SharedResponseDivisionSchema,
    type ResponseDivisionDTO,
} from "@erp/shared/rbac/division/division.schema";

export type { RequestDivisionDTO, ResponseDivisionDTO };

export const RequestDivisionSchema = SharedRequestDivisionSchema.extend({
    slug: z
        .string()
        .min(1, "Slug wajib diisi")
        .max(100, "Slug maksimal 100 karakter")
        .regex(/^[a-z0-9-]+$/, "Slug hanya huruf kecil, angka, dan tanda hubung (-)"),
});

export const QueryDivisionSchema = SharedQueryDivisionSchema;
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ResponseDivisionSchema = SharedResponseDivisionSchema;
