import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../lib/boundary.js";
import {
  WAREHOUSE_TYPE,
  OUTLET_TYPE,
  StockDomainEnumSchema,
  StockOpnameStatusEnumSchema,
  WarehouseStockRoleEnumSchema,
  WarehouseTypeEnumSchema,
  type WarehouseStockRoleDTO,
  type WarehouseTypeDTO,
} from "../enums.js";

const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

export const WarehouseSuppliedOutletSchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  type: z.enum(OUTLET_TYPE),
  priority: z.number(),
  deleted_at: zDate.nullable(),
});
export type WarehouseSuppliedOutletDTO = z.infer<typeof WarehouseSuppliedOutletSchema>;

export const RequestWarehouseSchema = z.object({
  name: z.string().trim().min(2, "Nama gudang minimal 2 karakter").max(100, "Nama gudang maksimal 100 karakter"),
  type: z.array(z.enum(WAREHOUSE_TYPE)).min(1, "Minimal 1 tipe gudang (FG/RM)"),
  stock_role: WarehouseStockRoleEnumSchema.optional(),
  address: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});
// Rule: QC_INCOMING requires the RAW_MATERIAL type. The base schema has no refinement, so
// consumers keep .partial()/.pick(); routes apply this check with .superRefine(validateWarehouseStockRole).
// A partial update without type is checked by the service against the stored type.
export function validateWarehouseStockRole(
  value: { type?: readonly WarehouseTypeDTO[]; stock_role?: WarehouseStockRoleDTO },
  ctx: z.RefinementCtx,
): void {
  if (value.stock_role === "QC_INCOMING" && value.type !== undefined && !value.type.includes("RAW_MATERIAL")) {
    ctx.addIssue({ code: "custom", path: ["stock_role"], message: "Gudang QC_INCOMING wajib bertipe RAW_MATERIAL" });
  }
}

// Supply relation (docs/modules/warehouse/supply/api.md): a save of one side replaces every row of that
// side. 0 to 50 trimmed, unique slugs; an empty array removes the side. Only PUT takes the fields (A7).
export const WAREHOUSE_SUPPLY_MAX_SLUGS = 50;

const WarehouseSupplySlugsSchema = z
  .array(z.string().trim().min(1, "Slug gudang wajib diisi").max(255, "Slug gudang maksimal 255 karakter"))
  .max(WAREHOUSE_SUPPLY_MAX_SLUGS, `Maksimal ${WAREHOUSE_SUPPLY_MAX_SLUGS} gudang`)
  .refine((slugs) => new Set(slugs).size === slugs.length, { error: "Slug gudang tidak boleh duplikat" });

// The create schema above stays as it is: Zod drops the relation field on a create, so a create makes no relation.
// The supplied-from side is read only (ux-flow BR7): Zod drops that field on PUT, so it changes no relation.
export const UpdateWarehouseSchema = RequestWarehouseSchema.partial().extend({
  supplies_to_warehouse_slugs: WarehouseSupplySlugsSchema.optional(),
});

// Outlet supply from Detail Gudang (ux-flow BR8, BR10): the array is the full next set of Outlets of
// the Warehouse. 0 to 500 trimmed, unique slugs; an empty array removes every Outlet.
export const WAREHOUSE_OUTLET_SUPPLY_MAX_SLUGS = 500;

export const RequestWarehouseOutletSupplySchema = z
  .object({
    outlet_slugs: z
      .array(z.string().trim().min(1, "Slug outlet wajib diisi").max(255, "Slug outlet maksimal 255 karakter"))
      .max(WAREHOUSE_OUTLET_SUPPLY_MAX_SLUGS, `Maksimal ${WAREHOUSE_OUTLET_SUPPLY_MAX_SLUGS} outlet`)
      .refine((slugs) => new Set(slugs).size === slugs.length, { error: "Outlet tidak boleh duplikat" }),
    // "Jadikan utama" (BR25): Outlets that get this Warehouse at priority 1. Each is also in outlet_slugs.
    primary_outlet_slugs: z
      .array(z.string().trim().min(1, "Slug outlet wajib diisi").max(255, "Slug outlet maksimal 255 karakter"))
      .max(WAREHOUSE_OUTLET_SUPPLY_MAX_SLUGS, `Maksimal ${WAREHOUSE_OUTLET_SUPPLY_MAX_SLUGS} outlet`)
      .refine((slugs) => new Set(slugs).size === slugs.length, { error: "Outlet tidak boleh duplikat" })
      .optional(),
  })
  .refine((v) => (v.primary_outlet_slugs ?? []).every((slug) => v.outlet_slugs.includes(slug)), {
    error: "Outlet utama harus termasuk outlet yang dipilih",
    path: ["primary_outlet_slugs"],
  });
export type RequestWarehouseOutletSupplyDTO = z.infer<typeof RequestWarehouseOutletSupplySchema>;

// Manual DTO (not z.input — avoids unknown leaked by z.preprocess).
export type RequestWarehouseDTO = {
  name: string;
  type: WarehouseTypeDTO[];
  stock_role?: WarehouseStockRoleDTO;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

// Manual DTO (not z.input — avoids unknown leaked by z.preprocess). It lists the fields of RequestWarehouseDTO, each
// optional, plus the supply relation slugs of the PUT body.
export type UpdateWarehouseDTO = {
  name?: string;
  type?: WarehouseTypeDTO[];
  stock_role?: WarehouseStockRoleDTO;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  supplies_to_warehouse_slugs?: string[];
};

export const ResponseWarehouseRelatedSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)),
});
export type ResponseWarehouseRelatedDTO = z.infer<typeof ResponseWarehouseRelatedSchema>;

