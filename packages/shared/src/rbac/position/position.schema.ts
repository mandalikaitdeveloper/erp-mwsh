import { z } from "zod";
import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";

import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { RbacEntityNameSchema } from "../name.schema.js";

export const RequestPositionSchema = z.object({
  division_id: z
    .string({ message: "Division ID wajib diisi" })
    .guid("Division ID tidak valid"),
  name: RbacEntityNameSchema,
  permissions: z
    .array(z.string({ message: "Permission harus berupa teks" }), {
      message: "Permissions harus berupa array",
    })
    .default([]),
});
export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;

export const RequestPositionPermissionSchema = z.object({
  permissions: z.array(z.string({ message: "Permission harus berupa teks" }), {
    message: "Permissions wajib diisi",
  }),
});
export type RequestPositionPermissionDTO = z.input<
  typeof RequestPositionPermissionSchema
>;

export const QueryPositionSchema = z.object({
  page: zQueryNumber
    .pipe(z.number().int().min(1))
    .default(1)
    .optional(),
  take: zQueryNumber
    .pipe(z.number().int().min(1).max(500))
    .default(20)
    .optional(),
  search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
  division_id: z
    .string({ message: "Division ID harus berupa teks" })
    .guid("Division ID tidak valid")
    .optional(),
});
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;

export const RequestPositionAssignSchema = z.object({
  position_id: z
    .string({ message: "Position ID wajib diisi" })
    .guid("Position ID tidak valid"),
});
export type RequestPositionAssignDTO = z.input<
  typeof RequestPositionAssignSchema
>;

const InlineDivisionSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
});

export const ResponsePositionSchema = RequestPositionSchema.extend({
  id: z.string().guid(),
  slug: z.string(),
  is_system: z.boolean(),
  permissions: z.array(z.string()),
  division: InlineDivisionSchema.nullable().optional(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;

export const ParamPositionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID posisi tidak valid"),
});
export type ParamPositionDTO = z.infer<typeof ParamPositionSchema>;

export const ResponsePositionListSchema = z.object({
  items: z.array(ResponsePositionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponsePositionListDTO = z.infer<typeof ResponsePositionListSchema>;

const positionReportColumns = z.enum(["id", "name", "slug", "division", "perms", "created_at", "updated_at"]);
const positionReportQuery = z.object({ search: QueryPositionSchema.shape.search, division_id: QueryPositionSchema.shape.division_id, }).strict();
export const RequestPositionReportSchema = createReportRequestSchema(z.guid(), positionReportQuery, positionReportColumns);
export type RequestPositionReportDTO = z.input<typeof RequestPositionReportSchema>;
export const ResponsePositionReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
        if (!positionReportColumns.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown Position report column" });
    });
});
export type ResponsePositionReportDTO = z.infer<typeof ResponsePositionReportSchema>;
