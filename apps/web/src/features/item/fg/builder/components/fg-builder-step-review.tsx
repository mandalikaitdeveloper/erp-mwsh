import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatProductSize } from "@/lib/utils/product-size";
import { formatUnitPrice } from "@/lib/utils";
import type { ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { ITEM_GENDER_LABEL, ITEM_STATUS_LABEL } from "@/features/item/components/item-labels";
import { useItemSupplierOptions } from "@/features/item/use-item-supplier-options";
import type { SupplierOption } from "@/features/suppliers/components/supplier-picker";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";
import { ItemUnitConversionSummary } from "@/features/item/components/item-unit-conversion-field";
import type { FgBuilderFormValues } from "../builder.schema";

type EditableStep = "identitas" | "detail" | "pembelian";

interface FgBuilderStepReviewProps {
  values: FgBuilderFormValues;
  /** The stored rows of the item, so the names of the rows show when the supplier list does not hold them. */
  loadedSuppliers?: readonly ResponseItemSupplierDTO[];
  /** One stable key per supplier row, in row order: the useFieldArray field id (R2-1). Names can repeat or change. */
  supplierKeys: readonly string[];
  /** Goes back to the step of one summary section. Nothing is saved here. */
  onEdit: (step: EditableStep) => void;
}

/** Step Tinjau: a read-only summary per section, each with Ubah back to its step. Tambah or Simpan saves it. */
export function FgBuilderStepReview({ values, loadedSuppliers, supplierKeys, onEdit }: FgBuilderStepReviewProps) {
  const supplierOptions = useItemSupplierOptions(loadedSuppliers);
  const identitas: Array<[string, string]> = [
    ["SKU", values.sku],
    ["Nama", values.name],
    ["Kategori", values.category],
    ["Satuan", values.unit],
  ];
  const detail: Array<[string, string]> = [
    ["Ukuran", formatProductSize(values.size)],
    ["Gender", values.gender ? ITEM_GENDER_LABEL[values.gender] : "—"],
    ["Others", values.is_others ? "Ya" : "Tidak"],
    ["Status", values.status ? ITEM_STATUS_LABEL[values.status] : "—"],
    ["Deskripsi", values.description || "—"],
  ];
  const planned = values.plan_purchase === true;
  const rows = values.suppliers ?? [];

  return (
    <section aria-label="Tinjau" className="flex flex-col gap-4">
      <ReviewSection title="Identitas" rows={identitas} onEdit={() => onEdit("identitas")}>
        <div className="text-sm">
          <p className="text-muted-foreground">Konversi</p>
          <ItemUnitConversionSummary id={values.unit_conversion_id} />
        </div>
      </ReviewSection>
      <ReviewSection title="Detail" rows={detail} onEdit={() => onEdit("detail")} />
      <ReviewSection
        title="Pembelian"
        rows={[["Rencanakan Pembelian", planned ? "Ya" : "Tidak"]]}
        onEdit={() => onEdit("pembelian")}
      >
        {planned && <SupplierLines rows={rows} keys={supplierKeys} options={supplierOptions} />}
      </ReviewSection>
    </section>
  );
}

interface SupplierLinesProps {
  rows: ItemSupplierFormRow[];
  keys: readonly string[];
  options: readonly SupplierOption[];
}

// One line per supplier row: the name, "Utama" for the preferred row, and the unit price in its currency.
// The key is the row's field id, so two rows with one inline name keep apart (R2-1).
function SupplierLines({ rows, keys, options }: SupplierLinesProps) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Belum ada supplier.</p>;
  return (
    <ul className="flex flex-col gap-1 text-sm text-foreground">
      {rows.map((row, index) => {
        const name = row.new_supplier?.name || options.find((option) => option.slug === row.supplier_slug)?.name || "—";
        const price = row.currency === "" || row.unit_price === "" ? "—" : formatUnitPrice(Number(row.unit_price), row.currency);
        return (
          <li key={keys[index]} className="break-words">
            {name}{row.is_preferred ? " · Utama" : ""} · {price}
          </li>
        );
      })}
    </ul>
  );
}

interface ReviewSectionProps {
  title: string;
  rows: Array<[string, string]>;
  onEdit: () => void;
  children?: ReactNode;
}

function ReviewSection({ title, rows, onEdit, children }: ReviewSectionProps) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>Ubah</Button>
      </div>
      <dl className="grid grid-cols-1 gap-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words text-sm font-medium text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
