import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../lib/boundary.js";
import { OUTLET_TYPE, type OutletTypeDTO } from "../enums.js";

const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const RequestOutletSchema = z.object({
  code: z.preprocess(emptyToNull, z.string().trim().max(50, "Kode outlet maksimal 50 karakter").regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi").nullable().optional()),
  name: z.string().trim().min(2, "Nama outlet minimal 2 karakter").max(100, "Nama outlet maksimal 100 karakter"),
  type: z.enum(OUTLET_TYPE).default("RETAIL"),
  phone: z.preprocess(emptyToNull, z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").nullable().optional()),
  address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  // BR23: "Gudang Pemasok Utama" is the one Warehouse of a new Outlet, at priority 1.
  primary_warehouse_slug: z.string("Gudang Pemasok Utama wajib diisi").trim().min(1, "Gudang Pemasok Utama wajib diisi").max(255, "Slug gudang maksimal 255 karakter"),
});
export type RequestOutletDTO = {
  code?: string | null;
  name: string;
  type?: OutletTypeDTO;
  phone?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  primary_warehouse_slug: string;
};
// Alias: the create body. Kept until the Outlet form dialog imports RequestOutletDTO directly.
export type RequestOutletCreateDTO = RequestOutletDTO;

// "Ubah Outlet" (BR23): no supplier field. An update never changes outlet_warehouses.
// zod strips a supplier field that a client still sends.
export const UpdateOutletSchema = RequestOutletSchema
  .omit({ primary_warehouse_slug: true })
  .partial()
  // .partial() keeps the create default RETAIL; an update without type must not reset it.
  .extend({ type: z.enum(OUTLET_TYPE).optional() });
// Manual DTO (not z.input — avoids unknown leaked by z.preprocess). It lists the fields of RequestOutletDTO without
// primary_warehouse_slug, each optional.
export type UpdateOutletDTO = {
  code?: string | null;
  name?: string;
  type?: OutletTypeDTO;
  phone?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export const ResponseOutletSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
  supplies: z.array(z.object({
    warehouse_slug: z.string(),
    name: z.string(),
    priority: z.number(),
  })),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

export const OUTLET_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryOutletSchema = withListWindow(z.object({
  search: z.string().trim().optional(),
  type: z.enum(OUTLET_TYPE).optional(),
  trash: queryBool.optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).default(25).optional(),
  sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}));
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;

export const ParamOutletSchema = z.object({
  slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletDTO = z.infer<typeof ParamOutletSchema>;
