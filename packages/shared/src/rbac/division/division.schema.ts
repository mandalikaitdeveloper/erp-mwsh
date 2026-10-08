import { z } from "zod";
import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";

import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { RbacEntityNameSchema } from "../name.schema.js";

export const RequestDivisionSchema = z.object({
  name: RbacEntityNameSchema,
});
export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;

export const ResponseDivisionSchema = RequestDivisionSchema.extend({
  id: z.string().guid(),
  slug: z.string(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const ParamDivisionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID divisi tidak valid"),
});
export type ParamDivisionDTO = z.infer<typeof ParamDivisionSchema>;

export const QueryDivisionSchema = z.object({
  page: zQueryNumber
    .pipe(z.number().int().min(1))
    .default(1)
    .optional(),
  take: zQueryNumber
    .pipe(z.number().int().min(1).max(500))
    .default(20)
    .optional(),
  search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
});
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ChangeVisibilityQuerySchema = z.object({
  action: z.enum(["hide", "show"], { message: "Aksi tidak valid" }),
});
export type ChangeVisibilityQueryDTO = z.infer<
  typeof ChangeVisibilityQuerySchema
>;

export const ResponseDivisionListSchema = z.object({
  items: z.array(ResponseDivisionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponseDivisionListDTO = z.infer<typeof ResponseDivisionListSchema>;

const divisionReportColumns = z.enum(["id", "name", "slug", "created", "created_at", "updated_at"]);
const divisionReportQuery = z.object({ search: QueryDivisionSchema.shape.search, }).strict();
export const RequestDivisionReportSchema = createReportRequestSchema(z.guid(), divisionReportQuery, divisionReportColumns);
export type RequestDivisionReportDTO = z.input<typeof RequestDivisionReportSchema>;
export const ResponseDivisionReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
        if (!divisionReportColumns.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown Division report column" });
    });
});
export type ResponseDivisionReportDTO = z.infer<typeof ResponseDivisionReportSchema>;
