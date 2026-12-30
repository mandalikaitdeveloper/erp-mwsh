import { Plus } from "lucide-react";
import { PoCurrencySelect } from "./po-currency-select";
import { PoExchangeRatePanel } from "./po-exchange-rate-panel";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { TextareaForm } from "@/components/ui/form/text.area";
import { formatCurrencyAmount } from "@/lib/utils";
import { isOutsidePoDateRange, poDateRuleHint, woMonthsFor } from "@/features/purchase/po/po-date-rule-hint";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { PoLineEditor } from "./po-line-editor";
import { POChargesEditor } from "./po-charges-editor";
import { previewChargesFromForm } from "@/features/purchase/po/po-charge-preview";
import { previewChargeAmounts, round2, summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";
import { POPaymentTermsEditor } from "./po-payment-terms-editor";
import { formSubtotal } from "./po-form-subtotal";
import { PoFormSection } from "./po-form-section";
import { PoFormSummary } from "./po-form-summary";
import { useFormContext, useWatch, type UseFieldArrayReturn } from "react-hook-form";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import type { useChargeCategorySelector } from "@/features/master/charge-category/use.charge-category-picker";
import type { useSupplierCurrencySync } from "./use-supplier-currency-sync";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { defaultLine } from "./po-editor-defaults";

type Props = {
    initial?: ResponsePurchaseOrderDTO;
    savedPo?: ResponsePurchaseOrderDTO;
    supplier: ReturnType<typeof useSupplierCurrencySync>;
    supplierOptions: { value: string; label: string }[];
    lines: UseFieldArrayReturn<PurchaseOrderFormValues, "items">;
    onSupplierItemTransitionChange: (lineId: string, blocking: boolean) => void;
    watchedCharges: NonNullable<PurchaseOrderFormValues["charges"]>;
    chargeCategories: ReturnType<typeof useChargeCategorySelector>;
};

export function PoEditorSections({ initial, savedPo, supplier, supplierOptions, lines, onSupplierItemTransitionChange, watchedCharges, chargeCategories }: Props) {
    const form = useFormContext<PurchaseOrderFormValues>();
    const { fields, append, remove } = lines;
    const items = form.watch("items");
    const {
        suppliersLoading, suppliersError, refetchSuppliers, setSupplierSearch,
        supplierSlug, currency, rates, ratesLoading, ratesError, isForeignCurrency,
        masterRate, hasMasterRate, applyMasterRate, markRateTyped, clearRateForNewCurrency,
    } = supplier;
    const savedSupplier = savedPo?.supplier ?? supplier.selectedSupplier;
    // PO date rule (BR2, BR3): WO months come from the allocations the form still holds, read from the PO detail.
    const poDateHint = poDateRuleHint(
        woMonthsFor(items.flatMap((item) => item.allocations.map((allocation) => allocation.work_order_id)), (initial?.items ?? []).flatMap((item) => item.allocations)),
        currentPeriodMonth(new Date()),
    );
    const foreignRateUnavailable = isForeignCurrency && !ratesLoading && (!hasMasterRate || Boolean(ratesError));
    const rateText = useWatch({ control: form.control, name: "exchange_rate" });
    const negotiatedRate = isForeignCurrency && rateText !== undefined && rateText !== "" && Number(rateText) > 0 ? Number(rateText) : undefined;
    const displayCurrency = currency || "IDR";
    const supplierCurrency = form.watch("supplier_currency");
    const calculatedGrandTotal = formSubtotal(items);
    const subtotal = Number.isFinite(calculatedGrandTotal) ? calculatedGrandTotal : 0;
    // Preview only (FD09): a discount row lowers the total; the server computes the saved totals (po-discount BR12).
    const previewCharges = previewChargesFromForm(watchedCharges, chargeCategories.bySlug);
    const chargePreview = summarizeChargeScopes(subtotal, previewCharges, negotiatedRate ?? 1);
    const vatPreview = round2(previewChargeAmounts(subtotal, previewCharges, negotiatedRate ?? 1)
        .reduce((sum, row, index) => (previewCharges[index]?.treatment === "INPUT_VAT" ? sum + row.amount : sum), 0));
    const grandTotalDisplay = formatCurrencyAmount(chargePreview.total, displayCurrency);
    const grandTotalIdrDisplay = negotiatedRate !== undefined ? formatCurrencyAmount(chargePreview.totalIdr, "IDR") : null;

    return (
        <>
            <PoFormSection id="po-form-supplier" title="Informasi Supplier">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr]">
                    <div className="min-w-0 md:col-span-2 xl:col-span-1">
                        {/* The supplier cannot change on a replace (po.service.ts:2306-2310). */}
                        {savedPo ? (
                            <div className="space-y-1.5 [overflow-wrap:anywhere]">
                                <p className="text-xs font-medium text-muted-foreground">Supplier</p>
                                <p className="flex min-h-9 flex-wrap items-center gap-x-2 text-sm font-semibold">
                                    {savedSupplier?.name ?? supplierSlug}
                                    <span className="text-xs font-normal text-muted-foreground">{savedSupplier?.code}</span>
                                </p>
                                {form.formState.errors.supplier_slug && <p role="alert" className="text-xs text-destructive">{form.formState.errors.supplier_slug.message}</p>}
                            </div>
                        ) : <EnhancedCreatableCombobox name="supplier_slug" label="Supplier" placeholder="Pilih supplier dari master data" options={supplierOptions} isLoading={suppliersLoading} isError={suppliersError} refetch={refetchSuppliers} onSearchChange={setSupplierSearch} allowCreate={false} required />}
                    </div>
                    <div><DatePickerForm name="po_date" control={form.control} label="Tanggal PO" description={poDateHint.helper} isDateDisabled={(day) => isOutsidePoDateRange(poDateHint, day)} error={form.formState.errors.po_date} required /></div>
                    <PoCurrencySelect control={form.control} supplierCurrency={supplierCurrency} currency={currency} onUserChange={clearRateForNewCurrency} />
                </div>
                {isForeignCurrency && currency && <PoExchangeRatePanel currency={currency} rates={rates} ratesLoading={ratesLoading} masterRate={masterRate} unavailable={foreignRateUnavailable} negotiatedRate={negotiatedRate} onUseMaster={applyMasterRate} onRateTyped={markRateTyped} dateError={form.formState.errors.exchange_rate_date?.message} />}
                <TextareaForm name="notes" control={form.control} label="Catatan" rows={2} placeholder="Catatan PO (opsional)" maxLength={500} />
            </PoFormSection>

            <PoFormSection id="po-form-items" title="Item PO" count={fields.length} action={
                <Button type="button" variant="ghost" size="sm" className="h-10 px-1 text-primary" onClick={() => append(defaultLine())}>
                    <Plus aria-hidden /> Tambah Baris
                </Button>
            }>
                {fields.length === 0 && <p className="text-sm text-muted-foreground">Belum ada item. Pilih Tambah Baris untuk memasukkan item PO.</p>}
                {fields.map((field, index) => (
                    <PoLineEditor key={field.id} index={index} onRemove={() => remove(index)} currency={displayCurrency} exchangeRate={negotiatedRate} supplierSlug={supplierSlug || undefined} isEditing={savedPo !== undefined} lineId={field.id} onSupplierItemTransitionChange={onSupplierItemTransitionChange} />
                ))}
                <p className="border-t pt-3 text-right text-base font-semibold text-foreground tabular-nums">Total PO: {grandTotalDisplay}{grandTotalIdrDisplay && <span className="ml-2 text-muted-foreground">≈ {grandTotalIdrDisplay}</span>}</p>
            </PoFormSection>

            <PoFormSection id="po-form-pricing" title="Harga dan Pajak">
                <POChargesEditor subtotal={subtotal} currency={displayCurrency} />
            </PoFormSection>

            <PoFormSection id="po-form-payment" title="Pembayaran dan Pengiriman">
                <div className="max-w-md">
                    <DatePickerForm name="expected_delivery_date" control={form.control} label="Perkiraan Pengiriman" description="Boleh kosong saat menyimpan draf. Wajib diisi sebelum pengajuan."
                        placeholder="Pilih tanggal" clearable error={form.formState.errors.expected_delivery_date} />
                </div>
                <POPaymentTermsEditor payableTotal={chargePreview.supplierPayable} currency={displayCurrency} />
            </PoFormSection>

            <PoFormSection id="po-form-summary" title="Ringkasan">
                <PoFormSummary currency={displayCurrency} scopes={chargePreview} vat={vatPreview} showReason={savedPo !== undefined} />
            </PoFormSection>
        </>
    );
}
