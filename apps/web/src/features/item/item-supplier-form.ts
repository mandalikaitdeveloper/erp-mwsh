import { z } from "zod";
import { SupplierCurrency } from "@erp/shared/enums";
import { hasMaxDecimals } from "@erp/shared/lib/decimal";
import { UnitPriceSchema } from "@erp/shared/lib/unit-price";
import {
  ITEM_DUPLICATE_SUPPLIER_MESSAGE,
  ITEM_MAX_SUPPLIERS,
  ITEM_MAX_SUPPLIERS_MESSAGE,
  ITEM_PREFERRED_MESSAGE,
  ITEM_PREFERRED_REQUIRED_MESSAGE,
  type RequestItemSupplierDTO,
  type ResponseItemSupplierDTO,
} from "@erp/shared/item/item-supplier.schema";
import type { RequestUpdateFgItemDTO, ResponseItemDTO } from "@erp/shared/item/item.schema";
import { RequestSupplierLinkSchema, SupplierRefSchema } from "@erp/shared/suppliers/supplier-link.schema";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";

// Purchase data of an item in a form (BR3–BR5, FF02). The form keeps text for numbers (FF04);
// the converter sends numbers. Rows and messages match docs/modules/item/purchase/ui.md and api.md.
export const CURRENCY_REQUIRED_MESSAGE = "Mata uang wajib diisi";
const SUPPLIER_REQUIRED_MESSAGE = "Supplier wajib dipilih.";
const PRICE_RANGE_MESSAGE = "Masukkan harga dari 0 hingga 1.000.000.000 dengan maksimal 4 angka desimal.";
const MOQ_MESSAGE = "MOQ harus angka 0 atau lebih.";
const MOQ_DECIMALS_MESSAGE = "Maksimal 2 angka desimal";
const LEAD_TIME_MESSAGE = "Lead time harus angka bulat 1 atau lebih.";
const MAX_UNIT_PRICE = 1_000_000_000;
const DECIMAL_TEXT = /^\d+(\.\d+)?$/;
const WHOLE_TEXT = /^\d+$/;

// The inline supplier of a new row (BR7). The shared SupplierRefSchema holds the rules and defaults (FT02).
const NewSupplierFormSchema = SupplierRefSchema.pick({ name: true, country: true, source: true, currency: true });
export type NewSupplierFormValues = z.input<typeof NewSupplierFormSchema>;

function priceMessage(text: string): string | null {
  if (!DECIMAL_TEXT.test(text) || Number(text) > MAX_UNIT_PRICE) return PRICE_RANGE_MESSAGE;
  const checked = UnitPriceSchema.safeParse(Number(text));
  return checked.success ? null : (checked.error.issues[0]?.message ?? PRICE_RANGE_MESSAGE);
}

// The shared field rules of a supplier row: the MOQ and lead time maximums and their messages (contract fix 3).
// The form runs the field schema itself, so no bound is copied here (FT02).
const SharedMinBuySchema = RequestSupplierLinkSchema.shape.min_buy;
const SharedLeadTimeSchema = RequestSupplierLinkSchema.shape.lead_time;

function sharedFieldMessage(
  result: { success: true } | { success: false; error: { issues: readonly { message: string }[] } },
  fallback: string,
): string | null {
  return result.success ? null : (result.error.issues[0]?.message ?? fallback);
}

function moqMessage(text: string): string | null {
  if (text === "") return null;
  if (!DECIMAL_TEXT.test(text)) return MOQ_MESSAGE;
  if (!hasMaxDecimals(2)(Number(text))) return MOQ_DECIMALS_MESSAGE;
  return sharedFieldMessage(SharedMinBuySchema.safeParse(Number(text)), MOQ_MESSAGE);
}

function leadTimeMessage(text: string): string | null {
  if (text === "") return null;
  if (!(WHOLE_TEXT.test(text) && Number(text) >= 1)) return LEAD_TIME_MESSAGE;
  return sharedFieldMessage(SharedLeadTimeSchema.safeParse(Number(text)), LEAD_TIME_MESSAGE);
}

// One supplier row. A row holds an existing supplier (`supplier_slug`) or a new one (`new_supplier`).
// The superRefine adds one message per field, so the form shows it on the field (FF06).
export const ItemSupplierRowFormSchema = z.object({
  supplier_slug: z.string().optional(),
  new_supplier: NewSupplierFormSchema.nullable(),
  currency: z.union([z.enum(SupplierCurrency), z.literal("")]),
  unit_price: z.string().trim(),
  min_buy: z.string().trim(),
  lead_time: z.string().trim(),
  is_preferred: z.boolean(),
}).superRefine((row, ctx) => {
  const addIssue = (path: string, message: string | null) => {
    if (message) ctx.addIssue({ code: "custom", path: [path], message });
  };
  addIssue("supplier_slug", !row.supplier_slug && !row.new_supplier ? SUPPLIER_REQUIRED_MESSAGE : null);
  addIssue("currency", row.currency === "" ? CURRENCY_REQUIRED_MESSAGE : null);
  addIssue("unit_price", priceMessage(row.unit_price));
  addIssue("min_buy", moqMessage(row.min_buy));
  addIssue("lead_time", leadTimeMessage(row.lead_time));
});

