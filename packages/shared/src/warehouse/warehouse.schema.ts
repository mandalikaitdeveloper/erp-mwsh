import { z } from "zod";
import { WAREHOUSE_TYPE, OUTLET_TYPE, type WarehouseTypeDTO } from "../enums.js";

const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

export const WarehouseSuppliedOutletSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  priority: z.number(),
  deleted_at: z.coerce.date().nullable(),
});
export type WarehouseSuppliedOutletDTO = z.infer<typeof WarehouseSuppliedOutletSchema>;

export const RequestWarehouseSchema = z.object({
  name: z.string().trim().min(2, "Nama gudang minimal 2 karakter").max(100, "Nama gudang maksimal 100 karakter"),
  type: z.array(z.enum(WAREHOUSE_TYPE)).min(1, "Minimal 1 tipe gudang (FG/RM)"),
  address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  latitude: z.preprocess(emptyToNull, z.coerce.number().min(-90).max(90).nullable().optional()),
  longitude: z.preprocess(emptyToNull, z.coerce.number().min(-180).max(180).nullable().optional()),
});
// Manual DTO (not z.input — avoids unknown leaked by z.preprocess).
export type RequestWarehouseDTO = {
  name: string;
  type: WarehouseTypeDTO[];
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export const ResponseWarehouseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  updated_by: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  deleted_at: z.coerce.date().nullable(),
  outlets: z.array(WarehouseSuppliedOutletSchema).optional(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const WAREHOUSE_SORT_KEYS = ["name", "created_at", "updated_at"] as const;

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

export const QueryWarehouseSchema = z.object({
  search: z.string().trim().optional(),
  type: z.enum(WAREHOUSE_TYPE).optional(),
  trash: queryBool.default(false).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  take: z.coerce.number().int().min(1).max(500).default(25).optional(),
  sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = {
  search?: string;
  type?: WarehouseTypeDTO;
  trash?: boolean;
  page?: number;
  take?: number;
  sortBy?: "name" | "created_at" | "updated_at";
  sortOrder?: "asc" | "desc";
};

export const ParamWarehouseSchema = z.object({
  slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
