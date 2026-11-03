import { z } from "zod";
import { zDate, zQueryBool, zQueryNumber } from "../../lib/boundary.js";

// Bounds mirror the CHECK rm_forecast_buffers_percentage_check of migration
// 20261103081732_rm_forecast_buffers (column DECIMAL(5,2)).
const MIN_PERCENTAGE = 0.01;
const MAX_PERCENTAGE = 999.99;

const hasMaxDecimals = (value: number, decimals: number) => Number(value.toFixed(decimals)) === value;

const bufferName = z.string().trim().min(1, "Nama buffer wajib diisi").max(100, "Nama buffer maksimal 100 karakter");

const bufferPercentage = z.number("Persentase harus berupa angka")
  .finite("Persentase harus berupa angka")
  .min(MIN_PERCENTAGE, "Persentase minimal 0,01")
  .max(MAX_PERCENTAGE, "Persentase maksimal 999,99")
  .refine((value) => hasMaxDecimals(value, 2), "Persentase maksimal 2 angka desimal");

export const RequestRmForecastBufferSchema = z.object({
  name: bufferName,
  percentage: bufferPercentage,
  is_active: z.boolean("Status aktif harus berupa boolean").default(false),
}).strict();
export type RequestRmForecastBufferDTO = z.input<typeof RequestRmForecastBufferSchema>;

export const RequestUpdateRmForecastBufferSchema = z.object({
  name: bufferName,
  percentage: bufferPercentage,
  is_active: z.boolean("Status aktif harus berupa boolean"),
}).partial().strict().refine(
  (body) => Object.keys(body).length > 0,
  "Minimal satu field wajib diisi",
);
export type RequestUpdateRmForecastBufferDTO = z.input<typeof RequestUpdateRmForecastBufferSchema>;

export const ParamRmForecastBufferSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamRmForecastBufferDTO = z.infer<typeof ParamRmForecastBufferSchema>;

export const QueryRmForecastBufferSchema = z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20).optional(),
  search: z.string().trim().max(100).optional(),
  is_active: zQueryBool.optional(),
});
export type QueryRmForecastBufferDTO = z.infer<typeof QueryRmForecastBufferSchema>;

export const ResponseRmForecastBufferSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  percentage: z.number().finite(),
  is_active: z.boolean(),
  created_by: z.string().nullable(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseRmForecastBufferDTO = z.infer<typeof ResponseRmForecastBufferSchema>;

// The list endpoint returns PaginatedResponse<ResponseRmForecastBufferDTO, QueryRmForecastBufferDTO>.
export const ResponseListRmForecastBufferSchema = z.object({
  items: z.array(ResponseRmForecastBufferSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  take: z.number().int().min(1),
  query: QueryRmForecastBufferSchema,
});
export type ResponseListRmForecastBufferDTO = z.infer<typeof ResponseListRmForecastBufferSchema>;

export const ResponseActiveRmForecastBufferSchema = ResponseRmForecastBufferSchema.nullable();
export type ResponseActiveRmForecastBufferDTO = z.infer<typeof ResponseActiveRmForecastBufferSchema>;
