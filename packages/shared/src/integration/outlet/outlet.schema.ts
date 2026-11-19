import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { OUTLET_TYPE } from "../../enums.js";

// Read-only outlet reads for integration clients (DRP). No id, updated_by, or deleted_at on the wire.
// The key of an outlet is its code (L048). `created_at` is not a sort key.
const INT32_MAX = 2147483647;
export const INTEGRATION_OUTLET_PAGE_MAX_TAKE = 500;
export const INTEGRATION_OUTLET_SUPPLIERS_MAX = 100;
export const INTEGRATION_OUTLET_SORT_KEYS = ["code", "name", "type", "updated_at"] as const;

const rejectUnknownKey = (issue: { code: string }): string | undefined =>
  issue.code === "unrecognized_keys" ? "Parameter tidak dikenal" : undefined;

// Strict: `trash`, `updated_since`, and `cursor` belong to other reads and are rejected here.
export const QueryIntegrationOutletPageSchema = z.strictObject({
  page: zQueryNumber
    .pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1").max(INT32_MAX, "Halaman terlalu besar"))
    .default(1),
  take: zQueryNumber
    .pipe(z.number().int("Jumlah data harus bilangan bulat")
      .min(1, "Jumlah data minimal 1").max(INTEGRATION_OUTLET_PAGE_MAX_TAKE, `Jumlah data maksimal ${INTEGRATION_OUTLET_PAGE_MAX_TAKE}`))
    .default(25),
  search: z.string({ message: "Pencarian wajib berupa teks" }).trim()
    .max(100, "Pencarian maksimal 100 karakter")
    .transform((value) => (value === "" ? undefined : value))
    .optional(),
  type: z.enum(OUTLET_TYPE, { message: "Tipe outlet tidak valid" }).optional(),
  sortBy: z.enum(INTEGRATION_OUTLET_SORT_KEYS, { message: "Kolom urut tidak valid" }).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"], { message: "Arah urut tidak valid" }).default("desc"),
}, { error: rejectUnknownKey }).superRefine((query, ctx) => {
  if ((query.page - 1) * query.take > INT32_MAX) {
    ctx.addIssue({ code: "custom", path: ["page"], message: "Halaman melebihi batas data" });
  }
});
export type QueryIntegrationOutletPageDTO = z.infer<typeof QueryIntegrationOutletPageSchema>;

// The detail code is an exact key (BR9): no trim, no whitespace, no control character (NUL would reach Postgres as a 500).
export const ParamIntegrationOutletSchema = z.object({
  code: z.string({ message: "Kode outlet wajib berupa teks" })
    .min(1, "Kode outlet wajib diisi")
    .max(50, "Kode outlet maksimal 50 karakter")
    .regex(/^[^\s\u0000-\u001f\u007f]+$/, "Kode outlet tidak boleh berisi spasi atau karakter kontrol"),
}).strict();
export type ParamIntegrationOutletDTO = z.infer<typeof ParamIntegrationOutletSchema>;

// A supplying warehouse of an outlet. Live warehouses only; the read orders them by priority.
export const ResponseIntegrationOutletSupplierSchema = z.object({
  slug: z.string(),
  name: z.string(),
  priority: z.number().int(),
}).strict();
export type ResponseIntegrationOutletSupplierDTO = z.infer<typeof ResponseIntegrationOutletSupplierSchema>;

const suppliersSchema = z.array(ResponseIntegrationOutletSupplierSchema).max(INTEGRATION_OUTLET_SUPPLIERS_MAX);

// Live rows only: the page read never returns trash.
export const ResponseIntegrationOutletPageRowSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  phone: z.string().nullable(),
  updated_at: zDate,
  suppliers: suppliersSchema,
}).strict();
export type ResponseIntegrationOutletPageRowDTO = z.infer<typeof ResponseIntegrationOutletPageRowSchema>;

export const ResponseIntegrationOutletPageSchema = z.object({
  items: z.array(ResponseIntegrationOutletPageRowSchema).max(INTEGRATION_OUTLET_PAGE_MAX_TAKE),
  total: z.number().int().min(0).max(INT32_MAX),
  page: z.number().int().min(1).max(INT32_MAX),
  take: z.number().int().min(1).max(INTEGRATION_OUTLET_PAGE_MAX_TAKE),
}).strict().superRefine((data, ctx) => {
  if (data.items.length > data.take) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed take" });
  }
  if (data.items.length > data.total) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "items must not exceed total" });
  }
});
export type ResponseIntegrationOutletPageDTO = z.infer<typeof ResponseIntegrationOutletPageSchema>;

export const ResponseIntegrationOutletDetailSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  created_at: zDate,
  updated_at: zDate,
  suppliers: suppliersSchema,
}).strict();
export type ResponseIntegrationOutletDetailDTO = z.infer<typeof ResponseIntegrationOutletDetailSchema>;
