import { useId, useMemo } from "react";
import { useFieldArray, useFormContext, Controller, useWatch } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SupplierPicker, mergeSupplierOptions, type SupplierOption } from "@/features/suppliers/components/supplier-picker";
import { SupplierCurrencySelect } from "@/features/suppliers/components/supplier-currency-select";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { useConvertToIdr } from "@/features/master/exchange-rate/use.exchange-rate";
import { CURRENCY_SYMBOL, formatUnitPrice } from "@/lib/utils";
import { optionalNumber, supplierLimitText, supplierRowLimit, type RMFormValues, type SupplierRowFormValues } from "../rm.schema";

// A new row has no currency until a supplier is picked (BR11); the converter refuses it empty.
const EMPTY_SUPPLIER_ROW: SupplierRowFormValues = {
    supplier_slug: undefined,
    unit_price: 0,
    min_buy: null,
    lead_time: null,
    is_preferred: false,
};

export function RMSupplierTable({ fallbackSuppliers }: { fallbackSuppliers?: readonly SupplierOption[] }) {
    const form = useFormContext<RMFormValues>();
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "suppliers",
    });
    // The supplier masters the account can read (general and/or fragrance) power
    // the picker + currency lookup.
    const { suppliers: readableSuppliers } = useReadableSupplierOptions();
    // The master lists are capped and active-only; keep the RM's already-linked
    // suppliers (which may be outside the page or trashed) selectable/visible.
    const supplierOptions = useMemo(
        () => mergeSupplierOptions(
            readableSuppliers.map((supplier) => ({
                slug: supplier.slug,
                name: supplier.name,
                currency: supplier.currency,
                country: supplier.country,
            })),
            fallbackSuppliers ?? [],
        ),
        [readableSuppliers, fallbackSuppliers],
    );

    // `fallbackSuppliers` holds the links the edit form loaded; a new RM has none (BR6).
    const loadedLinkCount = fallbackSuppliers?.length ?? 0;
    const atRowLimit = fields.length >= supplierRowLimit(loadedLinkCount);

    const setPreferred = (index: number) => {
        const current = form.getValues("suppliers") ?? [];
        const next = current.map((r, i) => ({ ...r, is_preferred: i === index }));
        form.setValue("suppliers", next, { shouldDirty: true });
    };

    return (
        <section className="flex min-w-0 flex-col gap-3 rounded-md border border-border p-4" aria-label="Supplier material">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="text-sm font-bold text-foreground">Supplier</h3><p className="text-xs text-muted-foreground">Mata uang, harga, minimum pembelian, lead time, dan supplier utama.</p><p className="text-xs text-muted-foreground">{supplierLimitText(loadedLinkCount)}</p></div>
                <Button type="button" variant="outline" size="sm" className="h-9 text-xs font-bold" disabled={atRowLimit} onClick={() => append(EMPTY_SUPPLIER_ROW)}>
                    <Plus className="size-4" />Tambah supplier
                </Button>
            </div>
            <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-xs [&_th]:border-r [&_th]:border-border [&_th:last-child]:border-r-0 [&_td]:border-r [&_td]:border-border [&_td:last-child]:border-r-0">
                    <thead className="bg-muted">
                        <tr>
                            <th className="text-left p-2 font-bold uppercase text-[10px] min-w-[220px]">Supplier</th>
                            <th className="text-left p-2 font-bold uppercase text-[10px] w-[110px]">Mata Uang</th>
                            <th className="text-left p-2 font-bold uppercase text-[10px] min-w-[170px]">Harga (Native)</th>
                            <th className="text-left p-2 font-bold uppercase text-[10px] w-[100px]">MoQ</th>
                            <th className="text-left p-2 font-bold uppercase text-[10px] w-[110px]">Lead (hari)</th>
                            <th className="text-center p-2 font-bold uppercase text-[10px] w-[60px]">Utama</th>
                            <th className="w-10"><span className="sr-only">Aksi supplier</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {fields.length === 0 && (
                            <tr>
                                <td colSpan={7} className="text-center p-4 text-muted-foreground">
                                    Belum ada supplier. Klik "+ Tambah supplier" untuk menambah.
                                </td>
                            </tr>
                        )}
                        {fields.map((field, index) => (
                            <SupplierRow
                                key={field.id}
                                index={index}
                                supplierList={supplierOptions}
                                onRemove={() => remove(index)}
                                onSetPreferred={() => setPreferred(index)}
                            />
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

interface SupplierRowProps {
    index: number;
    supplierList: readonly SupplierOption[];
    onRemove: () => void;
    onSetPreferred: () => void;
}

function SupplierRow({ index, supplierList, onRemove, onSetPreferred }: SupplierRowProps) {
    const form = useFormContext<RMFormValues>();
    const unitPrice = useWatch({
        control: form.control,
        name: `suppliers.${index}.unit_price`,
    }) as number | string | null | undefined;

    // The price is in the row currency (link currency), not the supplier default (BR1, BR11).
    const currency = useWatch({
        control: form.control,
        name: `suppliers.${index}.currency`,
    }) || null;
    const rowErrors = form.formState.errors.suppliers?.[index];
    const supplierErrorId = useId();
    const unitPriceErrorId = useId();
    const supplierError =
        rowErrors?.supplier_slug?.message ??
        rowErrors?.supplier?.message ??
        rowErrors?.message;
    const currencyError = rowErrors?.currency?.message;
    const unitPriceError = rowErrors?.unit_price
        ? "Masukkan harga dari 0 hingga 1.000.000.000 dengan maksimal 4 angka desimal."
        : undefined;
    const minBuyError = rowErrors?.min_buy?.message;
    const leadTimeError = rowErrors?.lead_time?.message;
    const numericPrice = Number(unitPrice);
    const { idr, rate, stale } = useConvertToIdr(
        Number.isFinite(numericPrice) ? numericPrice : 0,
        currency,
    );

    const showLive =
        currency != null &&
        currency !== "IDR" &&
        Number.isFinite(numericPrice) &&
        numericPrice > 0 &&
        idr != null;

    return (
        <tr className="border-t border-border align-top">
            <td className="p-1">
                <Controller
                    control={form.control}
                    name={`suppliers.${index}.supplier_slug`}
                    render={({ field: f }) => (
                        <SupplierPicker
                            aria-label={`Supplier ${index + 1}`}
                            aria-invalid={supplierError ? true : undefined}
                            aria-describedby={supplierError ? supplierErrorId : undefined}
                            value={(f.value as string | null | undefined) ?? null}
                            onChange={(slug) => {
                                const changed = slug !== f.value;
                                f.onChange(slug ?? undefined);
                                // A different supplier is a new link: its currency defaults to the supplier currency (BR11).
                                // The same supplier keeps the row currency (BR3).
                                const picked = supplierList.find((s) => s.slug === slug);
                                if (changed && picked) form.setValue(`suppliers.${index}.currency`, picked.currency, { shouldDirty: true, shouldValidate: true });
                            }}
                            suppliers={supplierList}
                        />
                    )}
                />
                {supplierError && <p id={supplierErrorId} role="alert" className="mt-0.5 text-[10px] text-destructive">{supplierError}</p>}
            </td>
            <td className="p-1">
                <Controller
                    control={form.control}
                    name={`suppliers.${index}.currency`}
                    render={({ field: f }) => (
                        <SupplierCurrencySelect
                            aria-label={`Mata uang supplier ${index + 1}`}
                            value={f.value || null}
                            onChange={f.onChange}
                        />
                    )}
                />
                {currencyError && <p role="alert" className="mt-0.5 text-[10px] text-destructive">{currencyError}</p>}
            </td>
            <td className="p-1">
                <div className="relative">
                    <Input
                        aria-label={`Harga supplier ${index + 1}`}
                        type="number"
                        step="0.0001"
                        min={0}
                        className="h-8 text-xs pr-14 font-mono"
                        aria-invalid={unitPriceError ? true : undefined}
                        aria-describedby={unitPriceError ? unitPriceErrorId : undefined}
                        {...form.register(`suppliers.${index}.unit_price`, { valueAsNumber: true })}
                    />
                    {currency && (
                        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-black uppercase text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border pointer-events-none">
                            {CURRENCY_SYMBOL[currency]}
                        </span>
                    )}
                </div>
                {unitPriceError && <p id={unitPriceErrorId} role="alert" className="mt-0.5 text-[10px] text-destructive">{unitPriceError}</p>}
                {showLive && (
                    <p className="mt-0.5 text-[9px] font-mono text-muted-foreground">
                        ≈ {formatUnitPrice(idr!, "IDR")}
                        {rate != null && (
                            <span className="ml-1 text-muted-foreground/60">
                                @ {rate.toLocaleString("id-ID", { maximumFractionDigits: 2 })}
                            </span>
                        )}
                        {stale && <span className="ml-1 text-warning">⚠ stale</span>}
                    </p>
                )}
            </td>
            <td className="p-1">
                <Input
                    aria-label={`MOQ supplier ${index + 1}`}
                    type="number"
                    step="0.01"
                    min={0}
                    className="h-8 text-xs"
                    aria-invalid={minBuyError ? true : undefined}
                    {...form.register(`suppliers.${index}.min_buy`, { setValueAs: optionalNumber })}
                />
                {minBuyError && <p role="alert" className="mt-0.5 text-[10px] text-destructive">{minBuyError}</p>}
            </td>
            <td className="p-1">
                <Input
                    aria-label={`Lead time supplier ${index + 1}`}
                    type="number"
                    min={1}
                    className="h-8 text-xs"
                    aria-invalid={leadTimeError ? true : undefined}
                    {...form.register(`suppliers.${index}.lead_time`, { setValueAs: optionalNumber })}
                />
                {leadTimeError && <p role="alert" className="mt-0.5 text-[10px] text-destructive">{leadTimeError}</p>}
            </td>
            <td className="p-1">
                <div className="flex items-center justify-center h-8">
                    <Controller
                        control={form.control}
                        name={`suppliers.${index}.is_preferred`}
                        render={({ field: f }) => (
                            <input
                                type="radio"
                                name="rm-supplier-preferred"
                                aria-label={`Set supplier row ${index + 1} as preferred`}
                                checked={!!f.value}
                                onChange={onSetPreferred}
                                className="h-4 w-4 cursor-pointer accent-primary"
                            />
                        )}
                    />
                </div>
            </td>
            <td className="p-1">
                <div className="flex items-center justify-center h-8">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                        aria-label="Hapus row supplier"
                        onClick={onRemove}
                    >
                        <X className="h-3.5 w-3.5" />
                    </Button>
                </div>
            </td>
        </tr>
    );
}
