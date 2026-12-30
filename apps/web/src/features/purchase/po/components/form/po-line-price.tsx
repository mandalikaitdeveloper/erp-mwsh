import { Pencil, X } from "lucide-react";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { cn } from "@/lib/utils";
import { useFormContext } from "react-hook-form";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponsePurchaseOrderItemOptionDTO } from "@erp/shared/purchase/po/item-options.schema";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { CURRENCY_SYMBOL, formatUnitPrice } from "@/lib/utils/currency";
import { PoCorrectionChip, usePendingCorrection } from "./po-correction-chip";
import { linkCurrencyMismatch } from "./po-editor-defaults";
import type { PurchaseOrderFormValues } from "./po.form.schema";

type Props = {
    index: number;
    selectedItem?: ResponsePurchaseOrderItemOptionDTO;
    unitName?: string;
    currency: SupplierCurrencyDTO;
    masterPrice: string | null;
    masterLink: Parameters<typeof linkCurrencyMismatch>[0];
    isItemUnit: boolean;
    isPriceEditing: boolean;
    startPriceEditing: () => void;
    cancelPriceEditing: () => void;
};

export function PoLinePrice({ index, selectedItem, unitName, currency, masterPrice, masterLink, isItemUnit, isPriceEditing, startPriceEditing, cancelPriceEditing }: Props) {
    const { control, watch, formState } = useFormContext<PurchaseOrderFormValues>();
    const errors = formState.errors.items?.[index];
    const lineSlug = watch(`items.${index}.item_slug`);
    const itemId = watch(`items.${index}.item_id`);
    const unitPrice = watch(`items.${index}.unit_price`);
    const numericUnitPrice = Number(unitPrice);
    // Keep an explicit zero for free samples.
    const hasUnitPrice = String(unitPrice ?? "").trim() !== "";
    const linkMismatch = isItemUnit && linkCurrencyMismatch(masterLink, currency);
    const linkCurrency = masterLink?.currency;
    const priceLabel = unitName ? `Harga / ${unitName}` : "Harga Satuan";
    const pricePending = usePendingCorrection((c) => c.scope === "PO_ITEM" && lineSlug !== undefined && c.anchor_po_item_slug === lineSlug && c.field === "unit_price");
    return (
        <div className={cn("flex flex-col gap-3 self-start rounded-md border bg-background px-3 py-2", pricePending ? "border-warning/40" : "border-border")}>
            <PoCorrectionChip match={(c) => c.scope === "PO_ITEM" && lineSlug !== undefined && c.anchor_po_item_slug === lineSlug && c.field === "unit_price"} />
            <div className={isPriceEditing ? undefined : "hidden"}>
                <div className="flex flex-col gap-3">
                    <InputForm
                        name={`items.${index}.unit_price`}
                        control={control}
                        label={priceLabel}
                        type="number"
                        step="any"
                        min="0"
                        blankNumberValue={null}
                        numberAsString
                        suffix={CURRENCY_SYMBOL[currency]}
                        error={errors?.unit_price}
                    />
                    {isItemUnit && masterPrice !== null && (
                        <p className="text-[11px] text-muted-foreground">Harga master: {formatUnitPrice(Number(masterPrice), currency)} / {unitName}</p>
                    )}
                    {isItemUnit && (
                        <CheckboxForm
                            name={`items.${index}.sync_master_price`}
                            control={control}
                            label={`Sinkron harga master baris ${index + 1}`}
                            error={errors?.sync_master_price}
                        />
                    )}
                    {isItemUnit && linkMismatch && (
                        <p className="text-[11px] text-muted-foreground">
                            Harga master memakai {linkCurrency}, berbeda dari PO. Simpan ke harga master (mata uang menjadi {currency}).
                        </p>
                    )}
                    {selectedItem && !isItemUnit && (
                        <p className="text-[11px] text-muted-foreground">Harga master hanya untuk satuan item ({selectedItem.unit.name}).</p>
                    )}
                    {isPriceEditing && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Batalkan edit harga baris ${index + 1}`}
                            onClick={cancelPriceEditing}
                            className="self-end text-muted-foreground"
                        >
                            <X className="size-3.5" aria-hidden />
                            Batal
                        </Button>
                    )}
                </div>
            </div>
            {!isPriceEditing && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-xs font-medium text-muted-foreground">{priceLabel}</p>
                        <p className="text-sm font-semibold tabular-nums text-foreground [overflow-wrap:anywhere]">
                            {hasUnitPrice && Number.isFinite(numericUnitPrice) ? formatUnitPrice(numericUnitPrice, currency) : "—"}
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!itemId || !selectedItem}
                        aria-label={`Edit harga baris ${index + 1}`}
                        onClick={startPriceEditing}
                        className="shrink-0 border-info/25 text-info hover:bg-info/10"
                    >
                        <Pencil className="size-3.5" aria-hidden />
                        Edit Harga
                    </Button>
                </div>
            )}
        </div>
    );
}