// Supply counts of one Warehouse on a list row (ux-flow BR1, BR2). H06: the field is optional.
// active_transfer_count is present only for a holder of warehouse:transfer:read.
export const WarehouseSupplySummarySchema = z.object({
  supplied_from_count: z.number().int().min(0),
  supplies_to_count: z.number().int().min(0),
  outlet_count: z.number().int().min(0),
  active_transfer_count: z.number().int().min(0).optional(),
});
export type WarehouseSupplySummaryDTO = z.infer<typeof WarehouseSupplySummarySchema>;

// The one opname of a Warehouse in the active set (COUNTING, COUNTED, WAITING_APPROVAL) of any stock_domain (S7c2,
// item-stock api.md → Changed responses). The link uses the one opname detail route of both domains.
export const ResponseWarehouseActiveOpnameSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
  status: StockOpnameStatusEnumSchema,
  stock_domain: StockDomainEnumSchema,
});
export type ResponseWarehouseActiveOpnameDTO = z.infer<typeof ResponseWarehouseActiveOpnameSchema>;

export const ResponseWarehouseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.array(z.enum(WAREHOUSE_TYPE)),
  stock_role: WarehouseStockRoleEnumSchema,
  // Percent copied into each new stock opname plan (BR4, BR24).
  opname_tolerance_pct: z.number().min(0).max(100),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  deleted_at: zDate.nullable(),
  outlets: z.array(WarehouseSuppliedOutletSchema).optional(),
  // Warehouses this one is supplied from, and Warehouses it supplies. Detail only (H06: optional).
  supplied_from: z.array(ResponseWarehouseRelatedSchema).optional(),
  supplies_to: z.array(ResponseWarehouseRelatedSchema).optional(),
  // List rows only (H06: optional).
  supply_summary: WarehouseSupplySummarySchema.optional(),
  // Detail only (S7c2, H06: optional): the active opname that freezes this Warehouse, or null when none.
  active_opname: ResponseWarehouseActiveOpnameSchema.nullable().optional(),
  // Main Warehouse mark (supply data.md, Main mark): null or the type. Optional until T20 (additive lock, N5).
  main_kind: WarehouseTypeEnumSchema.nullable().optional(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

// POST /api/app/warehouse/:slug/main: move the mark of one type to this Warehouse (supply api.md, BR10).
// Strict: no null and no unknown key, so no request clears a mark.
export const RequestWarehouseMainSchema = z.strictObject({
  main_kind: WarehouseTypeEnumSchema,
});
export type RequestWarehouseMainDTO = z.infer<typeof RequestWarehouseMainSchema>;

// Warehouse error codes (supply api.md, Error cases S4-2; po-qc-items BR34, BR35).
export const WAREHOUSE_ERROR_CODE = {
  WAREHOUSE_MAIN_INVALID: "WAREHOUSE_MAIN_INVALID",
  WAREHOUSE_MAIN_LOCKED: "WAREHOUSE_MAIN_LOCKED",
  WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
  WAREHOUSE_QC_INCOMING_EXISTS: "WAREHOUSE_QC_INCOMING_EXISTS",
  WAREHOUSE_HAS_SUPPLY: "WAREHOUSE_HAS_SUPPLY",
  WAREHOUSE_SUPPLY_INVALID: "WAREHOUSE_SUPPLY_INVALID",
} as const;
export type WarehouseErrorCode = (typeof WAREHOUSE_ERROR_CODE)[keyof typeof WAREHOUSE_ERROR_CODE];

export const WAREHOUSE_SORT_KEYS = ["name", "created_at", "updated_at"] as const;

const queryBool = z.preprocess(
  (v) => (typeof v === "string" ? v === "true" : v),
  z.boolean(),
);

// The list filter never selects the IN_TRANSIT system Warehouse (plan note N1, ADR 0009).
export const WAREHOUSE_QUERY_STOCK_ROLE = ["STANDARD", "QC_INCOMING"] as const;

export const QueryWarehouseSchema = withListWindow(z.object({
  search: z.string().trim().optional(),
  type: z.enum(WAREHOUSE_TYPE).optional(),
  stock_role: z.enum(WAREHOUSE_QUERY_STOCK_ROLE, { error: "Peran gudang harus STANDARD atau QC_INCOMING" }).optional(),
  trash: queryBool.default(false).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
}));
export type QueryWarehouseDTO = z.infer<typeof QueryWarehouseSchema>;

// GET /my-tasks/count (slice 2, ux-flow C8): `transfer` only with warehouse:transfer:read, `opname` only with
// warehouse:opname:read. Each is the total of the matching list tab.
export const ResponseWarehouseMyTasksCountSchema = z.object({
  transfer: z.number().int().nonnegative().optional(),
  opname: z.number().int().nonnegative().optional(),
});
export type ResponseWarehouseMyTasksCountDTO = z.infer<typeof ResponseWarehouseMyTasksCountSchema>;

// DELETE /clean (plan note N3, H06). `skipped` is additive: the Warehouses kept in Trash because they have
// item stock history (docs/modules/warehouse/item-stock/README.md BR48). An old answer `{ deleted }` still parses.
export const ResponseCleanWarehouseSchema = z.object({
  deleted: z.number().int().min(0),
  skipped: z.number().int().min(0).optional(),
});
export type ResponseCleanWarehouseDTO = z.infer<typeof ResponseCleanWarehouseSchema>;

export const ParamWarehouseSchema = z.object({
  slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.infer<typeof ParamWarehouseSchema>;
