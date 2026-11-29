import { useId, useMemo } from "react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ITEM_MAX_SUPPLIERS, type ResponseItemSupplierDTO } from "@erp/shared/item/item-supplier.schema";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { mergeSupplierOptions, type SupplierOption } from "@/features/suppliers/components/supplier-picker";
import {
  EMPTY_ITEM_SUPPLIER_ROW,
  itemSupplierFallbackOptions,
  type ItemSupplierFormHost,
} from "../item-supplier-form";
import { ItemSupplierCard } from "./item-supplier-card";

interface ItemSupplierSectionProps {
  // `can_edit_suppliers`: false shows the readable rows read-only, with the access alert (BR8).
  canEditSuppliers: boolean;
  // The rows the edit loaded. They stay selectable when the supplier list does not hold them.
  loadedSuppliers?: readonly ResponseItemSupplierDTO[];
}

// The supplier section of an item form: one card per row, stacked (ui.md → Supplier card).
// The form owns the rows (`suppliers`); this component only edits them.
export function ItemSupplierSection({ canEditSuppliers, loadedSuppliers = [] }: ItemSupplierSectionProps) {
  const form = useFormContext<ItemSupplierFormHost>();
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "suppliers" });
  const { suppliers: readable } = useReadableSupplierOptions();
  const options = useMemo<SupplierOption[]>(() => mergeSupplierOptions(
    readable.map((supplier) => ({
      slug: supplier.slug,
      name: supplier.name,
      currency: supplier.currency,
      country: supplier.country,
    })),
    itemSupplierFallbackOptions(loadedSuppliers),
  ), [readable, loadedSuppliers]);

  const headingId = useId();
  const atLimit = fields.length >= ITEM_MAX_SUPPLIERS;
  const listError = form.formState.errors.suppliers?.message ?? form.formState.errors.suppliers?.root?.message;

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3 rounded-md border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-sm font-bold text-foreground">Supplier ({fields.length}/{ITEM_MAX_SUPPLIERS})</h3>
          <p className="text-xs text-muted-foreground">Harga, mata uang, MOQ, lead time, dan supplier utama.</p>
        </div>
        {canEditSuppliers && (
          <Button type="button" variant="outline" size="sm" className="h-9 text-xs font-bold" disabled={atLimit} onClick={() => append(EMPTY_ITEM_SUPPLIER_ROW)}>
            <Plus className="size-4" />Tambah Supplier
          </Button>
        )}
      </div>
      {canEditSuppliers && atLimit && <p className="text-xs text-muted-foreground">Maksimal {ITEM_MAX_SUPPLIERS} supplier per item.</p>}
      {!canEditSuppliers && (
        <Alert>
          <AlertDescription>Anda tidak punya akses ke semua supplier item ini, jadi supplier tidak bisa diubah.</AlertDescription>
        </Alert>
      )}
      {listError && <p role="alert" className="text-xs text-destructive">{listError}</p>}
      {fields.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {canEditSuppliers ? "Belum ada supplier. Klik Tambah Supplier untuk menambah." : "Belum ada supplier."}
        </p>
      )}
      {fields.map((field, index) => (
        <ItemSupplierCard
          key={field.id}
          index={index}
          options={options}
          readOnly={!canEditSuppliers}
          onRemove={() => remove(index)}
        />
      ))}
    </section>
  );
}
