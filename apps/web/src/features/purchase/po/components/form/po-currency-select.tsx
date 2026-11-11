import type { Control } from "react-hook-form";
import { SelectForm } from "@/components/ui/form/select";
import { SupplierCurrency } from "@erp/shared/enums";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const CURRENCY_OPTIONS = SupplierCurrency.map((value) => ({ value, label: value }));

export function PoCurrencySelect({ control, supplierCurrency, currency, onUserChange }: {
    control: Control<PurchaseOrderFormValues>;
    supplierCurrency: string | undefined;
    currency: string | undefined;
    // A user pick of another currency invalidates the typed rate.
    onUserChange: () => void;
}) {
    const mismatch = supplierCurrency !== undefined && currency !== undefined && currency !== supplierCurrency;
    return <div className="flex flex-col gap-1">
        <SelectForm name="currency" control={control} label="Mata Uang PO" options={CURRENCY_OPTIONS}
            onValueChange={(value) => { if (value !== currency) onUserChange(); }} />
        {mismatch && <p className="text-[11px] text-warning">
            Berbeda dari mata uang supplier ({supplierCurrency}). Harga master hanya dipakai untuk baris yang mata uang master-nya sama dengan PO. Simpan ke harga master mengubah mata uang master menjadi mata uang PO.
        </p>}
    </div>;
}
