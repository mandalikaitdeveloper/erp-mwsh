import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";

export const CHARGE_TREATMENT_LABELS: Record<PurchaseChargeTreatmentDTO, { label: string; description: string }> = {
    LANDED_COST: { label: "Landed cost", description: "Masuk harga pokok barang (freight, bea masuk, asuransi)" },
    INPUT_VAT: { label: "PPN masukan", description: "Pajak yang bisa dikreditkan, tidak masuk harga pokok" },
    PREPAID_TAX: { label: "Pajak dibayar di muka", description: "Misal PPh 22 impor; aset pajak, tidak masuk harga pokok" },
    PERIOD_EXPENSE: { label: "Beban periode", description: "Biaya operasional, dibebankan langsung" },
    DISCOUNT: { label: "Diskon", description: "Mengurangi nilai barang dan tagihan supplier" },
};
export const CHARGE_BILLED_BY_LABELS: Record<PurchaseChargeBilledByDTO, { label: string; description: string }> = {
    SUPPLIER: { label: "Supplier", description: "Masuk tagihan supplier dan basis termin pembayaran" },
    THIRD_PARTY: { label: "Pihak ketiga", description: "Dibayar ke forwarder/DJBC; tidak masuk termin supplier" },
};
