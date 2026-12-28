import { useState, useEffect, useRef, useContext } from "react";
import { ItemLabelsContext, itemLabel } from "./po-rm-labels";
import { Pencil, X } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePurchaseOrderItemOptions } from "@/features/purchase/po/use.po";
import { useDebounce } from "@/shared/hooks";
import { CURRENCY_SYMBOL, formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { ResponsePurchaseOrderItemOptionDTO } from "@erp/shared/purchase/po/item-options.schema";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { cn, formatQuantity } from "@/lib/utils";
import { PoCorrectionChip, usePendingCorrection } from "./po-correction-chip";
import { lineReasonKind } from "./po-line-reason";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";
import { itemQuantityText, lineMasterPrice, linkCurrencyMismatch, unitEquivalenceText, unitOptionLabel } from "./po-editor-defaults";

const PRIORITY_OPTIONS = [
    { value: "NON_PRIORITY", label: RM_WORK_ORDER_PRIORITY_LABELS.NON_PRIORITY },
    { value: "PRIORITY", label: RM_WORK_ORDER_PRIORITY_LABELS.PRIORITY },
];

// Stable empty list for "no supplier yet" and "no answer yet": `options` is an effect dependency.
const NO_ITEMS: ResponsePurchaseOrderItemOptionDTO[] = [];

export function PoLineEditor({
    index,
    onRemove,
    currency,
    exchangeRate,
    supplierSlug,
    isEditing = false,
    lineId,
    onSupplierItemTransitionChange,
}: {
    index: number;
    onRemove?: () => void;
    currency: SupplierCurrencyDTO;
    exchangeRate?: number;
    supplierSlug?: string;
    isEditing?: boolean;
    lineId: string;
    onSupplierItemTransitionChange?: (lineId: string, isBlocking: boolean) => void;
}) {
    const { control, watch, getValues, setValue, setError, clearErrors, formState } = useFormContext<PurchaseOrderFormValues>();
    const errors = formState.errors.items?.[index];
    const itemId = watch(`items.${index}.item_id`);
    const unitId = watch(`items.${index}.unit_id`);
    const lineSlug = watch(`items.${index}.item_slug`);
    const storedUnitName = watch(`items.${index}.unit_name`);
    const pricePending = usePendingCorrection((c) => c.scope === "PO_ITEM" && lineSlug !== undefined && c.anchor_po_item_slug === lineSlug && c.field === "unit_price");
    const orderedQty = watch(`items.${index}.ordered_qty`);
    const allocations = watch(`items.${index}.allocations`);
    const unitPrice = watch(`items.${index}.unit_price`);
    const [isPriceEditing, setIsPriceEditing] = useState(false);
    const priceEditSnapshotRef = useRef<{
        unitPrice: string;
        overrideReason: string | null | undefined;
        syncMasterPrice: boolean;
    } | null>(null);
    const initialItemRef = useRef(itemId);
    const itemWasChangedRef = useRef(false);
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search, 300);
    // The picker reads the item options of the PO supplier (BR1), never `/inventory/rm` (user design Q1).
    const { options: queriedItems, isLoading, isFetching, isError, refetch } = usePurchaseOrderItemOptions({
        supplierSlug,
        search: debouncedSearch || undefined,
        take: 50,
    });
    // A fresh `[]` each render re-ran the supplier effect below (several setValue calls per line per render).
    const items = supplierSlug && queriedItems.length > 0 ? queriedItems : NO_ITEMS;
    const [selectedItemOption, setSelectedItemOption] = useState<{
        supplierSlug: string;
        option: ResponsePurchaseOrderItemOptionDTO;
    }>();
    const [settledSupplierSlug, setSettledSupplierSlug] = useState(supplierSlug);
    const supplierTransitioning = settledSupplierSlug !== supplierSlug;
    const supplierQuerySettled = Boolean(supplierSlug) && !isLoading && !isFetching && !isError;
    const supplierItemTransitionBlocking = Boolean(itemId) && supplierTransitioning && !supplierQuerySettled;
    const selectedItem = supplierSlug && !supplierTransitioning
        ? items.find((option) => option.item_id === itemId)
            ?? (selectedItemOption?.supplierSlug === supplierSlug && selectedItemOption.option.item_id === itemId ? selectedItemOption.option : undefined)
        : undefined;
    const appliedMasterPriceRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        onSupplierItemTransitionChange?.(lineId, supplierItemTransitionBlocking);
        return () => onSupplierItemTransitionChange?.(lineId, false);
    }, [lineId, onSupplierItemTransitionChange, supplierItemTransitionBlocking]);
    useEffect(() => {
        if (!itemId) setValue(`items.${index}.sync_master_price`, false);
    }, [index, itemId, setValue]);
    // The summary and the stale-draft review name a newly chosen item by this label.
    const itemLabels = useContext(ItemLabelsContext);
    useEffect(() => {
        if (selectedItem) itemLabels?.set(selectedItem.item_id, itemLabel(selectedItem));
    }, [itemLabels, selectedItem?.item_id, selectedItem?.sku, selectedItem?.name]);

    // BR6, BR10: the line unit is one of the item units; a new line starts in the item unit (AC10), and so does a line
    // whose item the buyer changes. A stored line keeps its unit.
    const lastItemIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!selectedItem) return;
        const switched = lastItemIdRef.current !== undefined && lastItemIdRef.current !== selectedItem.item_id;
        lastItemIdRef.current = selectedItem.item_id;
        if (switched || !selectedItem.units.some((unit) => unit.unit_id === unitId)) {
            setValue(`items.${index}.unit_id`, selectedItem.unit.id, { shouldDirty: true });
            clearErrors(`items.${index}.unit_id`);
        }
    }, [clearErrors, index, selectedItem, setValue, unitId]);
    const selectedUnit = selectedItem?.units.find((unit) => unit.unit_id === unitId);
    const isItemUnit = selectedItem !== undefined && selectedItem.unit.id === unitId;
    const unitName = selectedUnit?.name ?? (selectedItem ? undefined : storedUnitName ?? undefined);
    useEffect(() => {
        if (selectedItem && selectedUnit && (getValues(`items.${index}.unit_name`) ?? null) !== selectedUnit.name) {
            setValue(`items.${index}.unit_name`, selectedUnit.name, { shouldDirty: false });
        }
    }, [getValues, index, selectedItem, selectedUnit, setValue]);
    // BR12: the master price and its sync belong to the item unit only.
    useEffect(() => {
        if (selectedItem && !isItemUnit && getValues(`items.${index}.sync_master_price`)) {
            setValue(`items.${index}.sync_master_price`, false);
        }
    }, [getValues, index, isItemUnit, selectedItem, setValue]);

    const masterLink = selectedItem && selectedItem.master_price !== null && selectedItem.master_currency !== null
        ? { unit_price: selectedItem.master_price, currency: selectedItem.master_currency }
        : undefined;
    const masterPrice = isItemUnit ? lineMasterPrice(masterLink, currency) : null;
    const linkMismatch = isItemUnit && linkCurrencyMismatch(masterLink, currency);
    const linkCurrency = masterLink?.currency;
    useEffect(() => {
        setValue(`items.${index}.master_unit_price`, masterPrice, { shouldDirty: false });
    }, [index, masterPrice, setValue]);
    useEffect(() => {
        if (itemId !== initialItemRef.current) itemWasChangedRef.current = true;
    }, [itemId]);
    // React Hook Form marks every field of an appended row dirty (no default at that index), so `dirty` cannot tell a typed price from
    // the placeholder of `defaultLine()`, and a typed value equal to the placeholder looks untouched. A "change" event comes only
    // from user input (setValue sends none), so it marks the price as the user's (F4, BR10, CF1-F2).
    const priceTypedByUserRef = useRef(false);
    useEffect(() => {
        const subscription = watch((_values, { name, type }) => {
            if (type === "change" && name === `items.${index}.unit_price`) priceTypedByUserRef.current = true;
        });
        return () => subscription.unsubscribe();
    }, [index, watch]);
    useEffect(() => {
        const preserveInitialEditSnapshot = isEditing && !itemWasChangedRef.current;
        if (preserveInitialEditSnapshot || !supplierSlug || !selectedItem || priceTypedByUserRef.current) return;
        if (!isItemUnit) {
            // The master price is per item unit (BR12): a price that this editor filled does not carry to another unit.
            if (appliedMasterPriceRef.current !== undefined) {
                appliedMasterPriceRef.current = undefined;
                setValue(`items.${index}.unit_price`, "", { shouldDirty: false });
            }
            return;
        }
        if (masterPrice === null) return;

        const priceKey = `${supplierSlug}:${selectedItem.item_id}:${currency}`;
        if (appliedMasterPriceRef.current === priceKey) return;
        appliedMasterPriceRef.current = priceKey;
        setValue(`items.${index}.unit_price`, masterPrice, { shouldDirty: false });
    }, [currency, index, isEditing, isItemUnit, masterPrice, selectedItem, setValue, supplierSlug]);
    useEffect(() => {
        const selected = items.find((option) => option.item_id === itemId);
        if (selected && !supplierTransitioning && supplierSlug) {
            setSelectedItemOption({ supplierSlug, option: selected });
        }
    }, [itemId, items, supplierSlug, supplierTransitioning]);
    useEffect(() => {
        if (!supplierSlug) {
            setValue(`items.${index}.item_id`, "");
            setValue(`items.${index}.unit_id`, 0);
            setValue(`items.${index}.unit_name`, null);
            setValue(`items.${index}.sync_master_price`, false);
            setValue(`items.${index}.master_unit_price`, null, { shouldDirty: false });
            setIsPriceEditing(false);
            priceEditSnapshotRef.current = null;
            setSelectedItemOption(undefined);
            setSettledSupplierSlug(undefined);
            return;
        }
        if (!supplierTransitioning) return;
        if (!supplierQuerySettled) {
            if (itemId && errors?.item_id?.type !== "supplier-item-query") {
                setError(`items.${index}.item_id`, {
                    type: "supplier-item-query",
                    message: "Tunggu daftar item supplier selesai dimuat sebelum menyimpan.",
                });
            }
            return;
        }
        if (!itemId || items.some((option) => option.item_id === itemId)) {
            clearErrors(`items.${index}.item_id`);
            setSettledSupplierSlug(supplierSlug);
            return;
        }
        // WHY: wait for the supplier-filtered response before clearing, so a
        // loading transition cannot erase an otherwise valid existing line.
        setValue(`items.${index}.item_id`, "");
        setValue(`items.${index}.unit_id`, 0);
        setValue(`items.${index}.unit_name`, null);
        setValue(`items.${index}.sync_master_price`, false);
        setValue(`items.${index}.master_unit_price`, null, { shouldDirty: false });
        setIsPriceEditing(false);
        priceEditSnapshotRef.current = null;
        setSelectedItemOption(undefined);
        setSettledSupplierSlug(supplierSlug);
    }, [clearErrors, errors?.item_id?.type, index, itemId, items, setError, setValue, supplierQuerySettled, supplierSlug, supplierTransitioning]);
    const numericOrderedQty = Number(orderedQty);
    const reasonKind = lineReasonKind({ orderedQty, allocations, woOpenQty: watch(`items.${index}.wo_open_qty`) });
    // Ordered below the Work Order allocation: the payload cuts the allocation (cutAllocationsToOrdered), the WO stays open.
    const allocatedCents = allocations.reduce((total, allocation) => total + Math.round(Number(allocation.allocated_qty) * 100), 0);
    const belowAllocation = orderedQty.trim() !== "" && Number.isFinite(numericOrderedQty) && Math.round(numericOrderedQty * 100) < allocatedCents;
    // BR6, AC28: a quantity above the active allocation of a Work Order line is a warning, never an error. The note shows beside it.
    const allocatedQty = watch(`items.${index}.allocated_qty`);
    const aboveAllocation = allocatedQty != null && orderedQty.trim() !== "" && Number.isFinite(numericOrderedQty) && numericOrderedQty > allocatedQty;
    // BR19, BR5: a line with a Work Order allocation shows its Priority as text; a manual line has the select.
    const isWorkOrderLine = allocations.length > 0;
    const priority = watch(`items.${index}.priority`) ?? "NON_PRIORITY";
    const numericUnitPrice = Number(unitPrice);
    // An empty price is "not set yet", not zero (a free sample has an explicit "0").
    const hasUnitPrice = String(unitPrice ?? "").trim() !== "";
    const calculatedSubtotal = Number.isFinite(numericOrderedQty) && Number.isFinite(numericUnitPrice)
        ? numericOrderedQty * numericUnitPrice
        : 0;
    const subtotal = Number.isFinite(calculatedSubtotal) ? calculatedSubtotal : 0;
    // L136: the same money format as "Total PO" (IDR whole, other currencies 2 decimals).
    const subtotalDisplay = formatCurrencyAmount(subtotal, currency);
    // AC7: a line in a conversion unit also shows its quantity in the item unit ("= 1.500 PCS").
    const itemUnitQuantity = selectedItem && selectedUnit && !isItemUnit && orderedQty.trim() !== ""
        ? itemQuantityText(orderedQty, selectedUnit.ratio, 6)
        : null;
    const unitOptions = (selectedItem?.units ?? []).map((unit) => ({
        value: unit.unit_id,
        label: unitOptionLabel(unit, selectedItem?.unit.name ?? "", unit.unit_id === selectedItem?.unit.id),
        triggerLabel: unit.name,
    }));
    const unitEquivalence = selectedItem && selectedUnit ? unitEquivalenceText(selectedUnit, selectedItem.unit.name, isItemUnit) : null;
    const itemMasterOptions = (supplierTransitioning ? [] : items).map((option) => ({
        value: option.item_id,
        label: `${itemLabel(option)} (${option.item_type})`,
    }));
    const itemOptions = selectedItem && !itemMasterOptions.some((option) => option.value === selectedItem.item_id)
        ? [{ value: selectedItem.item_id, label: `${itemLabel(selectedItem)} (${selectedItem.item_type})` }, ...itemMasterOptions]
        : itemMasterOptions;
    const subtotalIdrDisplay = exchangeRate && Number.isFinite(exchangeRate)
        ? formatCurrencyAmount(subtotal * exchangeRate, "IDR")
        : null;
    const priceLabel = unitName ? `Harga / ${unitName}` : "Harga Satuan";
    const startPriceEditing = () => {
        priceEditSnapshotRef.current = {
            unitPrice: getValues(`items.${index}.unit_price`),
            overrideReason: getValues(`items.${index}.override_reason`),
            syncMasterPrice: getValues(`items.${index}.sync_master_price`) ?? false,
        };
        setIsPriceEditing(true);
    };
    const cancelPriceEditing = () => {
        const snapshot = priceEditSnapshotRef.current;
        if (snapshot) {
            setValue(`items.${index}.unit_price`, snapshot.unitPrice, { shouldDirty: true, shouldValidate: true });
            setValue(`items.${index}.override_reason`, snapshot.overrideReason, { shouldDirty: true, shouldValidate: true });
            setValue(`items.${index}.sync_master_price`, snapshot.syncMasterPrice, { shouldDirty: true, shouldValidate: true });
            clearErrors([
                `items.${index}.unit_price`,
                `items.${index}.override_reason`,
                `items.${index}.sync_master_price`,
            ]);
        }
        priceEditSnapshotRef.current = null;
        setIsPriceEditing(false);
    };

    return (
        <article className="flex flex-col gap-4 rounded-md border border-border bg-card p-4" aria-labelledby={`po-line-${index + 1}`}>
            <header className="flex items-center justify-between gap-2">
                <h3 id={`po-line-${index + 1}`} className="text-sm font-bold text-foreground">Baris {index + 1}</h3>
                {onRemove && (
                    <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label={`Hapus baris ${index + 1}`}>
                        Hapus
                    </Button>
                )}
            </header>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="col-span-full flex flex-col gap-3">
                    <EnhancedCreatableCombobox
                        name={`items.${index}.item_id`}
                        label={`Item baris ${index + 1}`}
                        placeholder="Pilih item dari master data"
                        options={itemOptions}
                        isLoading={isLoading}
                        isError={isError}
                        refetch={refetch}
                        onSearchChange={setSearch}
                        allowCreate={false}
                        hideUnresolvedValue={Boolean(itemId && !selectedItem)}
                        required
                    />
                    {/* The combobox renders the item_id error itself. */}
                </div>
                <div className="col-span-full sm:col-span-1">
                    {/* BR6: the item unit first, then the units of its conversion, each with its factor. */}
                    <SelectForm
                        name={`items.${index}.unit_id`}
                        control={control}
                        label="Satuan"
                        placeholder={selectedItem ? "Pilih satuan" : "Pilih item dulu"}
                        options={unitOptions}
                        disabled={!selectedItem}
                        error={errors?.unit_id}
                        required
                    />
                    {unitEquivalence !== null && <p className="mt-1.5 text-[11px] tabular-nums text-muted-foreground">{unitEquivalence}</p>}
                </div>
                {/* One grid cell: the chip must sit under the Qty input, not take the next column. */}
                <div className="flex flex-col gap-1.5">
                    <InputForm
                        name={`items.${index}.ordered_qty`}
                        control={control}
                        label="Qty Pesan"
                        type="number"
                        step="any"
                        min="0.01"
                        blankNumberValue={null}
                        numberAsString
                        suffix={unitName}
                        error={errors?.ordered_qty}
                    />
                    {itemUnitQuantity !== null && selectedItem && (
                        <p className="text-[11px] tabular-nums text-muted-foreground">= {itemUnitQuantity} {selectedItem.unit.name}</p>
                    )}
                    {/* DS-M06: one validation state per field. The quantity error wins; the warning shows only without it. */}
                    {aboveAllocation && !errors?.ordered_qty && (
                        <p role="status" className="text-[11px] font-medium text-warning">Qty melebihi kebutuhan WO</p>
                    )}
                    {belowAllocation && (
                        <p className="text-[11px] text-muted-foreground">Alokasi Work Order dipotong menjadi {formatQuantity(numericOrderedQty)}. Sisa Work Order tetap terbuka.</p>
                    )}
                    <PoCorrectionChip match={(c) => c.scope === "PO_ITEM" && lineSlug !== undefined && c.anchor_po_item_slug === lineSlug && c.field === "ordered_qty"} />
                </div>
                <div className={cn("flex flex-col gap-3 rounded-md border bg-muted/50 p-3", pricePending ? "border-warning/40" : "border-border")}>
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
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{priceLabel}</p>
                                <p className="truncate text-sm font-bold tabular-nums text-foreground">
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
                <div className="col-span-full sm:col-span-1">
                    {isWorkOrderLine ? (
                        <div className="flex flex-col gap-1.5">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Priority</p>
                            <p className="text-sm text-foreground">Priority baris {index + 1}: {RM_WORK_ORDER_PRIORITY_LABELS[priority]}</p>
                            {errors?.priority?.message && <p className="text-xs text-destructive">{errors.priority.message}</p>}
                        </div>
                    ) : (
                        <SelectForm
                            name={`items.${index}.priority`}
                            control={control}
                            label={`Priority baris ${index + 1}`}
                            options={PRIORITY_OPTIONS}
                            error={errors?.priority}
                        />
                    )}
                </div>
                <div className="col-span-full">
                    {/* A server gate error shows the field even when the local hint says no reason is needed (s1-F3). */}
                    {(reasonKind !== null || aboveAllocation || Boolean(errors?.manual_reason)) && (
                        <TextareaForm
                            name={`items.${index}.manual_reason`}
                            control={control}
                            label={reasonKind === "manual" ? "Catatan kuantitas manual" : "Catatan qty beda WO"}
                            placeholder={reasonKind === "wo" ? "Catatan qty PO berbeda dari sisa kuantitas Work Order..." : "Catatan kebutuhan kuantitas manual..."}
                            error={errors?.manual_reason}
                            maxLength={500}
                        />
                    )}
                    {(isPriceEditing || Boolean(errors?.override_reason)) && (
                        <TextareaForm
                            name={`items.${index}.override_reason`}
                            control={control}
                            label={isPriceEditing ? "Catatan override harga" : "Catatan override"}
                            placeholder={isPriceEditing ? "Catatan perubahan harga..." : "Catatan perbedaan harga atau mata uang..."}
                            error={errors?.override_reason}
                            maxLength={500}
                        />
                    )}
                </div>
            </div>

            <p className="text-right text-xs font-mono text-muted-foreground">Subtotal: {subtotalDisplay}{subtotalIdrDisplay && <span className="ml-2">≈ {subtotalIdrDisplay}</span>}</p>
        </article>
    );
}
