import { z } from "zod";
import { RM_ANCHOR_ROLES } from "../../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";

// Bounds mirror the CHECK constraints of migration 20261021050812_rm_anchor_groups.
const MAX_MEMBERS = 200;
const MAX_BOUND = 1_000_000;

const hasMaxDecimals = (value: number, decimals: number) => Number(value.toFixed(decimals)) === value;

const rmSlug = z.string().trim().min(1, "RM wajib diisi").max(150, "Slug RM maksimal 150 karakter");

const yieldPerAnchorUnit = z.number("Yield harus berupa angka")
  .finite("Yield harus berupa angka")
  .gt(0, "Yield harus lebih dari 0")
  .max(MAX_BOUND, "Yield maksimal 1.000.000")
  .refine((value) => hasMaxDecimals(value, 6), "Yield maksimal 6 angka desimal");

// Bounds mirror the CHECKs of migration 20261021161122_rm_anchor_group_reference.
const MAX_PACKS = 100_000;
const MAX_REFERENCE_STOCK = 100_000_000_000;

const referencePacks = z.number("Jumlah pack harus berupa angka")
  .int("Jumlah pack harus bilangan bulat")
  .min(1, "Jumlah pack minimal 1")
  .max(MAX_PACKS, "Jumlah pack maksimal 100.000");

const referenceStockQuantity = z.number("Berat harus berupa angka")
  .finite("Berat harus berupa angka")
  .gt(0, "Berat harus lebih dari 0")
  .max(MAX_REFERENCE_STOCK, "Berat maksimal 100.000.000.000")
  .refine((value) => hasMaxDecimals(value, 9), "Berat maksimal 9 angka desimal");

const minimumOrderPacks = z.number("Minimum beli harus berupa angka")
  .int("Minimum beli harus bilangan bulat")
  .min(1, "Minimum beli minimal 1 pack")
  .max(MAX_PACKS, "Minimum beli maksimal 100.000 pack");

// Mirrors the CHECK of migration 20261021135215_rm_anchor_group_safety (column DECIMAL(5,2)).
const MAX_SAFETY_PERCENTAGE = 200;
const DEFAULT_SAFETY_PERCENTAGE = 25;

const safetyPercentage = z.number("Safety harus berupa angka")
  .finite("Safety harus berupa angka")
  .min(0, "Safety minimal 0")
  .max(MAX_SAFETY_PERCENTAGE, "Safety maksimal 200")
  .refine((value) => hasMaxDecimals(value, 2), "Safety maksimal 2 angka desimal");

export const RmAnchorRoleSchema =z.enum(RM_ANCHOR_ROLES);
export type RmAnchorRoleDTO = z.infer<typeof RmAnchorRoleSchema>;

const RequestRmAnchorGroupMemberSchema = z.object({
  rm_slug: rmSlug,
  yield_per_anchor_unit: yieldPerAnchorUnit,
}).strict();

export const RequestRmAnchorGroupSchema = z.object({
  name: z.string().trim().min(1, "Nama grup wajib diisi").max(100, "Nama grup maksimal 100 karakter"),
  anchor_rm_slug: rmSlug,
  anchor_unit_label: z.string().trim().min(1, "Satuan anchor wajib diisi").max(50, "Satuan anchor maksimal 50 karakter"),
  units_per_pack: z.number("Isi per pack harus berupa angka")
    .int("Isi per pack harus bilangan bulat")
    .min(1, "Isi per pack minimal 1")
    .max(100_000, "Isi per pack maksimal 100.000"),
  reference_packs: referencePacks,
  reference_stock_quantity: referenceStockQuantity,
  minimum_order_packs: minimumOrderPacks.nullable().optional(),
  safety_percentage: safetyPercentage.default(DEFAULT_SAFETY_PERCENTAGE),
  members: z.array(RequestRmAnchorGroupMemberSchema)
    .min(1, "Minimal satu RM anggota")
    .max(MAX_MEMBERS, "Maksimal 200 RM anggota"),
}).strict().superRefine((body, context) => {
  const slugs = body.members.map((member) => member.rm_slug);
  if (new Set(slugs).size !== slugs.length) {
    context.addIssue({ code: "custom", path: ["members"], message: "RM anggota tidak boleh duplikat" });
  }
  if (slugs.includes(body.anchor_rm_slug)) {
    context.addIssue({ code: "custom", path: ["members"], message: "RM anchor tidak boleh menjadi anggota" });
  }
});
export type RequestRmAnchorGroupDTO = z.input<typeof RequestRmAnchorGroupSchema>;

export const ParamRmAnchorGroupSchema = z.object({
  id: zQueryNumber.pipe(z.number().int().positive()),
});
export type ParamRmAnchorGroupDTO = z.infer<typeof ParamRmAnchorGroupSchema>;

export const QueryRmAnchorGroupSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(20).optional(),
  search: z.string().trim().max(150).optional(),
}));
export type QueryRmAnchorGroupDTO = z.infer<typeof QueryRmAnchorGroupSchema>;

export const QueryRmAnchorGroupPreviewSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
});
export type QueryRmAnchorGroupPreviewDTO = z.infer<typeof QueryRmAnchorGroupPreviewSchema>;

const ResponseRmAnchorGroupItemSchema = z.object({
  rm_slug: z.string(),
  rm_barcode: z.string().nullable(),
  rm_name: z.string(),
  role: RmAnchorRoleSchema,
  yield_per_anchor_unit: z.number().finite().nullable(),
});

export const ResponseRmAnchorGroupSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  anchor_unit_label: z.string(),
  units_per_pack: z.number().int().positive(),
  stock_per_anchor_unit: z.number().finite(),
  reference_packs: z.number().int().positive(),
  reference_stock_quantity: z.number().finite(),
  minimum_order_packs: z.number().int().positive().nullable(),
  safety_percentage: z.number().finite(),
  is_valid: z.boolean(),
  invalid_reasons: z.array(z.string()),
  items: z.array(ResponseRmAnchorGroupItemSchema),
  updated_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseRmAnchorGroupDTO = z.infer<typeof ResponseRmAnchorGroupSchema>;

export const ResponseRmAnchorGroupPreviewSchema = z.object({
  group_id: z.number().int().positive(),
  group_name: z.string(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  anchor_unit_label: z.string(),
  members: z.array(z.object({
    rm_slug: z.string(),
    rm_barcode: z.string().nullable(),
    rm_name: z.string(),
    fg_net_demand: z.number().finite(),
    rm_uncovered_need: z.number().finite(),
    yield_per_anchor_unit: z.number().finite(),
    sheets: z.number().finite(),
  })),
  anchor: z.object({
    rm_slug: z.string(),
    rm_barcode: z.string().nullable(),
    rm_name: z.string(),
    sheets: z.number().finite(),
    packs: z.number().finite(),
    stock_unit_need: z.number().finite(),
  }),
});
export type ResponseRmAnchorGroupPreviewDTO = z.infer<typeof ResponseRmAnchorGroupPreviewSchema>;
