import { useFieldArray, useFormContext } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useSupplierQuery } from "@/features/suppliers/use.supplier";
import { useState } from "react";
import type { FGBuilderFormValues } from "../builder.schema";

interface Props {
  name: string; // e.g. "paired_rm_suppliers" or "recipe.items.0.rm.suppliers"
  label: string; // e.g. "Supplier (RM Pasangan)"
}

export function SupplierFormSection({ name, label }: Props) {
  const form = useFormContext<FGBuilderFormValues>();
  
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    // @ts-ignore
    name, // dynamic array path
  });

  const [search] = useState("");
  const { data: suppliers } = useSupplierQuery({ search, take: 50 });
  const options = (suppliers ?? []).map((s) => ({
    label: `${s.name} ${s.country ? `(${s.country})` : ""}`,
    value: s.slug,
  }));

  const setPreferred = (indexToSet: number) => {
    // @ts-ignore
    const current = (form.getValues(name) ?? []) as unknown[];
    const updated = current.map((s: unknown, idx) => ({
      ...(s as object),
      is_preferred: idx === indexToSet,
    }));
    // @ts-ignore
    form.setValue(name, updated, { shouldValidate: true });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{label}</h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append({ supplier_slug: "", unit_price: 0, is_preferred: fields.length === 0 })}
        >
          <Plus className="mr-2 h-4 w-4" />
          Tambah Supplier
        </Button>
      </div>

      {fields.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">Belum ada supplier.</p>
      ) : (
        <div className="space-y-2">
          {fields.map((field, index) => {
            const fieldPath = `${name}.${index}`;
            // @ts-ignore
            const isPref = form.watch(`${fieldPath}.is_preferred`);

            const handleSupplierChange = (val: string) => {
              const matched = options.find((o) => o.value === val);
              if (matched) {
                // @ts-ignore
                form.setValue(`${fieldPath}.supplier_slug`, matched.value, { shouldValidate: true });
                // @ts-ignore
                form.setValue(`${fieldPath}.supplier`, undefined, { shouldValidate: true });
              } else {
                // @ts-ignore
                form.setValue(`${fieldPath}.supplier_slug`, undefined, { shouldValidate: true });
                // @ts-ignore
                form.setValue(`${fieldPath}.supplier`, { name: val, country: "Indonesia", source: "LOCAL", currency: "IDR" }, { shouldValidate: true });
              }
            };

            // @ts-ignore
            const currentSlug = form.watch(`${fieldPath}.supplier_slug`);
            // @ts-ignore
            const currentName = form.watch(`${fieldPath}.supplier`);
            const comboboxValue = (currentSlug || (currentName as unknown as Record<string, unknown>)?.name || "") as unknown as string;

            return (
              <div key={field.id} className="grid grid-cols-12 gap-2 items-start bg-muted/20 p-2 rounded-lg border border-border">
                <div className="col-span-12 md:col-span-4">
                  <p className="text-[10px] font-bold text-muted-foreground mb-1">NAMA SUPPLIER *</p>
                  <div className="relative">
                    <input
                      type="text"
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      placeholder="Pilih/ketik ID/nama supplier..."
                      value={comboboxValue}
                      onChange={(e) => handleSupplierChange(e.target.value)}
                      list={`supplier-list-${field.id}`}
                    />
                    <datalist id={`supplier-list-${field.id}`}>
                      {options.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </datalist>
                  </div>
                  {/* @ts-ignore */}
                  {form.formState.errors?.[name]?.[index]?.supplier_slug && (
                    <p className="text-[10px] text-destructive mt-1">
                      {/* @ts-ignore */}
                      {form.formState.errors[name][index].supplier_slug.message}
                    </p>
                  )}
                  {/* @ts-ignore */}
                  {form.formState.errors?.[name]?.[index]?.supplier && (
                    <p className="text-[10px] text-destructive mt-1">
                      {/* @ts-ignore */}
                      {form.formState.errors[name][index].supplier.message}
                    </p>
                  )}
                </div>
                
                <div className="col-span-4 md:col-span-3">
                  <InputForm
                    required
                    type="number"
                    step="0.01"
                    control={form.control}
                    // @ts-ignore
                    name={`${fieldPath}.unit_price`}
                    label="HARGA (IDR) *"
                    placeholder="0"
                  />
                </div>

                <div className="col-span-3 md:col-span-2">
                  <InputForm
                    type="number"
                    control={form.control}
                    // @ts-ignore
                    name={`${fieldPath}.min_buy`}
                    label="MIN BELI"
                    placeholder="0"
                  />
                </div>

                <div className="col-span-3 md:col-span-2">
                  <InputForm
                    type="number"
                    control={form.control}
                    // @ts-ignore
                    name={`${fieldPath}.lead_time`}
                    label="LEAD (HR)"
                    placeholder="0"
                  />
                </div>

                <div className="col-span-2 md:col-span-1 flex flex-col items-center justify-center pt-5 gap-2">
                  <div className="flex items-center gap-1 cursor-pointer" onClick={() => setPreferred(index)}>
                    <Checkbox checked={isPref as unknown as boolean} onCheckedChange={() => setPreferred(index)} />
                    <span className="text-[10px] text-muted-foreground">Utama</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() => remove(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