// The item limits (BR4): at most 5 rows, one preferred row, and one supplier per item.
export const ItemSuppliersFormSchema = z.array(ItemSupplierRowFormSchema)
  .max(ITEM_MAX_SUPPLIERS, ITEM_MAX_SUPPLIERS_MESSAGE)
  .superRefine((rows, ctx) => {
    if (rows.filter((row) => row.is_preferred).length > 1) {
      ctx.addIssue({ code: "custom", path: [], message: ITEM_PREFERRED_MESSAGE });
    }
    // BR9: a list with rows needs one preferred row. The API refuses the same list (AC16).
    if (rows.length > 0 && !rows.some((row) => row.is_preferred)) {
      ctx.addIssue({ code: "custom", path: [], message: ITEM_PREFERRED_REQUIRED_MESSAGE });
    }
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const identity = row.supplier_slug
        ? `slug:${row.supplier_slug}`
        : `name:${(row.new_supplier?.name ?? "").toLowerCase()}`;
      if (!seen.has(identity)) {
        seen.add(identity);
        return;
      }
      ctx.addIssue({
        code: "custom",
        path: row.supplier_slug ? [index, "supplier_slug"] : [index, "new_supplier", "name"],
        message: ITEM_DUPLICATE_SUPPLIER_MESSAGE,
      });
    });
  });

export type ItemSupplierFormRow = z.input<typeof ItemSupplierRowFormSchema>;

// The part of an item form that holds the supplier rows. Both item forms (FG Builder, RM) have it.
export interface ItemSupplierFormHost {
  suppliers?: ItemSupplierFormRow[];
}

export const EMPTY_ITEM_SUPPLIER_ROW: ItemSupplierFormRow = {
  supplier_slug: undefined,
  new_supplier: null,
  currency: "",
  unit_price: "",
  min_buy: "",
  lead_time: "",
  is_preferred: false,
};

export interface ItemSupplierFormIssue {
  path: string;
  message: string;
}

export type ItemSupplierConversion<T> = { ok: true; body: T } | { ok: false; issues: ItemSupplierFormIssue[] };

// The request fields of an item edit or create that hold the purchase data (api.md → PUT).
// Typed from the shared request DTO, so a contract change reaches this type (FT02).
export type ItemSupplierFields = Partial<Pick<RequestUpdateFgItemDTO, "plan_purchase" | "suppliers">>;

function optionalNumberText(text: string): number | null {
  return text === "" ? null : Number(text);
}

// Returns null only when the row lacks a currency or a supplier. The schema refuses both first;
// the check narrows the type of the currency field.
function toRequestRow(row: ItemSupplierFormRow): RequestItemSupplierDTO | null {
  if (row.currency === "") return null;
  const link = {
    currency: row.currency,
    unit_price: Number(row.unit_price),
    min_buy: optionalNumberText(row.min_buy),
    lead_time: optionalNumberText(row.lead_time),
    is_preferred: row.is_preferred,
  };
  if (row.supplier_slug) return { ...link, supplier_slug: row.supplier_slug };
  if (row.new_supplier) return { ...link, supplier: { ...row.new_supplier } };
  return null;
}

// Form rows → request rows. A failed check returns the issues with the path of the field (FF06).
export function toItemSupplierRequests(rows: readonly ItemSupplierFormRow[]): ItemSupplierConversion<RequestItemSupplierDTO[]> {
  const checked = ItemSuppliersFormSchema.safeParse(rows);
  if (!checked.success) {
    return {
      ok: false,
      issues: checked.error.issues.map((issue) => ({
        path: ["suppliers", ...issue.path].map(String).join("."),
        message: issue.message,
      })),
    };
  }
  const body: RequestItemSupplierDTO[] = [];
  for (const row of checked.data) {
    const request = toRequestRow(row);
    if (!request) return { ok: false, issues: [{ path: "suppliers", message: SUPPLIER_REQUIRED_MESSAGE }] };
    body.push(request);
  }
  return { ok: true, body };
}

