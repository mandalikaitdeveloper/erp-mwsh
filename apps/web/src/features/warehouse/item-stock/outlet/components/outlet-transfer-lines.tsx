import type { Control, FieldErrors, UseFieldArrayReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import type { ResponseStockTransferOutletItemOptionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQuantity } from "@/lib/utils";
import { transferConditionLabels } from "@/features/warehouse/transfer/transfer.labels";
import { TransferFormSection } from "@/features/warehouse/transfer/components/transfer-form-layout";
import type { OutletReturnFormValues } from "../outlet-transfer-form.schema";

const GRID = "md:grid-cols-[2fr_1fr_1fr_5.5rem]";

interface OutletTransferLinesProps {
    control: Control<OutletReturnFormValues>;
    errors: FieldErrors<OutletReturnFormValues>;
    fields: UseFieldArrayReturn<OutletReturnFormValues, "items">;
    rows: OutletReturnFormValues["items"];
    disabled: boolean;
    /** True once an outlet is chosen: the options of an unchosen outlet are not loaded. */
    outletChosen: boolean;
    options: ResponseStockTransferOutletItemOptionDTO[];
    optionsPending: boolean;
    optionsError: boolean;
    hasSearch: boolean;
    onRetryOptions: () => void;
    onSearchChange: (search: string) => void;
    /** The option of a picked item, kept after a new search replaces the list. */
    optionOf: (itemId: string) => ResponseStockTransferOutletItemOptionDTO | undefined;
    onPick: (option: ResponseStockTransferOutletItemOptionDTO) => void;
    /** Sisa of Penyimpanan Return for an item, with the Dipesan of the saved line given back (BR72). */
    sisaOf: (itemId: string) => number | undefined;
}

/** The lines of a Retur: FG items with the condition fixed to Return and "Sisa: n" under the quantity (ui.md S7f, Retur baru). */
export function OutletTransferLines({
    control, errors, fields, rows, disabled, outletChosen, options, optionsPending, optionsError, hasSearch, onRetryOptions, onSearchChange, optionOf, onPick, sisaOf,
}: OutletTransferLinesProps) {
    const listError = errors.items?.message || errors.items?.root?.message;
    return (
        <TransferFormSection
            title="Barang"
            action={<Button type="button" variant="outline" size="sm" disabled={disabled || !outletChosen} onClick={() => fields.append({ item_id: "", qty: 1 })}><Plus aria-hidden="true" /> Tambah Barang</Button>}
        >
            {outletChosen && optionsPending && <div aria-label="Memuat barang" className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}
            {optionsError && <Alert variant="destructive"><AlertDescription>Barang gagal dimuat. Coba lagi.</AlertDescription><Button type="button" variant="outline" size="sm" onClick={onRetryOptions}>Muat ulang</Button></Alert>}
            {outletChosen && !optionsPending && !optionsError && options.length === 0 && !hasSearch && (
                <p className="text-sm text-muted-foreground">Tidak ada stok Penyimpanan Return di outlet ini.</p>
            )}
            {!outletChosen && <p className="text-sm text-muted-foreground">Pilih outlet dulu</p>}
            {listError && <p role="alert" className="text-xs text-destructive">{listError}</p>}
            {fields.fields.length > 0 && (
                <div className={`hidden gap-3 px-3 text-[10px] font-extrabold uppercase text-muted-foreground md:grid ${GRID}`} aria-hidden="true"><span>Barang</span><span>Kondisi</span><span>Jumlah</span><span /></div>
            )}
            <div className="flex flex-col gap-3">
                {fields.fields.map((field, index) => {
                    const row = rows[index];
                    if (!row) return null;
                    const picked = optionOf(row.item_id);
                    const choices = picked && !options.some((option) => option.item_id === picked.item_id) ? [picked, ...options] : options;
                    const sisa = sisaOf(row.item_id);
                    return (
                        <div key={field.id} className={`grid items-start gap-3 rounded-md border border-border p-3 md:[&_label]:sr-only ${GRID}`}>
                            <div className="min-w-0 space-y-1">
                                <SelectForm
                                    control={control}
                                    name={`items.${index}.item_id`}
                                    disabled={disabled}
                                    label="Barang"
                                    placeholder="Pilih barang"
                                    canSearching
                                    error={errors.items?.[index]?.item_id}
                                    options={choices.map((option) => ({ value: option.item_id, label: option.name, description: `SKU/Barcode: ${option.sku} · Sisa ${formatQuantity(sisaOf(option.item_id) ?? option.available_qty, 0)}` }))}
                                    onSearchChange={onSearchChange}
                                    onValueChange={(itemId) => { const option = options.find((item) => item.item_id === itemId); if (option) onPick(option); }}
                                />
                                {picked && <p className="break-words text-xs text-muted-foreground">SKU/Barcode: {picked.sku}</p>}
                            </div>
                            {/* The condition is fixed: a Retur carries Return lines only (BR78). */}
                            <div className="text-sm text-destructive">{transferConditionLabels.RETURN}</div>
                            <div className="space-y-1">
                                <InputForm
                                    control={control}
                                    name={`items.${index}.qty`}
                                    disabled={disabled}
                                    label="Jumlah"
                                    type="number"
                                    min="1"
                                    step={1}
                                    error={errors.items?.[index]?.qty}
                                    className="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                />
                                {sisa !== undefined && <p className="text-xs text-muted-foreground">{`Sisa: ${formatQuantity(sisa, 0)}`}</p>}
                            </div>
                            <Button type="button" variant="outline" size="sm" disabled={disabled} aria-label={`Hapus barang baris ${index + 1}`} onClick={() => fields.remove(index)}><Trash2 aria-hidden="true" /> Hapus</Button>
                            {errors.items?.[index]?.message && <p role="alert" className="text-xs text-destructive md:col-span-4">{errors.items[index]?.message}</p>}
                        </div>
                    );
                })}
            </div>
        </TransferFormSection>
    );
}
