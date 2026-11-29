import { useFormContext, useWatch, Controller } from "react-hook-form";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SupplierPicker, type SupplierOption } from "@/features/suppliers/components/supplier-picker";
import { SupplierCurrencySelect } from "@/features/suppliers/components/supplier-currency-select";
import { useConvertToIdr } from "@/features/master/exchange-rate/use.exchange-rate";
import { formatUnitPrice } from "@/lib/utils";
import {
  EMPTY_ITEM_SUPPLIER_ROW,
  pickableSupplierOptions,
  pickSupplierForRow,
  setPreferredRow,
  startNewSupplierRow,
  type ItemSupplierFormHost,
  type ItemSupplierFormRow,
} from "../item-supplier-form";

const SOURCE_OPTIONS = [
  { value: "LOCAL", label: "Lokal" },
  { value: "IMPORT", label: "Impor" },
];

interface ItemSupplierCardProps {
  index: number;
  options: readonly SupplierOption[];
  readOnly: boolean;
  onRemove: () => void;
}

// One supplier row as a card (ui.md → Supplier card). The picker, the inline new supplier,
// the price with its "≈ Rp" hint, Utama, MOQ, and Lead Time (hari).
export function ItemSupplierCard({ index, options, readOnly, onRemove }: ItemSupplierCardProps) {
  const form = useFormContext<ItemSupplierFormHost>();
  const row = useWatch({ control: form.control, name: `suppliers.${index}` }) ?? EMPTY_ITEM_SUPPLIER_ROW;
  const rows = useWatch({ control: form.control, name: "suppliers" }) ?? [];
  const rowErrors = form.formState.errors.suppliers?.[index];
  const pickable = pickableSupplierOptions(options, rows, index);

  const updateRow = (next: ItemSupplierFormRow) => {
    form.setValue(`suppliers.${index}`, next, { shouldDirty: true, shouldValidate: true });
  };
  const setPreferred = (on: boolean) => {
    form.setValue("suppliers", setPreferredRow(form.getValues("suppliers") ?? [], index, on), { shouldDirty: true });
  };

  // "≈ Rp" hint for a price in a foreign currency (ui.md, DS-W02). No rate, no hint.
  const price = Number(row.unit_price);
  const { idr } = useConvertToIdr(Number.isFinite(price) ? price : 0, row.currency || null);
  const hint = row.currency !== "" && row.currency !== "IDR" && price > 0 && idr != null ? formatUnitPrice(idr, "IDR") : null;

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label>Supplier</Label>
          {row.new_supplier ? (
            // Inline mode: the trigger shows the typed name. A click returns to the picker of existing suppliers.
            <Button
              type="button"
              variant="outline"
              aria-label={`Supplier ${index + 1}`}
              disabled={readOnly}
              className="h-8 w-full justify-start text-xs"
              onClick={() => updateRow({ ...row, new_supplier: null })}
            >
              <span className="truncate">{row.new_supplier.name || "Supplier baru"}</span>
            </Button>
          ) : (
            <SupplierPicker
              aria-label={`Supplier ${index + 1}`}
              aria-invalid={rowErrors?.supplier_slug ? true : undefined}
              value={row.supplier_slug ?? null}
              suppliers={pickable}
              disabled={readOnly}
              createLabel="Buat supplier baru"
              onChange={(slug) => {
                const option = options.find((item) => item.slug === slug);
                if (option) updateRow(pickSupplierForRow(row, option));
              }}
              onInlineCreate={() => updateRow(startNewSupplierRow(row))}
            />
          )}
          {rowErrors?.supplier_slug?.message && <p role="alert" className="text-[10px] text-destructive">{rowErrors.supplier_slug.message}</p>}
        </div>
        <div className="flex flex-col items-center gap-1 pt-6">
          <Switch
            aria-label={`Utama supplier ${index + 1}`}
            checked={row.is_preferred}
            disabled={readOnly}
            onCheckedChange={setPreferred}
          />
          <Label className="text-[10px]">Utama</Label>
        </div>
        {!readOnly && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="mt-5 text-destructive" aria-label="Hapus Supplier" onClick={onRemove}>
                <Trash2 className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Hapus Supplier</TooltipContent>
          </Tooltip>
        )}
      </div>

      {row.new_supplier && (
        <div className="grid grid-cols-1 gap-3 rounded-md bg-muted/50 p-3 sm:grid-cols-2">
          <InputForm
            name={`suppliers.${index}.new_supplier.name`}
            control={form.control}
            label="Nama"
            disabled={readOnly}
            error={rowErrors?.new_supplier?.name}
          />
          <InputForm
            name={`suppliers.${index}.new_supplier.country`}
            control={form.control}
            label="Negara"
            disabled={readOnly}
            error={rowErrors?.new_supplier?.country}
          />
          <SelectForm
            name={`suppliers.${index}.new_supplier.source`}
            control={form.control}
            label="Sumber"
            options={SOURCE_OPTIONS}
            disabled={readOnly}
            error={rowErrors?.new_supplier?.source}
          />
          <Controller
            control={form.control}
            name={`suppliers.${index}.new_supplier.currency`}
            render={({ field }) => (
              <div className="space-y-1.5">
                <Label>Mata Uang</Label>
                <SupplierCurrencySelect
                  aria-label={`Mata uang supplier baru ${index + 1}`}
                  value={field.value}
                  disabled={readOnly}
                  onChange={(currency) => {
                    field.onChange(currency);
                    // The new supplier's currency is the default of its row (BR11).
                    form.setValue(`suppliers.${index}.currency`, currency, { shouldDirty: true });
                  }}
                />
              </div>
            )}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <InputForm
            name={`suppliers.${index}.unit_price`}
            control={form.control}
            label="Harga"
            type="number"
            numberAsString
            inputMode="decimal"
            step="0.0001"
            min={0}
            disabled={readOnly}
            error={rowErrors?.unit_price}
          />
          {hint && <p className="text-[10px] font-mono text-muted-foreground">≈ {hint}</p>}
        </div>
        <Controller
          control={form.control}
          name={`suppliers.${index}.currency`}
          render={({ field }) => (
            <div className="space-y-1.5">
              <Label>Mata Uang</Label>
              <SupplierCurrencySelect
                aria-label={`Mata uang supplier ${index + 1}`}
                value={field.value || null}
                disabled={readOnly}
                onChange={field.onChange}
              />
              {rowErrors?.currency?.message && <p role="alert" className="text-[10px] text-destructive">{rowErrors.currency.message}</p>}
            </div>
          )}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <InputForm
          name={`suppliers.${index}.min_buy`}
          control={form.control}
          label="MOQ"
          type="number"
          numberAsString
          step="0.01"
          min={0}
          disabled={readOnly}
          error={rowErrors?.min_buy}
        />
        <InputForm
          name={`suppliers.${index}.lead_time`}
          control={form.control}
          label="Lead Time (hari)"
          type="number"
          numberAsString
          step="1"
          min={1}
          disabled={readOnly}
          error={rowErrors?.lead_time}
        />
      </div>
    </div>
  );
}
