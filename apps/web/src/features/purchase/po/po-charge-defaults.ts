type ChargeType = "PERCENT" | "FIXED";
export type ChargeDraftValue = { label: string; charge_type: ChargeType; value: string };
type CategoryDefaults = { name: string; default_charge_type?: ChargeType | null; default_percent_value?: number | null };

// Picking a category fills its defaults (FE only, spec §4.2) without wiping an amount the user already typed for the same type.
export function applyChargeCategoryDefaults(current: ChargeDraftValue, category: CategoryDefaults): ChargeDraftValue {
    const chargeType = category.default_charge_type ?? current.charge_type;
    const value = chargeType === "PERCENT" && category.default_percent_value != null ? String(category.default_percent_value)
        : chargeType === current.charge_type ? current.value
        : "";
    return { label: current.label.trim() === "" ? category.name : current.label, charge_type: chargeType, value };
}
