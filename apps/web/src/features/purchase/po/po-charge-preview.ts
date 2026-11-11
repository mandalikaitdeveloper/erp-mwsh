import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO } from "@erp/shared";
import type { ScopeCharge } from "./po-charge-scope";

type Pair = { treatment: PurchaseChargeTreatmentDTO; billed_by: PurchaseChargeBilledByDTO };
export type ChargeMasterLookup = ReadonlyMap<string, Pair>;
type PreviewRow = { category_slug?: string; treatment?: PurchaseChargeTreatmentDTO | null; billed_by?: PurchaseChargeBilledByDTO | null };

// True when a row names a category outside the active masters. The browser cannot read the master pair of such a
// category, so its preview keeps the stored snapshot (po-discount BR8). Waits for the masters to load.
export const hasInactiveChargeCategory = (rows: readonly { category_slug?: string }[], masters: ChargeMasterLookup, loaded: boolean): boolean =>
    loaded && rows.some((row) => !!row.category_slug && !masters.has(row.category_slug));

// Preview only (po-discount BR8, FD09): a charge write gives the row the master pair when the master or the old
// snapshot treatment is DISCOUNT. Any other snapshot pair stays. The server decides; this keeps the preview in step.
export function resolveChargePair(row: PreviewRow, masters: ChargeMasterLookup): { treatment: PurchaseChargeTreatmentDTO | undefined; billed_by: PurchaseChargeBilledByDTO | undefined } {
    const master = row.category_slug ? masters.get(row.category_slug) : undefined;
    if (master && (master.treatment === "DISCOUNT" || row.treatment === "DISCOUNT")) return { treatment: master.treatment, billed_by: master.billed_by };
    return { treatment: row.treatment ?? master?.treatment, billed_by: row.billed_by ?? master?.billed_by };
}

type FormRow = PreviewRow & { charge_type?: "PERCENT" | "FIXED"; percent_value?: string; fixed_amount?: string };
const toNumber = (text: string | undefined): number => {
    const value = Number(text ?? "");
    return Number.isFinite(value) ? value : 0;
};

// Draft editor rows hold text; the preview needs numbers and the resolved pair (a draft save always writes the charges).
export function previewChargesFromForm(rows: readonly FormRow[], masters: ChargeMasterLookup): ScopeCharge[] {
    return rows.map((row) => {
        const pair = resolveChargePair(row, masters);
        return {
            charge_type: row.charge_type ?? "PERCENT", percent_value: toNumber(row.percent_value), fixed_amount: toNumber(row.fixed_amount),
            ...(pair.billed_by ? { billed_by: pair.billed_by } : {}), ...(pair.treatment ? { treatment: pair.treatment } : {}),
        };
    });
}
