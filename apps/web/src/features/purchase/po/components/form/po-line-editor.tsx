import { useState, useEffect, useRef, useContext } from "react";
import { RmLabelsContext } from "./po-rm-labels";
import { Pencil, X } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { InputForm } from "@/components/ui/form/input";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { TextareaForm } from "@/components/ui/form/text.area";
import { useInventoryRMQuery } from "@/features/inventory/rm/use.rm";
import { useDebounce } from "@/shared/hooks";
import { CURRENCY_SYMBOL, formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import type { SupplierCurrencyDTO } from "@erp/shared";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { cn, formatQuantity } from "@/lib/utils";
import { PoCorrectionChip, usePendingCorrection } from "./po-correction-chip";
import { lineReasonKind } from "./po-line-reason";
import { lineMasterPrice, linkCurrencyMismatch } from "./po-editor-defaults";

// Stable empty list for "no supplier yet": `rms` is an effect dependency.
const NO_RMS: ReturnType<typeof useInventoryRMQuery>["data"] = [];

export function PoLineEditor({
    index,
    onRemove,
    selectedRmSlugs,
    currency,
    exchangeRate,
    supplierSlug,
    isEditing = false,
    lineId,
    onSupplierRmTransitionChange,
}: {
    index: number;
    onRemove?: () => void;
    selectedRmSlugs: string[];
    currency: SupplierCurrencyDTO;
    exchangeRate?: number;
    supplierSlug?: string;
    isEditing?: boolean;
    lineId: string;
    onSupplierRmTransitionChange?: (lineId: string, isBlocking: boolean) => void;
}) {
    const { control, watch, getValues, setValue, setError, clearErrors, formState } = useFormContext<PurchaseOrderFormValues>();
    const errors = formState.errors.items?.[index];
    const rm = watch(`items.${index}.rm_slug`);
    const pricePending = usePendingCorrection((c) => c.scope === "PO_ITEM" && c.anchor_rm_slug === rm && c.field === "unit_price");
    const orderedQty = watch(`items.${index}.ordered_qty`);
    const allocations = watch(`items.${index}.allocations`);
    const unitPrice = watch(`items.${index}.unit_price`);
    const [isPriceEditing, setIsPriceEditing] = useState(false);
    const priceEditSnapshotRef = useRef<{
        unitPrice: string;
        overrideReason: string | null | undefined;
        syncMasterPrice: boolean;
    } | null>(null);
    const initialRmRef = useRef(rm);
    const rmWasChangedRef = useRef(false);
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search, 300);
    const rmQueryParams = supplierSlug
        ? {
              take: 50,
              search: debouncedSearch || undefined,
              supplier_slug: supplierSlug,
          }
        : undefined;
    const { data: queriedRms, isLoading, isFetching, isError, refetch } = useInventoryRMQuery(rmQueryParams);
    // A fresh `[]` each render re-ran the supplier effect below (several setValue calls per line per render).
    const rms = supplierSlug ? queriedRms : NO_RMS;
    const [selectedRmOption, setSelectedRmOption] = useState<{
        supplierSlug: string;
        option: (typeof rms)[number];
    }>();
    const [settledSupplierSlug, setSettledSupplierSlug] = useState(supplierSlug);
    const supplierTransitioning = settledSupplierSlug !== supplierSlug;
    const supplierQuerySettled = Boolean(supplierSlug) && !isLoading && !isFetching && !isError;
    const supplierRmTransitionBlocking = Boolean(rm) && supplierTransitioning && !supplierQuerySettled;
    const selectedRm = supplierSlug && !supplierTransitioning
        ? rms.find((item) => item.slug === rm)
            ?? (selectedRmOption?.supplierSlug === supplierSlug ? selectedRmOption.option : undefined)
        : undefined;
    const appliedMasterPriceRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        onSupplierRmTransitionChange?.(lineId, supplierRmTransitionBlocking);
        return () => onSupplierRmTransitionChange?.(lineId, false);
    }, [lineId, onSupplierRmTransitionChange, supplierRmTransitionBlocking]);
    useEffect(() => {
        if (!rm) setValue(`items.${index}.sync_master_price`, false);
    }, [index, rm, setValue]);
    // BR6: the master price counts only when the currency of this line's link equals the PO currency.
    // The summary and the stale-draft review name a newly chosen material by this label.
    const rmLabels = useContext(RmLabelsContext);
    useEffect(() => {
        if (selectedRm) rmLabels?.set(selectedRm.slug, [selectedRm.barcode, selectedRm.name].filter(Boolean).join(" - "));
    }, [rmLabels, selectedRm?.slug, selectedRm?.barcode, selectedRm?.name]);
    const selectedLink = supplierSlug && selectedRm
        ? selectedRm.suppliers?.find((supplier) => supplier.supplier_slug === supplierSlug)
        : undefined;
    const masterPrice = lineMasterPrice(selectedLink, currency);
    const linkMismatch = linkCurrencyMismatch(selectedLink, currency);
    const linkCurrency = selectedLink?.currency;
    useEffect(() => {
        if (rm !== initialRmRef.current) rmWasChangedRef.current = true;
    }, [rm]);
    // README handover-to-fg BR2: the line keeps its RM pair so the editor can offer FG warehouses.
    // Primitive deps and a change check: selectedRm is a new object each render, so an object dep
    // or an unconditional setValue would re-render forever.
    const pairedFgCode = rm ? selectedRm?.paired_fg?.code ?? null : null;
    const pairedFgName = rm ? selectedRm?.paired_fg?.name ?? null : null;
    const pairKnown = !rm || selectedRm !== undefined;
    useEffect(() => {
        if (!pairKnown) return;
        const next = pairedFgCode && pairedFgName ? { code: pairedFgCode, name: pairedFgName } : null;
        const current = getValues(`items.${index}.paired_fg`) ?? null;
        if ((current?.code ?? null) === (next?.code ?? null) && (current?.name ?? null) === (next?.name ?? null)) return;
        setValue(`items.${index}.paired_fg`, next, { shouldDirty: false });
    }, [getValues, index, pairKnown, pairedFgCode, pairedFgName, setValue]);
    useEffect(() => {
        setValue(`items.${index}.master_unit_price`, masterPrice, { shouldDirty: false });
    }, [index, masterPrice, setValue]);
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
        const preserveInitialEditSnapshot = isEditing && !rmWasChangedRef.current;
        if (preserveInitialEditSnapshot || !supplierSlug || !selectedRm || priceTypedByUserRef.current) return;
        if (masterPrice === null) return;

        const priceKey = `${supplierSlug}:${selectedRm.slug}:${currency}`;
        if (appliedMasterPriceRef.current === priceKey) return;
        appliedMasterPriceRef.current = priceKey;
        setValue(`items.${index}.unit_price`, masterPrice, { shouldDirty: false });
    }, [currency, index, isEditing, masterPrice, selectedRm, setValue, supplierSlug]);
    useEffect(() => {
        const selected = rms.find((item) => item.slug === rm);
        if (selected && !supplierTransitioning && supplierSlug) {
            setSelectedRmOption({ supplierSlug, option: selected });
        }
    }, [rm, rms, supplierSlug, supplierTransitioning]);
    useEffect(() => {
        if (!supplierSlug) {
            setValue(`items.${index}.rm_slug`, "");
            setValue(`items.${index}.sync_master_price`, false);
            setValue(`items.${index}.master_unit_price`, null, { shouldDirty: false });
            setIsPriceEditing(false);
            priceEditSnapshotRef.current = null;
            setSelectedRmOption(undefined);
            setSettledSupplierSlug(undefined);
            return;
        }
        if (!supplierTransitioning) return;
        if (!supplierQuerySettled) {
            if (rm && errors?.rm_slug?.type !== "supplier-rm-query") {
                setError(`items.${index}.rm_slug`, {
                    type: "supplier-rm-query",
                    message: "Tunggu daftar bahan baku supplier selesai dimuat sebelum menyimpan.",
                });
            }
            return;
        }
        if (!rm || rms.some((item) => item.slug === rm)) {
            clearErrors(`items.${index}.rm_slug`);
            setSettledSupplierSlug(supplierSlug);
            return;
        }
        // WHY: wait for the supplier-filtered response before clearing, so a
        // loading transition cannot erase an otherwise valid existing line.
        setValue(`items.${index}.rm_slug`, "");
        setValue(`items.${index}.sync_master_price`, false);
        setValue(`items.${index}.master_unit_price`, null, { shouldDirty: false });
        setIsPriceEditing(false);
        priceEditSnapshotRef.current = null;
        setSelectedRmOption(undefined);
        setSettledSupplierSlug(supplierSlug);
    }, [clearErrors, errors?.rm_slug?.type, index, rm, rms, setError, setValue, supplierQuerySettled, supplierSlug, supplierTransitioning]);
    const numericOrderedQty = Number(orderedQty);
    const reasonKind = lineReasonKind({ orderedQty, allocations, woOpenQty: watch(`items.${index}.wo_open_qty`) });
    // Ordered below the Work Order allocation: the payload cuts the allocation (cutAllocationsToOrdered), the WO stays open.
    const allocatedCents = allocations.reduce((total, allocation) => total + Math.round(Number(allocation.allocated_qty) * 100), 0);
    const belowAllocation = orderedQty.trim() !== "" && Number.isFinite(numericOrderedQty) && Math.round(numericOrderedQty * 100) < allocatedCents;
    const numericUnitPrice = Number(unitPrice);
    // An empty price is "not set yet", not zero (a free sample has an explicit "0").
    const hasUnitPrice = String(unitPrice ?? "").trim() !== "";
    const calculatedSubtotal = Number.isFinite(numericOrderedQty) && Number.isFinite(numericUnitPrice)
        ? numericOrderedQty * numericUnitPrice
        : 0;
    const subtotal = Number.isFinite(calculatedSubtotal) ? calculatedSubtotal : 0;
    // L136: the same money format as "Total PO" (IDR whole, other currencies 2 decimals).
    const subtotalDisplay = formatCurrencyAmount(subtotal, currency);
    const rmMasterOptions = (supplierTransitioning ? [] : rms)
        .filter((item) => item.slug === rm || !selectedRmSlugs.includes(item.slug))
        .map((item) => ({
            value: item.slug,
            label: [item.barcode, item.name].filter(Boolean).join(" - "),
        }));
    const rmOptions = selectedRm && !rmMasterOptions.some((option) => option.value === selectedRm.slug)
        ? [{ value: selectedRm.slug, label: [selectedRm.barcode, selectedRm.name].filter(Boolean).join(" - ") }, ...rmMasterOptions]
        : rmMasterOptions;
    const subtotalIdrDisplay = exchangeRate && Number.isFinite(exchangeRate)
        ? formatCurrencyAmount(subtotal * exchangeRate, "IDR")
        : null;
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
                        name={`items.${index}.rm_slug`}
                        label={`RM baris ${index + 1}`}
                        placeholder="Pilih bahan baku dari master data"
                        options={rmOptions}
                        isLoading={isLoading}
                        isError={isError}
                        refetch={refetch}
                        onSearchChange={setSearch}
                        allowCreate={false}
                        hideUnresolvedValue={Boolean(rm && !selectedRm)}
                        required
                    />
                    {errors?.rm_slug && (
                        <p className="text-xs text-destructive">{errors.rm_slug.message}</p>
                    )}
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
                        suffix={selectedRm?.unit}
                        error={errors?.ordered_qty}
                    />
                    {belowAllocation && (
                        <p className="text-[11px] text-muted-foreground">Alokasi Work Order dipotong menjadi {formatQuantity(numericOrderedQty)}. Sisa Work Order tetap terbuka.</p>
                    )}
                    <PoCorrectionChip match={(c) => c.scope === "PO_ITEM" && c.anchor_rm_slug === rm && c.field === "ordered_qty"} />
                </div>
                <div className={cn("flex flex-col gap-3 rounded-md border bg-muted/50 p-3", pricePending ? "border-warning/40" : "border-border")}>
                    <PoCorrectionChip match={(c) => c.scope === "PO_ITEM" && c.anchor_rm_slug === rm && c.field === "unit_price"} />
                    <div className={isPriceEditing ? undefined : "hidden"}>
                        <div className="flex flex-col gap-3">
                            <InputForm
                                name={`items.${index}.unit_price`}
                                control={control}
                                label="Harga Satuan"
                                type="number"
                                step="any"
                                min="0"
                                blankNumberValue={null}
                                numberAsString
                                suffix={CURRENCY_SYMBOL[currency]}
                                error={errors?.unit_price}
                            />
                            {rm && selectedRm && (
                                <CheckboxForm
                                    name={`items.${index}.sync_master_price`}
                                    control={control}
                                    label={`Update harga master supplier baris ${index + 1}`}
                                    error={errors?.sync_master_price}
                                />
                            )}
                            {rm && selectedRm && linkMismatch && (
                                <p className="text-[11px] text-muted-foreground">
                                    Harga master memakai {linkCurrency}, berbeda dari PO. Simpan ke harga master (mata uang menjadi {currency}).
                                </p>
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
                                <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Harga Satuan</p>
                                <p className="truncate text-sm font-bold tabular-nums text-foreground">
                                    {hasUnitPrice && Number.isFinite(numericUnitPrice) ? formatUnitPrice(numericUnitPrice, currency) : "—"}
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!rm || !selectedRm}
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
                <div className="col-span-full">
                    {/* A server gate error shows the field even when the local hint says no reason is needed (s1-F3). */}
                    {(reasonKind !== null || Boolean(errors?.manual_reason)) && (
                        <TextareaForm
                            name={`items.${index}.manual_reason`}
                            control={control}
                            label={reasonKind === "manual" ? "Alasan Kuantitas Manual" : "Alasan qty beda WO"}
                            placeholder={reasonKind === "wo" ? "Alasan qty PO berbeda dari sisa kuantitas Work Order..." : "Alasan kebutuhan kuantitas manual..."}
                            error={errors?.manual_reason}
                            maxLength={500}
                        />
                    )}
                    {(isPriceEditing || Boolean(errors?.override_reason)) && (
                        <TextareaForm
                            name={`items.${index}.override_reason`}
                            control={control}
                            label={isPriceEditing ? "Alasan Override Harga" : "Alasan Override"}
                            placeholder={isPriceEditing ? "Alasan perubahan harga..." : "Alasan perbedaan harga atau mata uang..."}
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
