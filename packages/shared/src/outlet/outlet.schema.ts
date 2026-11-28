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
  supply_warehouse_slugs: z.array(z.string().trim().min(1).max(255, "Slug gudang maksimal 255 karakter")).min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG").max(20, "Maksimal 20 warehouse pemasok per outlet").refine((a) => new Set(a).size === a.length, "Warehouse pemasok tidak boleh duplikat"),
  // Additive (ux-flow N7): the new create field. Required in RequestOutletCreateSchema only.
  primary_warehouse_slug: z.string().trim().min(1, "Gudang Pemasok Utama wajib diisi").max(255, "Slug gudang maksimal 255 karakter").optional(),
});
export type RequestOutletDTO = {
  code?: string | null;
  name: string;
  type?: OutletTypeDTO;
  phone?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  supply_warehouse_slugs: string[];
  primary_warehouse_slug?: string;
};

// "Tambah Outlet" (BR23). Migration window (N7): exactly one of primary_warehouse_slug and the old
// supply_warehouse_slugs. T24 switches the create route to this schema; T28 folds it back into
// RequestOutletSchema (primary_warehouse_slug required, supply_warehouse_slugs removed).
// A refine blocks .partial(), so the either-or rule lives here and not in RequestOutletSchema.
export const RequestOutletCreateSchema = RequestOutletSchema
  .extend({ supply_warehouse_slugs: RequestOutletSchema.shape.supply_warehouse_slugs.optional() })
  .refine(
    (v) => (v.primary_warehouse_slug === undefined) !== (v.supply_warehouse_slugs === undefined),
    { message: "Isi Gudang Pemasok Utama", path: ["primary_warehouse_slug"] },
  );
export type RequestOutletCreateDTO = Omit<RequestOutletDTO, "supply_warehouse_slugs"> & {
  supply_warehouse_slugs?: string[];
};

// "Ubah Outlet" (BR23): no supplier field. An update never changes outlet_warehouses.
// T24 switches the update route to this schema; zod strips a supplier field a client still sends.
export const UpdateOutletSchema = RequestOutletSchema
  .omit({ primary_warehouse_slug: true, supply_warehouse_slugs: true })
  .partial()
  // .partial() keeps the create default RETAIL; an update without type must not reset it.
  .extend({ type: z.enum(OUTLET_TYPE).optional() });
export type UpdateOutletDTO = Partial<Omit<RequestOutletDTO, "supply_warehouse_slugs" | "primary_warehouse_slug">>;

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
