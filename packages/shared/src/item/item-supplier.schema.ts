import { z } from "zod";
import { SupplierCurrency, SupplierSource } from "../enums.js";
import { hasMaxDecimals } from "../lib/decimal.js";
import { RequestSupplierLinkSchema } from "../suppliers/supplier-link.schema.js";

// Purchase data of an item (docs/modules/item/purchase/api.md). The row object comes from the
// supplier module; item/ never imports inventory/rm/ (that module ends in T7).
export const ITEM_MAX_SUPPLIERS = 5;
export const ITEM_MAX_SUPPLIERS_MESSAGE = `Maksimal ${ITEM_MAX_SUPPLIERS} supplier per item`;
export const ITEM_PREFERRED_MESSAGE = "Hanya satu supplier yang boleh preferred";
export const ITEM_DUPLICATE_SUPPLIER_MESSAGE = "Supplier sudah dipilih di baris lain";
const MIN_BUY_DECIMALS = 2;

// BR3, BR5: the shared row, plus the MOQ limit of the column Decimal(18,2).
export const RequestItemSupplierSchema = RequestSupplierLinkSchema.refine(
  (row) => row.min_buy == null || hasMaxDecimals(MIN_BUY_DECIMALS)(row.min_buy),
  { message: "Maksimal 2 angka desimal", path: ["min_buy"] },
);
export type RequestItemSupplierDTO = z.input<typeof RequestItemSupplierSchema>;

// A2: a supplier is one identity per item. A row with a slug is identified by the slug;
// an inline row by its trimmed name, compared without case.
const supplierIdentity = (row: z.infer<typeof RequestItemSupplierSchema>): string =>
  row.supplier_slug != null ? `slug:${row.supplier_slug}` : `name:${(row.supplier?.name ?? "").toLowerCase()}`;

export const RequestItemSuppliersSchema = z.array(RequestItemSupplierSchema)
  .max(ITEM_MAX_SUPPLIERS, ITEM_MAX_SUPPLIERS_MESSAGE)
  .refine((rows) => rows.filter((row) => row.is_preferred).length <= 1, { message: ITEM_PREFERRED_MESSAGE })
  .superRefine((rows, context) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const identity = supplierIdentity(row);
      if (!seen.has(identity)) {
        seen.add(identity);
        return;
      }
      context.addIssue({
        code: "custom",
        message: ITEM_DUPLICATE_SUPPLIER_MESSAGE,
        path: row.supplier_slug != null ? [index, "supplier_slug"] : [index, "supplier", "name"],
      });
    });
  });
export type RequestItemSuppliersDTO = z.input<typeof RequestItemSuppliersSchema>;

export const ResponseItemSupplierSchema = z.object({
  supplier_slug: z.string(),
  supplier_name: z.string(),
  supplier_country: z.string().nullable(),
  supplier_source: z.enum(SupplierSource),
  supplier_currency: z.enum(SupplierCurrency),
  // Link currency of unit_price; supplier_currency stays the supplier default (H06).
  currency: z.enum(SupplierCurrency),
  unit_price: z.number(),
  min_buy: z.number().nullable(),
  lead_time: z.number().nullable(),
  is_preferred: z.boolean(),
});
export type ResponseItemSupplierDTO = z.infer<typeof ResponseItemSupplierSchema>;