// The purchase part of an item body. An omitted `suppliers` keeps the stored rows (api.md → PUT).
// A read-only section (`canEditSuppliers` false) omits it. After "Matikan" the rows are [] (BR6).
export function toItemSupplierFields(
  values: { plan_purchase?: boolean; suppliers?: readonly ItemSupplierFormRow[] },
  canEditSuppliers: boolean,
): ItemSupplierConversion<ItemSupplierFields> {
  const fields: ItemSupplierFields = values.plan_purchase === undefined ? {} : { plan_purchase: values.plan_purchase };
  if (!canEditSuppliers || values.suppliers === undefined) return { ok: true, body: fields };
  const rows = toItemSupplierRequests(values.suppliers);
  return rows.ok ? { ok: true, body: { ...fields, suppliers: rows.body } } : rows;
}

// The purchase part of an item body, for the converters. The form schema checks the rows before a
// converter runs (FF06), so a failed conversion here is a programming error, not user input.
export function itemSupplierBody(
  values: { plan_purchase?: boolean; suppliers?: readonly ItemSupplierFormRow[] },
  canEditSuppliers: boolean,
): ItemSupplierFields {
  const result = toItemSupplierFields(values, canEditSuppliers);
  if (!result.ok) throw new Error(result.issues[0]?.message ?? SUPPLIER_REQUIRED_MESSAGE);
  return result.body;
}

// An item without the flag is editable (shared item schema). A create has no stored rows.
export function canEditItemSuppliers(item: ResponseItemDTO | null): boolean {
  return item?.can_edit_suppliers ?? true;
}

// Stored links → form rows. Price and numbers become text, an empty MOQ or lead time becomes "".
export function toItemSupplierFormRows(links: readonly ResponseItemSupplierDTO[] | undefined): ItemSupplierFormRow[] {
  return (links ?? []).map((link) => ({
    supplier_slug: link.supplier_slug,
    new_supplier: null,
    currency: link.currency,
    unit_price: String(link.unit_price),
    min_buy: link.min_buy == null ? "" : String(link.min_buy),
    lead_time: link.lead_time == null ? "" : String(link.lead_time),
    is_preferred: link.is_preferred,
  }));
}

// The picker needs the stored suppliers even when the list page does not hold them (ui.md, RM edit).
export function itemSupplierFallbackOptions(links: readonly ResponseItemSupplierDTO[]): SupplierOption[] {
  return links.map((link) => ({
    slug: link.supplier_slug,
    name: link.supplier_name,
    currency: link.supplier_currency,
    country: link.supplier_country,
  }));
}

// A picked supplier fills the row currency (BR11). The same supplier keeps the row currency (BR3).
export function pickSupplierForRow(row: ItemSupplierFormRow, option: Pick<SupplierOption, "slug" | "currency">): ItemSupplierFormRow {
  if (row.supplier_slug === option.slug) return row;
  return { ...row, supplier_slug: option.slug, new_supplier: null, currency: option.currency };
}

// "Buat supplier baru" opens the inline fields with the shared defaults (LOCAL, IDR). The row takes the
// currency of the inline supplier, so a picked USD supplier does not keep USD (BR11, ui.md).
export function startNewSupplierRow(row: ItemSupplierFormRow): ItemSupplierFormRow {
  const newSupplier: NewSupplierFormValues = row.new_supplier ?? { name: "", country: "", source: "LOCAL", currency: "IDR" };
  return { ...row, supplier_slug: undefined, new_supplier: newSupplier, currency: newSupplier.currency ?? "IDR" };
}

// "Utama" marks one row only (BR4). "On" moves the mark to this row. "Off" changes nothing: the mark
// moves only when another row takes it, so an item with rows keeps one preferred row (BR9, N12).
export function setPreferredRow(rows: readonly ItemSupplierFormRow[], index: number, on: boolean): ItemSupplierFormRow[] {
  if (!on) return [...rows];
  return rows.map((row, i) => ({ ...row, is_preferred: i === index }));
}

// The first row of an item is "Utama" (BR9). A later row starts with Utama off.
export function emptySupplierRow(rowCount: number): ItemSupplierFormRow {
  return { ...EMPTY_ITEM_SUPPLIER_ROW, is_preferred: rowCount === 0 };
}

// Removing the "Utama" row gives "Utama" to the first remaining row (BR9, user Q6c).
export function removeSupplierRow(rows: readonly ItemSupplierFormRow[], index: number): ItemSupplierFormRow[] {
  const kept = rows.filter((_, i) => i !== index);
  if (!rows[index]?.is_preferred) return kept;
  return kept.map((row, i) => ({ ...row, is_preferred: i === 0 }));
}

// A supplier that another row holds is not offered again (BR4). The row's own supplier stays.
export function pickableSupplierOptions<T extends { slug: string }>(
  options: readonly T[],
  rows: readonly ItemSupplierFormRow[],
  index: number,
): T[] {
  const taken = new Set(rows.flatMap((row, i) => (i !== index && row.supplier_slug ? [row.supplier_slug] : [])));
  return options.filter((option) => !taken.has(option.slug));
}
