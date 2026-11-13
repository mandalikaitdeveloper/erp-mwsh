import { useState } from "react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { SupplierCurrency, SupplierSource } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Input } from "@/components/ui/input";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { supplierLimitText, supplierRowLimit } from "@/features/inventory/rm/rm.schema";
import type { FGBuilderFormValues } from "../builder.schema";
import { currencyOfSupplier, newExistingSupplierRow, newInlineSupplierRow } from "../builder.utils";

const CURRENCY_OPTIONS = SupplierCurrency.map((currency) => ({ value: currency, label: currency }));

// A slug link needs the read key of that supplier's master (general or fragrance).
const SUPPLIER_READ_KEYS = [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead];

type SupplierArrayPath = "paired_rm_suppliers" | `recipe.items.${number}.rm.suppliers`;
type SupplierRowPath = `${SupplierArrayPath}.${number}`;

interface Props {
  name: SupplierArrayPath;
  label: string;
}

export function SupplierFormSection({ name, label }: Props) {
  const form = useFormContext<FGBuilderFormValues>();
  const { fields, append, remove } = useFieldArray({ control: form.control, name });
  const suppliers = form.watch(name) ?? [];
  const arrayError = form.getFieldState(name, form.formState).error;
  // rm-supplier-limit BR6: the builder only creates RMs, so no links are loaded and the row limit is 5.
  const atRowLimit = fields.length >= supplierRowLimit(0);

  const setPreferred = (index: number) => {
    form.setValue(name, (form.getValues(name) ?? []).map((supplier, i) => ({
      ...supplier, is_preferred: i === index,
    })), { shouldValidate: true });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex flex-wrap gap-2">
          <Can anyOf={SUPPLIER_READ_KEYS}>
            <Button type="button" variant="outline" size="sm" disabled={atRowLimit} onClick={() => append(newExistingSupplierRow(fields.length === 0))}>
              <Plus className="mr-2 h-4 w-4" />Supplier tersedia
            </Button>
          </Can>
          <Can perm={PERMISSIONS.supplier.create}>
            <Button type="button" variant="outline" size="sm" disabled={atRowLimit} onClick={() => append(newInlineSupplierRow(fields.length === 0))}>
              <Plus className="mr-2 h-4 w-4" />Supplier baru
            </Button>
          </Can>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{supplierLimitText(0)}</p>
      {arrayError?.message && <p role="alert" className="text-xs text-destructive">{arrayError.message}</p>}
      {fields.length === 0 ? <p className="text-xs text-muted-foreground italic">Belum ada supplier.</p> : (
        <div role="radiogroup" aria-label={`Supplier utama: ${label}`} className="space-y-3">
          {fields.map((field, index) => (
            <div key={field.id} className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
              <SupplierRow path={`${name}.${index}`} />
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input type="radio" name={`${name}-preferred`} checked={suppliers[index]?.is_preferred ?? false} onChange={() => setPreferred(index)} className="h-4 w-4 accent-primary" />
                  Supplier utama #{index + 1}
                </label>
                <Button type="button" variant="ghost" size="icon" aria-label={`Hapus supplier ${index + 1}`} className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => remove(index)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SupplierRow({ path }: { path: SupplierRowPath }) {
  const form = useFormContext<FGBuilderFormValues>();
  const supplier = form.watch(`${path}.supplier`);
  return (
    <div className="space-y-3">
      {supplier ? (
        <Can perm={PERMISSIONS.supplier.create}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputForm required control={form.control} name={`${path}.supplier.name`} label="NAMA SUPPLIER BARU" />
            <InputForm required control={form.control} name={`${path}.supplier.country`} label="NEGARA" />
            <SelectForm control={form.control} name={`${path}.supplier.source`} label="SUMBER" options={SupplierSource.map((source) => ({ value: source, label: source }))} />
            <SelectForm control={form.control} name={`${path}.supplier.currency`} label="MATA UANG" options={CURRENCY_OPTIONS}
              // The row currency follows the currency of the new supplier (BR11); the user can still change it.
              onValueChange={(value) => {
                const currency = SupplierCurrency.find((item) => item === value);
                if (currency) form.setValue(`${path}.currency`, currency, { shouldDirty: true, shouldValidate: true });
              }} />
          </div>
        </Can>
      ) : (
        <Can anyOf={SUPPLIER_READ_KEYS}><ExistingSupplier path={path} /></Can>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <SelectForm required control={form.control} name={`${path}.currency`} label="MATA UANG HARGA" options={CURRENCY_OPTIONS}
          error={form.getFieldState(`${path}.currency`, form.formState).error} />
        <InputForm required type="number" step="0.0001" control={form.control} name={`${path}.unit_price`} label="HARGA" />
        <InputForm type="number" blankNumberValue={null} control={form.control} name={`${path}.min_buy`} label="MIN BELI" />
        <InputForm type="number" blankNumberValue={null} control={form.control} name={`${path}.lead_time`} label="LEAD TIME (HARI)" />
      </div>
    </div>
  );
}

function ExistingSupplier({ path }: { path: SupplierRowPath }) {
  const form = useFormContext<FGBuilderFormValues>();
  const [search, setSearch] = useState("");
  const { suppliers, isLoading, isError } = useReadableSupplierOptions({ search, take: 50 });
  // The slug of the last render: the field already holds the new slug when onValueChange runs.
  const pickedSlug = useWatch({ control: form.control, name: `${path}.supplier_slug` });
  return (
    <div className="space-y-2">
      <Input aria-label="Cari supplier" placeholder="Cari nama supplier..." value={search} onChange={(event) => setSearch(event.target.value)} />
      <SelectForm required control={form.control} name={`${path}.supplier_slug`} label="SUPPLIER TERSEDIA" isLoading={isLoading}
        options={suppliers.map((supplier) => ({ value: supplier.slug, label: `${supplier.name} (${supplier.country ?? "-"})` }))}
        // A different supplier is a new link: its currency defaults to the supplier currency (BR11).
        // The same supplier keeps the row currency (BR3).
        onValueChange={(slug) => {
          if (slug === pickedSlug) return;
          const currency = currencyOfSupplier(suppliers, slug);
          if (currency) form.setValue(`${path}.currency`, currency, { shouldDirty: true, shouldValidate: true });
        }}
        error={form.getFieldState(`${path}.supplier_slug`, form.formState).error} />
      {isError && <p role="alert" className="text-xs text-destructive">Gagal memuat supplier.</p>}
    </div>
  );
}
