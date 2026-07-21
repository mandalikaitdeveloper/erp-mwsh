import { z } from "zod";

import {
    RequestPositionSchema as SharedRequestPositionSchema,
    type RequestPositionDTO,
    RequestPositionPermissionSchema as SharedPermSchema,
    type RequestPositionPermissionDTO,
    QueryPositionSchema as SharedQueryPositionSchema,
    ResponsePositionSchema as SharedResponsePositionSchema,
    type ResponsePositionDTO,
    ResponsePositionListSchema as SharedResponsePositionListSchema,
    type ResponsePositionListDTO,
} from "@erp/shared/rbac/position/position.schema";

export type { RequestPositionDTO, RequestPositionPermissionDTO, ResponsePositionDTO, ResponsePositionListDTO };
export type { QueryPositionDTO } from "@erp/shared/rbac/position/position.schema";

export const RequestPositionSchema = SharedRequestPositionSchema.extend({
    slug: z
        .string()
        .min(1, "Slug wajib diisi")
        .max(100, "Slug maksimal 100 karakter")
        .regex(/^[a-z0-9-]+$/, "Slug hanya huruf kecil, angka, dan tanda hubung (-)"),
});

export const RequestPositionPermissionSchema = SharedPermSchema;

export const QueryPositionSchema = SharedQueryPositionSchema;

export const ResponsePositionSchema = SharedResponsePositionSchema;

export const ResponsePositionListSchema = SharedResponsePositionListSchema;
